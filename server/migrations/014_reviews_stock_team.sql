-- What a patient thought of a visit. The comment is only for the clinic.
CREATE TABLE reviews (
  appointment_id integer PRIMARY KEY REFERENCES appointments (id) ON DELETE CASCADE,
  rating         integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment        text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL
);

-- Things that are used up during visits: oil, tape, gloves.
CREATE TABLE products (
  id     integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name   text NOT NULL UNIQUE,
  unit   text NOT NULL,
  -- With this many left, or fewer, it is time to buy.
  low_at integer NOT NULL DEFAULT 0 CHECK (low_at >= 0),
  active boolean NOT NULL DEFAULT true
);

-- What one visit uses up.
CREATE TABLE service_products (
  service_id integer NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  product_id integer NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  quantity   integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (service_id, product_id)
);

-- The stock is the sum of these rows, so it can always be explained.
CREATE TABLE stock_moves (
  id             integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id     integer NOT NULL REFERENCES products (id),
  change         integer NOT NULL CHECK (change <> 0),
  reason         text NOT NULL CHECK (reason IN ('purchase', 'visit', 'correction')),
  appointment_id integer REFERENCES appointments (id) ON DELETE SET NULL,
  user_id        integer REFERENCES users (id),
  note           text NOT NULL DEFAULT '',
  created_at     timestamptz NOT NULL
);
CREATE INDEX stock_moves_product ON stock_moves (product_id);
CREATE INDEX stock_moves_appointment ON stock_moves (appointment_id);

-- Someone who left the clinic. Their account stays, because the history mentions them.
ALTER TABLE users ADD COLUMN disabled_at timestamptz;
