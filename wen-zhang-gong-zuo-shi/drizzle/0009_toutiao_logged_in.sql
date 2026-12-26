INSERT INTO platform_accounts (platform, status, login_state, login_checked_at, updated_at)
SELECT 'toutiao', 'open', 'confirmed',
  CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE NOT EXISTS (SELECT 1 FROM platform_accounts WHERE platform = 'toutiao');
--> statement-breakpoint
UPDATE platform_accounts
SET status = 'open',
  login_state = 'confirmed',
  login_checked_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000,
  updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE platform = 'toutiao';
