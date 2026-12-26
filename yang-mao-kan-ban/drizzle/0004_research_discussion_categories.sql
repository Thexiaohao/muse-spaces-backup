ALTER TABLE deals ADD COLUMN research_status TEXT NOT NULL DEFAULT 'none';
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN research_conclusion TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN verify_state TEXT NOT NULL DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE deals ADD COLUMN official_link TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE deal_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deal_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
UPDATE deals SET verify_state = CASE WHEN verified = 1 THEN 'verified' ELSE 'pending' END;
--> statement-breakpoint
UPDATE deals SET category = CASE
  WHEN category IN ('GPT','Gemini','Claude','学生福利','开发工具','国内羊毛','住宅IP与VPS','外卡','其他特别福利','科技动态') THEN category
  WHEN category IN ('Cursor','Windsurf','GitHub','域名','邮箱','软件订阅') THEN '开发工具'
  WHEN category = '云服务器' THEN '住宅IP与VPS'
  WHEN category = '银行支付' THEN '外卡'
  WHEN category = '学习教育' THEN '学生福利'
  WHEN category IN ('外卖餐饮','电商购物','出行','影音娱乐','通讯流量','游戏','豆包','千问','即梦') THEN '国内羊毛'
  ELSE '其他特别福利'
END;
