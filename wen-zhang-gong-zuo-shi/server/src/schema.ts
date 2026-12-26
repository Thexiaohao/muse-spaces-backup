import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const PLATFORMS = [
  "wechat",
  "toutiao",
  "baijia",
  "zhihu",
  "xiaohongshu",
  "weibo",
  "bilibili",
  "local",
] as const;
export type PlatformKey = (typeof PLATFORMS)[number];

export const PUBLISH_STATUSES = [
  "none",
  "pending_publish",
  "published",
  "reviewing",
  "syncing",
  "pending_open",
] as const;
export type PublishStatus = (typeof PUBLISH_STATUSES)[number];

export const ACCOUNT_STATUSES = ["pending_open", "open", "reviewing", "disabled"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const LOGIN_STATES = ["unknown", "confirmed", "expired"] as const;
export type LoginState = (typeof LOGIN_STATES)[number];

export const STAGES = [
  "collect","select","write","image","qc","gemini_review","human_review","publish","retro",
] as const;
export type Stage = (typeof STAGES)[number];

export const articles = sqliteTable("articles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  summary: text("summary").notNull().default(""),
  coverKey: text("cover_key"),
  tone: text("tone").notNull().default("干货"),
  origin: text("origin").notNull().default("手动"),
  tags: text("tags").notNull().default(""),
  channel: text("channel").notNull().default(""),
  qc: text("qc").notNull().default(""),
  /** 草稿先行例外标记：服务端专用不可编辑字段，客户端无入口改；Gemini 成稿回填覆盖后清零。 */
  draftFirst: integer("draft_first").notNull().default(0),
  topicId: integer("topic_id"),
  stage: text("stage", { enum: STAGES }).notNull().default("collect"),
  geminiPickReason: text("gemini_pick_reason").notNull().default(""),
  qcRed: text("qc_red").notNull().default(""),
  qcVerdict: text("qc_verdict").notNull().default(""),
  geminiReviewStatus: text("gemini_review_status").notNull().default("pending"),
  geminiReviewReason: text("gemini_review_reason").notNull().default(""),
  geminiReviewDiff: text("gemini_review_diff").notNull().default(""),
  humanReviewStatus: text("human_review_status").notNull().default("pending"),
  rejectReason: text("reject_reason").notNull().default(""),
  /** 审核 5 秒撤销快照：服务端专用，存审核前 stage/状态/打回原因/头条槽位状态 JSON。 */
  reviewUndo: text("review_undo").notNull().default(""),
  reviewUndoAt: integer("review_undo_at", { mode: "timestamp_ms" }),
  publishPlan: text("publish_plan").notNull().default(""),
  retroNote: text("retro_note").notNull().default(""),
  retroMetrics: text("retro_metrics").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const articleImages = sqliteTable("article_images", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id").notNull(),
  blobKey: text("blob_key").notNull(),
  caption: text("caption").notNull().default(""),
  kind: text("kind").notNull().default("body"),
  source: text("source").notNull().default(""),
  sort: integer("sort").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const articlePlatforms = sqliteTable("article_platforms", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id").notNull(),
  platform: text("platform", { enum: PLATFORMS }).notNull(),
  status: text("status", { enum: PUBLISH_STATUSES }).notNull().default("none"),
  url: text("url").notNull().default(""),
  publishedAt: integer("published_at", { mode: "timestamp_ms" }),
  backfilledAt: integer("backfilled_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const topics = sqliteTable("topics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  sourceUrl: text("source_url").notNull().default(""),
  sourceName: text("source_name").notNull().default(""),
  heatReason: text("heat_reason").notNull().default(""),
  /** 选题分类：实操教程/工具玩法/热点解读/生活消费/科技数码/羊毛优惠/其他。羊毛只占小部分。 */
  category: text("category").notNull().default(""),
  heatScore: integer("heat_score").notNull().default(0),
  timelinessScore: integer("timeliness_score").notNull().default(0),
  sourceScore: integer("source_score").notNull().default(0),
  geminiStatus: text("gemini_status").notNull().default("none"),
  geminiReason: text("gemini_reason").notNull().default(""),
  batchId: integer("batch_id"),
  status: text("status", { enum: ["inbox", "adopted", "ignored"] })
    .notNull()
    .default("inbox"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["run", "auto", "patrol"] }).notNull(),
  status: text("status", { enum: ["running", "done", "failed"] }).notNull(),
  detail: text("detail").notNull().default(""),
  progressStage: text("progress_stage").notNull().default(""),
  articleId: integer("article_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
});

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  autoEnabled: integer("auto_enabled").notNull().default(1),
  /** 人工审核默认关：全自动直发，不用用户审核；只有用户自己在平台页打开才进待审队列。 */
  reviewEnabled: integer("review_enabled").notNull().default(0),
  dailyLimit: integer("daily_limit").notNull().default(2),
  scheduleNote: text("schedule_note")
    .notNull()
    .default("默认一天两篇早晚报（早 8 点、晚 19:30），可弹性增减、不写死；每日上限只约束头条首发。"),
  rules: text("rules")
    .notNull()
    .default(
      "全自动：默认全自动开、人工审核关，系统自动选稿、写稿、配图、质检、复查，写完进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用手动复制/回填\n选题：实操/工具/玩法/热点/生活为主，羊毛优惠只占小部分，不做只薅羊毛的账号；正文不贴外链\n主任务发布：写完进待主任务发布队列，主任务领取后上传发头条首发（每日上限内，超上限排队下一轮发），发完回填链接；未真发不标已发布，登录失效停发并提示本人登录，登录后主任务再上传发布\nAI 声明：不标 AI 辅助生成；仅平台强制弹声明且图片确为 AI 生成时，勾图片 AI 生成\n时序：头条首发 72 小时后再同步其他平台；其他平台另备不同稿，不原样群发\n平台：以有收益为准，活动页由助手判断是否参加；必须配图，无配图不发",
    ),
  defaultWords: integer("default_words").notNull().default(1200),
  defaultTone: text("default_tone").notNull().default("干货"),
  coverStyle: text("cover_style")
    .notNull()
    .default("编辑插画风，构图简洁，主体明确，无文字无水印"),
});

export const platformAccounts = sqliteTable("platform_accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  platform: text("platform", { enum: PLATFORMS }).notNull(),
  status: text("status", { enum: ACCOUNT_STATUSES }).notNull().default("pending_open"),
  note: text("note").notNull().default(""),
  loginState: text("login_state", { enum: LOGIN_STATES }).notNull().default("unknown"),
  loginCheckedAt: integer("login_checked_at", { mode: "timestamp_ms" }),
  realnameStatus: text("realname_status").notNull().default("待确认"),
  revenueNote: text("revenue_note").notNull().default("待确认"),
  nextStep: text("next_step").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const articleEvents = sqliteTable("article_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  articleId: integer("article_id").notNull(),
  stage: text("stage", { enum: STAGES }).notNull(),
  actor: text("actor").notNull().default(""),
  verdict: text("verdict").notNull().default(""),
  evidence: text("evidence").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const selectionBatches = sqliteTable("selection_batches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  status: text("status").notNull().default("pending"),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
});
