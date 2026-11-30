'use client';

import React from 'react';
import { Barcode, Camera, Search, X } from 'lucide-react';

interface SearchBarProps {
  inputRef: React.RefObject<HTMLInputElement>;
  value: string;
  onChange: (value: string) => void;
  onEnterSubmit: (value: string) => void;
  onOpenCameraScanner: () => void;
  shaking?: boolean;
}

export function SearchBar({
  inputRef,
  value,
  onChange,
  onEnterSubmit,
  onOpenCameraScanner,
  shaking = false,
}: SearchBarProps) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onEnterSubmit(value);
      }}
      className={`relative flex items-center ${shaking ? 'pos-shake' : ''}`}
    >
      <div className="pointer-events-none absolute left-3.5 flex items-center gap-1.5 text-text-tertiary">
        <Barcode className="w-5 h-5 text-accent" />
        <Search className="w-4 h-4" />
      </div>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Scan barcode or search product name, SKU..."
        aria-label="Search product by name, SKU, or barcode"
        autoComplete="off"
        className={`w-full min-h-[48px] pl-14 pr-28 rounded-xl border bg-surface text-sm font-medium text-text-primary placeholder:text-text-tertiary shadow-subtle transition-all focus:outline-none focus:ring-2 ${
          shaking
            ? 'border-danger ring-2 ring-danger/30'
            : 'border-border focus:border-accent focus:ring-accent/30'
        }`}
      />
      <div className="absolute right-2 flex items-center gap-1">
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-text-tertiary hover:text-text-primary hover:bg-surface-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onOpenCameraScanner}
          aria-label="Open camera barcode scanner (F2)"
          title="Scan barcode with camera (F2)"
          className="min-h-[40px] px-2.5 rounded-lg border border-border bg-surface-secondary hover:bg-accent hover:text-white text-text-primary flex items-center gap-1.5 text-xs font-semibold transition-colors"
        >
          <Camera className="w-4 h-4" />
          <span className="hidden sm:inline">Scan (F2)</span>
        </button>
      </div>
    </form>
  );
}
