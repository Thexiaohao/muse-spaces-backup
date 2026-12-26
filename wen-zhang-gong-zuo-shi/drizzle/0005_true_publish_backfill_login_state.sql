ALTER TABLE article_platforms ADD COLUMN backfilled_at INTEGER;
--> statement-breakpoint
ALTER TABLE platform_accounts ADD COLUMN login_state TEXT NOT NULL DEFAULT 'unknown';
--> statement-breakpoint
ALTER TABLE platform_accounts ADD COLUMN login_checked_at INTEGER;
--> statement-breakpoint
ALTER TABLE platform_accounts ADD COLUMN realname_status TEXT NOT NULL DEFAULT '待确认';
--> statement-breakpoint
ALTER TABLE platform_accounts ADD COLUMN revenue_note TEXT NOT NULL DEFAULT '待确认';
--> statement-breakpoint
ALTER TABLE platform_accounts ADD COLUMN next_step TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE settings SET auto_enabled = 1 WHERE id = 1;
--> statement-breakpoint
UPDATE settings SET schedule_note = '默认一天两篇早晚报（早 8 点、晚 19:30），可弹性增减、不写死；每日上限只约束头条首发。' WHERE id = 1 AND schedule_note = '早 8 点、晚 19:30 自动选题→写稿→配图→发头条，受每日上限约束。';
--> statement-breakpoint
UPDATE settings SET rules = '分工：题材助手提，Gemini 选稿、写稿、润稿；Muse 不写文案，只质检
真发布：未真发不标已发布；已发布必须回填链接或明确回填确认，登录失效停发并提示本人登录
AI 声明：不标 AI 辅助生成；仅平台强制弹声明且图片确为 AI 生成时，勾图片 AI 生成
时序：头条首发 72 小时后再同步其他平台；其他平台另备不同稿，不原样群发
平台：以有收益为准，活动页由助手判断是否参加；必须配图，无配图不发' WHERE id = 1 AND rules LIKE '一稿多发%';
