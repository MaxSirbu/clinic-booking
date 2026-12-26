import { isLanguage } from "./language.ts";
import type { Language } from "./schemas.ts";

type PaymentMode = "off" | "demo" | "stripe";

export type Config = {
  production: boolean;
  /** A public demo: its accounts are known to everyone. */
  demo: boolean;
  host: string;
  port: number;
  databaseUrl: string;
  /** How many proxies stand between the visitor and this server. */
  trustedProxies: number;
  /** Public address of the site. Used in email links and to check where requests come from. */
  appUrl: string;
  clinicName: string;
  /** What a visitor sees first. Everyone can switch to the other language. */
  language: Language;
  /** Working hours are stored as local time, so the clinic's time zone matters. */
  timeZone: string;
  currency: string;
  /** For example smtp://user:password@mail.example.com:587 */
  smtpUrl: string | null;
  emailFrom: string;
  payments: PaymentMode;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
};

type Env = Record<string, string | undefined>;

function readPayments(
  env: Env,
): Pick<Config, "payments" | "stripeSecretKey" | "stripeWebhookSecret"> {
  const stripeSecretKey = env.STRIPE_SECRET_KEY ?? "";
  const stripeWebhookSecret = env.STRIPE_WEBHOOK_SECRET ?? "";
  const payments = env.PAYMENTS || (env.NODE_ENV === "production" ? "off" : "demo");

  if (payments !== "off" && payments !== "demo" && payments !== "stripe") {
    throw new Error("PAYMENTS must be off, demo or stripe.");
  }
  if (payments === "stripe") {
    // This project was only ever tried with Stripe's test mode.
    if (!stripeSecretKey.startsWith("sk_test_")) {
      throw new Error("STRIPE_SECRET_KEY must be a test key (sk_test_...).");
    }
    if (!stripeWebhookSecret) throw new Error("STRIPE_WEBHOOK_SECRET is missing.");
  }
  return { payments, stripeSecretKey, stripeWebhookSecret };
}

export function loadConfig(env: Env = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT is not valid.");

  const language = env.CLINIC_LANGUAGE || "en";
  if (!isLanguage(language)) throw new Error("CLINIC_LANGUAGE must be en or ro.");

  return {
    production: env.NODE_ENV === "production",
    demo: env.ALLOW_DEMO_DATA === "yes",
    host: env.HOST ?? "127.0.0.1",
    port,
    databaseUrl: env.DATABASE_URL ?? "postgres://clinic:clinic@127.0.0.1:54329/clinic",
    trustedProxies: Number(env.TRUSTED_PROXIES ?? 0),
    // Render tells its services their own address.
    appUrl: new URL(env.APP_URL ?? env.RENDER_EXTERNAL_URL ?? `http://localhost:${port}`).origin,
    clinicName: env.CLINIC_NAME ?? "Demo Clinic",
    language,
    timeZone: env.CLINIC_TIME_ZONE ?? "Europe/Chisinau",
    currency: env.CURRENCY ?? "MDL",
    smtpUrl: env.SMTP_URL || null,
    emailFrom: env.EMAIL_FROM ?? "Demo Clinic <appointments@clinic.example>",
    ...readPayments(env),
  };
}
