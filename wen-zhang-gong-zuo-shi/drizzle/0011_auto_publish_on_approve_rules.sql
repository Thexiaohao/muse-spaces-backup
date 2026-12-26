UPDATE settings SET rules = replace(rules, '你只审通过/打回，不用复制回填', '你只审通过/打回，审核通过自动发布到头条，不用手动复制/回填');
--> statement-breakpoint
UPDATE settings SET rules = replace(rules, '真发布：未真发不标已发布；已发布必须回填链接或明确回填确认，登录失效停发并提示本人登录', '自动发布：审核通过自动发头条首发，发完自动回填链接；未真发不标已发布，登录失效停发并提示本人登录，登录后系统再自动发');
