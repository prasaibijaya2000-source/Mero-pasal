export type SubscriptionStatus = "trialing" | "active" | "expired" | "suspended";

export interface SubscriptionSnapshot {
  planName: string;
  status: string;
  trialStartsAt: string | Date;
  trialEndsAt: string | Date;
  currentPeriodEndsAt: string | Date | null;
  lastPaymentProvider?: string | null;
}

export interface EvaluatedSubscription {
  effectiveStatus: SubscriptionStatus;
  isAllowed: boolean;
  daysRemaining: number;
  expiresAt: string;
  planName: string;
  accessReason: string;
}

export const TRIAL_DAYS = 30;
export const MONTHLY_PLAN_NPR = 1499;
export const YEARLY_PLAN_NPR = 14990;

export function addDays(base: Date, days: number): Date {
  const next = new Date(base.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

export function evaluateSubscription(
  sub: SubscriptionSnapshot | null | undefined,
  now: Date = new Date()
): EvaluatedSubscription {
  if (!sub) {
    return {
      effectiveStatus: "expired",
      isAllowed: false,
      daysRemaining: 0,
      expiresAt: now.toISOString(),
      planName: "No Subscription",
      accessReason: "Shop subscription record not found.",
    };
  }

  if (sub.status === "suspended") {
    const expiry = sub.currentPeriodEndsAt
      ? new Date(sub.currentPeriodEndsAt)
      : new Date(sub.trialEndsAt);
    return {
      effectiveStatus: "suspended",
      isAllowed: false,
      daysRemaining: 0,
      expiresAt: expiry.toISOString(),
      planName: sub.planName,
      accessReason: "Shop license has been suspended by platform administrator.",
    };
  }

  const trialEnd = new Date(sub.trialEndsAt);
  const paidEnd = sub.currentPeriodEndsAt ? new Date(sub.currentPeriodEndsAt) : null;

  if (sub.status === "active" && paidEnd && paidEnd.getTime() > now.getTime()) {
    const msLeft = paidEnd.getTime() - now.getTime();
    const daysRemaining = Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
    return {
      effectiveStatus: "active",
      isAllowed: true,
      daysRemaining,
      expiresAt: paidEnd.toISOString(),
      planName: sub.planName,
      accessReason: `Active subscription (${daysRemaining} days remaining).`,
    };
  }

  if (trialEnd.getTime() > now.getTime()) {
    const msLeft = trialEnd.getTime() - now.getTime();
    const daysRemaining = Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
    return {
      effectiveStatus: "trialing",
      isAllowed: true,
      daysRemaining,
      expiresAt: trialEnd.toISOString(),
      planName: sub.planName || "30-Day Free Trial",
      accessReason: `Free trial active (${daysRemaining} days remaining).`,
    };
  }

  const latestExpiry =
    paidEnd && paidEnd.getTime() > trialEnd.getTime() ? paidEnd : trialEnd;

  return {
    effectiveStatus: "expired",
    isAllowed: false,
    daysRemaining: 0,
    expiresAt: latestExpiry.toISOString(),
    planName: sub.planName,
    accessReason:
      "30-day free trial or subscription has expired. Enter an Activation Key or renew online to unlock POS billing.",
  };
}

export function normalizeActivationKey(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

export function isValidActivationKeyFormat(key: string): boolean {
  return /^SGM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizeActivationKey(key));
}
