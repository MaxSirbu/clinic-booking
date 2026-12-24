export type Config = {
  production: boolean;
  host: string;
  port: number;
  databaseUrl: string;
  /** Public address of the site. Used in email links and to check where requests come from. */
  appUrl: string;
  clinicName: string;
  /** Working hours are stored as local time, so the clinic's time zone matters. */
  timeZone: string;
  currency: string;
  /** For example smtp://user:password@mail.example.com:587 */
  smtpUrl: string | null;
  emailFrom: string;
};

type Env = Record<string, string | undefined>;

export function loadConfig(env: Env = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT is not valid.");

  return {
    production: env.NODE_ENV === "production",
    host: env.HOST ?? "127.0.0.1",
    port,
    databaseUrl: env.DATABASE_URL ?? "postgres://clinic:clinic@127.0.0.1:54329/clinic",
    appUrl: new URL(env.APP_URL ?? `http://localhost:${port}`).origin,
    clinicName: env.CLINIC_NAME ?? "Clinica Demo",
    timeZone: env.CLINIC_TIME_ZONE ?? "Europe/Chisinau",
    currency: env.CURRENCY ?? "MDL",
    smtpUrl: env.SMTP_URL || null,
    emailFrom: env.EMAIL_FROM ?? "Clinica Demo <programari@clinic.example>",
  };
}
