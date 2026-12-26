-- Several visits sold together, usually cheaper than one by one.
CREATE TABLE packages (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL UNIQUE,
  service_id  integer NOT NULL REFERENCES services (id),
  visits      integer NOT NULL CHECK (visits BETWEEN 2 AND 100),
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  valid_days  integer NOT NULL CHECK (valid_days BETWEEN 1 AND 1095),
  active      boolean NOT NULL DEFAULT true
);

-- A package somebody bought. It keeps its own copy, because the offer can change later.
CREATE TABLE patient_packages (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  patient_id   integer NOT NULL REFERENCES patients (id),
  service_id   integer NOT NULL REFERENCES services (id),
  name         text NOT NULL,
  visits       integer NOT NULL CHECK (visits > 0),
  price_cents  integer NOT NULL CHECK (price_cents >= 0),
  sold_at      timestamptz NOT NULL,
  expires_on   date NOT NULL,
  cancelled_at timestamptz
);
CREATE INDEX patient_packages_patient ON patient_packages (patient_id);

-- All money that comes in and goes out. An entry is never changed or deleted: a mistake is
-- voided, and stays visible together with who did it.
CREATE TABLE ledger (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('income', 'expense')),
  category     text NOT NULL CHECK (category IN (
    'visit', 'deposit', 'refund', 'package', 'salary', 'rent', 'supplies', 'marketing', 'taxes', 'other'
  )),
  method       text NOT NULL CHECK (method IN ('cash', 'card', 'transfer', 'online')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  note         text NOT NULL DEFAULT '',
  appointment_id     integer REFERENCES appointments (id) ON DELETE CASCADE,
  patient_package_id integer REFERENCES patient_packages (id) ON DELETE CASCADE,
  specialist_id      integer REFERENCES specialists (id),
  -- NULL when nobody at the clinic did it, for example an online payment.
  user_id      integer REFERENCES users (id),
  happened_at  timestamptz NOT NULL,
  voided_at    timestamptz,
  voided_by    integer REFERENCES users (id),
  CHECK ((voided_at IS NULL) = (voided_by IS NULL))
);
CREATE INDEX ledger_happened_at ON ledger (happened_at);
CREATE INDEX ledger_appointment ON ledger (appointment_id);

ALTER TABLE appointments
  ADD COLUMN discount_cents integer NOT NULL DEFAULT 0,
  ADD COLUMN patient_package_id integer REFERENCES patient_packages (id) ON DELETE SET NULL,
  -- The salary payment that covered this visit. NULL means it was not paid yet.
  ADD COLUMN payout_id integer REFERENCES ledger (id) ON DELETE SET NULL,
  ADD CHECK (discount_cents BETWEEN 0 AND price_cents);

-- What a specialist earns for a visit: a part of its price, a fixed sum, or both.
ALTER TABLE specialists
  ADD COLUMN pay_percent integer NOT NULL DEFAULT 0 CHECK (pay_percent BETWEEN 0 AND 100),
  ADD COLUMN pay_fixed_cents integer NOT NULL DEFAULT 0 CHECK (pay_fixed_cents >= 0);

INSERT INTO ledger (kind, category, method, amount_cents, appointment_id, happened_at)
SELECT 'income', 'deposit', 'online', amount_cents, appointment_id, paid_at
FROM payments WHERE paid_at IS NOT NULL
UNION ALL
SELECT 'expense', 'refund', 'online', amount_cents, appointment_id, paid_at
FROM payments WHERE status = 'refunded' AND paid_at IS NOT NULL;
