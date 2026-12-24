-- Lets one index combine "=" on a number with "&&" (overlaps) on a period of time.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE appointment_status AS ENUM (
  'awaiting_payment', -- the time is held for a while, until the deposit is paid
  'confirmed',
  'completed',
  'no_show',
  'cancelled',
  'expired'           -- the deposit was not paid in time
);

CREATE TABLE appointments (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  patient_id    integer NOT NULL REFERENCES users (id),
  specialist_id integer NOT NULL REFERENCES specialists (id),
  service_id    integer NOT NULL REFERENCES services (id),
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz NOT NULL,
  status        appointment_status NOT NULL DEFAULT 'confirmed',
  -- Copied from the service, so a later price or duration change leaves old appointments alone.
  price_cents   integer NOT NULL CHECK (price_cents >= 0),
  deposit_cents integer NOT NULL CHECK (deposit_cents BETWEEN 0 AND price_cents),
  created_at    timestamptz NOT NULL,
  cancelled_at  timestamptz,
  cancelled_by  integer REFERENCES users (id),
  CHECK (ends_at > starts_at),
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),

  -- The heart of the project. PostgreSQL itself refuses two appointments for the same
  -- specialist (=) in overlapping periods (&&), no matter what the application does.
  -- A period does not include its end, so 10:00-11:00 and 11:00-12:00 fit together.
  -- Cancelled and expired appointments no longer hold their time.
  CONSTRAINT specialist_is_free EXCLUDE USING gist (
    specialist_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status NOT IN ('cancelled', 'expired')),

  -- A patient cannot be in two rooms at once either.
  CONSTRAINT patient_is_free EXCLUDE USING gist (
    patient_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (status NOT IN ('cancelled', 'expired'))
);

CREATE INDEX appointments_start ON appointments (starts_at);
