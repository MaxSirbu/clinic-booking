-- One-time links for choosing a password: for new specialists and for forgotten passwords.
CREATE TABLE password_links (
  token_hash bytea PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE INDEX password_links_user ON password_links (user_id);
