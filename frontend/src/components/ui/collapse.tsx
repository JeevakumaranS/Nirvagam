'use client';

import React, { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';

export interface CollapseProps {
  open: boolean;
  children: React.ReactNode;
  id?: string;
  role?: string;
  ariaLabelledBy?: string;
  className?: string;
}

export function Collapse({
  open,
  children,
  id,
  role = 'region',
  ariaLabelledBy,
  className,
}: CollapseProps) {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isHiddenAfterClose, setIsHiddenAfterClose] = useState(!open);

  useEffect(() => {
    setIsTransitioning(true);
    if (open) {
      setIsHiddenAfterClose(false);
    }
    const timer = setTimeout(() => {
      setIsTransitioning(false);
      if (!open) {
        setIsHiddenAfterClose(true);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    const el = innerRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (!el) return;
    el.inert = !open;
    if (!open) {
      el.setAttribute('inert', '');
    } else {
      el.removeAttribute('inert');
    }
  }, [open]);

  return (
    <div
      id={id}
      role={role}
      aria-labelledby={ariaLabelledBy}
      aria-hidden={!open}
      className={clsx(
        'grid transition-[grid-template-rows,opacity] duration-[250ms] ease-out motion-reduce:transition-none',
        open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none',
        isTransitioning && 'will-change-[grid-template-rows]',
        className,
      )}
    >
      <div
        ref={innerRef}
        style={{ visibility: isHiddenAfterClose && !open ? 'hidden' : 'visible' }}
        className="overflow-hidden min-h-0"
      >
        {children}
      </div>
    </div>
  );
}
