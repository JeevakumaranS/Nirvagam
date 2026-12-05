'use client';

import React, { useEffect, useRef } from 'react';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatOneDReader,
  MultiFormatReader,
} from '@zxing/library';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  onError?: (message: string) => void;
}

const SAME_CODE_COOLDOWN_MS = 2000;
const ANY_SCAN_COOLDOWN_MS = 900;

const ONE_D_FORMATS = [
  BarcodeFormat.CODE_128,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
];

const ALL_FORMATS = [...ONE_D_FORMATS, BarcodeFormat.QR_CODE];

export function BarcodeScannerModal({
  isOpen,
  onClose,
  onDetected,
  onError,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopTimerRef = useRef<number | null>(null);
  const nativeTimerRef = useRef<number | null>(null);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  const onErrorRef = useRef(onError);
  const lastScanTimeRef = useRef(0);
  const lastScannedCodeRef = useRef('');

  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;
  onErrorRef.current = onError;

  const stopCamera = () => {
    if (scanLoopTimerRef.current !== null) {
      window.clearInterval(scanLoopTimerRef.current);
      scanLoopTimerRef.current = null;
    }
    if (nativeTimerRef.current !== null) {
      window.clearInterval(nativeTimerRef.current);
      nativeTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      lastScanTimeRef.current = 0;
      lastScannedCodeRef.current = '';
      return;
    }

    let cancelled = false;

    const emitDetected = (raw: string) => {
      if (cancelled) return;
      const code = raw.trim();
      if (!code) return;

      const now = Date.now();
      const isSameCode = code === lastScannedCodeRef.current;
      const elapsed = now - lastScanTimeRef.current;

      if (isSameCode && elapsed < SAME_CODE_COOLDOWN_MS) return;
      if (!isSameCode && elapsed < ANY_SCAN_COOLDOWN_MS) return;

      lastScanTimeRef.current = now;
      lastScannedCodeRef.current = code;
      onDetectedRef.current(code);
    };

    const startScanner = async () => {
      stopCamera();

      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            'Camera access is not supported in this browser or requires HTTPS / localhost.',
          );
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 30 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack?.applyConstraints) {
          videoTrack
            .applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] })
            .catch(() => {
              // Ignore if focusMode is unsupported
            });
        }

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (!videoEl) {
          stopCamera();
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play();

        const oneDHints = new Map();
        oneDHints.set(DecodeHintType.TRY_HARDER, true);
        oneDHints.set(DecodeHintType.POSSIBLE_FORMATS, ONE_D_FORMATS);

        const oneDReader = new MultiFormatOneDReader(oneDHints);

        const qrHints = new Map();
        qrHints.set(DecodeHintType.TRY_HARDER, true);
        qrHints.set(DecodeHintType.POSSIBLE_FORMATS, ALL_FORMATS);
        const multiReader = new MultiFormatReader();
        multiReader.setHints(qrHints);

        const roiCanvas = document.createElement('canvas');
        const roiCtx = roiCanvas.getContext('2d', { willReadFrequently: true });
        const zoomCanvas = document.createElement('canvas');
        const zoomCtx = zoomCanvas.getContext('2d', { willReadFrequently: true });
        const qrCanvas = document.createElement('canvas');
        const qrCtx = qrCanvas.getContext('2d', { willReadFrequently: true });

        const tryDecode1D = (canvas: HTMLCanvasElement): string | null => {
          const source = new HTMLCanvasElementLuminanceSource(canvas);
          try {
            const res = oneDReader.decode(new BinaryBitmap(new HybridBinarizer(source)));
            if (res?.getText()) return res.getText();
          } catch {
            // Try GlobalHistogramBinarizer
          }
          try {
            const res = oneDReader.decode(new BinaryBitmap(new GlobalHistogramBinarizer(source)));
            if (res?.getText()) return res.getText();
          } catch {
            // Try inverted (dark-mode screens)
          }
          try {
            const res = oneDReader.decode(
              new BinaryBitmap(new GlobalHistogramBinarizer(source.invert())),
            );
            if (res?.getText()) return res.getText();
          } catch {
            // Not found in this canvas
          }
          return null;
        };

        let scanning = false;
        let tick = 0;

        scanLoopTimerRef.current = window.setInterval(() => {
          if (cancelled || scanning || !videoEl || videoEl.readyState < 2) return;
          const vw = videoEl.videoWidth;
          const vh = videoEl.videoHeight;
          if (!vw || !vh) return;

          scanning = true;
          tick++;
          try {
            // Pass 1: Raw center ROI (75% x 55%) — preserves thin Code 128 bar edges
            if (roiCtx) {
              const sw = Math.max(160, Math.floor(vw * 0.75));
              const sh = Math.max(100, Math.floor(vh * 0.55));
              const sx = Math.floor((vw - sw) / 2);
              const sy = Math.floor((vh - sh) / 2);
              if (roiCanvas.width !== sw || roiCanvas.height !== sh) {
                roiCanvas.width = sw;
                roiCanvas.height = sh;
              }
              roiCtx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, sw, sh);
              const found = tryDecode1D(roiCanvas);
              if (found) {
                emitDetected(found);
                return;
              }
            }

            // Pass 2 (alternate ticks): 1.6x upscaled inner ROI for smaller/distant barcodes
            if (zoomCtx && tick % 2 === 0) {
              const sw = Math.max(120, Math.floor(vw * 0.55));
              const sh = Math.max(80, Math.floor(vh * 0.4));
              const sx = Math.floor((vw - sw) / 2);
              const sy = Math.floor((vh - sh) / 2);
              const dw = Math.floor(sw * 1.6);
              const dh = Math.floor(sh * 1.6);
              if (zoomCanvas.width !== dw || zoomCanvas.height !== dh) {
                zoomCanvas.width = dw;
                zoomCanvas.height = dh;
              }
              zoomCtx.imageSmoothingEnabled = true;
              zoomCtx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, dw, dh);
              const found = tryDecode1D(zoomCanvas);
              if (found) {
                emitDetected(found);
                return;
              }
            }

            // Pass 2.5 (every 3rd tick): Horizontally flipped ROI in case webcam driver mirrors the feed
            if (roiCtx && tick % 3 === 0) {
              const sw = roiCanvas.width;
              const sh = roiCanvas.height;
              const sx = Math.floor((vw - sw) / 2);
              const sy = Math.floor((vh - sh) / 2);
              roiCtx.save();
              roiCtx.translate(sw, 0);
              roiCtx.scale(-1, 1);
              roiCtx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, sw, sh);
              roiCtx.restore();
              const found = tryDecode1D(roiCanvas);
              if (found) {
                emitDetected(found);
                return;
              }
            }

            // Pass 3 (every 5th tick): Downscaled full frame for QR / other formats
            if (qrCtx && tick % 5 === 0) {
              const dw = Math.min(640, vw);
              const dh = Math.round((vh / vw) * dw);
              if (qrCanvas.width !== dw || qrCanvas.height !== dh) {
                qrCanvas.width = dw;
                qrCanvas.height = dh;
              }
              qrCtx.drawImage(videoEl, 0, 0, vw, vh, 0, 0, dw, dh);
              try {
                const source = new HTMLCanvasElementLuminanceSource(qrCanvas);
                const res = multiReader.decode(new BinaryBitmap(new HybridBinarizer(source)));
                if (res?.getText()) {
                  emitDetected(res.getText());
                }
              } catch {
                // Not found
              }
            }
          } finally {
            scanning = false;
          }
        }, 90);

        // Parallel native BarcodeDetector (Chrome/Edge) when supported
        const BarcodeDetectorCtor = (window as any).BarcodeDetector;
        if (BarcodeDetectorCtor) {
          try {
            const detector = new BarcodeDetectorCtor({
              formats: [
                'code_128',
                'ean_13',
                'ean_8',
                'upc_a',
                'upc_e',
                'code_39',
                'code_93',
                'itf',
                'codabar',
                'qr_code',
              ],
            });
            let detecting = false;
            nativeTimerRef.current = window.setInterval(async () => {
              if (cancelled || detecting || !videoEl || videoEl.readyState < 2) return;
              detecting = true;
              try {
                const barcodes = await detector.detect(videoEl);
                if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0]?.rawValue) {
                  emitDetected(String(barcodes[0].rawValue));
                }
              } catch {
                // Ignore transient errors
              } finally {
                detecting = false;
              }
            }, 100);
          } catch {
            // Native BarcodeDetector not supported
          }
        }
      } catch (err: any) {
        if (cancelled) return;
        stopCamera();
        onErrorRef.current?.(
          err?.message || 'Unable to access system camera. Check camera permissions.',
        );
        onCloseRef.current();
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      aria-label="Live barcode camera preview"
      className="pointer-events-none fixed left-1/2 top-2.5 z-40 aspect-video w-80 -translate-x-1/2 overflow-hidden rounded-lg bg-black shadow-lg sm:w-96"
    >
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="h-full w-full -scale-x-100 object-cover"
      />
    </div>
  );
}
