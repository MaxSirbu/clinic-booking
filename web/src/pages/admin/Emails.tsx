import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api.ts";
import { Failure, ListState } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { useFormat } from "../../format.ts";
import { useEmails } from "../../queries.ts";

const STATUS = { pending: "În așteptare", sent: "Trimis", failed: "Eșuat" };

export function Emails() {
  const emails = useEmails();
  const format = useFormat();
  const queryClient = useQueryClient();
  const retry = useMutation({
    mutationFn: (id: number) => api("POST", `/admin/emails/${id}/retry`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin", "emails"] }),
  });

  return (
    <Page title="Emailuri">
      {emails.data?.canSend === false && (
        <p className="notice">
          Serverul de email nu este configurat. Mesajele așteaptă aici și pleacă imediat ce acesta
          este setat.
        </p>
      )}
      <ListState query={emails} empty={emails.data?.emails.length === 0}>
        Nu a fost trimis încă niciun email.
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
                {email.lastError && `. Eroare: ${email.lastError}`}
              </span>
            </span>
            {email.status === "failed" ? (
              <button type="button" className="link" onClick={() => retry.mutate(email.id)}>
                Eșuat. Trimiteți din nou
              </button>
            ) : (
              <span className={`status ${email.status}`}>{STATUS[email.status]}</span>
            )}
          </li>
        ))}
      </ul>
    </Page>
  );
}
