ALTER TABLE appointments
  -- Until when an unpaid appointment keeps its time.
  ADD COLUMN hold_expires_at timestamptz,
  ADD CHECK ((status = 'awaiting_payment') = (hold_expires_at IS NOT NULL));

CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'refund_due', 'refunded');

CREATE TABLE payments (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id integer NOT NULL UNIQUE REFERENCES appointments (id) ON DELETE CASCADE,
  -- The id of the payment page at the provider. The provider uses it to tell us it was paid.
  session_id     text NOT NULL UNIQUE,
  checkout_url   text NOT NULL,
  amount_cents   integer NOT NULL CHECK (amount_cents > 0),
  currency       text NOT NULL,
  status         payment_status NOT NULL DEFAULT 'pending',
  created_at     timestamptz NOT NULL,
  paid_at        timestamptz
);
