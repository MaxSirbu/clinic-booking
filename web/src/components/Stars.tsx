import { useLanguage } from "../language.ts";

export function Stars({ rating }: { rating: number }) {
  const { t } = useLanguage();
  return (
    <span className="stars">
      <span aria-hidden="true">
        {"★".repeat(rating)}
        <span className="empty">{"★".repeat(5 - rating)}</span>
      </span>
      <span className="visually-hidden">{t.reviews.outOf5(rating)}</span>
    </span>
  );
}

/** The average of a specialist, with how many people it comes from. */
export function Rating({ rating, reviews }: { rating: number | null; reviews: number }) {
  const { t, language } = useLanguage();
  if (rating === null) return null;
  const average = rating.toLocaleString(language, { minimumFractionDigits: 1 });
  return (
    <span>
      <span className="stars" aria-hidden="true">
        ★
      </span>{" "}
      {average} ({t.reviews.count(reviews)})
    </span>
  );
}
