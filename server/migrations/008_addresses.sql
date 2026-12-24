-- A clinic can work in more than one place, so patients are told where their specialist is.
ALTER TABLE specialists ADD COLUMN address text NOT NULL DEFAULT '';
