import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { BookingView } from "../../../server/src/schemas.ts";
import { api } from "../api.ts";
import { useLanguage } from "../language.ts";
import { Area, Failure, onSubmit, text } from "./form.tsx";

export function ReviewForm({ booking }: { booking: BookingView }) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: (form: FormData) =>
      api<BookingView>("POST", `/bookings/${booking.key}/review`, {
        rating: Number(form.get("rating")),
        comment: text(form, "comment"),
      }),
    onSuccess: (changed) => {
      queryClient.setQueryData(["bookings", booking.key], changed);
      queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
  });
  return (
    <section className="part">
      <h2>{t.reviews.how}</h2>
      <form onSubmit={onSubmit(send.mutate)} onChange={() => send.reset()}>
        <fieldset className="star-choice">
          <legend>{t.reviews.rating}</legend>
          {[1, 2, 3, 4, 5].map((rating) => (
            <label key={rating}>
              <input
                type="radio"
                name="rating"
                value={rating}
                defaultChecked={booking.review?.rating === rating}
                required
              />
              <span aria-hidden="true">★</span>
              <span className="visually-hidden">{t.reviews.outOf5(rating)}</span>
            </label>
          ))}
        </fieldset>
        <Area
          label={t.reviews.comment}
          name="comment"
          maxLength={2000}
          defaultValue={booking.review?.comment}
        />
        <p className="hint">{t.reviews.private}</p>
        <Failure error={send.error} />
        <div className="actions">
          <button type="submit" className="button" disabled={send.isPending}>
            {send.isSuccess ? t.reviews.thanks : booking.review ? t.reviews.change : t.reviews.send}
          </button>
        </div>
      </form>
    </section>
  );
}
