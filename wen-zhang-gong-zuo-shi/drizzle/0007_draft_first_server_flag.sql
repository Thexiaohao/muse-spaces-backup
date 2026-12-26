ALTER TABLE articles ADD COLUMN draft_first INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE articles SET draft_first = 1 WHERE channel LIKE '%草稿先行例外%';
