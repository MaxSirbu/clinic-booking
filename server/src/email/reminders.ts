import type { Config } from "../config.ts";
import type { Pool } from "../db/pool.ts";
import { appointmentsToRemind } from "../scheduling/appointments.ts";
import { queueEmail } from "./outbox.ts";
import { reminder } from "./templates.ts";

/** Writes a reminder for every appointment in the next 24 hours that has none yet. */
export async function queueReminders(pool: Pool, config: Config, now: Date) {
  for (const appointment of await appointmentsToRemind(pool, now)) {
    await queueEmail(
      pool,
      {
        kind: "reminder",
        onceKey: `reminder:${appointment.id}`,
        ...reminder(config, appointment),
      },
      now,
    );
  }
}
