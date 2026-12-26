import { useDeferredValue, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Choice, Field, ListState } from "../components/form.tsx";
import { Page } from "../components/Page.tsx";
import { NewPatient } from "../components/PatientPicker.tsx";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";
import { useMe, usePatients } from "../queries.ts";

const PER_PAGE = 50;

export function Patients() {
  const { t } = useLanguage();
  const format = useFormat();
  const me = useMe();
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const [tag, setTag] = useState("");
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const patients = usePatients(useDeferredValue(typed), tag, offset);
  const list = patients.data;

  return (
    <Page title={t.menu.patients}>
      <div className="filters">
        <Field
          label={t.patients.search}
          type="search"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
            setOffset(0);
          }}
        />
        {list && list.tags.length > 0 && (
          <Choice
            label={t.patients.tag}
            value={tag}
            onChange={(event) => {
              setTag(event.target.value);
              setOffset(0);
            }}
          >
            <option value="">{t.patients.allTags}</option>
            {list.tags.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </Choice>
        )}
        <button type="button" className="button" onClick={() => setAdding(true)}>
          {t.patient.add}
        </button>
        {me?.role === "admin" && (
          <a className="button quiet" href="/api/admin/patients.csv" download>
            {t.download}
          </a>
        )}
      </div>

      <ListState query={patients} empty={list?.patients.length === 0}>
        {t.patient.nobody}
      </ListState>
      {list && list.patients.length > 0 && (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>{t.appointment.patient}</th>
                <th>{t.contact.phone}</th>
                <th className="number">{t.patients.visits}</th>
                <th className="number">{t.patients.noShows}</th>
                <th>{t.patients.lastVisit}</th>
              </tr>
            </thead>
            <tbody>
              {list.patients.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link to={`/patients/${p.id}`}>{p.name}</Link>{" "}
                    {p.tags.map((name) => (
                      <span key={name} className="tag">
                        {name}
                      </span>
                    ))}
                  </td>
                  <td>{p.phone && <a href={`tel:${p.phone}`}>{p.phone}</a>}</td>
                  <td className="number">{p.visits}</td>
                  <td className="number">{p.noShows}</td>
                  <td>{p.lastVisit && format.shortDate(p.lastVisit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list && list.total > PER_PAGE && (
        <div className="actions">
          <button
            type="button"
            className="button quiet"
            disabled={offset === 0}
            onClick={() => setOffset(offset - PER_PAGE)}
          >
            {t.back}
          </button>
          <button
            type="button"
            className="button quiet"
            disabled={offset + PER_PAGE >= list.total}
            onClick={() => setOffset(offset + PER_PAGE)}
          >
            {t.next}
          </button>
        </div>
      )}
      {adding && (
        <NewPatient
          onClose={() => setAdding(false)}
          onAdded={(patient) => navigate(`/patients/${patient.id}`)}
        />
      )}
    </Page>
  );
}
