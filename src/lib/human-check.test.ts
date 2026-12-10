import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HUMAN_HOLD_MIN_MS, HUMAN_HOLD_MS, humanCheckFailure } from "./human-check";

describe("human check", () => {
  it("accepts a completed hold and an empty honeypot", () => {
    assert.equal(humanCheckFailure({ humanHoldMs: HUMAN_HOLD_MS, gs_hp: "" }), null);
    assert.equal(humanCheckFailure({ humanHoldMs: HUMAN_HOLD_MIN_MS }), null);
    assert.equal(humanCheckFailure({ humanHoldMs: 2500, gs_hp: "   " }), null);
  });

  it("rejects a missing, short, or non-numeric hold", () => {
    assert.equal(humanCheckFailure({}).reason, "hold");
    assert.equal(humanCheckFailure({ humanHoldMs: HUMAN_HOLD_MIN_MS - 1 }).reason, "hold");
    assert.equal(humanCheckFailure({ humanHoldMs: "2000" }).reason, "hold");
    assert.equal(humanCheckFailure({ humanHoldMs: Number.POSITIVE_INFINITY }).reason, "hold");
    assert.match(humanCheckFailure({ humanHoldMs: 100 })?.message ?? "", /Press and hold/);
  });

  it("rejects a filled honeypot even when the hold is long enough", () => {
    const failure = humanCheckFailure({ humanHoldMs: HUMAN_HOLD_MS, gs_hp: "https://spam.example" });
    assert.equal(failure?.reason, "honeypot");
    assert.match(failure?.message ?? "", /could not verify/i);
  });
});
