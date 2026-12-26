ALTER TABLE articles ADD COLUMN review_undo TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN review_undo_at INTEGER;
