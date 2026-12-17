"use client";

import React from "react";
import { Info } from "lucide-react";

export const FORM_CONTROL_CLASS =
  "!h-10 !min-h-0 !rounded-lg !text-sm !text-text-primary placeholder:!text-text-tertiary/60 aria-[invalid=true]:!border-danger aria-[invalid=true]:focus:!border-danger aria-[invalid=true]:focus:!ring-danger/30 aria-[invalid=true]:focus-visible:!ring-danger/30";

export interface FieldRenderProps {
  id: string;
  describedBy: string;
  invalid: boolean;
}

export interface FieldProps {
  id: string;
  label: string;
  required?: boolean;
  optional?: boolean;
  labelTooltip?: string;
  hint?: string;
  warning?: string;
  error?: string;
  reserveErrorSpace?: boolean;
  className?: string;
  children:
    | React.ReactNode
    | ((props: FieldRenderProps) => React.ReactNode);
}

export function Field({
  id,
  label,
  required = false,
  optional = false,
  labelTooltip,
  hint,
  warning,
  error,
  reserveErrorSpace = false,
  className = "",
  children,
}: FieldProps) {
  const feedbackId = `${id}-feedback`;
  const invalid = Boolean(error);

  return (
    <div className={`flex min-w-0 scroll-mt-6 flex-col gap-1.5 ${className}`}>
      <div className="flex items-center gap-1.5">
        <label
          htmlFor={id}
          className="block text-sm font-medium leading-none text-text-primary"
        >
          {label}
          {required && (
            <span className="ml-1 text-danger" aria-hidden="true">
              *
            </span>
          )}
          {optional && (
            <span className="ml-1.5 font-normal text-text-tertiary">
              (optional)
            </span>
          )}
        </label>
        {labelTooltip ? (
          <button
            type="button"
            title={labelTooltip}
            aria-label={labelTooltip}
            className="inline-flex h-4 w-4 items-center justify-center rounded-full text-text-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {typeof children === "function"
        ? children({ id, describedBy: feedbackId, invalid })
        : children}
      {error ? (
        <p
          id={feedbackId}
          role="alert"
          className="min-h-4 text-xs font-medium leading-4 text-danger"
        >
          {error}
        </p>
      ) : warning ? (
        <p
          id={feedbackId}
          className="min-h-4 text-xs font-medium leading-4 text-amber-600 dark:text-amber-400"
        >
          {warning}
        </p>
      ) : hint ? (
        <p id={feedbackId} className="min-h-4 text-xs leading-4 text-text-tertiary">
          {hint}
        </p>
      ) : reserveErrorSpace ? (
        <div className="min-h-4" aria-hidden="true" />
      ) : null}
    </div>
  );
}

export function normalizeIndianPhone(raw: string): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) {
    digits = digits.slice(2);
  }
  if (digits.length > 10 && digits.startsWith("0")) {
    digits = digits.replace(/^0+/, "");
  }
  return digits.slice(0, 10);
}

export interface IndianPhoneInputProps {
  id: string;
  value: string;
  onChange: (digits: string) => void;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

export function IndianPhoneInput({
  id,
  value,
  onChange,
  onBlur,
  placeholder = "98765 43210",
  required = false,
  disabled = false,
  invalid = false,
  describedBy,
}: IndianPhoneInputProps) {
  return (
    <div
      className={`flex h-10 w-full items-stretch overflow-hidden rounded-lg border bg-surface transition-all duration-fast ease-standard ${
        invalid
          ? "border-danger focus-within:border-danger focus-within:ring-2 focus-within:ring-danger/30"
          : "border-border focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/35"
      } ${disabled ? "opacity-50 bg-surface-secondary" : ""}`}
    >
      <span
        aria-hidden="true"
        className="flex shrink-0 select-none items-center border-r border-border bg-surface-secondary/70 px-3 text-sm font-medium text-text-secondary"
      >
        +91
      </span>
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        maxLength={10}
        required={required}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(normalizeIndianPhone(event.target.value))}
        onBlur={onBlur}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="h-full w-full min-w-0 border-0 bg-transparent pl-3 pr-3 text-sm text-text-primary placeholder:text-text-tertiary/60 focus:outline-none"
      />
    </div>
  );
}

export function FormGrid({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`grid grid-cols-1 items-start gap-x-4 gap-y-5 sm:grid-cols-2 ${className}`}
    >
      {children}
    </div>
  );
}

export function FormSection({
  title,
  description,
  rightAction,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  rightAction?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`space-y-4 border-t border-border/70 pt-6 first:border-t-0 first:pt-0 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-text-primary">{title}</h4>
          {description ? (
            <p className="mt-1 text-sm text-text-secondary">{description}</p>
          ) : null}
        </div>
        {rightAction}
      </div>
      {children}
    </section>
  );
}
