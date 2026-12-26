ALTER TABLE drafts ADD COLUMN channel TEXT NOT NULL DEFAULT 'muse';
--> statement-breakpoint
ALTER TABLE drafts ADD COLUMN review_status TEXT NOT NULL DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE drafts ADD COLUMN extra TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE drafts ADD COLUMN ref_blob_keys TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE drafts ADD COLUMN img_mode TEXT NOT NULL DEFAULT 'style_transfer';
--> statement-breakpoint
ALTER TABLE drafts ADD COLUMN strength INTEGER NOT NULL DEFAULT 60;
--> statement-breakpoint
ALTER TABLE publish_items ADD COLUMN cover_ratio TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE publish_items ADD COLUMN variant_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE gen_tasks ADD COLUMN provider TEXT NOT NULL DEFAULT 'muse';
--> statement-breakpoint
ALTER TABLE gen_tasks ADD COLUMN attempt INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE gen_tasks ADD COLUMN fallback_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE gen_tasks ADD COLUMN checkpoint TEXT NOT NULL DEFAULT '';
