import type { Context } from "./app.ts";
import { sendWaitingEmails } from "./email/outbox.ts";
import { queueReminders } from "./email/reminders.ts";
import { expireUnpaid } from "./payments/payments.ts";

/** Everything that happens by itself, without a request. */
export async function runJobs({ config, pool, mailer, now }: Context) {
  await expireUnpaid(pool, now());
  await queueReminders(pool, config, now());
  if (mailer) await sendWaitingEmails(pool, mailer, now());
  await pool.query("DELETE FROM sessions WHERE expires_at <= $1", [now()]);
  await pool.query("DELETE FROM password_links WHERE expires_at <= $1", [now()]);
}

/** Runs the jobs every few seconds, never two rounds at once. Returns a function that stops them. */
export function startJobs(ctx: Context, everyMs = 10_000) {
  let stopped = false;
  let timer: NodeJS.Timeout;
  let round = Promise.resolve();

  const next = () => {
    round = runJobs(ctx)
      .catch((error) => console.error("A background job failed:", error))
      .then(() => {
        if (!stopped) timer = setTimeout(next, everyMs);
      });
  };
  next();

  return async () => {
    stopped = true;
    clearTimeout(timer);
    await round;
  };
}
