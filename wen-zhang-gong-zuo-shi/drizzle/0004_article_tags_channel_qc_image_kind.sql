ALTER TABLE articles ADD COLUMN tags TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN channel TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN qc TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE article_images ADD COLUMN kind TEXT NOT NULL DEFAULT 'body';
--> statement-breakpoint
ALTER TABLE article_images ADD COLUMN source TEXT NOT NULL DEFAULT '';
