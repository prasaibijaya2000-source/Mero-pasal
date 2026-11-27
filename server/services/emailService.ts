import nodemailer from "nodemailer";

export interface EmailSendResult {
  delivered: boolean;
  mode: "smtp" | "not_configured";
  message: string;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

export async function sendVerificationEmail(params: {
  toEmail: string;
  ownerName: string;
  verifyUrl: string;
  token: string;
}): Promise<EmailSendResult> {
  if (!isSmtpConfigured()) {
    return {
      delivered: false,
      mode: "not_configured",
      message:
        "SMTP email credentials are not configured yet. Configure SMTP_* secrets or verify via Google Sign-In / Platform Admin approval.",
    };
  }

  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!.trim();
  const from = process.env.SMTP_FROM?.trim() || user;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from,
    to: params.toEmail,
    subject: "Verify your Mart POS SaaS account",
    text: [
      `Hello ${params.ownerName},`,
      "",
      "Welcome to Mart POS SaaS Platform. Please verify your email address using the link or token below:",
      params.verifyUrl,
      "",
      `Verification Token: ${params.token}`,
      "",
      "This link expires in 24 hours.",
    ].join("\n"),
  });

  return {
    delivered: true,
    mode: "smtp",
    message: `Verification email sent to ${params.toEmail}.`,
  };
}
