CREATE TABLE side_requests (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  deal_id integer NOT NULL,
  kind text NOT NULL DEFAULT 'research',
  status text NOT NULL DEFAULT 'pending',
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
