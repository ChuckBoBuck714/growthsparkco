/** How long the visitor must hold before the form is allowed to submit. */
export const HUMAN_HOLD_MS = 2000;

/**
 * Accept a slightly shorter report than the button requires so a timer that
 * lands a few frames early still counts. Far below the real hold is rejected.
 */
export const HUMAN_HOLD_MIN_MS = 1800;

const HUMAN_HOLD_MAX_MS = 120_000;

const HOLD_MESSAGE = "Press and hold to verify you're human before submitting.";
const HONEYPOT_MESSAGE = "We could not verify this submission. Please try again.";

export type HumanCheckInput = {
  humanHoldMs?: unknown;
  /** Hidden field. Legitimate browsers leave it blank. */
  gs_hp?: unknown;
};

export type HumanCheckFailure = {
  message: string;
  reason: "honeypot" | "hold";
};

function honeypotFilled(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  return value != null && value !== "";
}

/** Reject a request that skipped the hold or filled the hidden field. */
export function humanCheckFailure(body: HumanCheckInput): HumanCheckFailure | null {
  if (honeypotFilled(body.gs_hp)) {
    return { message: HONEYPOT_MESSAGE, reason: "honeypot" };
  }

  const held = body.humanHoldMs;
  if (typeof held !== "number" || !Number.isFinite(held) || held < HUMAN_HOLD_MIN_MS || held > HUMAN_HOLD_MAX_MS) {
    return { message: HOLD_MESSAGE, reason: "hold" };
  }

  return null;
}
