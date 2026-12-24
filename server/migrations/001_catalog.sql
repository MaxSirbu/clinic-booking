CREATE TYPE user_role AS ENUM ('patient', 'specialist', 'admin');

CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         text NOT NULL,
  -- NULL until an invited person chooses a password.
  password_hash text,
  full_name     text NOT NULL,
  phone         text,
  role          user_role NOT NULL DEFAULT 'patient',
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- "Ana@mail.com" and "ana@mail.com" are the same person.
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));

CREATE TABLE specialists (
  id      integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL UNIQUE REFERENCES users (id),
  title   text NOT NULL,
  bio     text NOT NULL DEFAULT '',
  active  boolean NOT NULL DEFAULT true
);

-- Money is kept in the smallest unit (bani), so nothing is ever rounded.
CREATE TABLE services (
  id               integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name             text NOT NULL UNIQUE,
  description      text NOT NULL DEFAULT '',
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 5 AND 480),
  price_cents      integer NOT NULL CHECK (price_cents >= 0),
  deposit_cents    integer NOT NULL DEFAULT 0 CHECK (deposit_cents BETWEEN 0 AND price_cents),
  -- A retired service stays here because old appointments still point to it.
  active           boolean NOT NULL DEFAULT true
);

CREATE TABLE specialist_services (
  specialist_id integer NOT NULL REFERENCES specialists (id) ON DELETE CASCADE,
  service_id    integer NOT NULL REFERENCES services (id) ON DELETE CASCADE,
  PRIMARY KEY (specialist_id, service_id)
);

-- The weekly schedule, in the clinic's local time. 1 = Monday, 7 = Sunday.
-- A lunch break is simply two rows for the same day.
CREATE TABLE working_hours (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  specialist_id integer NOT NULL REFERENCES specialists (id) ON DELETE CASCADE,
  weekday       smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),
  start_time    time NOT NULL,
  end_time      time NOT NULL,
  CHECK (end_time > start_time)
);

CREATE INDEX working_hours_specialist ON working_hours (specialist_id, weekday);
