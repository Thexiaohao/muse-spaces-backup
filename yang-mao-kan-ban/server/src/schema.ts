import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const CATEGORIES = [
  "GPT", "Gemini", "Claude", "学生福利", "开发工具", "国内羊毛",
  "住宅IP与VPS", "外卡", "其他特别福利", "科技动态",
] as const;

export const deals = sqliteTable("deals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  /** 压缩正文：一段讲清是什么、怎么领、有什么坑，展开区第一段。 */
  body: text("body").notNull().default(""),
  /** 帖子评论要点：一行一条，展开区单独成评论区，不混进正文。 */
  comments: text("comments").notNull().default(""),
  category: text("category", { enum: CATEGORIES }).notNull().default("其他特别福利"),
  grade: text("grade", { enum: ["S", "A", "B", "C", "none"] }).notNull().default("none"),
  status: text("status", {
    enum: ["pending", "claimable", "claimed", "abandoned", "expired"],
  }).notNull().default("pending"),
  verified: integer("verified", { mode: "boolean" }).notNull().default(false),
  verifyState: text("verify_state", {
    enum: ["pending", "verified", "rumor", "unverified"],
  }).notNull().default("pending"),
  researchStatus: text("research_status", {
    enum: ["none", "done", "interrupted"],
  }).notNull().default("none"),
  researchConclusion: text("research_conclusion").notNull().default(""),
  threshold: text("threshold").notNull().default(""),
  deadline: text("deadline"),
  link: text("link").notNull().default(""),
  officialLink: text("official_link").notNull().default(""),
  source: text("source").notNull().default(""),
  benefit: text("benefit").notNull().default(""),
  note: text("note").notNull().default(""),
  manualLocked: integer("manual_locked", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const dealMessages = sqliteTable("deal_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dealId: integer("deal_id").notNull(),
  role: text("role", { enum: ["user", "assistant"] }).notNull().default("user"),
  content: text("content").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

/** 深入研究/聊天请求队列：看板只发请求，研究与聊天在旁聊里进行。
 *  dealTitle/chatName 存快照，条目删了通知也能说清是哪条；dismissed 是看板横幅的关闭标记。
 *  同一条目研究/聊天共用同一个旁聊名，故同一时刻至多一条 pending（0011 部分唯一索引），
 *  横幅也只保留最新一条；chatId 是旁聊真建好后回写的侧聊 id，没它不许标 done。 */
export const sideRequests = sqliteTable("side_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dealId: integer("deal_id").notNull(),
  dealTitle: text("deal_title").notNull().default(""),
  chatName: text("chat_name").notNull().default(""),
  chatId: text("chat_id").notNull().default(""),
  kind: text("kind", { enum: ["research", "chat"] }).notNull().default("research"),
  status: text("status", { enum: ["pending", "done", "failed"] }).notNull().default("pending"),
  dismissed: integer("dismissed", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

/** 查重库：条目删掉/清理掉后指纹还留 90 天，巡查再报同一条不会复活。
 *  fingerprint 是规范化后的链接、标题或语义指纹（产品+档位+福利形态）；
 *  dealId 为空表示条目已不在看板上。已领取/已放弃是终局：其指纹 permanent，
 *  不受 90 天限制，terminalStatus 记是哪种终局，换来源换标题写法也拦得住。 */
export const seenFingerprints = sqliteTable("seen_fingerprints", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  fingerprint: text("fingerprint").notNull().unique(),
  kind: text("kind", { enum: ["link", "title", "semantic"] }).notNull().default("title"),
  dealId: integer("deal_id"),
  title: text("title").notNull().default(""),
  category: text("category").notNull().default(""),
  permanent: integer("permanent", { mode: "boolean" }).notNull().default(false),
  terminalStatus: text("terminal_status", { enum: ["claimed", "abandoned", ""] }).notNull().default(""),
  hits: integer("hits").notNull().default(1),
  firstSeenAt: integer("first_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

/** 推荐反馈：用户点「减少推荐」(less) /「多推荐」(more) 的记录，一条至多一条，
 *  重复点同方向取消、点反方向切换。category/keywords/title 存快照，
 *  条目日后删掉偏好也还在，巡查读 getFeedbackPreferences 据此少报/多报同类。
 *  less 只隐藏该条目本身，不是已放弃终局，不写语义指纹拦截同产品不同福利。 */
export const feedback = sqliteTable("feedback", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  dealId: integer("deal_id").notNull().unique(),
  direction: text("direction", { enum: ["less", "more"] }).notNull(),
  category: text("category").notNull().default(""),
  /** 产品关键词，逗号分隔（如 chatgpt,codex）。 */
  keywords: text("keywords").notNull().default(""),
  title: text("title").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});
