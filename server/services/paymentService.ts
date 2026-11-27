import crypto from "node:crypto";

export type PaymentProvider = "esewa" | "khalti" | "stripe";

export interface GatewayConfigStatus {
  provider: PaymentProvider;
  configured: boolean;
  label: string;
}

export function getPaymentGatewayStatuses(): GatewayConfigStatus[] {
  return [
    {
      provider: "esewa",
      configured: Boolean(
        process.env.ESEWA_SECRET_KEY?.trim() && process.env.ESEWA_PRODUCT_CODE?.trim()
      ),
      label: "eSewa ePay",
    },
    {
      provider: "khalti",
      configured: Boolean(process.env.KHALTI_SECRET_KEY?.trim()),
      label: "Khalti Digital Wallet",
    },
    {
      provider: "stripe",
      configured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      label: "Stripe Cards",
    },
  ];
}

export function buildEsewaSignedPayload(params: {
  amountNpr: number;
  transactionUuid: string;
}): {
  configured: boolean;
  endpoint: string;
  fields?: Record<string, string>;
} {
  const secret = process.env.ESEWA_SECRET_KEY?.trim();
  const productCode = process.env.ESEWA_PRODUCT_CODE?.trim();
  if (!secret || !productCode) {
    return {
      configured: false,
      endpoint: "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
    };
  }

  const totalAmount = params.amountNpr.toFixed(2);
  const message = `total_amount=${totalAmount},transaction_uuid=${params.transactionUuid},product_code=${productCode}`;
  const signature = crypto
    .createHmac("sha256", secret)
    .update(message)
    .digest("base64");

  return {
    configured: true,
    endpoint: "https://epay.esewa.com.np/api/epay/main/v2/form",
    fields: {
      amount: totalAmount,
      tax_amount: "0",
      total_amount: totalAmount,
      transaction_uuid: params.transactionUuid,
      product_code: productCode,
      product_service_charge: "0",
      product_delivery_charge: "0",
      signed_field_names: "total_amount,transaction_uuid,product_code",
      signature,
    },
  };
}

export async function verifyGatewayPaymentServerSide(params: {
  provider: PaymentProvider;
  pidxOrSessionId: string;
  expectedAmountNpr: number;
}): Promise<{ verified: boolean; reason: string }> {
  if (params.provider === "khalti") {
    const key = process.env.KHALTI_SECRET_KEY?.trim();
    if (!key) {
      return {
        verified: false,
        reason:
          "Khalti secret key is not configured on the server. Add KHALTI_SECRET_KEY in Settings -> Secrets or redeem an Activation Key.",
      };
    }
    const resp = await fetch("https://a.khalti.com/api/v2/epayment/lookup/", {
      method: "POST",
      headers: {
        Authorization: `Key ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ pidx: params.pidxOrSessionId }),
    });
    if (!resp.ok) {
      return { verified: false, reason: "Khalti verification lookup failed." };
    }
    const data = (await resp.json()) as { status?: string; total_amount?: number };
    const verified =
      data.status === "Completed" &&
      Number(data.total_amount || 0) >= Math.round(params.expectedAmountNpr * 100);
    return {
      verified,
      reason: verified ? "Khalti payment verified." : "Khalti payment not completed.",
    };
  }

  if (params.provider === "stripe") {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    if (!key) {
      return {
        verified: false,
        reason:
          "Stripe secret key is not configured on the server. Add STRIPE_SECRET_KEY in Settings -> Secrets or redeem an Activation Key.",
      };
    }
    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(
        params.pidxOrSessionId
      )}`,
      {
        headers: {
          Authorization: `Bearer ${key}`,
        },
      }
    );
    if (!resp.ok) {
      return { verified: false, reason: "Stripe session verification failed." };
    }
    const data = (await resp.json()) as { payment_status?: string };
    const verified = data.payment_status === "paid";
    return {
      verified,
      reason: verified ? "Stripe payment verified." : "Stripe session not paid.",
    };
  }

  const esewaSecret = process.env.ESEWA_SECRET_KEY?.trim();
  const productCode = process.env.ESEWA_PRODUCT_CODE?.trim();
  if (!esewaSecret || !productCode) {
    return {
      verified: false,
      reason:
        "eSewa merchant credentials are not configured on the server. Add ESEWA_SECRET_KEY and ESEWA_PRODUCT_CODE in Settings -> Secrets or redeem an Activation Key.",
    };
  }

  const verifyUrl = `https://epay.esewa.com.np/api/epay/transaction/status/?product_code=${encodeURIComponent(
    productCode
  )}&total_amount=${encodeURIComponent(
    params.expectedAmountNpr.toFixed(2)
  )}&transaction_uuid=${encodeURIComponent(params.pidxOrSessionId)}`;
  const resp = await fetch(verifyUrl);
  if (!resp.ok) {
    return { verified: false, reason: "eSewa status lookup failed." };
  }
  const data = (await resp.json()) as { status?: string };
  const verified = data.status === "COMPLETE";
  return {
    verified,
    reason: verified ? "eSewa payment verified." : "eSewa transaction not complete.",
  };
}
