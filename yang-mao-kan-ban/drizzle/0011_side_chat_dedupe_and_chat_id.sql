ALTER TABLE side_requests ADD chat_id text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE side_requests SET status = 'failed', dismissed = 1
WHERE status = 'pending'
  AND EXISTS (
    SELECT 1 FROM side_requests AS newer
    WHERE newer.deal_id = side_requests.deal_id AND newer.id > side_requests.id
  );
--> statement-breakpoint
UPDATE side_requests SET status = 'failed', dismissed = 1
WHERE status = 'pending'
  AND id NOT IN (SELECT MAX(id) FROM side_requests WHERE status = 'pending' GROUP BY deal_id);
--> statement-breakpoint
UPDATE side_requests SET dismissed = 1
WHERE dismissed = 0
  AND id NOT IN (SELECT MAX(id) FROM side_requests WHERE dismissed = 0 GROUP BY deal_id);
--> statement-breakpoint
CREATE UNIQUE INDEX side_requests_one_pending_per_deal
ON side_requests (deal_id) WHERE status = 'pending';
