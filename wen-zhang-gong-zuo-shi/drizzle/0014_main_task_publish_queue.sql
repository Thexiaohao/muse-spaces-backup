INSERT INTO article_events (article_id, stage, actor, verdict, evidence, created_at)
SELECT article_id, 'publish', '主任务', '待主任务发布：空间上传任务已取消，回到队列由主任务上传（不再弹审批）', '改成主任务上传：空间不再自行派发上传任务，未真发不标已发布', CAST(strftime('%s', 'now') AS INTEGER) * 1000
FROM article_platforms
WHERE platform = 'toutiao' AND status = 'syncing';
--> statement-breakpoint
UPDATE article_platforms
SET status = 'pending_publish', updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE platform = 'toutiao' AND status = 'syncing';
--> statement-breakpoint
UPDATE tasks
SET status = 'failed',
    detail = '主任务上传改造：空间上传任务已取消，文章回待主任务发布队列，由主任务上传发布（不再弹审批）',
    finished_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE status = 'running' AND detail LIKE '%自动发布%';
--> statement-breakpoint
UPDATE settings
SET rules = replace(replace(replace(rules,
  '写完直接自动发布到头条', '写完进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批）'),
  '自动发布：写完自动发头条首发（每日上限内，超上限自动排队下一轮发），发完自动回填链接', '主任务发布：写完进待主任务发布队列，主任务领取后上传发头条首发（每日上限内，超上限排队下一轮发），发完回填链接'),
  '登录后系统再自动发', '登录后主任务再上传发布');
