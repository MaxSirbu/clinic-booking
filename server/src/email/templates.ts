import type { Config } from "../config.ts";
import type { Text } from "../language.ts";
import type { Appointment } from "../scheduling/appointments.ts";
import type { Language } from "../schemas.ts";
import type { MaybeEmail } from "./outbox.ts";

/** "marți, 2 martie 2027, ora 10:00", in the clinic's time zone. */
function when(config: Config, startsAt: string): Text {
  const write = (locale: string, style: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...style, timeZone: config.timeZone }).format(
      new Date(startsAt),
    );
  const [day, time] = [{ dateStyle: "full" }, { timeStyle: "short" }] as const;
  return {
    en: `${write("en-GB", day)} at ${write("en-GB", time)}`,
    ro: `${write("ro-RO", day)}, ora ${write("ro-RO", time)}`,
  };
}

const hello = (name: string): Text => ({ en: `Hello ${name},`, ro: `Bună ziua, ${name},` });

const linkOf = (config: Config, a: Appointment) => `${config.appUrl}/appointment/${a.key}`;

// Emails can be read by others, so they never name the service. It is shown only behind the link.
function message(config: Config, appointment: Appointment, subject: Text, lines: Text[]) {
  const language = appointment.patientLanguage ?? config.language;
  const link = linkOf(config, appointment);
  return {
    to: appointment.patientEmail,
    subject: subject[language],
    body: [
      hello(appointment.patientName)[language],
      ...lines.map((line) => line[language]),
      { en: `Your appointment: ${link}`, ro: `Programarea dumneavoastră: ${link}` }[language],
      config.clinicName,
    ].join("\n\n"),
  } satisfies MaybeEmail;
}

const where = (a: Appointment): Text[] =>
  a.address ? [{ en: `Address: ${a.address}`, ro: `Adresa: ${a.address}` }] : [];

export function bookingConfirmed(config: Config, a: Appointment) {
  const time = when(config, a.startsAt);
  return message(config, a, { en: "Appointment confirmed", ro: "Programare confirmată" }, [
    {
      en: `We expect you on ${time.en}, with ${a.specialistName}.`,
      ro: `Vă așteptăm ${time.ro}, la ${a.specialistName}.`,
    },
    ...where(a),
    {
      en: "To move or cancel the appointment, use the link below. It is only for you.",
      ro: "Ca să mutați sau să anulați programarea, folosiți linkul de mai jos. Este doar pentru dumneavoastră.",
    },
  ]);
}

/** What happens to the deposit, when one was paid. */
function aboutDeposit(a: Appointment): Text[] {
  if (a.paymentStatus === "refund_due") {
    return [{ en: "Your deposit will be returned.", ro: "Avansul plătit vă va fi returnat." }];
  }
  if (a.paymentStatus === "paid") {
    return [
      {
        en: "The deposit is not returned, because you cancelled less than 24 hours before.",
        ro: "Avansul nu se returnează, pentru că ați anulat cu mai puțin de 24 de ore înainte.",
      },
    ];
  }
  return [];
}

export function bookingCancelled(config: Config, a: Appointment, byPatient: boolean) {
  const time = when(config, a.startsAt);
  return message(config, a, { en: "Appointment cancelled", ro: "Programare anulată" }, [
    byPatient
      ? {
          en: `You cancelled your appointment on ${time.en}, with ${a.specialistName}.`,
          ro: `Ați anulat programarea de ${time.ro}, la ${a.specialistName}.`,
        }
      : {
          en:
            `The clinic cancelled your appointment on ${time.en}, with ${a.specialistName}. ` +
            "We are sorry. You can choose another time on the website.",
          ro:
            `Clinica a anulat programarea de ${time.ro}, la ${a.specialistName}. ` +
            "Ne pare rău. Puteți alege altă oră pe site.",
        },
    ...aboutDeposit(a),
  ]);
}

export function bookingMoved(config: Config, a: Appointment, oldStart: string) {
  const before = when(config, oldStart);
  const time = when(config, a.startsAt);
  return message(config, a, { en: "Appointment moved", ro: "Programare mutată" }, [
    {
      en: `Your appointment on ${before.en} was moved to ${time.en}, with ${a.specialistName}.`,
      ro: `Programarea de ${before.ro} s-a mutat: ${time.ro}, la ${a.specialistName}.`,
    },
    ...where(a),
  ]);
}

/** One email for a whole treatment, with a link for each visit. */
export function seriesConfirmed(config: Config, appointments: Appointment[]) {
  const first = appointments[0]!;
  const language = first.patientLanguage ?? config.language;
  return {
    to: first.patientEmail,
    subject: { en: "Appointments confirmed", ro: "Programări confirmate" }[language],
    body: [
      hello(first.patientName)[language],
      {
        en: `We expect you ${appointments.length} times, with ${first.specialistName}:`,
        ro: `Vă așteptăm de ${appointments.length} ori, la ${first.specialistName}:`,
      }[language],
      ...appointments.map((a) =>
        [when(config, a.startsAt)[language], linkOf(config, a)].join("\n"),
      ),
      ...where(first).map((line) => line[language]),
      config.clinicName,
    ].join("\n\n"),
  } satisfies MaybeEmail;
}

/** For someone on the waiting list. */
export function timeIsFree(
  config: Config,
  patient: { name: string; language: Language | null },
  serviceName: string,
) {
  const language = patient.language ?? config.language;
  return {
    subject: { en: "A time is free", ro: "S-a eliberat o oră" }[language],
    body: [
      hello(patient.name)[language],
      {
        en: "A time you were waiting for is free. The first person who books it gets it:",
        ro: "S-a eliberat o oră pe care o așteptați. O primește cine o rezervă primul:",
      }[language],
      `${config.appUrl}/?service=${encodeURIComponent(serviceName)}`,
      {
        en: "You are no longer on the waiting list. If no time suits you, you can join it again.",
        ro: "Nu mai sunteți pe lista de așteptare. Dacă nicio oră nu vi se potrivește, vă puteți înscrie din nou.",
      }[language],
      config.clinicName,
    ].join("\n\n"),
  };
}

export function reminder(config: Config, a: Appointment) {
  const time = when(config, a.startsAt);
  return message(config, a, { en: "See you soon", ro: "Vă așteptăm în curând" }, [
    {
      en: `This is a reminder of your appointment on ${time.en}, with ${a.specialistName}.`,
      ro: `Vă reamintim de programarea de ${time.ro}, la ${a.specialistName}.`,
    },
    ...where(a),
  ]);
}

export function askForReview(config: Config, a: Appointment) {
  return message(config, a, { en: "How was your visit?", ro: "Cum a fost vizita?" }, [
    {
      en: `Thank you for coming to ${a.specialistName}. With the link below you can tell us how it was, and read the recommendations.`,
      ro: `Vă mulțumim că ați venit la ${a.specialistName}. Cu linkul de mai jos ne puteți spune cum a fost și puteți citi recomandările.`,
    },
  ]);
}

export function paidTooLate(config: Config, a: Appointment) {
  const time = when(config, a.startsAt);
  return message(config, a, { en: "Payment came too late", ro: "Plata a ajuns prea târziu" }, [
    {
      en: `We received the deposit for ${time.en}, but the appointment was no longer valid.`,
      ro: `Am primit avansul pentru ${time.ro}, dar programarea nu mai era valabilă.`,
    },
    {
      en: "The deposit will be returned. You can choose another time on the website.",
      ro: "Avansul vă va fi returnat. Puteți alege altă oră pe site.",
    },
  ]);
}

/** For someone who lost the links. Families share an email, so every line has a name. */
export function yourBookings(config: Config, appointments: Appointment[], language: Language) {
  const lines = appointments.map((a) =>
    [`${a.patientName}: ${when(config, a.startsAt)[language]}`, linkOf(config, a)].join("\n"),
  );
  return {
    to: appointments[0]!.patientEmail,
    subject: { en: "Your appointments", ro: "Programările dumneavoastră" }[language],
    body: [
      { en: "These are your upcoming appointments:", ro: "Acestea sunt programările viitoare:" }[
        language
      ],
      ...lines,
      config.clinicName,
    ].join("\n\n"),
  } satisfies MaybeEmail;
}

const PASSWORD_EMAILS = {
  invited: (clinic: string) => ({
    subject: { en: "Your account at the clinic", ro: "Contul dumneavoastră la clinică" },
    before: {
      en: `You have a new account at ${clinic}. Choose your password here:`,
      ro: `Vi s-a creat un cont la ${clinic}. Alegeți parola aici:`,
    },
    after: { en: "The link works for 7 days.", ro: "Linkul este valabil 7 zile." },
  }),
  forgotten: () => ({
    subject: { en: "Choose a new password", ro: "Alegeți o parolă nouă" },
    before: {
      en: "You asked for a new password. You can choose it here:",
      ro: "Ați cerut o parolă nouă. O puteți alege aici:",
    },
    after: {
      en: "The link works for one hour. If you did not ask for this, ignore this message.",
      ro: "Linkul este valabil o oră. Dacă nu ați cerut dumneavoastră acest lucru, ignorați mesajul.",
    },
  }),
};

export function choosePassword(
  config: Config,
  user: { fullName: string; language: Language | null },
  link: string,
  reason: keyof typeof PASSWORD_EMAILS,
) {
  const language = user.language ?? config.language;
  const { subject, before, after } = PASSWORD_EMAILS[reason](config.clinicName);
  return {
    subject: subject[language],
    body: [
      hello(user.fullName)[language],
      before[language],
      link,
      after[language],
      config.clinicName,
    ].join("\n\n"),
  };
}
