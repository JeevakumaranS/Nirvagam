"use client";

import React from "react";
import { Barcode, Camera, Search, X } from "lucide-react";

interface SearchBarProps {
  inputRef: React.RefObject<HTMLInputElement>;
  value: string;
  onChange: (value: string) => void;
  onEnterSubmit: (value: string) => void;
  onOpenCameraScanner: () => void;
  canScan?: boolean;
  shaking?: boolean;
}

export function SearchBar({
  inputRef,
  value,
  onChange,
  onEnterSubmit,
  onOpenCameraScanner,
  canScan = true,
  shaking = false,
}: SearchBarProps) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onEnterSubmit(value);
      }}
      className={`flex items-center gap-2.5 h-11 px-3 rounded-xl border bg-surface shadow-subtle transition-all ${
        shaking
          ? 'pos-shake border-danger ring-1 ring-danger/30'
          : 'border-border focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/25'
      }`}
    >
      <div className="flex items-center gap-1.5 text-text-tertiary shrink-0">
        <Barcode className="w-4 h-4 text-accent" />
        <Search className="w-3.5 h-3.5" />
      </div>

      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Scan barcode or search product name, SKU..."
        aria-label="Search product by name, SKU, or barcode"
        autoComplete="off"
        className="flex-1 min-w-0 bg-transparent text-sm font-medium text-text-primary placeholder:text-text-tertiary placeholder:font-normal focus:outline-none"
      />

      <div className="flex items-center gap-1 shrink-0">
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="w-7 h-7 flex items-center justify-center rounded-lg text-text-tertiary hover:text-text-primary hover:bg-surface-secondary transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        {canScan && <button
          type="button"
          onClick={onOpenCameraScanner}
          aria-label="Open camera barcode scanner (F2)"
          title="Scan barcode with camera (F2)"
          className="h-8 px-3 rounded-lg bg-accent/10 hover:bg-accent text-accent hover:text-white flex items-center gap-1.5 text-xs font-semibold transition-colors"
        >
          <Camera className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Scan (F2)</span>
        </button>}
      </div>
    </form>
  );
}
