CREATE TABLE deals_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '其他',
  grade TEXT NOT NULL DEFAULT 'none',
  status TEXT NOT NULL DEFAULT 'pending',
  verified INTEGER NOT NULL DEFAULT 0,
  threshold TEXT NOT NULL DEFAULT '',
  deadline TEXT,
  link TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  benefit TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  manual_locked INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO deals_new (id, title, summary, category, grade, status, verified, threshold, deadline, link, source, benefit, note, manual_locked, created_at, updated_at)
SELECT id, title, benefit, '其他', 'none',
  CASE status WHEN 'done' THEN 'claimed' WHEN 'expired' THEN 'expired' ELSE 'claimable' END,
  CASE status WHEN 'todo' THEN 0 ELSE 1 END,
  '', deadline, link, platform, benefit, note, 0, created_at, created_at
FROM deals;
--> statement-breakpoint
DROP TABLE deals;
--> statement-breakpoint
ALTER TABLE deals_new RENAME TO deals;
--> statement-breakpoint
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);
