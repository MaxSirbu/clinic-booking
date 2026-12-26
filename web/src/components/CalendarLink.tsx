import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api.ts";
import { useLanguage } from "../language.ts";
import { Failure, Field } from "./form.tsx";
import { Modal } from "./Modal.tsx";

const KEY = ["my-calendar"];

/** For a specialist: the address that shows the agenda in Google Calendar or on the phone. */
export function CalendarLink() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link" onClick={() => setOpen(true)}>
        {t.calendar.button}
      </button>
      {open && <CalendarWindow onClose={() => setOpen(false)} />}
    </>
  );
}

function CalendarWindow({ onClose }: { onClose: () => void }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const calendar = useQuery({
    queryKey: KEY,
    queryFn: () => api<{ url: string }>("GET", "/my-calendar"),
  });
  const reset = useMutation({
    mutationFn: () => api<{ url: string }>("POST", "/my-calendar/reset"),
    onSuccess: (fresh) => {
      queryClient.setQueryData(KEY, fresh);
      setCopied(false);
    },
  });
  const url = calendar.data?.url ?? "";

  return (
    <Modal title={t.calendar.title} onClose={onClose}>
      <p>{t.calendar.why}</p>
      <Field label={t.calendar.address} value={url} readOnly onFocus={(e) => e.target.select()} />
      <p className="hint">{t.calendar.secret}</p>
      <Failure error={calendar.error ?? reset.error} />
      <div className="actions">
        <button
          type="button"
          className="button"
          disabled={!url}
          onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}
        >
          {copied ? t.calendar.copied : t.calendar.copy}
        </button>
        <button
          type="button"
          className="button quiet"
          disabled={reset.isPending}
          onClick={() => reset.mutate()}
        >
          {t.calendar.reset}
        </button>
        <button type="button" className="button quiet" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </Modal>
  );
}
