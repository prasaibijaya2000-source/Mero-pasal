import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { Router, type NextFunction, type Request, type Response } from "express";
import { db } from "../src/db/index.ts";
import {
  ensureDefaultShopExists,
  generateNextShopCode,
  getOrCreateFirebaseUser,
  seedShopStarterData,
} from "../src/db/queries.ts";
import {
  activationKeys,
  billingTransactions,
  shops,
  subscriptions,
  users,
} from "../src/db/schema.ts";
import { adminAuth } from "../src/lib/firebase-admin.ts";
import {
  addDays,
  evaluateSubscription,
  isValidActivationKeyFormat,
  MONTHLY_PLAN_NPR,
  normalizeActivationKey,
  TRIAL_DAYS,
  YEARLY_PLAN_NPR,
} from "../src/utils/saasLogic.ts";
import {
  generateActivationKeyCode,
  hashSecret,
  hashTokenSha256,
  sanitizeShopLogoUrl,
  signAuthToken,
  verifyAuthToken,
  verifySecret,
  type AuthRole,
} from "./security";
import { isSmtpConfigured, sendVerificationEmail } from "./services/emailService";
import {
  buildEsewaSignedPayload,
  getPaymentGatewayStatuses,
  verifyGatewayPaymentServerSide,
  type PaymentProvider,
} from "./services/paymentService";

export interface SaasAuthenticatedUser {
  userId: number;
  uid: string;
  email: string;
  name: string;
  role: AuthRole;
  emailVerified: boolean;
  shopId?: number;
}

export interface SaasRequest extends Request {
  saasUser?: SaasAuthenticatedUser;
}

export async function resolveSaasUserFromHeader(
  authHeader: string | undefined
): Promise<SaasAuthenticatedUser | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  // 1. Try server-signed session JWT first
  const jwtPayload = verifyAuthToken(token);
  if (jwtPayload && jwtPayload.userId) {
    const found = await db
      .select()
      .from(users)
      .where(eq(users.id, jwtPayload.userId))
      .limit(1);
    if (found[0]) {
      return {
        userId: found[0].id,
        uid: found[0].uid,
        email: found[0].email,
        name: found[0].name,
        role: found[0].role as AuthRole,
        emailVerified: found[0].emailVerified,
        shopId: jwtPayload.shopId,
      };
    }
  }

  // 2. Fallback to Firebase ID Token verification
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) return null;
    const dbUser = await getOrCreateFirebaseUser({
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name || decoded.email.split("@")[0] || "Owner",
    });
    return {
      userId: dbUser.id,
      uid: dbUser.uid,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role as AuthRole,
      emailVerified: dbUser.emailVerified,
    };
  } catch {
    return null;
  }
}

export function requireSaasAuth(
  req: SaasRequest,
  res: Response,
  next: NextFunction
): void {
  resolveSaasUserFromHeader(req.headers.authorization)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: "Authentication required." });
        return;
      }
      req.saasUser = user;
      next();
    })
    .catch(next);
}

export function requirePlatformAdmin(
  req: SaasRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.saasUser || req.saasUser.role !== "platform_admin") {
    res.status(403).json({ error: "Platform administrator access required." });
    return;
  }
  next();
}

export async function getShopSubscriptionCheck(shopId: number) {
  const subRows = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.shopId, shopId))
    .limit(1);
  return evaluateSubscription(subRows[0] ?? null);
}

async function getPrimaryShopWithSubForUser(userId: number) {
  const shopRows = await db
    .select()
    .from(shops)
    .where(eq(shops.ownerId, userId))
    .orderBy(shops.id)
    .limit(1);

  const shop = shopRows[0] ?? null;
  if (!shop) {
    return { shop: null, subscription: null };
  }

  const subRows = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.shopId, shop.id))
    .limit(1);

  const sub = subRows[0] ?? null;
  return {
    shop,
    subscription: sub ? { ...sub, ...evaluateSubscription(sub) } : null,
  };
}

export function createSaasRouter(): Router {
  const router = Router();

  // Public gateway & email configuration status
  router.get("/config", (_req, res) => {
    res.json({
      smtpConfigured: isSmtpConfigured(),
      gateways: getPaymentGatewayStatuses(),
      plans: [
        {
          id: "monthly",
          label: "Monthly Pro",
          durationDays: 30,
          amountNpr: MONTHLY_PLAN_NPR,
        },
        {
          id: "yearly",
          label: "Yearly Pro (2 Months Free)",
          durationDays: 365,
          amountNpr: YEARLY_PLAN_NPR,
        },
      ],
    });
  });

  // 1. Owner Registration (Name, Email, Password, Phone) + Verification Token
  router.post("/register", async (req, res, next) => {
    try {
      const name = String(req.body?.name || "").trim();
      const email = String(req.body?.email || "").trim().toLowerCase();
      const password = String(req.body?.password || "");
      const phone = String(req.body?.phone || "").trim();

      if (!name || name.length < 2) {
        res.status(400).json({ error: "Owner full name is required." });
        return;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: "A valid email address is required." });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: "Password must be at least 6 characters." });
        return;
      }
      if (!phone || phone.length < 7) {
        res.status(400).json({ error: "Valid phone number is required." });
        return;
      }

      const existing = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing[0]) {
        res.status(409).json({ error: "An account with this email already exists." });
        return;
      }

      const rawToken = crypto.randomBytes(20).toString("hex");
      const tokenHash = hashTokenSha256(rawToken);
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const created = await db
        .insert(users)
        .values({
          uid: `local:${crypto.randomUUID()}`,
          name,
          email,
          phone,
          passwordHash: hashSecret(password),
          role: "owner",
          emailVerified: false,
          verificationTokenHash: tokenHash,
          verificationExpiresAt: expiresAt,
        })
        .returning();

      const origin = `${req.protocol}://${req.get("host") || "localhost:3000"}`;
      const verifyUrl = `${origin}/saas?verify=${encodeURIComponent(rawToken)}`;
      const emailResult = await sendVerificationEmail({
        toEmail: email,
        ownerName: name,
        verifyUrl,
        token: rawToken,
      });

      res.status(201).json({
        ok: true,
        requiresVerification: true,
        delivery: emailResult.mode,
        message: emailResult.delivered
          ? `Account created! Verification email sent to ${email}.`
          : "Account created! Please verify via SMTP email (if configured) or request Platform Admin verification.",
        user: {
          id: created[0].id,
          name: created[0].name,
          email: created[0].email,
          phone: created[0].phone,
          emailVerified: created[0].emailVerified,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Email Verification Endpoint
  router.post("/verify-email", async (req, res, next) => {
    try {
      const rawToken = String(req.body?.token || "").trim();
      if (!rawToken) {
        res.status(400).json({ error: "Verification token is required." });
        return;
      }

      const tokenHash = hashTokenSha256(rawToken);
      const matched = await db
        .select()
        .from(users)
        .where(eq(users.verificationTokenHash, tokenHash))
        .limit(1);

      const user = matched[0];
      if (!user) {
        res.status(400).json({ error: "Invalid verification token." });
        return;
      }

      if (
        user.verificationExpiresAt &&
        user.verificationExpiresAt.getTime() < Date.now()
      ) {
        res.status(400).json({ error: "Verification token has expired." });
        return;
      }

      const updated = await db
        .update(users)
        .set({
          emailVerified: true,
          verificationTokenHash: null,
          verificationExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();

      const { shop, subscription } = await getPrimaryShopWithSubForUser(updated[0].id);

      const jwtToken = signAuthToken({
        sub: updated[0].uid,
        role: updated[0].role as AuthRole,
        name: updated[0].name,
        userId: updated[0].id,
        shopId: shop?.id,
        shopCode: shop?.shopCode,
        email: updated[0].email,
      });

      res.json({
        ok: true,
        message: "Email verified successfully. You can now set up your mart profile.",
        token: jwtToken,
        user: {
          id: updated[0].id,
          name: updated[0].name,
          email: updated[0].email,
          phone: updated[0].phone,
          role: updated[0].role,
          emailVerified: updated[0].emailVerified,
        },
        shop,
        subscription,
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Owner Email + Password Login
  router.post("/login", async (req, res, next) => {
    try {
      const email = String(req.body?.email || "").trim().toLowerCase();
      const password = String(req.body?.password || "");

      if (!email || !password) {
        res.status(400).json({ error: "Email and password are required." });
        return;
      }

      const found = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const user = found[0];
      if (!user || !user.passwordHash || !verifySecret(password, user.passwordHash)) {
        res.status(401).json({ error: "Invalid email or password." });
        return;
      }

      if (!user.emailVerified) {
        res.status(403).json({
          error: "Please verify your email address before signing in.",
          requiresVerification: true,
        });
        return;
      }

      const { shop, subscription } = await getPrimaryShopWithSubForUser(user.id);

      const token = signAuthToken({
        sub: user.uid,
        role: user.role as AuthRole,
        name: user.name,
        userId: user.id,
        shopId: shop?.id,
        shopCode: shop?.shopCode,
        email: user.email,
      });

      res.json({
        token,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          emailVerified: user.emailVerified,
        },
        shop,
        subscription,
      });
    } catch (err) {
      next(err);
    }
  });

  // 4. Firebase Google Sign-In Session Exchange
  router.post("/firebase-session", async (req, res, next) => {
    try {
      const header = req.headers.authorization;
      const bodyToken = String(req.body?.idToken || "").trim();
      const idToken = header?.startsWith("Bearer ")
        ? header.slice(7).trim()
        : bodyToken;

      if (!idToken) {
        res.status(401).json({ error: "Firebase ID token is required." });
        return;
      }

      const decoded = await adminAuth.verifyIdToken(idToken);
      if (!decoded.email) {
        res.status(400).json({ error: "Google account email is required." });
        return;
      }

      const user = await getOrCreateFirebaseUser({
        uid: decoded.uid,
        email: decoded.email,
        name: decoded.name || decoded.email.split("@")[0] || "Owner",
      });

      const { shop, subscription } = await getPrimaryShopWithSubForUser(user.id);

      res.json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          emailVerified: user.emailVerified,
        },
        shop,
        subscription,
      });
    } catch (err) {
      res.status(401).json({ error: "Invalid or expired Firebase sign-in token." });
      void next;
    }
  });

  // 5. Current Authenticated Owner Profile + Shop + Trial Status
  router.get("/me", requireSaasAuth, async (req: SaasRequest, res, next) => {
    try {
      const authUser = req.saasUser!;
      const userRows = await db
        .select()
        .from(users)
        .where(eq(users.id, authUser.userId))
        .limit(1);
      const user = userRows[0];
      if (!user) {
        res.status(404).json({ error: "Account not found." });
        return;
      }
      const { shop, subscription } = await getPrimaryShopWithSubForUser(user.id);
      res.json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          emailVerified: user.emailVerified,
        },
        shop,
        subscription,
      });
    } catch (err) {
      next(err);
    }
  });

  // 6. Shop Profile Setup + Auto 30-Day Free Trial Creation
  router.post("/shop/setup", requireSaasAuth, async (req: SaasRequest, res, next) => {
    try {
      const authUser = req.saasUser!;
      if (!authUser.emailVerified) {
        res.status(403).json({ error: "Verify your email before setting up a shop." });
        return;
      }

      const existingShop = await db
        .select()
        .from(shops)
        .where(eq(shops.ownerId, authUser.userId))
        .limit(1);
      if (existingShop[0]) {
        res.status(409).json({
          error: "Shop profile already exists. Use profile update to edit details.",
        });
        return;
      }

      const name = String(req.body?.name || "").trim();
      const address = String(req.body?.address || "").trim();
      const phone = String(req.body?.phone || "").trim();
      const crNumber = String(req.body?.crNumber || "").trim();
      const billFooter =
        String(req.body?.billFooter || "").trim() ||
        "Thank you for shopping! Goods once sold will not be taken back.";

      if (!name || !address || !phone || !crNumber) {
        res.status(400).json({
          error: "Shop name, address, phone number, and PAN/VAT/CR number are required.",
        });
        return;
      }

      let logoUrl = "";
      try {
        logoUrl = sanitizeShopLogoUrl(String(req.body?.logoUrl || ""));
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Invalid logo image.",
        });
        return;
      }

      const shopCode = await generateNextShopCode();
      const now = new Date();
      const trialEndsAt = addDays(now, TRIAL_DAYS);

      const created = await db.transaction(async (tx) => {
        const insertedShops = await tx
          .insert(shops)
          .values({
            ownerId: authUser.userId,
            shopCode,
            name,
            address,
            phone,
            crNumber,
            logoUrl,
            billFooter,
            isActive: true,
          })
          .returning();

        const shop = insertedShops[0];

        const insertedSubs = await tx
          .insert(subscriptions)
          .values({
            shopId: shop.id,
            planName: "30-Day Free Trial",
            status: "trialing",
            trialStartsAt: now,
            trialEndsAt,
          })
          .returning();

        await seedShopStarterData(tx, shop.id, false);
        return { shop, subscription: insertedSubs[0] };
      });

      const refreshedToken = signAuthToken({
        sub: authUser.uid,
        role: authUser.role,
        name: authUser.name,
        userId: authUser.userId,
        shopId: created.shop.id,
        shopCode: created.shop.shopCode,
        email: authUser.email,
      });

      res.status(201).json({
        token: refreshedToken,
        shop: created.shop,
        subscription: {
          ...created.subscription,
          ...evaluateSubscription(created.subscription),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // 7. Update Branded Bill & Shop Profile
  router.put("/shop/profile", requireSaasAuth, async (req: SaasRequest, res, next) => {
    try {
      const authUser = req.saasUser!;
      const existing = await db
        .select()
        .from(shops)
        .where(eq(shops.ownerId, authUser.userId))
        .limit(1);

      if (!existing[0]) {
        res.status(404).json({ error: "Shop profile not found. Complete setup first." });
        return;
      }

      const name = String(req.body?.name ?? existing[0].name).trim();
      const address = String(req.body?.address ?? existing[0].address).trim();
      const phone = String(req.body?.phone ?? existing[0].phone).trim();
      const crNumber = String(req.body?.crNumber ?? existing[0].crNumber).trim();
      const billFooter = String(req.body?.billFooter ?? existing[0].billFooter).trim();

      let logoUrl = existing[0].logoUrl;
      if (req.body?.logoUrl !== undefined) {
        try {
          logoUrl = sanitizeShopLogoUrl(String(req.body.logoUrl || ""));
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : "Invalid logo image.",
          });
          return;
        }
      }

      if (!name || !address || !phone || !crNumber) {
        res.status(400).json({
          error: "Shop name, address, phone, and PAN/VAT/CR number are required.",
        });
        return;
      }

      const updated = await db
        .update(shops)
        .set({
          name,
          address,
          phone,
          crNumber,
          logoUrl,
          billFooter,
          updatedAt: new Date(),
        })
        .where(eq(shops.id, existing[0].id))
        .returning();

      res.json({ shop: updated[0] });
    } catch (err) {
      next(err);
    }
  });

  // 8. Dynamic Branded Bill Configuration Endpoint (used by POS Thermal Receipt)
  router.get("/shop/bill-config", async (req, res, next) => {
    try {
      const requestedCode = String(req.query.shopCode || "").trim().toUpperCase();
      let shop = null;

      if (requestedCode) {
        const rows = await db
          .select()
          .from(shops)
          .where(eq(shops.shopCode, requestedCode))
          .limit(1);
        shop = rows[0] ?? null;
      } else {
        const authUser = await resolveSaasUserFromHeader(req.headers.authorization);
        if (authUser) {
          const rows = await db
            .select()
            .from(shops)
            .where(eq(shops.ownerId, authUser.userId))
            .limit(1);
          shop = rows[0] ?? null;
        }
      }

      if (!shop && !requestedCode) {
        const defaultShopId = await ensureDefaultShopExists();
        const rows = await db
          .select()
          .from(shops)
          .where(eq(shops.id, defaultShopId))
          .limit(1);
        shop = rows[0] ?? null;
      }

      if (!shop) {
        res.status(404).json({ error: `Shop "${requestedCode}" not found.` });
        return;
      }

      const subCheck = await getShopSubscriptionCheck(shop.id);

      res.json({
        billConfig: {
          shopId: shop.id,
          shopCode: shop.shopCode,
          name: shop.name,
          address: shop.address,
          phone: shop.phone,
          crNumber: shop.crNumber,
          logoUrl: shop.logoUrl,
          billFooter: shop.billFooter,
        },
        subscription: subCheck,
      });
    } catch (err) {
      next(err);
    }
  });

  // 9. Redeem Activation Key
  router.post("/keys/redeem", requireSaasAuth, async (req: SaasRequest, res, next) => {
    try {
      const authUser = req.saasUser!;
      const normalizedKey = normalizeActivationKey(String(req.body?.keyCode || ""));

      if (!isValidActivationKeyFormat(normalizedKey)) {
        res.status(400).json({
          error: "Activation key must match format SGM-XXXX-XXXX-XXXX.",
        });
        return;
      }

      const shopRows = await db
        .select()
        .from(shops)
        .where(eq(shops.ownerId, authUser.userId))
        .limit(1);
      const shop = shopRows[0];
      if (!shop) {
        res.status(404).json({ error: "Create your shop profile before redeeming a key." });
        return;
      }

      const result = await db.transaction(async (tx) => {
        const keyRows = await tx
          .select()
          .from(activationKeys)
          .where(eq(activationKeys.keyCode, normalizedKey))
          .limit(1);
        const key = keyRows[0];

        if (!key || key.status !== "unused") {
          throw Object.assign(
            new Error("Activation key is invalid or already redeemed."),
            { status: 400 }
          );
        }
        if (key.shopId !== null && key.shopId !== shop.id) {
          throw Object.assign(
            new Error("This activation key is locked to another shop ID."),
            { status: 403 }
          );
        }

        const now = new Date();
        await tx
          .update(activationKeys)
          .set({
            status: "redeemed",
            shopId: shop.id,
            redeemedAt: now,
          })
          .where(eq(activationKeys.id, key.id));

        const subRows = await tx
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.shopId, shop.id))
          .limit(1);
        const currentSub = subRows[0];

        const baseDate =
          currentSub?.currentPeriodEndsAt &&
          currentSub.currentPeriodEndsAt.getTime() > now.getTime()
            ? currentSub.currentPeriodEndsAt
            : currentSub?.trialEndsAt && currentSub.trialEndsAt.getTime() > now.getTime()
            ? currentSub.trialEndsAt
            : now;

        const nextPeriodEnd = addDays(baseDate, key.durationDays);

        const updatedSub = await tx
          .update(subscriptions)
          .set({
            planName: key.planLabel,
            status: "active",
            currentPeriodEndsAt: nextPeriodEnd,
            lastPaymentProvider: "activation_key",
            updatedAt: now,
          })
          .where(eq(subscriptions.shopId, shop.id))
          .returning();

        await tx.insert(billingTransactions).values({
          shopId: shop.id,
          provider: "activation_key",
          referenceId: `KEY-${key.keyCode}`,
          amountNpr: 0,
          currency: "NPR",
          durationDays: key.durationDays,
          status: "completed",
          paidAt: now,
        });

        return updatedSub[0];
      });

      res.json({
        ok: true,
        message: "Activation key applied! Subscription is active.",
        subscription: { ...result, ...evaluateSubscription(result) },
      });
    } catch (err: unknown) {
      const statusErr = err as { status?: number; message?: string };
      if (statusErr?.status) {
        res.status(statusErr.status).json({ error: statusErr.message });
        return;
      }
      next(err);
    }
  });

  // 10. Online Payment Checkout & Server-Side Verification Hooks (eSewa / Khalti / Stripe)
  router.post(
    "/payments/checkout",
    requireSaasAuth,
    async (req: SaasRequest, res, next) => {
      try {
        const authUser = req.saasUser!;
        const rawProvider = String(req.body?.provider || "esewa").toLowerCase();
        const provider: PaymentProvider =
          rawProvider === "khalti" || rawProvider === "stripe"
            ? rawProvider
            : "esewa";
        const plan = req.body?.plan === "yearly" ? "yearly" : "monthly";
        const amountNpr = plan === "yearly" ? YEARLY_PLAN_NPR : MONTHLY_PLAN_NPR;
        const durationDays = plan === "yearly" ? 365 : 30;

        const shopRows = await db
          .select()
          .from(shops)
          .where(eq(shops.ownerId, authUser.userId))
          .limit(1);
        const shop = shopRows[0];
        if (!shop) {
          res.status(404).json({ error: "Create your shop profile before checkout." });
          return;
        }

        const referenceId = `${provider.toUpperCase()}-${shop.shopCode}-${Date.now()}`;

        await db.insert(billingTransactions).values({
          shopId: shop.id,
          provider,
          referenceId,
          amountNpr,
          currency: "NPR",
          durationDays,
          status: "pending",
        });

        const gatewayStatuses = getPaymentGatewayStatuses();
        const gwStatus = gatewayStatuses.find((g) => g.provider === provider);
        const esewaPayload =
          provider === "esewa"
            ? buildEsewaSignedPayload({ amountNpr, transactionUuid: referenceId })
            : undefined;

        res.status(201).json({
          referenceId,
          provider,
          amountNpr,
          durationDays,
          gatewayConfigured: Boolean(gwStatus?.configured),
          esewaPayload,
          message: gwStatus?.configured
            ? `Checkout session ${referenceId} ready for ${provider.toUpperCase()}.`
            : `Checkout reference ${referenceId} logged. Add ${provider.toUpperCase()} merchant keys in Settings -> Secrets for live auto-verification, or ask Platform Admin to approve.`,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/payments/verify",
    requireSaasAuth,
    async (req: SaasRequest, res, next) => {
      try {
        const authUser = req.saasUser!;
        const referenceId = String(req.body?.referenceId || "").trim();
        const gatewayToken = String(req.body?.gatewayToken || referenceId).trim();

        if (!referenceId) {
          res.status(400).json({ error: "Transaction referenceId is required." });
          return;
        }

        const shopRows = await db
          .select()
          .from(shops)
          .where(eq(shops.ownerId, authUser.userId))
          .limit(1);
        const shop = shopRows[0];
        if (!shop) {
          res.status(404).json({ error: "Shop not found." });
          return;
        }

        const txRows = await db
          .select()
          .from(billingTransactions)
          .where(
            and(
              eq(billingTransactions.referenceId, referenceId),
              eq(billingTransactions.shopId, shop.id)
            )
          )
          .limit(1);
        const billingTx = txRows[0];
        if (!billingTx) {
          res.status(404).json({ error: "Billing transaction not found." });
          return;
        }

        if (billingTx.status === "completed") {
          const sub = await getShopSubscriptionCheck(shop.id);
          res.json({ ok: true, subscription: sub });
          return;
        }

        const verification = await verifyGatewayPaymentServerSide({
          provider: billingTx.provider as PaymentProvider,
          pidxOrSessionId: gatewayToken,
          expectedAmountNpr: billingTx.amountNpr,
        });

        if (!verification.verified) {
          res.status(402).json({ error: verification.reason });
          return;
        }

        const updatedSub = await db.transaction(async (tx) => {
          const now = new Date();
          await tx
            .update(billingTransactions)
            .set({ status: "completed", paidAt: now })
            .where(eq(billingTransactions.id, billingTx.id));

          const subRows = await tx
            .select()
            .from(subscriptions)
            .where(eq(subscriptions.shopId, shop.id))
            .limit(1);
          const currentSub = subRows[0];
          const baseDate =
            currentSub?.currentPeriodEndsAt &&
            currentSub.currentPeriodEndsAt.getTime() > now.getTime()
              ? currentSub.currentPeriodEndsAt
              : now;
          const nextEnd = addDays(baseDate, billingTx.durationDays);

          const updated = await tx
            .update(subscriptions)
            .set({
              planName:
                billingTx.durationDays >= 365 ? "Yearly Pro" : "Monthly Pro",
              status: "active",
              currentPeriodEndsAt: nextEnd,
              lastPaymentProvider: billingTx.provider,
              updatedAt: now,
            })
            .where(eq(subscriptions.shopId, shop.id))
            .returning();

          return updated[0];
        });

        res.json({
          ok: true,
          message: "Payment verified and subscription activated.",
          subscription: { ...updatedSub, ...evaluateSubscription(updatedSub) },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // 11. Central SaaS Admin Dashboard APIs (Platform Owner Only)
  router.get(
    "/admin/overview",
    requireSaasAuth,
    requirePlatformAdmin,
    async (_req, res, next) => {
      try {
        await ensureDefaultShopExists();

        const [allShops, allUsers, allSubs, allKeys, allTx] = await Promise.all([
          db.select().from(shops).orderBy(desc(shops.createdAt)),
          db.select().from(users).orderBy(desc(users.createdAt)),
          db.select().from(subscriptions),
          db.select().from(activationKeys).orderBy(desc(activationKeys.createdAt)),
          db
            .select()
            .from(billingTransactions)
            .orderBy(desc(billingTransactions.paidAt)),
        ]);

        const userById = new Map(allUsers.map((u) => [u.id, u]));
        const subByShopId = new Map(allSubs.map((s) => [s.shopId, s]));

        let trialingCount = 0;
        let activeCount = 0;
        let expiredCount = 0;
        let suspendedCount = 0;

        const shopSummaries = allShops.map((shop) => {
          const owner = userById.get(shop.ownerId);
          const sub = subByShopId.get(shop.id);
          const evaluated = evaluateSubscription(sub);

          if (evaluated.effectiveStatus === "trialing") trialingCount += 1;
          else if (evaluated.effectiveStatus === "active") activeCount += 1;
          else if (evaluated.effectiveStatus === "suspended") suspendedCount += 1;
          else expiredCount += 1;

          return {
            id: shop.id,
            shopCode: shop.shopCode,
            name: shop.name,
            address: shop.address,
            phone: shop.phone,
            crNumber: shop.crNumber,
            logoUrl: shop.logoUrl,
            createdAt: shop.createdAt.toISOString(),
            ownerName: owner?.name || "Unknown",
            ownerEmail: owner?.email || "",
            ownerPhone: owner?.phone || "",
            subscription: {
              ...evaluated,
              trialEndsAt: sub?.trialEndsAt?.toISOString() || null,
              currentPeriodEndsAt: sub?.currentPeriodEndsAt?.toISOString() || null,
              lastPaymentProvider: sub?.lastPaymentProvider || null,
            },
          };
        });

        const totalRevenueNpr = allTx
          .filter((t) => t.status === "completed")
          .reduce((sum, t) => sum + Number(t.amountNpr || 0), 0);

        const pendingUsers = allUsers
          .filter((u) => !u.emailVerified)
          .map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            phone: u.phone,
            createdAt: u.createdAt.toISOString(),
          }));

        res.json({
          metrics: {
            totalShops: allShops.length,
            trialingCount,
            activeCount,
            expiredCount,
            suspendedCount,
            totalRevenueNpr,
            pendingVerificationsCount: pendingUsers.length,
          },
          shops: shopSummaries,
          activationKeys: allKeys.map((k) => ({
            ...k,
            createdAt: k.createdAt.toISOString(),
            redeemedAt: k.redeemedAt ? k.redeemedAt.toISOString() : null,
          })),
          transactions: allTx.map((t) => ({
            ...t,
            paidAt: t.paidAt.toISOString(),
          })),
          pendingUsers,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/admin/keys/generate",
    requireSaasAuth,
    requirePlatformAdmin,
    async (req: SaasRequest, res, next) => {
      try {
        const count = Math.min(10, Math.max(1, Math.floor(Number(req.body?.count ?? 1))));
        const durationDays = Math.min(
          730,
          Math.max(7, Math.floor(Number(req.body?.durationDays ?? 30)))
        );
        const planLabel =
          String(req.body?.planLabel || "").trim() ||
          (durationDays >= 365 ? "Yearly Pro" : "Monthly Pro");
        const shopId = req.body?.shopId ? Number(req.body.shopId) : null;

        if (shopId !== null) {
          const shopCheck = await db
            .select({ id: shops.id })
            .from(shops)
            .where(eq(shops.id, shopId))
            .limit(1);
          if (!shopCheck[0]) {
            res.status(404).json({ error: "Target shop ID not found." });
            return;
          }
        }

        const values = Array.from({ length: count }, () => ({
          keyCode: generateActivationKeyCode(),
          shopId,
          durationDays,
          planLabel,
          status: "unused",
          createdByEmail: req.saasUser?.email || "platform",
        }));

        const created = await db.insert(activationKeys).values(values).returning();
        res.status(201).json({
          keys: created.map((k) => ({
            ...k,
            createdAt: k.createdAt.toISOString(),
            redeemedAt: null,
          })),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/admin/shops/:id/subscription",
    requireSaasAuth,
    requirePlatformAdmin,
    async (req, res, next) => {
      try {
        const shopId = Number(req.params.id);
        if (!Number.isFinite(shopId)) {
          res.status(400).json({ error: "Invalid shop ID." });
          return;
        }

        const action = String(req.body?.action || "activate");
        const days = Math.min(730, Math.max(1, Math.floor(Number(req.body?.days ?? 30))));
        const amountNpr = Math.max(0, Number(req.body?.amountNpr ?? MONTHLY_PLAN_NPR));

        const subRows = await db
          .select()
          .from(subscriptions)
          .where(eq(subscriptions.shopId, shopId))
          .limit(1);
        const existing = subRows[0];
        if (!existing) {
          res.status(404).json({ error: "Shop subscription not found." });
          return;
        }

        const now = new Date();
        let updatedSub;

        if (action === "suspend") {
          const resRows = await db
            .update(subscriptions)
            .set({ status: "suspended", updatedAt: now })
            .where(eq(subscriptions.shopId, shopId))
            .returning();
          updatedSub = resRows[0];
        } else if (action === "extend_trial") {
          const base =
            existing.trialEndsAt.getTime() > now.getTime() ? existing.trialEndsAt : now;
          const resRows = await db
            .update(subscriptions)
            .set({
              status: "trialing",
              planName: "Extended Free Trial",
              trialEndsAt: addDays(base, days),
              updatedAt: now,
            })
            .where(eq(subscriptions.shopId, shopId))
            .returning();
          updatedSub = resRows[0];
        } else {
          const base =
            existing.currentPeriodEndsAt && existing.currentPeriodEndsAt.getTime() > now.getTime()
              ? existing.currentPeriodEndsAt
              : now;
          updatedSub = await db.transaction(async (tx) => {
            const rows = await tx
              .update(subscriptions)
              .set({
                status: "active",
                planName: days >= 365 ? "Yearly Pro" : "Monthly Pro",
                currentPeriodEndsAt: addDays(base, days),
                lastPaymentProvider: "manual",
                updatedAt: now,
              })
              .where(eq(subscriptions.shopId, shopId))
              .returning();

            if (amountNpr > 0) {
              await tx.insert(billingTransactions).values({
                shopId,
                provider: "manual",
                referenceId: `ADMIN-${shopId}-${Date.now()}`,
                amountNpr,
                currency: "NPR",
                durationDays: days,
                status: "completed",
                paidAt: now,
              });
            }
            return rows[0];
          });
        }

        res.json({
          subscription: { ...updatedSub, ...evaluateSubscription(updatedSub) },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/admin/users/:id/verify",
    requireSaasAuth,
    requirePlatformAdmin,
    async (req, res, next) => {
      try {
        const userId = Number(req.params.id);
        if (!Number.isFinite(userId)) {
          res.status(400).json({ error: "Invalid user ID." });
          return;
        }
        const updated = await db
          .update(users)
          .set({
            emailVerified: true,
            verificationTokenHash: null,
            verificationExpiresAt: null,
            updatedAt: new Date(),
          })
          .where(eq(users.id, userId))
          .returning();

        if (!updated[0]) {
          res.status(404).json({ error: "User not found." });
          return;
        }

        res.json({
          ok: true,
          user: {
            id: updated[0].id,
            email: updated[0].email,
            emailVerified: updated[0].emailVerified,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/shops/directory", async (_req, res, next) => {
    try {
      await ensureDefaultShopExists();
      const rows = await db
        .select({
          shopCode: shops.shopCode,
          name: shops.name,
          address: shops.address,
        })
        .from(shops)
        .where(eq(shops.isActive, true))
        .orderBy(shops.id);
      res.json({ shops: rows });
    } catch (err) {
      next(err);
    }
  });

  // Ensure sql import is used for type soundness if needed
  void sql;

  return router;
}
