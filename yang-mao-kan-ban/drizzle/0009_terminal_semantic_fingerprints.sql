ALTER TABLE seen_fingerprints ADD COLUMN permanent integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE seen_fingerprints ADD COLUMN terminal_status text NOT NULL DEFAULT '';
