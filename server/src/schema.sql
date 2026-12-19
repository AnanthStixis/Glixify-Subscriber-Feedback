CREATE TABLE IF NOT EXISTS feedback_responses (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  answers     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_feedback_email ON feedback_responses (lower(email));

-- People we invite to give feedback. Each gets a unique, unguessable token that forms their feedback link.
CREATE TABLE IF NOT EXISTS invitees (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL,
  token         TEXT NOT NULL UNIQUE,
  email_status  TEXT NOT NULL DEFAULT 'pending',   -- pending | sent | failed
  sent_at       TIMESTAMPTZ,
  send_count    INT NOT NULL DEFAULT 0,
  last_error    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_invitee_email ON invitees (lower(email));

-- Link a response to the invitee that submitted it (one response per invitee).
ALTER TABLE feedback_responses ADD COLUMN IF NOT EXISTS invitee_id INT REFERENCES invitees(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_feedback_invitee ON feedback_responses (invitee_id) WHERE invitee_id IS NOT NULL;
