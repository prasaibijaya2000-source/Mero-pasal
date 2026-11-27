import assert from "node:assert/strict";
import test from "node:test";
import {
  addDays,
  evaluateSubscription,
  isValidActivationKeyFormat,
  normalizeActivationKey,
  TRIAL_DAYS,
} from "./saasLogic.ts";

test("evaluateSubscription grants access during active 30-day free trial", () => {
  const now = new Date("2026-06-01T10:00:00.000Z");
  const trialEndsAt = addDays(now, TRIAL_DAYS);
  const res = evaluateSubscription(
    {
      planName: "30-Day Free Trial",
      status: "trialing",
      trialStartsAt: now,
      trialEndsAt,
      currentPeriodEndsAt: null,
    },
    now
  );

  assert.equal(res.effectiveStatus, "trialing");
  assert.equal(res.isAllowed, true);
  assert.equal(res.daysRemaining, 30);
});

test("evaluateSubscription blocks access when trial expires without active subscription", () => {
  const trialStart = new Date("2026-04-01T10:00:00.000Z");
  const trialEnd = addDays(trialStart, 30);
  const afterExpiry = addDays(trialStart, 31);

  const res = evaluateSubscription(
    {
      planName: "30-Day Free Trial",
      status: "trialing",
      trialStartsAt: trialStart,
      trialEndsAt: trialEnd,
      currentPeriodEndsAt: null,
    },
    afterExpiry
  );

  assert.equal(res.effectiveStatus, "expired");
  assert.equal(res.isAllowed, false);
  assert.equal(res.daysRemaining, 0);
});

test("evaluateSubscription grants access for paid active subscription after trial ends", () => {
  const now = new Date("2026-06-15T00:00:00.000Z");
  const oldTrialEnd = new Date("2026-05-01T00:00:00.000Z");
  const paidEnd = addDays(now, 25);

  const res = evaluateSubscription(
    {
      planName: "Monthly Pro",
      status: "active",
      trialStartsAt: new Date("2026-04-01T00:00:00.000Z"),
      trialEndsAt: oldTrialEnd,
      currentPeriodEndsAt: paidEnd,
    },
    now
  );

  assert.equal(res.effectiveStatus, "active");
  assert.equal(res.isAllowed, true);
  assert.equal(res.daysRemaining, 25);
});

test("evaluateSubscription denies suspended and missing subscriptions", () => {
  const now = new Date("2026-06-01T00:00:00.000Z");

  const suspended = evaluateSubscription(
    {
      planName: "Monthly Pro",
      status: "suspended",
      trialStartsAt: now,
      trialEndsAt: addDays(now, 30),
      currentPeriodEndsAt: addDays(now, 30),
    },
    now
  );
  assert.equal(suspended.effectiveStatus, "suspended");
  assert.equal(suspended.isAllowed, false);

  const missing = evaluateSubscription(null, now);
  assert.equal(missing.effectiveStatus, "expired");
  assert.equal(missing.isAllowed, false);
});

test("activation key normalization and validation enforces SGM-XXXX-XXXX-XXXX", () => {
  assert.equal(normalizeActivationKey(" sgm-ab12-cd34-ef56! "), "SGM-AB12-CD34-EF56");
  assert.equal(isValidActivationKeyFormat("sgm-ab12-cd34-ef56"), true);
  assert.equal(isValidActivationKeyFormat("BAD-KEY-123"), false);
  assert.equal(isValidActivationKeyFormat("SGM-1234-5678"), false);
});
