ALTER TABLE patients
  -- Only for the clinic. The patient never sees these two.
  ADD COLUMN notes text NOT NULL DEFAULT '',
  ADD COLUMN tags text[] NOT NULL DEFAULT '{}',
  -- Set when the patient asked the clinic to forget them. Visits stay, without a name.
  ADD COLUMN erased_at timestamptz;

ALTER TABLE appointments
  -- What the specialist recommends after the visit. The patient reads it with their link.
  ADD COLUMN recommendations text NOT NULL DEFAULT '';
CREATE INDEX appointments_patient ON appointments (patient_id, starts_at);
