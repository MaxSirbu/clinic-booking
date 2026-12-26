import { randomBytes } from "node:crypto";
import Stripe from "stripe";
import type { Config } from "../config.ts";
import { AppError } from "../errors.ts";
import type { Text } from "../language.ts";
import type { Language } from "../schemas.ts";

export type Checkout = {
  appointmentId: number;
  /** For the link back to the appointment. */
  key: string;
  amountCents: number;
  currency: string;
  email: string | null;
  language: Language;
  expiresAt: Date;
};

const DEPOSIT: Text = { en: "Appointment deposit", ro: "Avans programare" };

export type PaymentProvider = {
  /** The demo provider has its own page on this site, where no money is involved. */
  demo: boolean;
  /** Prepares a payment page and returns its address. */
  createCheckout(checkout: Checkout): Promise<{ sessionId: string; url: string }>;
  /** Checks that a notification is genuine. Returns the paid session, or null for other news. */
  readPaidSession(rawBody: Buffer, signature: string): string | null;
};

export function createPaymentProvider(config: Config): PaymentProvider | null {
  if (config.payments === "stripe") return stripeProvider(config);
  if (config.payments === "demo") return demoProvider(config);
  return null;
}

function demoProvider(config: Config): PaymentProvider {
  return {
    demo: true,
    async createCheckout() {
      const sessionId = `demo_${randomBytes(12).toString("hex")}`;
      return { sessionId, url: `${config.appUrl}/demo-payment/${sessionId}` };
    },
    readPaidSession() {
      return null;
    },
  };
}

function stripeProvider(config: Config): PaymentProvider {
  const stripe = new Stripe(config.stripeSecretKey);
  return {
    demo: false,
    async createCheckout(checkout) {
      const { appointmentId, key, amountCents, currency, email, language, expiresAt } = checkout;
      const back = `${config.appUrl}/appointment/${key}`;
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          customer_email: email ?? undefined,
          locale: language,
          client_reference_id: String(appointmentId),
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: currency.toLowerCase(),
                unit_amount: amountCents,
                // No service name: Stripe does not need to know why someone sees a doctor.
                product_data: { name: `${DEPOSIT[language]}, ${config.clinicName}` },
              },
            },
          ],
          expires_at: Math.floor(expiresAt.getTime() / 1000),
          success_url: back,
          cancel_url: back,
        },
        // Two quick clicks get the same payment page instead of two.
        { idempotencyKey: `appointment-${appointmentId}` },
      );
      if (!session.url) throw new Error("Stripe did not return a payment page.");
      return { sessionId: session.id, url: session.url };
    },
    readPaidSession(rawBody, signature) {
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(rawBody, signature, config.stripeWebhookSecret);
      } catch {
        throw new AppError(400, "bad_signature", {
          en: "The signature is not valid.",
          ro: "Semnătura nu este valabilă.",
        });
      }
      if (event.type === "checkout.session.async_payment_succeeded") return event.data.object.id;
      if (event.type === "checkout.session.completed") {
        // Some payment methods complete the page first and send the money days later.
        return event.data.object.payment_status === "paid" ? event.data.object.id : null;
      }
      return null;
    },
  };
}
