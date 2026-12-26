CREATE TABLE seen_fingerprints (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  fingerprint text NOT NULL,
  kind text NOT NULL DEFAULT 'title',
  deal_id integer,
  title text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  hits integer NOT NULL DEFAULT 1,
  first_seen_at integer NOT NULL,
  last_seen_at integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX seen_fingerprints_fingerprint_idx ON seen_fingerprints (fingerprint);
--> statement-breakpoint
ALTER TABLE side_requests ADD COLUMN deal_title text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE side_requests ADD COLUMN chat_name text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE side_requests ADD COLUMN dismissed integer NOT NULL DEFAULT 0;
