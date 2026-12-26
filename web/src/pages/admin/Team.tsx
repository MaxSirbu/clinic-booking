import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TeamMember } from "../../../../server/src/schemas.ts";
import { api } from "../../api.ts";
import { Confirm } from "../../components/Confirm.tsx";
import { FormModal } from "../../components/FormModal.tsx";
import { Choice, Failure, Field, ListState, text } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { useLanguage } from "../../language.ts";
import { useMe, useTeam } from "../../queries.ts";

export function Team() {
  const { t } = useLanguage();
  const team = useTeam();
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["team"] });
  return (
    <Page title={t.menu.team}>
      <p>{t.team.why}</p>
      <ListState query={team}>{null}</ListState>
      <div className="table">
        <table>
          <tbody>
            {team.data?.map((member) => (
              <Member key={member.id} member={member} onChange={refresh} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <FormModal
          button={t.team.add}
          title={t.team.add}
          submit={t.team.invite}
          className="button"
          onSave={async (form) => {
            await api("POST", "/admin/team", {
              fullName: text(form, "fullName"),
              email: text(form, "email"),
              role: form.get("role"),
            });
            refresh();
          }}
        >
          <Field label={t.team.name} name="fullName" minLength={2} maxLength={100} required />
          <Field
            label={t.team.email}
            name="email"
            type="email"
            hint={t.specialists.emailHint}
            required
          />
          <Choice label={t.team.role} name="role">
            <option value="reception">{t.team.roles.reception}</option>
            <option value="admin">{t.team.roles.admin}</option>
          </Choice>
          <p className="hint">{t.team.roleWhy}</p>
        </FormModal>
      </div>
      <p className="hint">{t.team.specialistsElsewhere}</p>
    </Page>
  );
}

function Member({ member: m, onChange }: { member: TeamMember; onChange: () => void }) {
  const { t } = useLanguage();
  const me = useMe();
  const invite = useMutation({
    mutationFn: () => api("POST", `/admin/team/${m.id}/invite`),
  });
  const access = useMutation({
    mutationFn: (allowed: boolean) => api("PUT", `/admin/team/${m.id}/access`, { allowed }),
    onSettled: onChange,
  });
  return (
    <tr>
      <td>
        <strong>{m.fullName}</strong>
        <br />
        <span className="hint">{m.email}</span>
      </td>
      <td>
        {t.team.roles[m.role]}{" "}
        {m.disabled ? (
          <span className="status no_show">{t.team.closed}</span>
        ) : (
          m.invited && <span className="status pending">{t.team.invited}</span>
        )}
        <Failure error={invite.error ?? access.error} />
      </td>
      <td className="number">
        {m.invited && !m.disabled && (
          <button
            type="button"
            className="link"
            disabled={invite.isPending || invite.isSuccess}
            onClick={() => invite.mutate()}
          >
            {invite.isSuccess ? t.team.inviteSent : t.team.inviteAgain}
          </button>
        )}{" "}
        {m.disabled ? (
          <button type="button" className="link" onClick={() => access.mutate(true)}>
            {t.team.open}
          </button>
        ) : (
          m.id !== me?.id && (
            <Confirm
              className="link"
              button={t.team.close}
              question={t.team.closeQuestion(m.fullName)}
              yes={t.team.closeYes}
              no={t.cancel}
              onYes={() => access.mutate(false)}
            >
              <p>{t.team.closeWhy}</p>
            </Confirm>
          )
        )}
      </td>
    </tr>
  );
}
