-- Holidays and other times when a specialist does not see patients.
CREATE TABLE time_off (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  specialist_id integer NOT NULL REFERENCES specialists (id) ON DELETE CASCADE,
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz NOT NULL,
  reason        text NOT NULL DEFAULT '',
  CHECK (ends_at > starts_at)
);

CREATE INDEX time_off_period ON time_off USING gist (tstzrange(starts_at, ends_at));
