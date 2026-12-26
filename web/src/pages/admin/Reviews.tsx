import { Link } from "react-router";
import { ListState } from "../../components/form.tsx";
import { Page } from "../../components/Page.tsx";
import { Stars } from "../../components/Stars.tsx";
import { useFormat } from "../../format.ts";
import { useLanguage } from "../../language.ts";
import { useReviews } from "../../queries.ts";

export function Reviews() {
  const { t } = useLanguage();
  const format = useFormat();
  const reviews = useReviews();
  return (
    <Page title={t.menu.reviews}>
      <p>{t.reviews.why}</p>
      <ListState query={reviews} empty={reviews.data?.length === 0}>
        {t.reviews.empty}
      </ListState>
      <ul className="rows reviews">
        {reviews.data?.map((r) => (
          <li key={r.appointmentId}>
            <Stars rating={r.rating} />
            <span>
              <Link to={`/appointments/${r.appointmentId}`}>{r.patientName}</Link>
              <span className="hint">
                {" "}
                {t.reviews.about(r.specialistName, format.shortDate(r.createdAt))}
              </span>
              {r.comment && <p className="written-text">{r.comment}</p>}
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
