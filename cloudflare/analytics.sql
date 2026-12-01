CREATE TABLE IF NOT EXISTS daily_counts (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event)
) WITHOUT ROWID;
CREATE VIEW IF NOT EXISTS totals AS
  SELECT event, SUM(total) AS total FROM daily_counts GROUP BY event;
