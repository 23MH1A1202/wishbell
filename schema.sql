CREATE TABLE IF NOT EXISTS reminders (
  endpoint TEXT NOT NULL, tag TEXT NOT NULL, sub TEXT NOT NULL,
  at INTEGER NOT NULL, expires INTEGER NOT NULL,
  title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL,
  locked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (endpoint, tag)
);
CREATE INDEX IF NOT EXISTS reminders_at ON reminders (at);
CREATE TABLE IF NOT EXISTS sent (
  endpoint TEXT NOT NULL, tag TEXT NOT NULL, expires INTEGER NOT NULL,
  PRIMARY KEY (endpoint, tag)
);
