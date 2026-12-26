import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// 总站入口空间（液态玻璃精简版）数据表，初始为空：
// topics 选题库 / tones 自定义语气（6 预设在代码里，表里存覆盖与自定义）
// drafts 一句话生成的草稿 / publish_items 9 平台辅助发布包队列
// gen_tasks 生成任务队列（agent 用 listPendingGenTasks 拉取、updateGenTask 回填）
// daily_tools 日抛趣玩每日额度卡

export const topics = sqliteTable("topics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const tones = sqliteTable("tones", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // 预设语气的 key（干货/种草/…）表示对预设的覆盖；自定义语气 key 为空
  presetKey: text("preset_key").notNull().default(""),
  name: text("name").notNull(),
  prompt: text("prompt").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const drafts = sqliteTable("drafts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  kind: text("kind", { enum: ["graphic", "video", "article", "set", "music"] })
    .notNull()
    .default("graphic"),
  tone: text("tone").notNull().default(""),
  platforms: text("platforms").notNull().default("[]"),
  body: text("body").notNull().default(""),
  tags: text("tags").notNull().default(""),
  // ai = AI 生成；template = 模板生成/降级，界面上明确标注
  source: text("source", { enum: ["ai", "template", "manual"] })
    .notNull()
    .default("manual"),
  requirement: text("requirement").notNull().default(""),
  // 生成通道：muse/template 已接入；flow/gemini/gpt/byte 未接入（诚实标注）
  channel: text("channel").notNull().default("muse"),
  // Draft-First 审核硬卡点：pending 未审核不得入发布队列；approved 已放行
  reviewStatus: text("review_status", { enum: ["pending", "approved"] })
    .notNull()
    .default("pending"),
  // 结构化产物 JSON：分镜 shots / 套图 pages / 音乐 music
  extra: text("extra").notNull().default("{}"),
  refBlobKeys: text("ref_blob_keys").notNull().default("[]"),
  imgMode: text("img_mode").notNull().default("style_transfer"),
  strength: integer("strength").notNull().default(60),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const publishItems = sqliteTable("publish_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  draftId: integer("draft_id").notNull().default(0),
  platform: text("platform").notNull(),
  title: text("title").notNull().default(""),
  body: text("body").notNull().default(""),
  tags: text("tags").notNull().default(""),
  status: text("status", { enum: ["pending", "copied", "published"] })
    .notNull()
    .default("pending"),
  publishedUrl: text("published_url").notNull().default(""),
  coverRatio: text("cover_ratio").notNull().default(""),
  variantNote: text("variant_note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const genTasks = sqliteTable("gen_tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  prompt: text("prompt").notNull(),
  channel: text("channel", { enum: ["text", "image", "music"] })
    .notNull()
    .default("text"),
  status: text("status", { enum: ["pending", "running", "done", "failed"] })
    .notNull()
    .default("pending"),
  resultText: text("result_text").notNull().default(""),
  resultBlobKey: text("result_blob_key").notNull().default(""),
  error: text("error").notNull().default(""),
  provider: text("provider").notNull().default("muse"),
  attempt: integer("attempt").notNull().default(0),
  fallbackNote: text("fallback_note").notNull().default(""),
  checkpoint: text("checkpoint").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const dailyTools = sqliteTable("daily_tools", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  quota: text("quota").notNull().default(""),
  billing: text("billing").notNull().default(""),
  verdict: text("verdict").notNull().default(""),
  url: text("url").notNull().default(""),
  usedCount: integer("used_count").notNull().default(0),
  usedDate: text("used_date").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
