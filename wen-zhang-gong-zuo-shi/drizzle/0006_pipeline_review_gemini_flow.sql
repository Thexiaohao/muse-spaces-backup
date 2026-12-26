ALTER TABLE articles ADD COLUMN stage TEXT NOT NULL DEFAULT 'collect';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN gemini_pick_reason TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN qc_red TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN qc_verdict TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN gemini_review_status TEXT NOT NULL DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN gemini_review_reason TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN gemini_review_diff TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN human_review_status TEXT NOT NULL DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN reject_reason TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN publish_plan TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN retro_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN retro_metrics TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE topics ADD COLUMN timeliness_score INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE topics ADD COLUMN source_score INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE topics ADD COLUMN gemini_status TEXT NOT NULL DEFAULT 'none';
--> statement-breakpoint
ALTER TABLE topics ADD COLUMN gemini_reason TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE topics ADD COLUMN batch_id INTEGER;
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN progress_stage TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN review_enabled INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE TABLE article_events (id INTEGER PRIMARY KEY AUTOINCREMENT, article_id INTEGER NOT NULL, stage TEXT NOT NULL, actor TEXT NOT NULL DEFAULT '', verdict TEXT NOT NULL DEFAULT '', evidence TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE selection_batches (id INTEGER PRIMARY KEY AUTOINCREMENT, status TEXT NOT NULL DEFAULT 'pending', note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, finished_at INTEGER);
