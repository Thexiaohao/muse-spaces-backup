DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  cover_key TEXT,
  topic_id INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE article_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id INTEGER NOT NULL,
  blob_key TEXT NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE article_platforms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id INTEGER NOT NULL,
  platform TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'none',
  url TEXT NOT NULL DEFAULT '',
  published_at INTEGER,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  source_url TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  heat_reason TEXT NOT NULL DEFAULT '',
  heat_score INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'inbox',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  article_id INTEGER,
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);
--> statement-breakpoint
CREATE TABLE settings (
  id INTEGER PRIMARY KEY,
  auto_enabled INTEGER NOT NULL DEFAULT 0,
  daily_limit INTEGER NOT NULL DEFAULT 2,
  schedule_note TEXT NOT NULL DEFAULT '早 8 点、晚 19:30 自动选题→写稿→配图→发头条，受每日上限约束。',
  rules TEXT NOT NULL DEFAULT '一稿多发：本地源稿为唯一母版，各平台从母版分发
先存本地再分发：文章先落本地槽位，再逐平台同步
适配不改核：各平台可调标题与封面，不改核心观点与事实
发布后回填：每平台发布后回填状态与链接，审核中/同步中及时更新',
  default_words INTEGER NOT NULL DEFAULT 1200,
  default_tone TEXT NOT NULL DEFAULT '干货',
  cover_style TEXT NOT NULL DEFAULT '编辑插画风，构图简洁，主体明确，无文字无水印'
);
--> statement-breakpoint
CREATE TABLE platform_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  platform TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_open',
  note TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
