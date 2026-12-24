CREATE TYPE email_status AS ENUM ('pending', 'sent', 'failed');

-- Emails are first written here, in the same transaction as the appointment they belong to.
-- A mail server that is down can therefore never lose a booking, and no email is forgotten.
CREATE TABLE emails (
  id              integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind            text NOT NULL,
  to_address      text NOT NULL,
  subject         text NOT NULL,
  body            text NOT NULL,
  -- For emails that may be sent only once, such as the reminder of an appointment.
  once_key        text UNIQUE,
  status          email_status NOT NULL DEFAULT 'pending',
  attempts        integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL,
  last_error      text,
  created_at      timestamptz NOT NULL,
  sent_at         timestamptz
);

CREATE INDEX emails_waiting ON emails (next_attempt_at) WHERE status = 'pending';
