import { useEffect, useState } from "react";

/** What the visitor has chosen so far. It survives a reload, but not closing the tab. */
export type Draft = {
  serviceId: number | null;
  /** From a link such as /?service=Massage. The clinic's own website does not know our ids. */
  serviceName: string | null;
  /** Null means anyone who is free. */
  specialistId: number | null;
  startsAt: string | null;
  /** Who is free at that time. */
  withId: number | null;
};

const KEY = "booking-draft";
export const EMPTY: Draft = {
  serviceId: null,
  serviceName: null,
  specialistId: null,
  startsAt: null,
  withId: null,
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
