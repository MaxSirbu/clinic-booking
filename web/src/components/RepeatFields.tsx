import { useState } from "react";
import { useLanguage } from "../language.ts";
import { Choice, Field } from "./form.tsx";

/** For the reception: a treatment is usually several visits, on the same day of the week. */
export function RepeatFields() {
  const { t } = useLanguage();
  const [everyWeeks, setEveryWeeks] = useState("0");
  return (
    <div className="fields">
      <Choice
        label={t.repeat.label}
        name="everyWeeks"
        value={everyWeeks}
        onChange={(event) => setEveryWeeks(event.target.value)}
      >
        <option value="0">{t.repeat.never}</option>
        {[1, 2, 3, 4].map((weeks) => (
          <option key={weeks} value={weeks}>
            {t.repeat.every(weeks)}
          </option>
        ))}
      </Choice>
      {everyWeeks !== "0" && (
        <Field
          label={t.repeat.times}
          name="times"
          type="number"
          min={2}
          max={30}
          defaultValue={5}
          required
        />
      )}
    </div>
  );
}

export function readRepeat(form: FormData) {
  const everyWeeks = Number(form.get("everyWeeks") ?? 0);
  return everyWeeks > 0 ? { everyWeeks, times: Number(form.get("times")) } : null;
}
