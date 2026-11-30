-- Contributions to Skate Hotspot. One row per submission.
-- No names, emails, IP addresses or exact timestamps are stored (see DATA.md).
CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  -- SHA-256 of the contributor token kept in the contributor's browser. The token itself is never stored.
  contributor_hash TEXT NOT NULL,
  -- Copied out of the submission for querying; the full validated submission is in `body`.
  created_month TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  knowledge_version TEXT NOT NULL,
  body TEXT NOT NULL
);

CREATE INDEX submissions_contributor ON submissions (contributor_hash);
