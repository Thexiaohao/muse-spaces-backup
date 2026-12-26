ALTER TABLE articles ADD COLUMN tone TEXT NOT NULL DEFAULT '干货';
--> statement-breakpoint
ALTER TABLE articles ADD COLUMN origin TEXT NOT NULL DEFAULT '手动';
--> statement-breakpoint
UPDATE settings SET daily_limit = 2, schedule_note = '早 8 点、晚 19:30 自动选题→写稿→配图→发头条，受每日上限约束。', default_tone = '干货' WHERE id = 1 AND daily_limit = 1;
