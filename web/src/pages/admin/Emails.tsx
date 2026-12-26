import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api.ts";
import { Failure, ListState } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useEmails } from "../../queries.ts";

export function Emails() {
  const { t } = useLanguage();
  const emails = useEmails();
  const format = useFormat();
  const queryClient = useQueryClient();
  const retry = useMutation({
    mutationFn: (id: number) => api("POST", `/admin/emails/${id}/retry`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin", "emails"] }),
  });

  return (
    <Page title={t.menu.emails}>
      {emails.data?.canSend === false && <p className="notice">{t.emails.noServer}</p>}
      <ListState query={emails} empty={emails.data?.emails.length === 0}>
        {t.emails.empty}
      </ListState>
      <Failure error={retry.error} />
      <ul className="rows">
        {emails.data?.emails.map((email) => (
          <li key={email.id}>
            <strong>{email.to}</strong>
            <span>
              {email.subject}
              <span className="hint">
                {" "}
                {format.day(email.createdAt)}, {format.time(email.createdAt)}
                {email.lastError && `. ${t.emails.error(email.lastError)}`}
              </span>
            </span>
            {email.status === "failed" ? (
              <button type="button" className="link" onClick={() => retry.mutate(email.id)}>
                {t.emails.retry}
              </button>
            ) : (
              <span className={`status ${email.status}`}>{t.emails.status[email.status]}</span>
            )}
          </li>
        ))}
      </ul>
    </Page>
  );
}
