import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import type { Db } from "../db/pool.ts";
import { AppError } from "../errors.ts";
import { LocalDate, ReportView } from "../schemas.ts";

type Range = { from: string; to: string; timeZone: string };

/** One bar for a day, a week or a month, so that a chart never has too many of them. */
const stepFor = (days: number) => (days <= 31 ? "day" : days <= 190 ? "week" : "month");

// The edges of the period as exact moments: $1 and $2 are local dates, both included.
const FROM = "$1::date::timestamp AT TIME ZONE $3";
const TO = "($2::date + 1)::timestamp AT TIME ZONE $3";

export async function readReport(db: Db, { from, to, timeZone }: Range): Promise<ReportView> {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  if (days < 1 || days > 366) {
    throw new AppError(400, "bad_period", {
      en: "Choose a period of at most a year.",
      ro: "Alegeți o perioadă de cel mult un an.",
    });
  }
  const step = stepFor(days);
  const values = [from, to, timeZone];

  const totals = await db.query<Omit<ReportView, "step" | "steps" | "services" | "specialists">>(
    `WITH visits AS (
       SELECT * FROM appointments WHERE starts_at >= ${FROM} AND starts_at < ${TO}),
     came AS (
       SELECT patient_id, min(starts_at) >= ${FROM} AS is_new FROM appointments
       WHERE status = 'completed' AND starts_at < ${TO}
       GROUP BY patient_id HAVING max(starts_at) >= ${FROM})
     SELECT count(*) FILTER (WHERE status = 'completed')::int AS completed,
            count(*) FILTER (WHERE status = 'no_show')::int AS "noShows",
            count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
            count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
            COALESCE(round(avg(price_cents - discount_cents)
                       FILTER (WHERE status = 'completed')), 0)::int AS "averageCents",
            (SELECT count(*) FILTER (WHERE is_new)::int FROM came) AS "newPatients",
            (SELECT count(*) FILTER (WHERE NOT is_new)::int FROM came) AS "returningPatients",
            (SELECT count(*)::int FROM appointments WHERE source = 'online' AND status <> 'expired'
               AND created_at >= ${FROM} AND created_at < ${TO}) AS "bookedOnline",
            (SELECT count(*)::int FROM appointments WHERE source = 'reception'
               AND created_at >= ${FROM} AND created_at < ${TO}) AS "bookedAtReception"
     FROM visits`,
    values,
  );

  const steps = await db.query<ReportView["steps"][number]>(
    `WITH steps AS (
       SELECT greatest(step::date, $1::date) AS "from",
              least((step + ('1 ' || $4)::interval)::date - 1, $2::date) AS "to"
       FROM generate_series(date_trunc($4, $1::date::timestamp), $2::date::timestamp,
                            ('1 ' || $4)::interval) AS step)
     SELECT "from"::text, "to"::text,
            (SELECT count(*)::int FROM appointments a WHERE a.status = 'completed'
               AND (a.starts_at AT TIME ZONE $3)::date BETWEEN steps."from" AND steps."to") AS visits,
            (SELECT COALESCE(sum(CASE WHEN l.kind = 'income' THEN l.amount_cents
                                      WHEN l.category = 'refund' THEN -l.amount_cents END), 0)::int
             FROM ledger l WHERE l.voided_at IS NULL
               AND (l.happened_at AT TIME ZONE $3)::date BETWEEN steps."from" AND steps."to"
            ) AS "incomeCents"
     FROM steps ORDER BY "from"`,
    [...values, step],
  );

  const services = await db.query<ReportView["services"][number]>(
    `SELECT sv.name, sv.name_en AS "nameEn", count(*)::int AS visits,
            sum(a.price_cents - a.discount_cents)::int AS "valueCents"
     FROM appointments a JOIN services sv ON sv.id = a.service_id
     WHERE a.status = 'completed' AND a.starts_at >= ${FROM} AND a.starts_at < ${TO}
     GROUP BY sv.id ORDER BY visits DESC, sv.name`,
    values,
  );

  const specialists = await db.query<ReportView["specialists"][number]>(
    `WITH shifts AS (
       SELECT h.specialist_id,
              tstzrange((day + h.start_time) AT TIME ZONE $3, (day + h.end_time) AT TIME ZONE $3) AS shift
       FROM (SELECT $1::date + n AS day FROM generate_series(0, $2::date - $1::date) AS n) AS days
       JOIN working_hours h ON h.weekday = extract(isodow FROM day)),
     open AS (
       SELECT s.specialist_id, sum(extract(epoch FROM upper(part) - lower(part))) / 60 AS minutes
       FROM shifts s
       CROSS JOIN LATERAL unnest(tstzmultirange(s.shift) - COALESCE(
         (SELECT range_agg(tstzrange(t.starts_at, t.ends_at)) FROM time_off t
          WHERE t.specialist_id = s.specialist_id), '{}'::tstzmultirange)) AS part
       GROUP BY s.specialist_id),
     busy AS (
       SELECT specialist_id, sum(extract(epoch FROM ends_at - starts_at)) / 60 AS minutes,
              count(*) FILTER (WHERE status = 'completed')::int AS visits,
              COALESCE(sum(price_cents - discount_cents) FILTER (WHERE status = 'completed'), 0)::int
                AS value_cents
       FROM appointments
       WHERE status IN ('completed', 'no_show', 'confirmed')
         AND starts_at >= ${FROM} AND starts_at < ${TO}
       GROUP BY specialist_id)
     SELECT u.full_name AS name, COALESCE(busy.visits, 0) AS visits,
            COALESCE(busy.value_cents, 0) AS "valueCents",
            COALESCE(round(100 * busy.minutes / NULLIF(open.minutes, 0)), 0)::int AS "busyPercent"
     FROM specialists sp
     JOIN users u ON u.id = sp.user_id
     LEFT JOIN open ON open.specialist_id = sp.id
     LEFT JOIN busy ON busy.specialist_id = sp.id
     WHERE sp.active OR busy.visits > 0
     ORDER BY visits DESC, name`,
    values,
  );

  return {
    ...totals.rows[0]!,
    step,
    steps: steps.rows,
    services: services.rows,
    specialists: specialists.rows,
  };
}

export function reportRoutes(app: App, { config, pool }: Context) {
  app.get(
    "/api/admin/report",
    {
      onRequest: allow("admin"),
      schema: {
        tags: ["Money"],
        summary: "How the clinic did in a period",
        querystring: Type.Object({ from: LocalDate, to: LocalDate }),
        response: { 200: ReportView },
      },
    },
    (request) => readReport(pool, { ...request.query, timeZone: config.timeZone }),
  );
}
