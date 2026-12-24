import type { Config } from "../config.ts";
import type { Appointment } from "../scheduling/appointments.ts";
import type { Email } from "./outbox.ts";

/** "marți, 2 martie 2027, ora 10:00", in the clinic's time zone. */
function when(config: Config, startsAt: string) {
  const date = new Date(startsAt);
  const day = new Intl.DateTimeFormat("ro-RO", {
    dateStyle: "full",
    timeZone: config.timeZone,
  }).format(date);
  const time = new Intl.DateTimeFormat("ro-RO", {
    timeStyle: "short",
    timeZone: config.timeZone,
  }).format(date);
  return `${day}, ora ${time}`;
}

// Emails can be read by others, so they never name the service. It is shown only in the account.
function message(config: Config, appointment: Appointment, subject: string, lines: string[]) {
  return {
    to: appointment.patientEmail,
    subject,
    body: [
      `Bună ziua, ${appointment.patientName},`,
      ...lines,
      `Detalii: ${config.appUrl}/programari`,
      config.clinicName,
    ].join("\n\n"),
  } satisfies Email;
}

const where = (a: Appointment) => (a.address ? [`Adresa: ${a.address}`] : []);

export const bookingConfirmed = (config: Config, a: Appointment) =>
  message(config, a, "Programare confirmată", [
    `Vă așteptăm ${when(config, a.startsAt)}, la ${a.specialistName}.`,
    ...where(a),
    "Dacă nu mai puteți ajunge, anulați din contul dumneavoastră.",
  ]);

/** What happens to the deposit, when one was paid. */
function aboutDeposit(a: Appointment): string[] {
  if (a.paymentStatus === "refund_due") return ["Avansul plătit vă va fi returnat."];
  if (a.paymentStatus === "paid") {
    return ["Avansul nu se returnează, pentru că ați anulat cu mai puțin de 24 de ore înainte."];
  }
  return [];
}

export const bookingCancelled = (config: Config, a: Appointment, byPatient: boolean) =>
  message(config, a, "Programare anulată", [
    byPatient
      ? `Ați anulat programarea de ${when(config, a.startsAt)}, la ${a.specialistName}.`
      : `Clinica a anulat programarea de ${when(config, a.startsAt)}, la ${a.specialistName}. ` +
        "Ne pare rău. Puteți alege altă oră pe site.",
    ...aboutDeposit(a),
  ]);

export const reminder = (config: Config, a: Appointment) =>
  message(config, a, "Vă așteptăm în curând", [
    `Vă reamintim de programarea de ${when(config, a.startsAt)}, la ${a.specialistName}.`,
    ...where(a),
  ]);

export function choosePassword(
  config: Config,
  user: { fullName: string },
  link: string,
  reason: "forgotten" | "invited",
) {
  const invited = reason === "invited";
  return {
    subject: invited ? "Contul dumneavoastră la clinică" : "Alegeți o parolă nouă",
    body: [
      `Bună ziua, ${user.fullName},`,
      invited
        ? `Vi s-a creat un cont de specialist la ${config.clinicName}. Alegeți parola aici:`
        : "Ați cerut o parolă nouă. O puteți alege aici:",
      link,
      invited
        ? "Linkul este valabil 7 zile."
        : "Linkul este valabil o oră. Dacă nu ați cerut dumneavoastră acest lucru, ignorați mesajul.",
      config.clinicName,
    ].join("\n\n"),
  };
}

export const paidTooLate = (config: Config, a: Appointment) =>
  message(config, a, "Plata a ajuns prea târziu", [
    `Am primit avansul pentru ${when(config, a.startsAt)}, dar programarea nu mai era valabilă.`,
    "Avansul vă va fi returnat. Puteți alege altă oră pe site.",
  ]);
