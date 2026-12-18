"use client";

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { FieldLabel } from "./field-label";

interface CalendarPickerBaseProps {
  label?: string;
  "aria-label"?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  min?: string;
  max?: string;
  className?: string;
}

interface SingleDatePickerProps extends CalendarPickerBaseProps {
  mode: "date";
  value: string;
  onChange: (value: string) => void;
}

interface MonthPickerProps extends CalendarPickerBaseProps {
  mode: "month";
  value: string;
  onChange: (value: string) => void;
}

interface DateRangePickerProps extends CalendarPickerBaseProps {
  mode: "range";
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}

type CalendarPickerProps =
  | SingleDatePickerProps
  | MonthPickerProps
  | DateRangePickerProps;

function dateToValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function dateFromValue(value: string): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day || 1);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value: string): string {
  const date = dateFromValue(value);
  return date
    ? new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date)
    : "";
}

function formatMonth(value: string): string {
  const date = dateFromValue(value);
  return date
    ? new Intl.DateTimeFormat(undefined, {
        month: "long",
        year: "numeric",
      }).format(date)
    : "";
}

export function CalendarPicker(props: CalendarPickerProps) {
  const generatedId = useId();
  const inputId = props.id || generatedId;
  const isRange = props.mode === "range";
  const isMonth = props.mode === "month";
  const value = props.mode === "range" ? "" : props.value;
  const from = props.mode === "range" ? props.from : value;
  const to = props.mode === "range" ? props.to : "";
  const initialDate = dateFromValue(from) || new Date();
  const [isOpen, setIsOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState(from);
  const [draftTo, setDraftTo] = useState(to);
  const [visibleMonth, setVisibleMonth] = useState(
    () => new Date(initialDate.getFullYear(), initialDate.getMonth(), 1),
  );
  const [position, setPosition] = useState<{ top: number; left: number } | null>(
    null,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    const rect = input.getBoundingClientRect();
    const width =
      popoverRef.current?.offsetWidth || Math.min(320, window.innerWidth - 24);
    const left = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - width - 12),
    );
    const popupHeight =
      popoverRef.current?.offsetHeight || (isRange ? 400 : 320);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openAbove = spaceBelow < popupHeight && spaceAbove > spaceBelow;
    const top = openAbove
      ? Math.max(12, rect.top - popupHeight - 6)
      : Math.min(
          rect.bottom + 6,
          Math.max(12, window.innerHeight - popupHeight - 12),
        );
    setPosition((prev) =>
      prev && prev.top === top && prev.left === left ? prev : { top, left },
    );
  }, [isRange]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !inputRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, updatePosition]);

  const openCalendar = () => {
    const selectedFrom = props.mode === "range" ? props.from : props.value;
    const selectedTo = props.mode === "range" ? props.to : "";
    const selectedDate = dateFromValue(selectedFrom) || new Date();
    setDraftFrom(selectedFrom);
    setDraftTo(selectedTo);
    setVisibleMonth(
      new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1),
    );
    setIsOpen(true);
  };

  const monthStart = new Date(
    visibleMonth.getFullYear(),
    visibleMonth.getMonth(),
    1,
  );
  const calendarStart = new Date(
    monthStart.getFullYear(),
    monthStart.getMonth(),
    1 - monthStart.getDay(),
  );
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(calendarStart);
    date.setDate(calendarStart.getDate() + index);
    return date;
  });

  const selectDate = (date: Date) => {
    const selectedValue = dateToValue(date);
    if (props.mode === "date") {
      props.onChange(selectedValue);
      setIsOpen(false);
    } else if (props.mode === "month") {
      props.onChange(selectedValue.slice(0, 7));
      setIsOpen(false);
    } else if (!draftFrom || draftTo) {
      setDraftFrom(selectedValue);
      setDraftTo("");
    } else if (selectedValue < draftFrom) {
      setDraftFrom(selectedValue);
      setDraftTo(draftFrom);
    } else {
      setDraftTo(selectedValue);
    }
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), 1));
  };

  const rangeLabel =
    from && to
      ? `${formatDate(from)} – ${formatDate(to)}`
      : from
        ? `From ${formatDate(from)}`
        : to
          ? `Until ${formatDate(to)}`
          : "";
  const displayValue = isRange
    ? rangeLabel
    : isMonth
      ? formatMonth(value)
      : formatDate(value);
  const inputLabel = props["aria-label"] || props.label;

  return (
    <div className="min-w-0">
      {props.label && (
        <FieldLabel
          htmlFor={inputId}
          label={props.label}
          className="mb-1 block text-xs font-medium text-text-secondary select-none tracking-tight"
        />
      )}
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          id={inputId}
          name={`nirvagam-calendar-${inputId}`}
          type="text"
          inputMode="none"
          autoComplete="off"
          data-lpignore="true"
          data-form-type="other"
          required={props.required}
          disabled={props.disabled}
          value={
            props.required && isRange && (!from || !to) ? "" : displayValue
          }
          placeholder={
            props.placeholder || (isRange ? "Select date range" : "Select date")
          }
          aria-label={inputLabel}
          aria-required={props.required}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onChange={() => undefined}
          onFocus={() => {
            if (!isOpen) openCalendar();
          }}
          onClick={() => {
            if (!isOpen) openCalendar();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (!isOpen) openCalendar();
            }
          }}
          className={`h-11 w-full rounded-lg border border-border bg-surface px-3 pr-9 text-md text-text-primary placeholder:text-text-tertiary/80 transition-colors hover:border-text-tertiary/50 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/35 disabled:cursor-not-allowed disabled:bg-surface-secondary disabled:opacity-50 ${props.className || ""}`}
        />
        <CalendarDays className="pointer-events-none absolute right-3 h-4 w-4 text-text-tertiary" />
      </div>

      {isOpen &&
        position &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={
              isRange
                ? props["aria-label"] || "Choose date range"
                : props["aria-label"] || "Choose date"
            }
            className="fixed z-[120] w-80 max-w-[calc(100vw-1.5rem)] rounded-lg border border-border bg-surface p-3 shadow-xl"
            style={{ top: position.top, left: position.left }}
          >
            <div className="mb-3 flex items-center justify-between gap-1">
              {!isMonth && <button
                type="button"
                aria-label="Previous year"
                onClick={() => setVisibleMonth((month) => new Date(month.getFullYear() - 1, month.getMonth(), 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>}
              <button
                type="button"
                aria-label={isMonth ? "Previous year" : "Previous month"}
                onClick={() => setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() - (isMonth ? 12 : 1), 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <p className="text-sm font-medium text-text-primary">
                {isMonth
                  ? visibleMonth.getFullYear()
                  : new Intl.DateTimeFormat(undefined, {
                      month: "long",
                      year: "numeric",
                    }).format(visibleMonth)}
              </p>
              <button
                type="button"
                aria-label={isMonth ? "Next year" : "Next month"}
                onClick={() => setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() + (isMonth ? 12 : 1), 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              {!isMonth && <button
                type="button"
                aria-label="Next year"
                onClick={() => setVisibleMonth((month) => new Date(month.getFullYear() + 1, month.getMonth(), 1))}
                className="inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-surface-secondary hover:text-text-primary"
              >
                <ChevronsRight className="h-4 w-4" />
              </button>}
            </div>

            {isRange ? (
              <div className="mb-3 grid grid-cols-2 gap-2">
                <div
                  className={`rounded border px-2 py-1.5 ${
                    draftFrom
                      ? "border-accent/50 bg-accent/10"
                      : "border-border bg-surface-secondary/40"
                  }`}
                >
                  <p className="text-[10px] font-medium uppercase tracking-wide text-text-tertiary">
                    From
                  </p>
                  <p className="text-xs font-semibold text-text-primary">
                    {draftFrom ? formatDate(draftFrom) : "Choose start"}
                  </p>
                </div>
                <div
                  className={`rounded border px-2 py-1.5 ${
                    draftTo
                      ? "border-accent/50 bg-accent/10"
                      : "border-border bg-surface-secondary/40"
                  }`}
                >
                  <p className="text-[10px] font-medium uppercase tracking-wide text-text-tertiary">
                    To
                  </p>
                  <p className="text-xs font-semibold text-text-primary">
                    {draftTo ? formatDate(draftTo) : "Choose end"}
                  </p>
                </div>
              </div>
            ) : !isMonth ? (
              <p className="mb-3 text-center text-xs text-text-secondary">
                {value ? formatDate(value) : "Choose a date"}
              </p>
            ) : null}

            {isMonth ? (
              <div className="grid grid-cols-3 gap-2">
                {Array.from({ length: 12 }, (_, monthIndex) => {
                  const monthValue = `${visibleMonth.getFullYear()}-${String(monthIndex + 1).padStart(2, "0")}`;
                  const monthDate = new Date(
                    visibleMonth.getFullYear(),
                    monthIndex,
                    1,
                  );
                  const isSelected = monthValue === value;
                  return (
                    <button
                      key={monthValue}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => selectDate(monthDate)}
                      className={`rounded px-2 py-2 text-xs transition-colors ${
                        isSelected
                          ? "bg-accent font-semibold text-white"
                          : "text-text-primary hover:bg-surface-secondary"
                      }`}
                    >
                      {new Intl.DateTimeFormat(undefined, {
                        month: "short",
                      }).format(monthDate)}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-text-tertiary">
                  {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
                    <span key={day} className="py-1">
                      {day}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {calendarDays.map((date) => {
                const dayValue = dateToValue(date);
                const selectedFrom = isRange ? draftFrom : value;
                const selectedTo = isRange ? draftTo : "";
                const isSelected =
                  dayValue === selectedFrom || dayValue === selectedTo;
                const isInRange =
                  Boolean(selectedFrom && selectedTo) &&
                  dayValue > selectedFrom &&
                  dayValue < selectedTo;
                const isCurrentMonth =
                  date.getMonth() === visibleMonth.getMonth() &&
                  date.getFullYear() === visibleMonth.getFullYear();
                const isToday = dayValue === dateToValue(new Date());
                const isDisabled =
                  (props.min && dayValue < props.min) ||
                  (props.max && dayValue > props.max);

                return (
                  <button
                    key={dayValue}
                    type="button"
                    aria-label={date.toLocaleDateString()}
                    aria-pressed={isSelected}
                    aria-current={isToday ? "date" : undefined}
                    disabled={Boolean(isDisabled)}
                    onClick={() => selectDate(date)}
                    className={`h-8 rounded text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
                      isSelected
                        ? "rounded-full bg-accent font-bold text-white shadow-sm ring-2 ring-accent/35"
                        : isInRange
                          ? "bg-accent/20 font-semibold text-accent"
                          : isToday
                            ? "border border-accent font-semibold text-accent"
                            : isCurrentMonth
                              ? "text-text-primary hover:bg-surface-secondary"
                              : "text-text-tertiary hover:bg-surface-secondary"
                    }`}
                  >
                    {date.getDate()}
                  </button>
                );
              })}
                </div>
              </>
            )}

            {isRange ? (
              <>
                <p className="mt-2 text-[11px] text-text-tertiary">
                  {draftFrom && draftTo
                    ? `${formatDate(draftFrom)} – ${formatDate(draftTo)}`
                    : draftFrom
                      ? "Select an end date"
                      : "Select a start date"}
                </p>
                <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      props.onChange({ from: "", to: "" });
                      setIsOpen(false);
                    }}
                    className="text-xs font-medium text-text-secondary hover:text-text-primary"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={!draftFrom || !draftTo}
                    onClick={() => {
                      props.onChange({ from: draftFrom, to: draftTo });
                      setIsOpen(false);
                    }}
                    className="rounded-sm bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Apply range
                  </button>
                </div>
              </>
            ) : (
              <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => {
                    props.onChange("");
                    setIsOpen(false);
                  }}
                  className="text-xs font-medium text-text-secondary hover:text-text-primary"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={
                    Boolean(
                      props.mode === "date" &&
                        ((props.min && dateToValue(new Date()) < props.min) ||
                          (props.max && dateToValue(new Date()) > props.max)),
                    )
                  }
                  onClick={() => {
                    if (props.mode === "date") {
                      props.onChange(dateToValue(new Date()));
                    } else if (props.mode === "month") {
                      props.onChange(dateToValue(new Date()).slice(0, 7));
                    }
                    setIsOpen(false);
                  }}
                  className="rounded-sm bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isMonth ? "This month" : "Today"}
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
