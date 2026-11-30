-- Current alert state per target (one row each).
CREATE TABLE IF NOT EXISTS state (
  target TEXT PRIMARY KEY,
  fails INTEGER NOT NULL DEFAULT 0,
  alerted INTEGER NOT NULL DEFAULT 0,
  last_latency INTEGER,
  last_check TEXT
);

-- Every check of the last hour, for the per-minute bars. The cron deletes rows older than 60 min.
CREATE TABLE IF NOT EXISTS checks (
  target TEXT NOT NULL,
  ts TEXT NOT NULL,
  ok INTEGER NOT NULL,
  latency INTEGER NOT NULL,
  PRIMARY KEY (target, ts)
);

-- One row per target per UTC day, upserted on every check. The page reads at most 90 rows per target.
CREATE TABLE IF NOT EXISTS daily (
  target TEXT NOT NULL,
  day TEXT NOT NULL,
  total INTEGER NOT NULL,
  ok INTEGER NOT NULL,
  PRIMARY KEY (target, day)
);
