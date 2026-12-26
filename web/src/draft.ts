import { useEffect, useState } from "react";

/** What the patient has chosen so far. It survives signing in, but not closing the tab. */
export type Draft = {
  serviceId: number | null;
  /** From a link such as /?service=Massage. The clinic's own website does not know our ids. */
  serviceName: string | null;
  specialistId: number | null;
  startsAt: string | null;
};

const KEY = "booking-draft";
export const EMPTY: Draft = {
  serviceId: null,
  serviceName: null,
  specialistId: null,
  startsAt: null,
};

function readDraft(): Draft {
  const serviceName = new URLSearchParams(window.location.search).get("service");
  if (serviceName) return { ...EMPTY, serviceName };
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(KEY) ?? "{}") };
  } catch {
    return EMPTY;
  }
}

export const clearDraft = () => sessionStorage.removeItem(KEY);

export function useDraft() {
  const [draft, setDraft] = useState(readDraft);
  useEffect(() => {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  }, [draft]);
  return [draft, setDraft] as const;
}
