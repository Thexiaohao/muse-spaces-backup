UPDATE article_events SET verdict = replace(verdict, '人工审核通过，停待发布', '人工审核通过，自动发布'), evidence = replace(evidence, '头条可发，去发布页真发后回填链接', '审核通过自动发布到头条，不用手动发') WHERE verdict LIKE '%停待发布%';
--> statement-breakpoint
UPDATE article_events SET verdict = replace(verdict, '绿灯免审（人工审核关）：直达发布，停待发布', '绿灯免审（人工审核关）：自动发布') WHERE verdict LIKE '%停待发布%';
