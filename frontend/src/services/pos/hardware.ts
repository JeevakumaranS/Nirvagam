import { PosBill, PosSettings } from './types';

/**
 * Plays a lightweight Web Audio API beep for barcode scans and errors.
 */
export function playPosBeep(kind: 'success' | 'error' | 'duplicate', enabled: boolean) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1040, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } else if (kind === 'duplicate') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620, ctx.currentTime);
      osc.frequency.setValueAtTime(420, ctx.currentTime + 0.09);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    }
  } catch {
    // Ignore audio errors if browser blocks autoplay before interaction
  }
}

/**
 * HARDWARE INTEGRATION PLACEHOLDER: Direct Thermal Printer (ESC/POS via WebUSB / WebSerial / Local Print Bridge)
 * Replace this stub with ESC/POS command serialization and transport when connecting a physical thermal printer.
 */
export async function sendToThermalPrinter(bill: PosBill, settings: PosSettings): Promise<{ ok: boolean; message: string }> {
  console.info('[POS Hardware Stub] sendToThermalPrinter()', {
    billNumber: bill.billNumber,
    paperSize: settings.paperSize,
    grandTotal: bill.grandTotal,
  });
  return {
    ok: true,
    message: `Thermal print payload queued for ${settings.paperSize} printer (browser print fallback active).`,
  };
}

/**
 * HARDWARE INTEGRATION PLACEHOLDER: Cash Drawer Kick (ESC p m t1 t2)
 * Typically wired through the thermal printer's RJ11 kick port or a local USB/Serial bridge.
 */
export async function openCashDrawer(settings: PosSettings): Promise<{ ok: boolean; message: string }> {
  if (!settings.cashDrawerEnabled) {
    return { ok: false, message: 'Cash drawer integration is disabled in POS Settings.' };
  }
  console.info('[POS Hardware Stub] openCashDrawer() -> ESC p 0 25 250');
  return {
    ok: true,
    message: 'Cash drawer kick pulse sent (hardware stub).',
  };
}
