"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { HUMAN_HOLD_MS } from "@/lib/human-check";

type HumanHoldDialogProps = {
  open: boolean;
  formId: string;
  submitting: boolean;
  onCancel: () => void;
  onComplete: (heldMs: number) => void;
};

export function HumanHoldDialog({ open, formId, submitting, onCancel, onComplete }: HumanHoldDialogProps) {
  const [progress, setProgress] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const holding = useRef(false);
  const completed = useRef(false);
  const startedAt = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const onCancelRef = useRef(onCancel);
  const onCompleteRef = useRef(onComplete);
  onCancelRef.current = onCancel;
  onCompleteRef.current = onComplete;

  const stopFrame = () => {
    if (frame.current != null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
  };

  const resetHold = () => {
    if (completed.current || submitting) return;
    holding.current = false;
    startedAt.current = null;
    stopFrame();
    setProgress(0);
  };

  const beginHold = () => {
    if (completed.current || submitting || holding.current) return;
    holding.current = true;
    startedAt.current = performance.now();
    const step = (now: number) => {
      if (!holding.current || startedAt.current == null || completed.current) return;
      const elapsed = now - startedAt.current;
      if (elapsed >= HUMAN_HOLD_MS) {
        completed.current = true;
        holding.current = false;
        stopFrame();
        setProgress(1);
        onCompleteRef.current(Math.round(elapsed));
        return;
      }
      setProgress(elapsed / HUMAN_HOLD_MS);
      frame.current = requestAnimationFrame(step);
    };
    stopFrame();
    frame.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    if (!open) {
      holding.current = false;
      completed.current = false;
      startedAt.current = null;
      stopFrame();
      setProgress(0);
      return;
    }

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    buttonRef.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || completed.current) return;
      event.preventDefault();
      onCancelRef.current();
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      holding.current = false;
      stopFrame();
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open) return null;

  const titleId = `${formId}-human-title`;
  const helpId = `${formId}-human-help`;
  const percent = Math.round(progress * 100);
  const status = submitting ? "Submitting your request." : progress >= 1 ? "Verified." : progress > 0 ? "Keep holding." : "Press and hold for 2 seconds.";

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore browsers that refuse capture; pointerup on the button still ends the hold.
    }
    beginHold();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (event.repeat) return;
    beginHold();
  };

  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    resetHold();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-navy/50 p-4 sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting && !completed.current) onCancelRef.current();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={helpId}
        className="relative w-full max-w-md rounded-2xl border border-border bg-white p-6 shadow-lg"
      >
        <button
          type="button"
          onClick={() => onCancelRef.current()}
          disabled={submitting}
          className="absolute right-3 top-3 inline-flex h-11 w-11 items-center justify-center rounded-lg text-charcoal hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-accent-blue disabled:opacity-40"
          aria-label="Close verification"
        >
          <span aria-hidden="true" className="text-xl leading-none">
            ×
          </span>
        </button>
        <h3 id={titleId} className="pr-10 text-lg font-bold text-navy">
          Verify you&apos;re human
        </h3>
        <p id={helpId} className="mt-2 text-sm leading-relaxed text-charcoal">
          Press and hold the button for 2 seconds. You can use a mouse, a finger, or hold Space or Enter.
          Letting go early starts over.
        </p>
        <button
          ref={buttonRef}
          type="button"
          disabled={submitting}
          onPointerDown={onPointerDown}
          onPointerUp={resetHold}
          onPointerCancel={resetHold}
          onKeyDown={onKeyDown}
          onKeyUp={onKeyUp}
          onContextMenu={(event) => event.preventDefault()}
          className="mt-5 w-full touch-none select-none rounded-lg bg-accent-blue px-6 py-3.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-accent-blue focus:ring-offset-2 disabled:opacity-60"
        >
          Press &amp; hold to verify you&apos;re human
        </button>
        <div
          className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Hold progress"
        >
          <div className="h-full rounded-full bg-accent-blue" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-xs text-charcoal" aria-live="polite">
          {status}
        </p>
        <button
          type="button"
          onClick={() => onCancelRef.current()}
          disabled={submitting}
          className="mt-4 text-sm font-medium text-charcoal underline hover:text-navy focus:outline-none focus:ring-2 focus:ring-accent-blue disabled:opacity-40"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
