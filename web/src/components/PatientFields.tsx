import type { PatientDetails } from "../../../server/src/schemas.ts";
import { useLanguage } from "../language.ts";
import { Field, text } from "./form.tsx";

type Known = { firstName: string; lastName: string; email: string | null; phone: string | null };

/** Name, email and phone. The patient writes them when booking, the reception for a caller. */
export function PatientFields(props: { patient?: Known; emailOptional?: boolean }) {
  const { patient, emailOptional } = props;
  const { t } = useLanguage();
  return (
    <>
      <div className="fields">
        <Field
          label={t.contact.firstName}
          name="firstName"
          autoComplete="given-name"
          maxLength={60}
          defaultValue={patient?.firstName}
          required
        />
        <Field
          label={t.contact.lastName}
          name="lastName"
          autoComplete="family-name"
          maxLength={60}
          defaultValue={patient?.lastName}
          required
        />
      </div>
      <Field
        label={emailOptional ? t.contact.emailOptional : t.email}
        name="email"
        type="email"
        autoComplete="email"
        hint={emailOptional ? undefined : t.contact.emailHint}
        defaultValue={patient?.email ?? undefined}
        required={!emailOptional}
      />
      <Field
        label={t.contact.phone}
        name="phone"
        type="tel"
        autoComplete="tel"
        hint={emailOptional ? undefined : t.contact.phoneHint}
        pattern="\+?[0-9][0-9 \(\)\-]{4,18}[0-9]"
        title={t.contact.phoneFormat}
        defaultValue={patient?.phone ?? undefined}
        required
      />
    </>
  );
}

export const readPatient = (form: FormData): PatientDetails => ({
  firstName: text(form, "firstName"),
  lastName: text(form, "lastName"),
  email: text(form, "email"),
  phone: text(form, "phone"),
});
