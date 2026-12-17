"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { clsx } from "clsx";
import { X } from "lucide-react";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  headerLeft?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "5xl";
  panelClassName?: string;
  bodyClassName?: string;
  headerClassName?: string;
  titleClassName?: string;
  descriptionClassName?: string;
  closeButtonClassName?: string;
}

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  headerLeft,
  children,
  maxWidth = "md",
  panelClassName,
  bodyClassName,
  headerClassName,
  titleClassName,
  descriptionClassName,
  closeButtonClassName,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
    } else {
      const timer = setTimeout(() => setMounted(false), 140);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
    };
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!mounted || typeof document === "undefined") return null;

  const maxWidths = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    "2xl": "max-w-2xl",
    "3xl": "max-w-3xl",
    "5xl": "max-w-5xl",
  };

  return createPortal(
    <div
      className={clsx(
        "fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 transition-all duration-[200ms] overscroll-contain",
        isOpen
          ? "bg-black/35 opacity-100 pointer-events-auto visible"
          : "bg-black/0 opacity-0 pointer-events-none invisible",
      )}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={clsx(
          "flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-[14px] border border-border/80 bg-surface shadow-modal transform transition-all",
          isOpen
            ? "opacity-100 scale-100 translate-y-0 duration-[200ms] ease-[cubic-bezier(0.34,1.56,0.64,1)]"
            : "opacity-0 scale-95 translate-y-1 duration-[140ms] ease-[cubic-bezier(0.2,0,0,1)]",
          maxWidths[maxWidth],
          panelClassName,
        )}
      >
        {/* macOS Style Title Bar */}
        <div className={clsx("shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-border/70 bg-surface-secondary/60", headerClassName)}>
          <div className="flex items-center gap-2 min-w-0">
            {headerLeft}
            <div className="min-w-0">
              <h3 className={clsx("text-[13px] font-semibold text-text-primary tracking-[-0.01em] truncate", titleClassName)}>
                {title}
              </h3>
              {description && (
                <p className={clsx("text-[11px] text-text-tertiary mt-0.5", descriptionClassName)}>
                  {description}
                </p>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className={clsx("w-6 h-6 rounded-md flex items-center justify-center text-text-tertiary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-all", closeButtonClassName)}
          >
            <X className="w-3.5 h-3.5 stroke-[1.5]" />
          </button>
        </div>
        <div
          className={clsx("flex-1 min-h-0 overflow-y-auto p-5", bodyClassName)}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
