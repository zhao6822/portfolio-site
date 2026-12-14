CREATE TABLE IF NOT EXISTS visitor_links (
  id TEXT PRIMARY KEY,
  digest TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  works TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  expiresAt TEXT
);
CREATE TABLE IF NOT EXISTS view_totals (
  link_id TEXT NOT NULL,
  work_id TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (link_id, work_id)
);
