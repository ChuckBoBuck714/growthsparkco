"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

const FORM_ID = "request-review";
/** First visible field. The honeypot input is earlier in the DOM and must stay unfocused. */
const FIRST_FIELD_ID = "firstName";

function headerInset(): number {
  const header = document.querySelector("header");
  if (!(header instanceof HTMLElement)) return 16;
  return Math.ceil(header.getBoundingClientRect().height) + 12;
}

function fieldIsVisible(field: HTMLElement, inset: number): boolean {
  const rect = field.getBoundingClientRect();
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.top >= inset &&
    rect.bottom <= window.innerHeight - 8
  );
}

function withInstantScroll(run: () => void) {
  const root = document.documentElement;
  const previous = root.style.scrollBehavior;
  root.style.scrollBehavior = "auto";
  try {
    run();
  } finally {
    root.style.scrollBehavior = previous;
  }
}

function userMovedFocus(field: HTMLInputElement): boolean {
  const active = document.activeElement;
  return (
    active instanceof HTMLElement &&
    active !== field &&
    active !== document.body &&
    active !== document.documentElement
  );
}

function revealAndFocus(field: HTMLInputElement) {
  if (userMovedFocus(field)) return;

  const inset = headerInset();
  if (!fieldIsVisible(field, inset)) {
    const form = document.getElementById(FORM_ID);
    const anchor = form instanceof HTMLElement ? form : field;
    withInstantScroll(() => {
      anchor.scrollIntoView({ block: "start", inline: "nearest" });
      const after = field.getBoundingClientRect();
      if (after.top < inset || after.bottom > window.innerHeight - 8) {
        window.scrollTo({
          top: Math.max(0, window.scrollY + after.top - inset),
          behavior: "auto",
        });
      }
    });
  }

  if (document.activeElement !== field) {
    // Mobile browsers may ignore programmatic focus until the visitor taps.
    // The field is still scrolled into view.
    field.focus({ preventScroll: true });
  }
}

/**
 * `?gs_focus=1` lands on the lead form with the cursor in First Name.
 * Pages without the form continue to the homepage and keep the other query params.
 */
export function FocusLeadForm() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("gs_focus") !== "1") return;

    let cancelled = false;
    let redirected = false;

    const attempt = () => {
      if (cancelled) return;

      const field = document.getElementById(FIRST_FIELD_ID);
      if (field instanceof HTMLInputElement && !field.disabled) {
        revealAndFocus(field);
        return;
      }

      if (document.getElementById(FORM_ID) || redirected) return;
      if (window.location.pathname === "/") return;

      redirected = true;
      params.set("gs_focus", "1");
      router.replace(`/?${params.toString()}`);
    };

    const frame = requestAnimationFrame(attempt);
    const retry = window.setTimeout(attempt, 300);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(retry);
    };
  }, [pathname, router]);

  return null;
}
