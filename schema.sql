-- Current alert state per target (one row each).
CREATE TABLE IF NOT EXISTS state (
  target TEXT PRIMARY KEY,
  fails INTEGER NOT NULL DEFAULT 0,
  alerted INTEGER NOT NULL DEFAULT 0,
  last_latency INTEGER,
  last_check TEXT
);

-- One row per target per UTC day, upserted on every check. The page reads at most 90 rows per target.
CREATE TABLE IF NOT EXISTS daily (
  target TEXT NOT NULL,
  day TEXT NOT NULL,
  total INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  PRIMARY KEY (target, day)
);
