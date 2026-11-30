'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { Camera, RefreshCw } from 'lucide-react';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function BarcodeScannerModal({
  isOpen,
  onClose,
  onDetected,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  const continuousRef = useRef(false);
  const lastScanTimeRef = useRef(0);

  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const [lastScanned, setLastScanned] = useState('');
  const [manualCode, setManualCode] = useState('');

  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;
  continuousRef.current = continuous;

  const stopCamera = () => {
    try {
      controlsRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    controlsRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const startScanner = async () => {
    setError('');
    setStarting(true);
    stopCamera();

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported in this browser or requires HTTPS / localhost.');
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      streamRef.current = stream;
      const videoEl = videoRef.current;
      if (!videoEl) {
        stopCamera();
        return;
      }

      const reader = new BrowserMultiFormatReader();
      controlsRef.current = await reader.decodeFromStream(stream, videoEl, (result) => {
        if (!result) return;
        const code = result.getText()?.trim();
        if (!code) return;

        const now = Date.now();
        if (now - lastScanTimeRef.current < 1400) return;
        lastScanTimeRef.current = now;
        setLastScanned(code);
        onDetectedRef.current(code);
        if (!continuousRef.current) {
          stopCamera();
          onCloseRef.current();
        }
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to access system camera. Check camera permissions.');
      stopCamera();
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setLastScanned('');
      setManualCode('');
      setError('');
      return;
    }
    startScanner();
    return () => {
      stopCamera();
    };
  }, [isOpen]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Camera Barcode Scanner" maxWidth="md">
      <div className="space-y-3">
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border bg-black flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full h-full object-cover -scale-x-100"
          />
          {!error && !starting && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-2/3 h-28 rounded-xl border-2 border-accent/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          )}
          {starting && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-white text-xs">
              Starting system camera...
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 text-white p-4 text-center gap-2">
              <Camera className="w-8 h-8 text-danger" />
              <p className="text-xs text-red-300">{error}</p>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={startScanner}
                icon={<RefreshCw className="w-3.5 h-3.5" />}
              >
                Retry Camera
              </Button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="flex items-center gap-2 cursor-pointer text-text-secondary">
            <input
              type="checkbox"
              checked={continuous}
              onChange={(e) => setContinuous(e.target.checked)}
              className="rounded border-border"
            />
            Keep camera open for multiple scans
          </label>
          {lastScanned && (
            <span className="font-mono text-success font-semibold">Last: {lastScanned}</span>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualCode.trim()) return;
            onDetected(manualCode.trim());
            setManualCode('');
            if (!continuous) onClose();
          }}
          className="flex gap-2 pt-1 border-t border-border"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Or type barcode manually (e.g. 890100000101)"
            className="flex-1 min-h-[44px] px-3 rounded-xl border border-border bg-surface text-xs font-mono"
          />
          <Button type="submit" variant="primary" className="min-h-[44px]">
            Add
          </Button>
        </form>
      </div>
    </Modal>
  );
}
