import type { BookingView } from "../../../server/src/schemas.ts";
import { useFormat } from "../format.ts";
import { useLanguage } from "../language.ts";

/** What happened to the deposit, in one sentence. */
export function DepositNote({ appointment: a }: { appointment: BookingView }) {
  const { appointment: t } = useLanguage().t;
  const format = useFormat();
  const deposit = format.money(a.depositCents);

  if (a.status === "awaiting_payment" && a.holdExpiresAt) {
    return (
      <p>
        {t.heldUntil} <strong>{format.time(a.holdExpiresAt)}</strong>. {t.heldWhy}
      </p>
    );
  }
  if (a.status === "expired" && a.paymentStatus !== "refund_due") return <p>{t.expired}</p>;
  if (a.paymentStatus === "paid") return <p>{t.paid(deposit)}</p>;
  if (a.paymentStatus === "refund_due") return <p>{t.refundDue(deposit)}</p>;
  if (a.paymentStatus === "refunded") return <p>{t.refunded(deposit)}</p>;
  return null;
}
