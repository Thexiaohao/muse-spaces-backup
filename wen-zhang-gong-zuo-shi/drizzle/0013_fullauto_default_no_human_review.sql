UPDATE settings SET auto_enabled = 1, review_enabled = 0 WHERE id = 1;
--> statement-breakpoint
UPDATE settings SET rules = replace(rules, '你只审通过/打回，审核通过自动发布到头条，不用手动复制/回填', '写完直接自动发布到头条，不用你审核、不用手动复制/回填') WHERE id = 1;
--> statement-breakpoint
UPDATE settings SET rules = replace(rules, '系统自动选稿、写稿、配图、质检、复查，', '默认全自动开、人工审核关，系统自动选稿、写稿、配图、质检、复查，') WHERE id = 1 AND rules NOT LIKE '%人工审核关%';
--> statement-breakpoint
UPDATE settings SET rules = replace(rules, '自动发布：审核通过自动发头条首发，发完自动回填链接', '自动发布：写完自动发头条首发（每日上限内，超上限自动排队下一轮发），发完自动回填链接') WHERE id = 1;
