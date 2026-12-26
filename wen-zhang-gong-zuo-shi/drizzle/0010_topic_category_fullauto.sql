ALTER TABLE topics ADD COLUMN category TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE settings SET rules = replace(rules, '分工：题材助手提，Gemini 选稿、写稿、润稿；Muse 不写文案，只质检', '全自动：系统自动选稿、写稿、配图、质检、复查，你只审通过/打回，不用复制回填
选题：实操/工具/玩法/热点/生活为主，羊毛优惠只占小部分，不做只薅羊毛的账号；正文不贴外链') WHERE rules LIKE '%Gemini 选稿%';
