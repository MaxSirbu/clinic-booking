import nodemailer from "nodemailer";
import type { Config } from "../config.ts";
import type { Mailer } from "./outbox.ts";

/** Null means that this server cannot send emails: they wait in the database. */
export function createMailer(config: Config): Mailer | null {
  if (config.smtpUrl) {
    const transport = nodemailer.createTransport(config.smtpUrl);
    return {
      async send({ to, subject, body }) {
        await transport.sendMail({ from: config.emailFrom, to, subject, text: body });
      },
    };
  }
  if (config.production) return null;
  return {
    async send({ to, subject, body }) {
      console.log(`\n--- Email to ${to}\n${subject}\n\n${body}\n---`);
    },
  };
}
