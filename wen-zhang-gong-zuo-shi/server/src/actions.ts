import {
  defineAction,
  TOOL_WEB_SEARCH_RESULT_SCHEMA,
  z,
  type ActionsModule,
  type Ctx,
} from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const platformEnum = z.enum(schema.PLATFORMS);
const publishStatusEnum = z.enum(schema.PUBLISH_STATUSES);
const accountStatusEnum = z.enum(schema.ACCOUNT_STATUSES);
const loginStateEnum = z.enum(schema.LOGIN_STATES);
const stageEnum = z.enum(schema.STAGES);

const slotSchema = z.object({
  platform: platformEnum,
  status: publishStatusEnum,
  url: z.string(),
  publishedAt: z.string().nullable(),
  backfilledAt: z.string().nullable(),
});

const articleSchema = z.object({
  id: z.number(),
  title: z.string(),
  body: z.string(),
  summary: z.string(),
  coverUrl: z.string().nullable(),
  tone: z.string(),
  origin: z.string(),
  tags: z.string(),
  channel: z.string(),
  qc: z.string(),
  topicId: z.number().nullable(),
  stage: stageEnum,
  geminiPickReason: z.string(),
  qcRed: z.string(),
  qcVerdict: z.string(),
  geminiReviewStatus: z.string(),
  geminiReviewReason: z.string(),
  geminiReviewDiff: z.string(),
  humanReviewStatus: z.string(),
  rejectReason: z.string(),
  publishPlan: z.string(),
  retroNote: z.string(),
  retroMetrics: z.string(),
  light: z.enum(["green", "yellow", "red"]),
  lightReason: z.string(),
  draftFirst: z.boolean(),
  publishBlockers: z.array(z.string()),
  events: z.array(z.object({
    id: z.number(), stage: stageEnum, actor: z.string(), verdict: z.string(),
    evidence: z.string(), createdAt: z.string(),
  })),
  images: z.array(
    z.object({
      id: z.number(),
      url: z.string(),
      caption: z.string(),
      kind: z.string(),
      source: z.string(),
    }),
  ),
  slots: z.array(slotSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const topicSchema = z.object({
  id: z.number(),
  title: z.string(),
  sourceUrl: z.string(),
  sourceName: z.string(),
  heatReason: z.string(),
  category: z.string(),
  heatScore: z.number(),
  timelinessScore: z.number(),
  sourceScore: z.number(),
  compositeScore: z.number(),
  geminiStatus: z.string(),
  geminiReason: z.string(),
  batchId: z.number().nullable(),
  status: z.enum(["inbox", "adopted", "ignored"]),
  createdAt: z.string(),
});

const taskSchema = z.object({
  id: z.number(),
  kind: z.enum(["run", "auto", "patrol"]),
  status: z.enum(["running", "done", "failed"]),
  detail: z.string(),
  progressStage: z.string(),
  articleId: z.number().nullable(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
});

const settingsSchema = z.object({
  autoEnabled: z.boolean(),
  reviewEnabled: z.boolean(),
  dailyLimit: z.number(),
  scheduleNote: z.string(),
  rules: z.string(),
  defaultWords: z.number(),
  defaultTone: z.string(),
  coverStyle: z.string(),
});

type Db = ReturnType<Ctx["db"]>;

async function ensureSeed(ctx: Ctx) {
  const db = ctx.db<typeof schema>() as Db;
  const existing = await db.select().from(schema.settings).limit(1);
  if (existing.length === 0) {
    await db.insert(schema.settings).values({ id: 1 });
  }
  const accounts = await db.select().from(schema.platformAccounts);
  const have = new Set(accounts.map((a) => a.platform));
  for (const platform of schema.PLATFORMS) {
    if (!have.has(platform)) {
      await db.insert(schema.platformAccounts).values({
        platform,
        status: platform === "local" ? "open" : "pending_open",
      });
    }
  }
}

async function loadSettings(ctx: Ctx) {
  await ensureSeed(ctx);
  const db = ctx.db<typeof schema>();
  const [row] = await db.select().from(schema.settings).limit(1);
  if (!row) throw new Error("设置初始化失败");
  return row;
}

function settingsOut(row: typeof schema.settings.$inferSelect) {
  return {
    autoEnabled: row.autoEnabled === 1,
    reviewEnabled: row.reviewEnabled === 1,
    dailyLimit: row.dailyLimit,
    scheduleNote: row.scheduleNote,
    rules: row.rules,
    defaultWords: row.defaultWords,
    defaultTone: row.defaultTone,
    coverStyle: row.coverStyle,
  };
}

async function ensureSlots(ctx: Ctx, articleId: number) {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.articlePlatforms)
    .where(eq(schema.articlePlatforms.articleId, articleId));
  const have = new Set(rows.map((r) => r.platform));
  for (const platform of schema.PLATFORMS) {
    if (!have.has(platform)) {
      await db.insert(schema.articlePlatforms).values({
        articleId,
        platform,
        status: "none",
        publishedAt: null,
      });
    }
  }
}

async function articleOut(ctx: Ctx, row: typeof schema.articles.$inferSelect, reviewEnabled = false) {
  const db = ctx.db<typeof schema>();
  const images = await db
    .select()
    .from(schema.articleImages)
    .where(eq(schema.articleImages.articleId, row.id))
    .orderBy(asc(schema.articleImages.sort), asc(schema.articleImages.id));
  const slots = await db
    .select()
    .from(schema.articlePlatforms)
    .where(eq(schema.articlePlatforms.articleId, row.id));
  const slotByPlatform = new Map(slots.map((s) => [s.platform, s]));
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    summary: row.summary,
    coverUrl: row.coverKey ? await ctx.blobs.getUrl(row.coverKey) : null,
    tone: row.tone,
    origin: row.origin,
    tags: row.tags,
    channel: row.channel,
    qc: row.qc,
    topicId: row.topicId,
    stage: row.stage,
    geminiPickReason: row.geminiPickReason,
    qcRed: row.qcRed,
    qcVerdict: row.qcVerdict,
    geminiReviewStatus: row.geminiReviewStatus,
    geminiReviewReason: row.geminiReviewReason,
    geminiReviewDiff: row.geminiReviewDiff,
    humanReviewStatus: row.humanReviewStatus,
    rejectReason: row.rejectReason,
    publishPlan: row.publishPlan,
    retroNote: row.retroNote,
    retroMetrics: row.retroMetrics,
    ...evaluateLight({
      hasCover: Boolean(row.coverKey),
      imageCount: images.length,
      qcRed: row.qcRed,
      qcVerdict: row.qcVerdict,
      geminiReviewStatus: row.geminiReviewStatus,
      geminiPickReason: row.geminiPickReason,
      draftFirst: isDraftFirst(row),
    }),
    draftFirst: isDraftFirst(row),
    publishBlockers: publishArticleBlockers(row, images.length, reviewEnabled),
    events: (await db.select().from(schema.articleEvents)
      .where(eq(schema.articleEvents.articleId, row.id))
      .orderBy(asc(schema.articleEvents.id))).map((e) => ({
        id: e.id, stage: e.stage, actor: e.actor, verdict: e.verdict,
        evidence: e.evidence, createdAt: e.createdAt.toISOString(),
      })),
    images: await Promise.all(
      images.map(async (img) => ({
        id: img.id,
        url: await ctx.blobs.getUrl(img.blobKey),
        caption: img.caption,
        kind: img.kind,
        source: img.source,
      })),
    ),
    slots: schema.PLATFORMS.map((platform) => {
      const s = slotByPlatform.get(platform);
      return {
        platform,
        status: s?.status ?? ("none" as const),
        url: s?.url ?? "",
        publishedAt: s?.publishedAt ? s.publishedAt.toISOString() : null,
        backfilledAt: s?.backfilledAt ? s.backfilledAt.toISOString() : null,
      };
    }),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function logTask(
  ctx: Ctx,
  kind: "run" | "auto" | "patrol",
  status: "running" | "done" | "failed",
  detail: string,
  articleId?: number,
) {
  const db = ctx.db<typeof schema>();
  const [row] = await db
    .insert(schema.tasks)
    .values({
      kind,
      status,
      detail,
      articleId: articleId ?? null,
      finishedAt: status === "running" ? null : new Date(),
    })
    .returning();
  return row?.id ?? 0;
}

async function finishTask(
  ctx: Ctx,
  taskId: number,
  status: "done" | "failed",
  detail: string,
  articleId?: number,
  progressStage?: string,
) {
  const db = ctx.db<typeof schema>();
  await db
    .update(schema.tasks)
    .set({
      status, detail, articleId: articleId ?? null, finishedAt: new Date(),
      ...(progressStage ? { progressStage } : {}),
    })
    .where(eq(schema.tasks.id, taskId));
}

async function logEvent(ctx: Ctx, articleId: number, stage: schema.Stage, actor: string, verdict: string, evidence = "") {
  const db = ctx.db<typeof schema>();
  await db.insert(schema.articleEvents).values({ articleId, stage, actor, verdict, evidence });
}
async function setStage(ctx: Ctx, articleId: number, stage: schema.Stage) {
  const db = ctx.db<typeof schema>();
  await db.update(schema.articles).set({ stage, updatedAt: new Date() }).where(eq(schema.articles.id, articleId));
}
async function setTaskProgress(ctx: Ctx, taskId: number, progressStage: string, detail: string) {
  const db = ctx.db<typeof schema>();
  await db.update(schema.tasks).set({ progressStage, detail }).where(eq(schema.tasks.id, taskId));
  ctx.invalidateQueries();
}
/** 红黄绿灯只管稿件本身，与头条开通/登录解耦：齐了全自动直发，开通登录只拦主任务发布入队。
 * 红=无配图/质检红项/复查需改（系统自动改稿再查），黄=有缺步待系统补，绿=可直发。 */
function evaluateLight(args: {
  hasCover: boolean; imageCount: number; qcRed: string; qcVerdict: string;
  geminiReviewStatus: string; geminiPickReason: string; draftFirst?: boolean;
}): { light: "green" | "yellow" | "red"; lightReason: string } {
  const reds: string[] = [];
  if (!args.hasCover || args.imageCount === 0) reds.push("无配图不发");
  if (args.qcRed.trim()) reds.push("Muse 质检有红项");
  if (args.geminiReviewStatus === "revise") reds.push("自动复查需改");
  if (args.draftFirst) reds.push("草稿先行例外，未追认为自动写稿");
  if (reds.length) return { light: "red", lightReason: reds.join("；") };
  const yellows: string[] = [];
  if (!args.geminiPickReason.trim()) yellows.push("自动选稿未完成");
  if (args.imageCount < 3) yellows.push(`内页 ${args.imageCount} 张，未满 3`);
  if (!args.qcVerdict.trim()) yellows.push("Muse 质检未完成");
  if (args.geminiReviewStatus === "pending") yellows.push("自动复查未完成");
  if (yellows.length) return { light: "yellow", lightReason: yellows.join("；") };
  return { light: "green", lightReason: "自动选稿完成、配图齐、质检无红项、自动复查通过（进待主任务发布队列，主任务上传到头条，不用你审核、不用手动发）" };
}
const SOURCE_DOMAIN_NAMES: [string, string][] = [
  ["mp.toutiao.com", "今日头条"], ["toutiao.com", "今日头条"],
  ["baijiahao.baidu.com", "百家号"], ["mp.weixin.qq.com", "微信公众号"],
  ["zhihu.com", "知乎"], ["xiaohongshu.com", "小红书"], ["weibo.com", "微博"],
  ["bilibili.com", "B站"], ["baidu.com", "百度"], ["163.com", "网易"],
  ["sohu.com", "搜狐"], ["qq.com", "腾讯"], ["sina.com.cn", "新浪"],
  ["ifeng.com", "凤凰网"], ["thepaper.cn", "澎湃新闻"], ["xinhuanet.com", "新华网"],
  ["people.com.cn", "人民网"], ["36kr.com", "36氪"], ["huxiu.com", "虎嗅"], ["x.com", "X"],
  ["linux.do", "LINUX DO"], ["v2ex.com", "V2EX"], ["nodeseek.com", "NodeSeek"],
];
function sourceNameFromUrl(url: string, fallback: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    // 存量来源名只是裸域名时也补成友好名；已有真实来源名不覆盖
    if (fallback.trim() && fallback.trim() !== host) return fallback.trim();
    for (const [domain, name] of SOURCE_DOMAIN_NAMES) {
      if (host === domain || host.endsWith(`.${domain}`)) return name;
    }
    return host;
  } catch { return fallback.trim(); }
}
/** 流水线文章（选题进来或已有自动选稿理由的）自动选稿完成前不许越步写稿/配图/质检，
 * 且必须走完自动复查才能直发——哪怕 origin 写的是手动（如存量 id5 有选稿理由、
 * 复查 pending），也由系统自动补完复查，不停等人工。纯手动新建（无选稿理由）不受限。 */
function isPipelineArticle(a: { topicId: number | null; origin: string; geminiPickReason?: string }): boolean {
  return a.topicId !== null
    || Boolean(a.geminiPickReason?.trim())
    || /Gemini|草稿生成|跑一篇|全自动/.test(a.origin);
}
function assertPickDone(a: { topicId: number | null; origin: string; geminiPickReason: string }, step: string) {
  if (isPipelineArticle(a) && !a.geminiPickReason.trim()) {
    throw new Error(`还不能${step}：自动选稿未完成，自动选稿完成前不越步（点「全自动跑完」）`);
  }
}
/** 草稿先行例外：自动选稿完成前就已有的正文，只是草稿，绝不追认为自动写稿。
 * 标记存服务端专用列 draft_first，客户端无任何入口可改（channel/qc 只读展示），
 * 抹掉 channel 文案也绕不过；只有 自动自动成稿覆盖后才清零。 */
const DRAFT_FIRST_MARK = "草稿先行例外";
function isDraftFirst(a: { draftFirst: number }): boolean {
  return a.draftFirst === 1;
}
function isApproved(a: { humanReviewStatus: string }): boolean {
  return a.humanReviewStatus === "approved" || a.humanReviewStatus === "exempt";
}
/** 审核 5 秒撤销：通过/打回落库时同写审核前快照（服务端专用列），undoReview 只认
 * 这份快照恢复，不接受客户端传目标状态；UI 5 秒倒计时，服务端留 15 秒含网络延迟。 */
type ReviewUndoSnapshot = {
  stage: schema.Stage;
  humanReviewStatus: string;
  rejectReason: string;
  toutiaoSlotPrev: string | null;
};
function reviewUndoFields(snap: ReviewUndoSnapshot) {
  return { reviewUndo: JSON.stringify(snap), reviewUndoAt: new Date() };
}
function parseReviewUndo(raw: string): ReviewUndoSnapshot | null {
  try {
    const v = JSON.parse(raw) as Partial<ReviewUndoSnapshot>;
    if (!v || typeof v !== "object") return null;
    if (!(schema.STAGES as readonly string[]).includes(v.stage ?? "")) return null;
    if (!["pending", "rejected", "approved", "exempt"].includes(v.humanReviewStatus ?? "")) return null;
    if (typeof v.rejectReason !== "string") return null;
    if (v.toutiaoSlotPrev !== null && typeof v.toutiaoSlotPrev !== "string") return null;
    return v as ReviewUndoSnapshot;
  } catch {
    return null;
  }
}
/** 发布统一门禁（文章侧，与平台无关）：只卡真实缺步——选稿/正文/配图/质检/复查，
 * 人工审核默认关、全程不拦；只有用户自己把审核打开时才要求点通过。
 * 本地单列只免账号与登录，文章侧门禁照样过。发布页禁用与服务端拒绝共用这一口径。 */
function publishArticleBlockers(
  a: {
    humanReviewStatus: string; stage: schema.Stage; body: string; coverKey: string | null;
    qcRed: string; qcVerdict: string; geminiReviewStatus: string; geminiPickReason: string;
    draftFirst: number; topicId: number | null; origin: string;
  },
  imageCount: number,
  reviewEnabled = false,
): string[] {
  const blockers: string[] = [];
  if (reviewEnabled && !isApproved(a))
    blockers.push("人工审核开着：等你点通过后进待主任务发布队列由主任务上传发布（平台页关掉审核就是全自动直发）");
  const pipeline = isPipelineArticle(a);
  if (pipeline && !a.geminiPickReason.trim()) blockers.push("自动选稿未完成（系统自动补，不用你处理）");
  if (isDraftFirst(a)) blockers.push("草稿先行例外，未追认为自动写稿（系统自动重写覆盖）");
  if (!a.body.trim()) blockers.push("正文为空（系统自动写）");
  if (!a.qcRed.trim() && !a.qcVerdict.trim()) blockers.push("质检未完成（系统自动质检）");
  if (pipeline && a.geminiReviewStatus === "pending") blockers.push("自动复查未完成（系统自动复查）");
  const light = evaluateLight({
    hasCover: Boolean(a.coverKey), imageCount, qcRed: a.qcRed, qcVerdict: a.qcVerdict,
    geminiReviewStatus: a.geminiReviewStatus, geminiPickReason: a.geminiPickReason,
    draftFirst: isDraftFirst(a),
  });
  if (light.light === "red") blockers.push(`红灯停发（${light.lightReason}，系统自动改稿再查）`);
  if (!a.coverKey || imageCount < 3)
    blockers.push(`配图未齐（封面${a.coverKey ? "已配" : "未配"}、内页 ${imageCount}/3 张，套图 1 封面+3~8 内页）`);
  return [...new Set(blockers)];
}
/**
 * 主任务发布（头条首发）：空间不得自行派发会上传文件到外部平台的浏览器任务——
 * 空间作用域的 Browser 文件上传每张图都弹「允许一次」审批、没有「始终允许」，
 * 用户已确认改成主任务上传、以后不再弹。流水线跑完只把文章置为
 * 「待主任务发布」队列（头条槽位 pending_publish）；主任务用
 * listMainPublishQueue 看队列、claimMainPublish 领取（槽位 syncing=主任务发布中，
 * 防重复发）、getMainPublishPackage 取完整发布包后自行上传发布，
 * 再用 reportAutoPublish 回填真实链接/审核中/失败。未真发不标已发布，绝不假发。
 * 被拦（未开通/登录失效/待确认/配图不齐）停队列并写明原因；
 * 超每日上限的标排队，下一轮主任务再发。都不用用户手动发。
 */
type MainPublishResult = { queued: boolean; detail: string };
async function finishAutoPublishTasks(
  ctx: Ctx, articleId: number, status: "done" | "failed", detail: string,
) {
  const db = ctx.db<typeof schema>();
  const running = (await db.select().from(schema.tasks)
    .where(eq(schema.tasks.status, "running")))
    .filter((t) => t.articleId === articleId
      && (t.detail.includes("主任务发布") || t.detail.includes("自动发布")));
  for (const t of running) await finishTask(ctx, t.id, status, detail, articleId, "publish");
}
async function cancelAutoPublishTasks(ctx: Ctx, articleId: number, detail: string) {
  await finishAutoPublishTasks(ctx, articleId, "failed", detail);
}
function toutiaoAccountBlockers(
  toutiao: typeof schema.platformAccounts.$inferSelect | undefined,
): string[] {
  if (!toutiao || toutiao.status !== "open")
    return ["头条账号未开通（开通并确认登录后主任务上传发布）"];
  if (toutiao.loginState === "expired")
    return ["头条登录失效（请本人登录头条，再在平台页确认已登录，主任务随即上传发布；不用手动发文）"];
  if (toutiao.loginState !== "confirmed")
    return ["头条登录待确认（在平台页确认已登录后主任务上传发布；不用手动发文）"];
  return [];
}
async function toutiaoDoneToday(ctx: Ctx): Promise<number> {
  const db = ctx.db<typeof schema>();
  const today = shanghaiDateKey(new Date());
  const allSlots = await db.select().from(schema.articlePlatforms);
  return allSlots.filter((s) =>
    s.platform === "toutiao" && s.status === "published"
    && (s.url.trim() !== "" || s.backfilledAt !== null)
    && s.publishedAt !== null && shanghaiDateKey(s.publishedAt) === today).length;
}
type MainQueueItem = {
  article: typeof schema.articles.$inferSelect;
  slot: typeof schema.articlePlatforms.$inferSelect;
  imageCount: number;
  blockers: string[];
  queueState: "ready" | "queued_limit" | "blocked" | "claimed";
};
/** 待主任务发布队列口径（list/claim/入队共用）：已就绪（exempt/approved）、
 * 停在发布步、头条槽位未真发的稿按入队时间 FIFO；全自动直发（exempt）受每日
 * 上限约束，超上限标 queued_limit 排队不占名额（人工点过通过的同样占名额、
 * 超限排队）；已被主任务领取的（syncing）占一个今日名额防超发；
 * 被拦（登录失效等）标 blocked 不占名额，登录失效停发等本人登录。 */
async function mainPublishQueue(ctx: Ctx): Promise<{
  dailyLimit: number; doneToday: number; remainingToday: number;
  loginState: string; accountStatus: string; items: MainQueueItem[];
}> {
  const db = ctx.db<typeof schema>();
  const cfg = await loadSettings(ctx);
  const doneToday = await toutiaoDoneToday(ctx);
  const accounts = await db.select().from(schema.platformAccounts);
  const toutiao = accounts.find((a) => a.platform === "toutiao");
  const accountBlockers = toutiaoAccountBlockers(toutiao);
  const articles = await db.select().from(schema.articles)
    .orderBy(asc(schema.articles.updatedAt), asc(schema.articles.id));
  const items: MainQueueItem[] = [];
  for (const a of articles) {
    if (!isApproved(a) || a.stage !== "publish") continue;
    await ensureSlots(ctx, a.id);
    const slotRows = await db.select().from(schema.articlePlatforms)
      .where(eq(schema.articlePlatforms.articleId, a.id));
    const slot = slotRows.find((r) => r.platform === "toutiao");
    if (!slot) continue;
    if (slot.status === "published" || slot.status === "reviewing") continue;
    const images = await db.select().from(schema.articleImages)
      .where(eq(schema.articleImages.articleId, a.id));
    const blockers = [...new Set([
      ...publishArticleBlockers(a, images.length, cfg.reviewEnabled === 1),
      ...accountBlockers,
    ])];
    items.push({ article: a, slot, imageCount: images.length, blockers, queueState: "ready" });
  }
  items.sort((x, y) =>
    x.slot.updatedAt.getTime() - y.slot.updatedAt.getTime() || x.article.id - y.article.id);
  let remaining = Math.max(0, cfg.dailyLimit - doneToday);
  for (const item of items) {
    if (item.slot.status === "syncing") {
      item.queueState = "claimed";
      remaining = Math.max(0, remaining - 1);
    } else if (item.blockers.length) {
      item.queueState = "blocked";
    } else if (remaining > 0) {
      item.queueState = "ready";
      remaining--;
    } else {
      item.queueState = "queued_limit";
    }
  }
  return {
    dailyLimit: cfg.dailyLimit, doneToday, remainingToday: remaining,
    loginState: toutiao?.loginState ?? "unknown",
    accountStatus: toutiao?.status ?? "pending_open",
    items,
  };
}
async function enqueueMainPublish(
  ctx: Ctx,
  articleId: number,
  opts: { respectDailyLimit?: boolean; reason: string },
): Promise<MainPublishResult> {
  const db = ctx.db<typeof schema>();
  const [article] = await db.select().from(schema.articles)
    .where(eq(schema.articles.id, articleId));
  if (!article) throw new Error("文章不存在");
  await ensureSlots(ctx, articleId);
  const slotRows = await db.select().from(schema.articlePlatforms)
    .where(eq(schema.articlePlatforms.articleId, articleId));
  const slot = slotRows.find((r) => r.platform === "toutiao");
  if (!slot) throw new Error("头条发布槽位不存在");
  if (slot.status === "published" && (slot.url.trim() !== "" || slot.backfilledAt !== null)) {
    return { queued: false, detail: "头条已发布，不用重复发" };
  }
  if (slot.status === "reviewing") {
    return { queued: false, detail: "头条已提交，平台审核中，主任务自动跟进，不用你操作" };
  }
  if (slot.status === "syncing") {
    return { queued: true, detail: "主任务发布中：主任务已领取，正在上传发布到头条（空间不自行上传，不再弹审批），不用你操作，发完回填链接" };
  }
  const images = await db.select().from(schema.articleImages)
    .where(eq(schema.articleImages.articleId, articleId));
  const accounts = await db.select().from(schema.platformAccounts);
  const toutiao = accounts.find((a) => a.platform === "toutiao");
  const cfg0 = await loadSettings(ctx);
  const blockers = [...new Set([
    ...publishArticleBlockers(article, images.length, cfg0.reviewEnabled === 1),
    ...toutiaoAccountBlockers(toutiao),
  ])];
  // 只入队：槽位标待主任务发布，绝不派发上传任务、绝不标发布中/已发布
  if (slot.status !== "pending_publish") {
    await db.update(schema.articlePlatforms)
      .set({ status: "pending_publish", updatedAt: new Date() })
      .where(eq(schema.articlePlatforms.id, slot.id));
  }
  let detail: string;
  if (blockers.length) {
    detail = `待主任务发布被拦：${blockers.join("；")}。修好后自动进队列由主任务上传发布，不用手动发`;
  } else {
    const queue = await mainPublishQueue(ctx);
    const item = queue.items.find((x) => x.article.id === articleId);
    detail = item?.queueState === "queued_limit"
      ? `待主任务发布（排队）：今日头条首发已达每日上限 ${queue.dailyLimit} 篇，这篇已排队，明天/下一轮主任务上传发布，不用你操作（平台页可调上限；空间不自行上传，不再弹审批）`
      : "待主任务发布：已进队列，主任务排期时上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用手动发，发完回填链接";
  }
  const events = await db.select().from(schema.articleEvents)
    .where(eq(schema.articleEvents.articleId, articleId))
    .orderBy(desc(schema.articleEvents.id)).limit(1);
  const verdict = blockers.length ? detail : "待主任务发布：已进队列，主任务上传发布（空间不自行上传，不再弹审批）";
  if (events[0]?.verdict !== verdict) {
    await logEvent(ctx, articleId, "publish", "主任务", verdict, `${opts.reason}；${detail}`);
  }
  ctx.invalidateQueries();
  return { queued: blockers.length === 0, detail };
}
/** 存量已就绪未发的稿统一入队待主任务发布（排期与提交后补入队共用；
 * 只入队不派发上传，超每日上限的在队列里标排队下一轮）。 */
async function enqueuePendingMainPublish(ctx: Ctx): Promise<{ queued: number; detail: string }> {
  const db = ctx.db<typeof schema>();
  const articles = await db.select().from(schema.articles)
    .orderBy(asc(schema.articles.updatedAt));
  const details: string[] = [];
  let queued = 0;
  for (const a of articles) {
    if (!isApproved(a) || a.stage === "retro") continue;
    await ensureSlots(ctx, a.id);
    const slotRows = await db.select().from(schema.articlePlatforms)
      .where(eq(schema.articlePlatforms.articleId, a.id));
    const slot = slotRows.find((r) => r.platform === "toutiao");
    if (!slot) continue;
    // 已被主任务领取（syncing）的不动，防重复发；领取超时由 claimMainPublish 重领
    if (slot.status !== "pending_publish" && slot.status !== "none") continue;
    const result = await enqueueMainPublish(ctx, a.id, {
      respectDailyLimit: a.humanReviewStatus === "exempt",
      reason: "存量待发布稿补入队（全自动，不用人工审核）",
    });
    if (result.queued) queued++;
    details.push(`《${a.title}》${result.detail}`);
  }
  return {
    queued,
    detail: details.length ? details.join("；") : "没有待主任务发布的稿",
  };
}

/**
 * 存量推进（提交后/排期/关审核时共用）：卡在人工审核或任何未跑完阶段的流水线稿，
 * 系统自己补完选稿/写稿/配图/质检/复查后进待主任务发布队列，不用用户点通过、
 * 不停等人工，空间不自行上传。打回「无理由」的稿尊重用户决定不自动重跑；
 * 已发布的跳过。一次最多补 3 篇，排期继续清。
 */
async function resumeFullAuto(ctx: Ctx): Promise<{ dispatched: number; queued: number; detail: string }> {
  const db = ctx.db<typeof schema>();
  const details: string[] = [];
  let queued = 0;
  const articles = await db.select().from(schema.articles)
    .orderBy(asc(schema.articles.updatedAt));
  let resumed = 0;
  for (const a of articles) {
    if (resumed >= 3) break;
    if (!isPipelineArticle(a)) continue;
    if (a.stage === "publish" || a.stage === "retro" || isApproved(a)) continue;
    if (a.humanReviewStatus === "rejected" && a.rejectReason === "无理由") continue;
    const running = (await db.select().from(schema.tasks)
      .where(eq(schema.tasks.status, "running")))
      .some((t) => t.articleId === a.id);
    if (running) continue;
    resumed++;
    const ran = await runFullAutoArticle(ctx, a.id, "auto");
    details.push(ran.detail);
    if (ran.stage === "publish" && ran.missing.length === 0) queued++;
  }
  const pending = await enqueuePendingMainPublish(ctx);
  queued += pending.queued;
  if (pending.queued > 0 || details.length === 0) details.push(pending.detail);
  // dispatched 为旧字段兼容（排期/提交后调用方），语义已改为已入队待主任务发布数
  return { dispatched: queued, queued, detail: details.join("；") };
}

/** 流水线稿正文未写完（或只有草稿先行的旧草稿）不得配图/质检/复查，不越步。 */
function assertBodyDone(
  a: { topicId: number | null; origin: string; geminiPickReason?: string; body: string; draftFirst: number },
  step: string,
) {
  if (!isPipelineArticle(a)) return;
  if (!a.body.trim()) {
    throw new Error(`还不能${step}：正文未写完，自动自动成稿后再${step}，不越步`);
  }
  if (isDraftFirst(a)) {
    throw new Error(`还不能${step}：现有正文是草稿先行例外，未追认为自动写稿，点「全自动跑完」自动重写覆盖后再${step}`);
  }
}
function compositeScore(heat: number, timeliness: number, source: number): number {
  return Math.round(heat * 0.5 + timeliness * 0.3 + source * 0.2);
}
/** 评分拉开校验（巡查与重评分同口径）：不同综合分 ≥60% 且区间 ≥15；单条不校验。 */
function scoresSpreadOk(composites: number[]): boolean {
  if (composites.length <= 1) return true;
  const distinct = new Set(composites).size;
  return distinct >= Math.ceil(composites.length * 0.6)
    && Math.max(...composites) - Math.min(...composites) >= 15;
}
/** 选题分类与均衡：账号以实操/工具/玩法/热点/生活为主，羊毛优惠只占小部分，
 * 自动选稿优先非羊毛，羊毛只在没别的可选或你手动点它时才跑。 */
export const TOPIC_CATEGORIES = ["实操教程", "工具玩法", "热点解读", "生活消费", "科技数码", "羊毛优惠", "其他"] as const;
const WOOL_RE = /薅羊毛|羊毛|白嫖|白号|免费|限免|学生|优惠|折扣|半价|红包|返现|补贴|0元|零元|首月\$?0|福利|额度|试用|绑卡|免绑卡|赠送|送额|清仓|领Max|领取|到账验证|重置卡/;
function classifyTopic(title: string, reason = ""): string {
  const t = `${title} ${reason}`;
  if (WOOL_RE.test(t)) return "羊毛优惠";
  if (/教程|怎么|如何|设置|关闭|开启|方法|步骤|避坑|实测|攻略|技巧|一招|搞定/.test(t)) return "实操教程";
  if (/AI|工具|App|APP|软件|功能|玩法|提示词|智能体|小程序|插件|网站/.test(t)) return "工具玩法";
  if (/手机|电脑|数码|芯片|汽车|电动车|机器人|耳机|平板|系统更新/.test(t)) return "科技数码";
  if (/消费|购物|外卖|旅游|出行|家居|食品|价格|涨价|降价|医保|社保|公积金/.test(t)) return "生活消费";
  if (/热点|热搜|事件|回应|通报|发布|政策|新规/.test(t)) return "热点解读";
  return "其他";
}
function isWoolTopic(t: { category?: string; title: string; heatReason?: string }): boolean {
  return t.category === "羊毛优惠" || classifyTopic(t.title, t.heatReason ?? "") === "羊毛优惠";
}
/** 均衡选一条：综合分排序后优先非羊毛；全是羊毛才选羊毛里最高的。 */
function pickBalancedTopic<T extends { category?: string; title: string; heatReason?: string; heatScore: number; timelinessScore: number; sourceScore: number }>(rows: T[]): T | undefined {
  const sorted = rows.slice().sort((a, b) =>
    compositeScore(b.heatScore, b.timelinessScore, b.sourceScore)
    - compositeScore(a.heatScore, a.timelinessScore, a.sourceScore));
  return sorted.find((t) => !isWoolTopic(t)) ?? sorted[0];
}
function stripLinks(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[ \t]{2,}/g, " ");
}

const STAGE_LABEL: Record<schema.Stage, string> = {
  collect: "收集", select: "选稿", write: "写稿", image: "配图", qc: "质检",
  gemini_review: "自动复查", human_review: "人工审核", publish: "发布", retro: "复盘",
};

/**
 * 按缺步停阶段：选稿→正文→配图→质检→自动复查，齐了就发布。
 * 人工审核默认关：齐了直接全自动直发（exempt）并入队待主任务发布，绝不进人工审核、
 * 绝不停等用户点头；缺步停在缺的那步，由系统自动补（resumeFullAuto/排期）。
 * 只有用户自己打开人工审核时，齐了才进待审队列。
 * force 用于成稿/复查这类明确流水线事件；不动已就绪/发布/复盘的稿。返回停留阶段与还缺什么。
 */
async function advancePipeline(
  ctx: Ctx,
  articleId: number,
  opts: { force?: boolean } = {},
): Promise<{ stage: schema.Stage; missing: string[] }> {
  const db = ctx.db<typeof schema>();
  const [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  if (!article) throw new Error("文章不存在");
  const images = await db.select().from(schema.articleImages)
    .where(eq(schema.articleImages.articleId, articleId));
  const pipeline = isPipelineArticle(article);
  const missing: string[] = [];
  const bodyDone = Boolean(article.body.trim()) && !isDraftFirst(article);
  if (pipeline && !article.geminiPickReason.trim()) missing.push("自动选稿未完成");
  if (!bodyDone)
    missing.push(isDraftFirst(article)
      ? "自动写稿未完成（现有正文是草稿先行例外，不追认为自动写稿）"
      : pipeline ? "正文（自动写稿未完成）" : "正文为空");
  if (!article.coverKey || images.length < 3)
    missing.push(`配图未齐（封面${article.coverKey ? "已配" : "未配"}、内页 ${images.length}/3 张，无配图不发）`);
  if (article.qcRed.trim()) missing.push("Muse 质检红项未改");
  else if (!article.qcVerdict.trim()) missing.push("Muse 质检未完成");
  if (pipeline && article.geminiReviewStatus === "revise") missing.push("自动复查需改，回写稿");
  else if (pipeline && article.geminiReviewStatus !== "pass") missing.push("自动复查未完成");

  const cfg = await loadSettings(ctx);
  const reviewOn = cfg.reviewEnabled === 1;
  if (article.stage === "publish" || article.stage === "retro") {
    return { stage: article.stage, missing };
  }
  if (isApproved(article)) {
    // 已就绪却还停在人工审核阶段的存量不一致：纠正到发布并入队待主任务发布，不停等人工
    if (article.stage === "human_review") {
      await db.update(schema.articles).set({ stage: "publish", updatedAt: new Date() })
        .where(eq(schema.articles.id, articleId));
      const queuedResult = await enqueueMainPublish(ctx, articleId, {
        respectDailyLimit: article.humanReviewStatus === "exempt",
        reason: "存量已就绪稿纠正阶段后主任务发布",
      });
      return { stage: "publish", missing: queuedResult.queued ? [] : [queuedResult.detail] };
    }
    return { stage: article.stage, missing };
  }
  // 审核开时普通补图/质检不把已进待审队列的稿踢回去；审核关时一律按缺步重算，
  // 卡在人工审核的存量稿（哪怕复查还没跑完）也移出人工审核、停到真正缺的那步。
  if (reviewOn && !opts.force && article.stage === "human_review") {
    return { stage: article.stage, missing };
  }
  let target: schema.Stage;
  // 最早缺步定阶段：选稿未完成停选稿，不因已有正文/配图就越步显示后面的阶段。
  // 手动稿不走自动选稿/复查，但正文/套图/质检齐了同样直发（审核关时）。
  if (pipeline && !article.geminiPickReason.trim()) target = "select";
  else if (!bodyDone) target = "write";
  else if (!article.coverKey || images.length < 3) target = "image";
  else if (article.qcRed.trim() || !article.qcVerdict.trim()) target = "qc";
  else if (pipeline && article.geminiReviewStatus === "revise") target = "write";
  else if (pipeline && article.geminiReviewStatus !== "pass") target = "gemini_review";
  else target = reviewOn ? "human_review" : "publish";

  // 全自动直发：人工审核关 + 各步已齐（选稿/正文/套图/质检无红项/复查通过，
  // 缺任何一步 target 都到不了 publish）→ 直接入队待主任务发布，受每日上限约束、
  // 超上限排队下一轮。被用户打回的稿不偷偷直发，等全自动返工清掉打回状态。
  if (target === "publish") {
    if (article.humanReviewStatus === "rejected") {
      return { stage: article.stage, missing: [`已打回（${article.rejectReason || "无理由"}），全自动返工后直发`] };
    }
    await db.update(schema.articles).set({
      stage: "publish", humanReviewStatus: "exempt", rejectReason: "", updatedAt: new Date(),
    }).where(eq(schema.articles.id, articleId));
    const queuedResult = await enqueueMainPublish(ctx, articleId, {
      respectDailyLimit: true,
      reason: "全自动直发（人工审核关，不用你审核）",
    });
    await logEvent(ctx, articleId, "human_review", "全自动",
      queuedResult.queued
        ? "人工审核关：全自动直发，待主任务发布，不用你审核"
        : "人工审核关：全自动直发，主任务发布排队/被拦",
      queuedResult.detail);
    return { stage: "publish", missing: queuedResult.queued ? [] : [queuedResult.detail] };
  }

  const changed = target !== article.stage;
  await db.update(schema.articles).set({
    stage: target,
    ...(target === "human_review" ? { humanReviewStatus: "pending", rejectReason: "" } : {}),
    updatedAt: new Date(),
  }).where(eq(schema.articles.id, articleId));
  if (changed || opts.force) {
    await logEvent(ctx, articleId, target, target === "human_review" ? "你" : "系统",
      target === "human_review"
        ? "待人工审核（人工审核开着才停这步；平台页关掉就是全自动直发）"
        : `停在${STAGE_LABEL[target]}：还缺${missing.join("、") || STAGE_LABEL[target]}`,
      missing.length ? `还缺：${missing.join("；")}` : "各步已齐");
  }
  return { stage: target, missing };
}

/** 配图增删后记时间线并按缺步推进（时间线完成态按结论判定，缺图必须是黄点）。 */
async function afterImageChange(ctx: Ctx, articleId: number, actor: string) {
  const db = ctx.db<typeof schema>();
  const [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  if (!article) return;
  const images = await db.select().from(schema.articleImages)
    .where(eq(schema.articleImages.articleId, articleId));
  await logEvent(ctx, articleId, "image", actor,
    article.coverKey && images.length >= 3
      ? `封面已配，内页 ${images.length} 张，套图已齐`
      : `配图仍缺：封面${article.coverKey ? "已配" : "未配"}、内页 ${images.length}/3 张，无配图不发`,
    "套图目标 1 封面+3~8 内页");
  // 就绪后换图删图：原就绪结论作废，重新进流水线判定，不许拿旧结论发新图
  if (isApproved(article) && article.stage !== "retro") {
    const slots = await db.select().from(schema.articlePlatforms)
      .where(eq(schema.articlePlatforms.articleId, articleId));
    const alreadyPublished = slots.some((x) => x.status === "published" && (x.url.trim() !== "" || x.backfilledAt !== null));
    if (!alreadyPublished) {
      await db.update(schema.articles).set({
        humanReviewStatus: "pending", stage: "image", updatedAt: new Date(),
      }).where(eq(schema.articles.id, articleId));
      const toutiaoSlot = slots.find((x) => x.platform === "toutiao");
      if (toutiaoSlot?.status === "syncing") {
        await db.update(schema.articlePlatforms)
          .set({ status: "pending_publish", updatedAt: new Date() })
          .where(eq(schema.articlePlatforms.id, toutiaoSlot.id));
        await cancelAutoPublishTasks(ctx, articleId, "配图变更，主任务发布已取消，重新判定后主任务再上传发布");
      }
      await logEvent(ctx, articleId, "image", "系统",
        "配图变更，重新判定后进待主任务发布队列由主任务上传发布", "换图/删图后按缺步重走：齐了全自动直发（审核开时才重新进待审队列），不用手动发");
    }
  }
  await advancePipeline(ctx, articleId, { force: true });
}
/** Muse 只质检不写文案：查事实存疑、标题党、AI 味、结构，输出红项清单。 */
async function runQcCheck(ctx: Ctx, articleId: number): Promise<{ red: string; verdict: string }> {
  const db = ctx.db<typeof schema>();
  const [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  if (!article) throw new Error("文章不存在");
  assertPickDone(article, "质检");
  assertBodyDone(article, "质检");
  const result = await ctx.inference.complete(
    [
      "你是质检员，只质检、不改写文案。检查下面这篇文章，逐项判断：事实是否存疑（编造数据/引言/新闻）、标题是否标题党或与正文不符、AI 味是否明显（空话套话）、结构是否完整（开头点题/分节/结尾收束）、摘要与正文是否一致。",
      "redItems 只列必须改的红项，每条一句话；没有红项给空数组。verdict 一句话总评。不要改写正文。",
      `标题：${article.title}\n摘要：${article.summary}\n正文：\n${article.body.slice(0, 8000)}`,
    ].join("\n\n"),
    { schema: z.object({ redItems: z.array(z.string()), verdict: z.string() }), timeout_secs: 180 },
  );
  const red = result.redItems.map((x) => x.trim()).filter(Boolean).join("\n");
  await db.update(schema.articles).set({
    qcRed: red, qcVerdict: result.verdict, qc: red ? "Muse 质检：有红项" : "Muse 质检：通过",
    updatedAt: new Date(),
  }).where(eq(schema.articles.id, articleId));
  await logEvent(ctx, articleId, "qc", "Muse", red ? `质检发现 ${result.redItems.length} 条红项` : "质检通过，无红项",
    [result.verdict, red].filter(Boolean).join("\n"));
  return { red, verdict: result.verdict };
}

/**
 * 全自动核心：选稿→写稿→配图→质检→复查在服务端一口气跑完，写完进待主任务发布队列由主任务上传发布，不用你审核。
 * 不用复制任务包、不用回填。任一步失败停在该步并记任务，点「全自动跑完」重试，
 * 已完成的步不重跑（打回返工除外，按打回标签定向重跑）。
 */
async function fillImageSetInternal(
  ctx: Ctx,
  articleId: number,
): Promise<{ cover: boolean; inner: number }> {
  const cfg = await loadSettings(ctx);
  const db = ctx.db<typeof schema>();
  const [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  if (!article) throw new Error("文章不存在");
  const existing = await db.select().from(schema.articleImages)
    .where(eq(schema.articleImages.articleId, articleId));
  const jobs: Promise<void>[] = [];
  if (!article.coverKey) {
    jobs.push(
      ctx.tool.generate_media(
        `Editorial cover illustration for an article titled "${article.title}". ${cfg.coverStyle}`,
        { orientation: "landscape" },
      ).then(async (media) => {
        await db.update(schema.articles).set({ coverKey: media.blobKey, updatedAt: new Date() })
          .where(eq(schema.articles.id, articleId));
      }).catch(() => undefined),
    );
  }
  const missing = Math.max(0, 3 - existing.length);
  for (let i = 0; i < missing; i++) {
    const sort = existing.length + i;
    jobs.push(
      ctx.tool.generate_media(
        `Editorial illustration, scene ${sort + 1} for an article titled "${article.title}", distinct scene, consistent visual style with the cover. ${cfg.coverStyle}`,
        { orientation: "landscape" },
      ).then(async (media) => {
        await db.insert(schema.articleImages).values({
          articleId, blobKey: media.blobKey, caption: "", kind: "body",
          source: "AI 生成", sort,
        });
      }).catch(() => undefined),
    );
  }
  await Promise.all(jobs);
  const [fresh] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  const imgs = await db.select().from(schema.articleImages)
    .where(eq(schema.articleImages.articleId, articleId));
  await logEvent(ctx, articleId, "image", "全自动",
    fresh?.coverKey && imgs.length >= 3
      ? `封面已配，内页 ${imgs.length} 张，套图已齐`
      : `配图仍缺：封面${fresh?.coverKey ? "已配" : "未配"}、内页 ${imgs.length}/3 张，无配图不发`,
    "套图目标 1 封面+3~8 内页");
  return { cover: Boolean(fresh?.coverKey), inner: imgs.length };
}

const REJECT_WRITE_GUIDE: Record<string, string> = {
  "标题差": "只重拟标题：标题换得更具体有钩子，正文结构与内容基本保留，可微调摘要。",
  "开头弱": "只重写开头钩子：前两段直接点题给结论/冲突，后文基本保留。",
  "结构乱": "重排小标题结构：素材保留，章节顺序与小标题理顺，每节只讲一件事。",
  "事实存疑": "逐条核事实：删掉无法核实的数据、引言与断言，改成可核实的表述或明确标注不确定。",
  "太AI味": "润稿去 AI 味：删空话套话与排比，多用具体场景、数字口径与口语化短句。",
  "换角度": "换角度重写：选题保留，切入点与标题换一个，正文重新组织。",
  "选题弱": "换选题重写（新选题见标题）。",
  "配图差": "正文不动，只换图。",
};

async function autoWrite(
  ctx: Ctx,
  articleId: number,
  opts: { reviseNote?: string } = {},
): Promise<void> {
  const cfg = await loadSettings(ctx);
  const db = ctx.db<typeof schema>();
  const [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  if (!article) throw new Error("文章不存在");
  const topic = article.topicId
    ? (await db.select().from(schema.topics).where(eq(schema.topics.id, article.topicId)))[0]
    : undefined;
  const category = topic ? (topic.category || classifyTopic(topic.title, topic.heatReason)) : classifyTopic(article.title, article.summary);
  const rejectGuide = article.humanReviewStatus === "rejected"
    ? REJECT_WRITE_GUIDE[article.rejectReason] ?? ""
    : "";
  const draftRef = article.body.trim()
    ? `\n\n现有稿件（${isDraftFirst(article) ? "旧草稿，仅供参考，重写不要照抄" : "在此基础上改"}）：\n${article.body.slice(0, 6000)}`
    : "";
  const result = await ctx.inference.complete(
    [
      `你是中文自媒体作者，给中国大陆平台（头条号等）写一篇约 ${cfg.defaultWords} 字的文章，语气「${article.tone || cfg.defaultTone}」。`,
      `选题：${article.title}`,
      topic?.heatReason ? `选题理由：${topic.heatReason}` : article.summary ? `摘要线索：${article.summary}` : "",
      `分类：${category}。账号定位是实操/工具/玩法/热点/生活为主，不做只薅羊毛的账号；${category === "羊毛优惠" ? "这篇是优惠类：只讲合规参与方式、适用条件与风险，不教违规薅羊毛、不引导多账号/绕规则。" : "写成对读者有用的实操/解读，不要写成优惠薅羊毛文。"}`,
      "硬规矩：正文不贴任何外链/网址/二维码引导；不编造数据、引言、新闻细节与出处，不确定的明确写「以官方公布为准」类口径；标题具体有钩子不标题党；开头两段点题；用 ## 章节小标题分节；金句可用 **加粗**；结尾给可执行建议。pickReason 一句话说明为什么选这篇写。tags 给 3-5 个 #标签 空格分隔。",
      rejectGuide ? `打回返工要求：${rejectGuide}` : "",
      opts.reviseNote ? `按质检/复查意见修改：${opts.reviseNote}` : "",
      draftRef,
    ].filter(Boolean).join("\n"),
    {
      schema: z.object({
        pickReason: z.string().min(1).max(500),
        title: z.string().min(1).max(200),
        summary: z.string().min(1).max(500),
        body: z.string().min(300).max(50000),
        tags: z.string().max(300),
      }),
      timeout_secs: 240,
    },
  );
  const pickReason = article.geminiPickReason.trim() || result.pickReason.trim();
  await db.update(schema.articles).set({
    title: result.title.trim(),
    summary: stripLinks(result.summary.trim()),
    body: stripLinks(result.body.trim()),
    tags: result.tags.trim(),
    geminiPickReason: pickReason,
    draftFirst: 0,
    channel: "全自动写稿",
    stage: "write",
    humanReviewStatus: "pending",
    rejectReason: "",
    qcRed: "", qcVerdict: "", qc: "",
    geminiReviewStatus: "pending", geminiReviewReason: "", geminiReviewDiff: "",
    updatedAt: new Date(),
  }).where(eq(schema.articles.id, articleId));
  if (!article.geminiPickReason.trim()) {
    await logEvent(ctx, articleId, "select", "全自动", `选中：${result.title.trim()}`, pickReason);
    if (article.topicId) {
      await db.update(schema.topics).set({ geminiStatus: "picked", geminiReason: pickReason })
        .where(eq(schema.topics.id, article.topicId));
    }
  }
  await logEvent(ctx, articleId, "write", "全自动",
    rejectGuide ? `返工成稿（${article.rejectReason}）` : opts.reviseNote ? "按质检/复查意见改稿" : "成稿已写完",
    result.title.trim());
}

/** 质检+复查一并自动跑：红项与复查结论落库，时间线分开记。 */
async function autoCheck(
  ctx: Ctx,
  articleId: number,
): Promise<{ red: string; verdict: string; review: string; reviewReason: string }> {
  const db = ctx.db<typeof schema>();
  const [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  if (!article) throw new Error("文章不存在");
  const result = await ctx.inference.complete(
    [
      "你是质检+复查员。检查下面文章：事实是否存疑（编造数据/引言/新闻）、标题党或题文不符、AI 味空话、结构完整性、摘要与正文一致性、正文是否贴了外链、是否教违规薅羊毛（多账号/绕规则）。",
      "qcRedItems 只列必须改的红项（每条一句话），没有给空数组；qcVerdict 一句话总评。reviewVerdict：有红项或明显问题给 revise，否则 pass；reviewReason 一句话理由；reviewDiff 需改时逐行写「原句 → 新句」式的修改建议，通过时给空字符串。不要改写正文。",
      `标题：${article.title}\n摘要：${article.summary}\n正文：\n${article.body.slice(0, 8000)}`,
    ].join("\n\n"),
    {
      schema: z.object({
        qcRedItems: z.array(z.string()),
        qcVerdict: z.string().min(1),
        reviewVerdict: z.enum(["pass", "revise"]),
        reviewReason: z.string().min(1).max(1000),
        reviewDiff: z.string().max(2000),
      }),
      timeout_secs: 180,
    },
  );
  const red = result.qcRedItems.map((x) => x.trim()).filter(Boolean).join("\n");
  // 有红项复查不能判通过，口径一致不自相矛盾
  const review = red ? "revise" : result.reviewVerdict;
  await db.update(schema.articles).set({
    qcRed: red,
    qcVerdict: result.qcVerdict,
    qc: red ? "质检：有红项" : "质检：通过",
    geminiReviewStatus: review,
    geminiReviewReason: result.reviewReason,
    geminiReviewDiff: result.reviewDiff,
    updatedAt: new Date(),
  }).where(eq(schema.articles.id, articleId));
  await logEvent(ctx, articleId, "qc", "Muse",
    red ? `质检发现 ${result.qcRedItems.length} 条红项` : "质检通过，无红项",
    [result.qcVerdict, red].filter(Boolean).join("\n"));
  await logEvent(ctx, articleId, "gemini_review", "全自动复查",
    review === "pass" ? "复查通过" : "复查需改，自动改稿",
    [result.reviewReason, result.reviewDiff ? `改后差异：${result.reviewDiff}` : ""].filter(Boolean).join("\n"));
  return { red, verdict: result.qcVerdict, review, reviewReason: result.reviewReason };
}

async function runFullAutoArticle(
  ctx: Ctx,
  articleId: number,
  kind: "run" | "auto",
): Promise<{ stage: schema.Stage; missing: string[]; detail: string }> {
  const db = ctx.db<typeof schema>();
  const [initial] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
  if (!initial) throw new Error("文章不存在");
  if (initial.stage === "publish" || initial.stage === "retro" || isApproved(initial)) {
    if (isApproved(initial) && initial.stage !== "retro") {
      const queuedResult = await enqueueMainPublish(ctx, articleId, {
        respectDailyLimit: initial.humanReviewStatus === "exempt",
        reason: "已就绪稿入队待主任务发布（不用你审核、不用手动发）",
      });
      return {
        stage: initial.stage,
        missing: queuedResult.queued ? [] : [queuedResult.detail],
        detail: `已就绪，${queuedResult.detail}`,
      };
    }
    return { stage: initial.stage, missing: [], detail: "已发布，不用再跑" };
  }
  const running = (await db.select().from(schema.tasks)
    .where(eq(schema.tasks.status, "running")))
    .some((t) => t.articleId === articleId);
  if (running) throw new Error("这篇正在全自动运行中，看任务进度，不用重复点");
  const taskId = await logTask(ctx, kind, "running", `全自动处理中：《${initial.title}》`, articleId);
  try {
    let [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
    if (!article) throw new Error("文章不存在");
    const rejectedTag = article.humanReviewStatus === "rejected" ? article.rejectReason : "";
    // 无理由打回的稿被明确点「全自动跑完」= 同意继续，清打回状态后直发；
    // 排期不会自动重跑无理由打回稿（runAutoIfEnabled/resumeFullAuto 都跳过）。
    if (rejectedTag === "无理由") {
      await db.update(schema.articles).set({
        humanReviewStatus: "pending", rejectReason: "", updatedAt: new Date(),
      }).where(eq(schema.articles.id, articleId));
    }

    // 打回「选题弱」：自动换一条均衡选题（优先非羊毛）重跑，不让你去复制/重选
    if (rejectedTag === "选题弱") {
      await setTaskProgress(ctx, taskId, "select", "打回选题弱：全自动换选题中（优先非羊毛）");
      let inbox = await db.select().from(schema.topics).where(eq(schema.topics.status, "inbox"));
      inbox = inbox.filter((t) => t.id !== article!.topicId);
      if (inbox.length === 0) {
        await patrol(ctx).catch(() => 0);
        inbox = (await db.select().from(schema.topics).where(eq(schema.topics.status, "inbox")))
          .filter((t) => t.id !== article!.topicId);
      }
      const next = pickBalancedTopic(inbox);
      if (!next) throw new Error("收件箱没有可换的选题：先巡查热点，再点全自动返工");
      await db.delete(schema.articleImages).where(eq(schema.articleImages.articleId, articleId));
      await db.update(schema.articles).set({
        title: next.title, summary: next.heatReason, body: "", tags: "", coverKey: null,
        topicId: next.id, geminiPickReason: "", draftFirst: 0, stage: "select",
        qcRed: "", qcVerdict: "", qc: "", geminiReviewStatus: "pending",
        geminiReviewReason: "", geminiReviewDiff: "", humanReviewStatus: "pending",
        rejectReason: "", channel: "全自动换选题", updatedAt: new Date(),
      }).where(eq(schema.articles.id, articleId));
      await db.update(schema.topics).set({ status: "adopted" }).where(eq(schema.topics.id, next.id));
      await logEvent(ctx, articleId, "select", "全自动", `换选题：${next.title}`,
        `原选题被打回（选题弱），自动换成${next.category || classifyTopic(next.title, next.heatReason)}类选题`);
      [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
      if (!article) throw new Error("文章不存在");
    }

    // 打回「配图差」：只换图，正文不动
    if (rejectedTag === "配图差" && article.body.trim() && !isDraftFirst(article)) {
      await setTaskProgress(ctx, taskId, "image", "打回配图差：全自动重配套图中");
      await db.delete(schema.articleImages).where(eq(schema.articleImages.articleId, articleId));
      await db.update(schema.articles).set({
        coverKey: null, humanReviewStatus: "pending", rejectReason: "", updatedAt: new Date(),
      }).where(eq(schema.articles.id, articleId));
      await fillImageSetInternal(ctx, articleId);
    } else if (
      !article.geminiPickReason.trim() || !article.body.trim() || isDraftFirst(article)
      || (rejectedTag && rejectedTag !== "无理由")
    ) {
      await setTaskProgress(ctx, taskId, "write",
        `全自动选稿+写稿中：《${article.title}》（不用复制，稍等）`);
      await setStage(ctx, articleId, article.geminiPickReason.trim() ? "write" : "select");
      await autoWrite(ctx, articleId);
    }

    await setTaskProgress(ctx, taskId, "image", "全自动配图中（封面+内页套图）");
    await fillImageSetInternal(ctx, articleId);

    // 质检+复查，有红项/需改自动改稿再查，最多两轮，不把问题甩给你复制处理
    for (let round = 1; round <= 2; round++) {
      [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
      if (!article) throw new Error("文章不存在");
      if (article.qcVerdict.trim() && !article.qcRed.trim() && article.geminiReviewStatus === "pass") break;
      await setTaskProgress(ctx, taskId, "qc", `全自动质检+复查中（第 ${round} 轮）`);
      const check = await autoCheck(ctx, articleId);
      if (!check.red && check.review === "pass") break;
      if (round === 2) break;
      await setTaskProgress(ctx, taskId, "write", "质检/复查有问题：全自动改稿中");
      await autoWrite(ctx, articleId, {
        reviseNote: [check.red, check.reviewReason].filter(Boolean).join("；"),
      });
      await fillImageSetInternal(ctx, articleId);
    }

    const adv = await advancePipeline(ctx, articleId, { force: true });
    const [done] = await db.select().from(schema.articles).where(eq(schema.articles.id, articleId));
    const detail = adv.stage === "human_review"
      ? `全自动跑完：《${done?.title ?? ""}》选稿/写稿/配图/质检/复查已齐，人工审核开着才进待审队列（平台页关掉审核就是全自动直发）`
      : adv.stage === "publish"
        ? `全自动跑完：《${done?.title ?? ""}》全自动直发，${adv.missing.length ? adv.missing.join("；") : "待主任务发布，不用你审核、不用手动发，主任务发完回填链接"}`
        : `全自动已跑，停在「${STAGE_LABEL[adv.stage]}」：还缺${adv.missing.join("、")}。系统排期会自动接着补，也可点「全自动跑完」重试`;
    await finishTask(ctx, taskId, "done", detail, articleId, adv.stage);
    ctx.invalidateQueries();
    return { stage: adv.stage, missing: adv.missing, detail };
  } catch (error) {
    const detail = `全自动失败：${error instanceof Error ? error.message : "未知错误"}。不用复制，点「全自动跑完」重试`;
    await finishTask(ctx, taskId, "failed", detail, articleId);
    ctx.invalidateQueries();
    return { stage: initial.stage, missing: [detail], detail };
  }
}

async function startPipelineArticle(
  ctx: Ctx,
  topicTitle: string,
  sourceNote: string,
  kind: "run" | "auto",
  topicId: number | null,
): Promise<{ articleId: number; stage: schema.Stage; missing: string[]; detail: string }> {
  const db = ctx.db<typeof schema>();
  const [article] = await db.insert(schema.articles).values({
    title: topicTitle,
    body: "",
    summary: sourceNote,
    tone: (await loadSettings(ctx)).defaultTone,
    origin: kind === "auto" ? "全自动" : "跑一篇 · 全自动",
    tags: "",
    channel: "全自动处理中",
    qc: "",
    topicId,
    stage: "collect",
    publishPlan: "头条首发；72 小时后同步其他平台，其他平台另备不同稿",
  }).returning();
  if (!article) throw new Error("文章入库失败");
  await ensureSlots(ctx, article.id);
  await logEvent(ctx, article.id, "collect", "全自动", "题材已收集", sourceNote || topicTitle);
  if (topicId) {
    await db.update(schema.topics).set({ status: "adopted" }).where(eq(schema.topics.id, topicId));
  }
  const ran = await runFullAutoArticle(ctx, article.id, kind);
  return { articleId: article.id, ...ran };
}

/** 选稿批次全自动处理：系统从候选里选 1 条（优先非羊毛）、写明落选理由，
 * 建文章并全自动跑完。不用复制任务包、不用回填。 */
async function resolveSelectionBatch(
  ctx: Ctx,
  batchId: number,
): Promise<{ articleId: number; detail: string }> {
  const db = ctx.db<typeof schema>();
  const [batch] = await db.select().from(schema.selectionBatches)
    .where(eq(schema.selectionBatches.id, batchId));
  if (!batch) throw new Error("选稿批次不存在");
  if (batch.status !== "pending") {
    throw new Error(`选稿批次 #${batchId} 已处理（${batch.note}），不能重复处理`);
  }
  const candidates = (await db.select().from(schema.topics))
    .filter((t) => t.batchId === batchId && t.geminiStatus === "pending");
  if (candidates.length === 0) throw new Error("这批候选已不在待选状态");
  const judged = await ctx.inference.complete(
    [
      "从下面候选选题里选 1 条最值得写的。账号定位：实操/工具/玩法/热点/生活为主，不做只薅羊毛的账号——羊毛优惠类除非明显强出一截，否则不选。综合看热度/时效/来源与可写性。pickIndex 是选中条目的序号（从 1 开始），pickReason 一句话选中理由，rejectedReasons 与候选同序同量，选中那条给空字符串，其余每条一句话落选理由。",
      ...candidates.map((t, i) =>
        `${i + 1}. [${t.category || classifyTopic(t.title, t.heatReason)}] ${t.title}（综合 ${compositeScore(t.heatScore, t.timelinessScore, t.sourceScore)}，热${t.heatScore}/时${t.timelinessScore}/源${t.sourceScore}）${t.heatReason ? ` 理由：${t.heatReason}` : ""}`),
    ].join("\n"),
    {
      schema: z.object({
        pickIndex: z.number().int().min(1).max(10),
        pickReason: z.string().min(1).max(500),
        rejectedReasons: z.array(z.string().max(300)),
      }),
      timeout_secs: 120,
    },
  );
  const picked = candidates[judged.pickIndex - 1] ?? pickBalancedTopic(candidates) ?? candidates[0];
  if (!picked) throw new Error("选稿失败：候选为空");
  for (let i = 0; i < candidates.length; i++) {
    const t = candidates[i];
    if (!t) continue;
    if (t.id === picked.id) {
      await db.update(schema.topics).set({
        geminiStatus: "picked", geminiReason: judged.pickReason, status: "adopted",
      }).where(eq(schema.topics.id, t.id));
    } else {
      await db.update(schema.topics).set({
        geminiStatus: "rejected",
        geminiReason: judged.rejectedReasons[i]?.trim() || "自动未选：综合弱于选中条目",
      }).where(eq(schema.topics.id, t.id));
    }
  }
  await db.update(schema.selectionBatches).set({
    status: "done", finishedAt: new Date(), note: `自动选中：${picked.title}`,
  }).where(eq(schema.selectionBatches.id, batchId));
  const [article] = await db.insert(schema.articles).values({
    title: picked.title, summary: picked.heatReason, topicId: picked.id,
    stage: "write", geminiPickReason: judged.pickReason,
    origin: "全自动选稿", channel: "全自动处理中",
    publishPlan: "头条首发；72 小时后同步其他平台，其他平台另备不同稿",
  }).returning();
  if (!article) throw new Error("建文章失败");
  await ensureSlots(ctx, article.id);
  await logEvent(ctx, article.id, "collect", "全自动", "题材已收集",
    `${sourceNameFromUrl(picked.sourceUrl, picked.sourceName)} ${picked.sourceUrl}`.trim());
  await logEvent(ctx, article.id, "select", "全自动", `选中：${picked.title}`, judged.pickReason);
  const ran = await runFullAutoArticle(ctx, article.id, "run");
  return { articleId: article.id, detail: `自动选稿选中《${picked.title}》。${ran.detail}` };
}

async function patrol(ctx: Ctx): Promise<number> {
  const taskId = await logTask(ctx, "patrol", "running", "①收集题材：多分类巡查中（实操/工具/玩法/热点/生活为主，羊毛限量）");
  await setTaskProgress(ctx, taskId, "collect", "①收集题材：按分类巡查、评分中，羊毛优惠最多留 1 条");
  try {
    const queries: { category: string; query: string }[] = [
      { category: "实操教程", query: "手机电脑实操教程 怎么设置 避坑 今日" },
      { category: "工具玩法", query: "AI工具新功能 玩法 实测 今日" },
      { category: "热点解读", query: "今日热点话题 解读" },
      { category: "生活消费", query: "生活消费 实测 避坑 今日" },
      { category: "科技数码", query: "科技数码 新品 评测 今日" },
      { category: "羊毛优惠", query: "优惠活动 合规参与 今日" },
    ];
    const seen = new Set<string>();
    const byCategory = new Map<string, { title: string; url: string; source: string; snippet: string; category: string }[]>();
    for (const { category, query } of queries) {
      const result = await ctx.tool.web_search(query).catch(() => null);
      const parsed = result ? TOOL_WEB_SEARCH_RESULT_SCHEMA.safeParse(result.content) : null;
      const list = byCategory.get(category) ?? [];
      for (const item of parsed?.success ? parsed.data.results : []) {
        if (!item.url || !item.title || seen.has(item.url)) continue;
        seen.add(item.url);
        list.push({
          title: item.title, url: item.url, source: item.source ?? "",
          snippet: (item.snippet ?? "").slice(0, 300), category,
        });
      }
      byCategory.set(category, list);
    }
    // 轮询取材保证分类均衡：非羊毛每类轮流拿，羊毛全批最多 1 条
    const picked: { title: string; url: string; source: string; snippet: string; category: string }[] = [];
    const order = queries.map((q) => q.category);
    for (let round = 0; picked.length < 10 && round < 4; round++) {
      for (const category of order) {
        if (picked.length >= 10) break;
        if (category === "羊毛优惠" && picked.some((c) => c.category === "羊毛优惠")) continue;
        const next = byCategory.get(category)?.[round];
        if (next) picked.push(next);
      }
    }
    if (picked.length === 0) {
      await finishTask(ctx, taskId, "failed", "巡查没有拿到可用选题，稍后再试", undefined, "collect");
      ctx.invalidateQueries();
      return 0;
    }
    const db = ctx.db<typeof schema>();
    const existing = await db.select().from(schema.topics);
    const existingUrls = new Set(existing.map((t) => t.sourceUrl));
    const judgeSchema = z.object({
      items: z.array(z.object({
        title: z.string(),
        heatReason: z.string(),
        category: z.enum(TOPIC_CATEGORIES),
        heatScore: z.number().int().min(0).max(100),
        timelinessScore: z.number().int().min(0).max(100),
        sourceScore: z.number().int().min(0).max(100),
      })),
    });
    let judged: z.infer<typeof judgeSchema> | null = null;
    let lastError = "";
    for (let attempt = 1; attempt <= 2 && !judged; attempt++) {
      try {
        const result = await ctx.inference.complete(
          [
            "下面是巡查到的候选条目（已标预分类）。账号定位：实操教程/工具玩法/热点解读/生活消费/科技数码为主，不做只薅羊毛的账号，羊毛优惠只占小部分。逐条给出：改写后的选题标题（具体、有角度；优惠类不要写成薅羊毛引流标题）、热度理由（一句话）、分类（按内容实判）、热度/时效/来源分（0-100 整数）。纯优惠薅羊毛、无实操价值或需贴链接引流的，热度分压到 40 以下；不适合写文章的热度分给 0。分数真实拉开：综合分（热度50%+时效30%+来源20%）尽量互不相同，最高最低至少差 15。保持顺序和数量。",
            ...(attempt > 1 ? ["注意：上一轮分数太集中被判定无效，这一轮按强弱果断拉开。"] : []),
            ...picked.map((c, i) => `${i + 1}. [${c.category}] 标题：${c.title}\n来源：${c.source}\n摘要：${c.snippet}`),
          ].join("\n\n"),
          { schema: judgeSchema, timeout_secs: 180 },
        );
        if (result.items.length !== picked.length) {
          throw new Error(`巡查评分返回 ${result.items.length} 条，与候选 ${picked.length} 条对不上`);
        }
        const composites = result.items
          .filter((v, i) => v.heatScore > 0 && !existingUrls.has(picked[i]?.url ?? ""))
          .map((v) => compositeScore(v.heatScore, v.timelinessScore, v.sourceScore));
        if (!scoresSpreadOk(composites)) {
          lastError = `综合分未拉开（${new Set(composites).size} 个不同分，区间 ${Math.min(...composites)}-${Math.max(...composites)}）`;
          continue;
        }
        judged = result;
      } catch (error) {
        lastError = error instanceof Error ? error.message : "未知错误";
      }
    }
    if (!judged) {
      throw new Error(`巡查评分失败：${lastError}。未写入全同分选题，请稍后重新巡查。`);
    }
    // 入库再卡一次羊毛上限：全批最多 1 条羊毛，留综合分最高的那条
    const woolIdx = judged.items
      .map((v, i) => ({ v, i }))
      .filter(({ v, i }) => v.heatScore > 0 && !existingUrls.has(picked[i]?.url ?? "")
        && (v.category === "羊毛优惠" || isWoolTopic({ title: v.title, heatReason: v.heatReason })))
      .sort((a, b) => compositeScore(b.v.heatScore, b.v.timelinessScore, b.v.sourceScore)
        - compositeScore(a.v.heatScore, a.v.timelinessScore, a.v.sourceScore));
    const woolKeep = woolIdx[0]?.i ?? -1;
    let added = 0;
    const mix = new Map<string, number>();
    for (let i = 0; i < picked.length; i++) {
      const candidate = picked[i];
      const verdict = judged.items[i];
      if (!candidate || !verdict || verdict.heatScore <= 0) continue;
      if (existingUrls.has(candidate.url)) continue;
      const category = verdict.category || candidate.category;
      if ((category === "羊毛优惠" || isWoolTopic({ title: verdict.title, heatReason: verdict.heatReason })) && i !== woolKeep) continue;
      await db.insert(schema.topics).values({
        title: verdict.title || candidate.title,
        sourceUrl: candidate.url,
        sourceName: sourceNameFromUrl(candidate.url, candidate.source),
        heatReason: verdict.heatReason,
        category,
        heatScore: verdict.heatScore,
        timelinessScore: verdict.timelinessScore,
        sourceScore: verdict.sourceScore,
        status: "inbox",
      });
      mix.set(category, (mix.get(category) ?? 0) + 1);
      added++;
    }
    const mixText = [...mix.entries()].map(([k, v]) => `${k}${v}`).join("、");
    await finishTask(ctx, taskId, "done",
      `巡查完成，新增 ${added} 条选题（${mixText || "无"}；羊毛最多 1 条）`, undefined, "collect");
    ctx.invalidateQueries();
    return added;
  } catch (error) {
    await finishTask(ctx, taskId, "failed",
      `巡查失败：${error instanceof Error ? error.message : "未知错误"}`, undefined, "collect");
    ctx.invalidateQueries();
    throw error;
  }
}

function shanghaiDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export const Actions = {
  getState: defineAction({
    description: "读取工作室全部状态：文章（含封面/配图/各平台槽位）、选题收件箱、任务日志、平台账号与设置。",
    request: z.object({}),
    response: z.object({
      articles: z.array(articleSchema),
      topics: z.array(topicSchema),
      tasks: z.array(taskSchema),
      settings: settingsSchema,
      batches: z.array(z.object({
        id: z.number(), status: z.string(), note: z.string(),
        createdAt: z.string(), topicIds: z.array(z.number()),
      })),
      platformAccounts: z.array(
        z.object({
          platform: platformEnum,
          status: accountStatusEnum,
          note: z.string(),
          loginState: loginStateEnum,
          loginCheckedAt: z.string().nullable(),
          realnameStatus: z.string(),
          revenueNote: z.string(),
          nextStep: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const cfg = await loadSettings(ctx);
      const db = ctx.db<typeof schema>();
      const articleRows = await db
        .select()
        .from(schema.articles)
        .orderBy(desc(schema.articles.updatedAt));
      for (const row of articleRows) await ensureSlots(ctx, row.id);
      // 存量越步稿阶段纠正：流水线稿选稿未回填却已越过选稿（甚至已有正文/配图），
      // 一律纠正停回选稿并标注草稿先行例外；选稿已回填但正文仍是草稿先行的，停回写稿。
      // 只纠正阶段与标注，不删正文/配图，不追认草稿为自动写稿。
      for (const row of articleRows) {
        if (!isPipelineArticle(row)) continue;
        if (row.stage === "publish" || row.stage === "retro" || isApproved(row)) continue;
        if (!row.geminiPickReason.trim() && row.stage !== "select") {
          const mark = row.body.trim() && !isDraftFirst(row)
            ? `${row.channel ? `${row.channel} · ` : ""}${DRAFT_FIRST_MARK}（选稿前已有正文，未追认为自动写稿）`
            : row.channel;
          await db.update(schema.articles)
            .set({ stage: "select", channel: mark, draftFirst: row.body.trim() ? 1 : row.draftFirst, updatedAt: new Date() })
            .where(eq(schema.articles.id, row.id));
          await logEvent(ctx, row.id, "select", "系统",
            row.body.trim()
              ? "阶段纠正：草稿先行例外，停在选稿待全自动"
              : "阶段纠正：停在选稿待全自动",
            "存量越步稿纠正：自动选稿完成前不越步写稿/配图/质检；已有正文只作草稿，不追认为自动写稿");
          row.stage = "select";
          row.channel = mark;
          if (row.body.trim()) row.draftFirst = 1;
        } else if (
          row.geminiPickReason.trim() && isDraftFirst(row)
          && ["image", "qc", "gemini_review", "human_review"].includes(row.stage)
        ) {
          await db.update(schema.articles)
            .set({ stage: "write", updatedAt: new Date() })
            .where(eq(schema.articles.id, row.id));
          await logEvent(ctx, row.id, "write", "系统",
            "阶段纠正：草稿先行例外，停在写稿待全自动重写",
            "旧草稿不追认为自动写稿，自动成稿覆盖后才继续配图/质检/复查");
          row.stage = "write";
        }
      }
      // 人工审核关（默认）时，存量卡在人工审核的稿当场移出：各步已齐的全自动直发，
      // 还缺步的（如自动复查没跑完）停到真正缺的那步，排期/resumeFullAuto 自动补完，
      // 界面不再出现「待人工审核/未过人工审核」。打回的稿不动。
      if (cfg.reviewEnabled !== 1) {
        for (const row of articleRows) {
          if (row.stage !== "human_review" || row.humanReviewStatus !== "pending") continue;
          await advancePipeline(ctx, row.id, { force: true });
          const [fresh] = await db.select().from(schema.articles)
            .where(eq(schema.articles.id, row.id));
          if (fresh) Object.assign(row, fresh);
        }
      }
      const topicRows = await db
        .select()
        .from(schema.topics)
        .orderBy(desc(schema.topics.heatScore), desc(schema.topics.id));
      // 来源名与分类补齐：存量选题按域名补来源名、按标题/理由分类并落库
      for (const t of topicRows) {
        const name = sourceNameFromUrl(t.sourceUrl, t.sourceName);
        const classified = classifyTopic(t.title, t.heatReason);
        const category = classified === "羊毛优惠" ? classified : (t.category || classified);
        if ((name && name !== t.sourceName) || category !== t.category) {
          await db.update(schema.topics).set({ sourceName: name || t.sourceName, category }).where(eq(schema.topics.id, t.id));
          if (name) t.sourceName = name;
          t.category = category;
        }
      }
      const taskRows = await db
        .select()
        .from(schema.tasks)
        .orderBy(desc(schema.tasks.id))
        .limit(50);
      const accountRows = await db.select().from(schema.platformAccounts);
      const accountByPlatform = new Map(accountRows.map((a) => [a.platform, a]));
      return {
        articles: await Promise.all(articleRows.map((row) => articleOut(ctx, row, cfg.reviewEnabled === 1))),
        topics: topicRows.map((t) => ({
          id: t.id,
          title: t.title,
          sourceUrl: t.sourceUrl,
          sourceName: sourceNameFromUrl(t.sourceUrl, t.sourceName),
          heatReason: t.heatReason,
          category: t.category || classifyTopic(t.title, t.heatReason),
          heatScore: t.heatScore,
          timelinessScore: t.timelinessScore,
          sourceScore: t.sourceScore,
          compositeScore: Math.round(t.heatScore * 0.5 + t.timelinessScore * 0.3 + t.sourceScore * 0.2),
          geminiStatus: t.geminiStatus,
          geminiReason: t.geminiReason,
          batchId: t.batchId,
          status: t.status,
          createdAt: t.createdAt.toISOString(),
        })),
        batches: (await db.select().from(schema.selectionBatches).orderBy(desc(schema.selectionBatches.id)).limit(10)).map((b) => ({
          id: b.id, status: b.status, note: b.note, createdAt: b.createdAt.toISOString(),
          topicIds: topicRows.filter((t) => t.batchId === b.id).map((t) => t.id),
        })),
        tasks: taskRows.map((t) => ({
          id: t.id,
          kind: t.kind,
          status: t.status,
          detail: t.detail,
          // 任务进度与文章 stage 同步：有关联文章一律以文章当前阶段为准
          progressStage: articleRows.find((a) => a.id === t.articleId)?.stage ?? t.progressStage,
          articleId: t.articleId,
          createdAt: t.createdAt.toISOString(),
          finishedAt: t.finishedAt ? t.finishedAt.toISOString() : null,
        })),
        settings: settingsOut(cfg),
        platformAccounts: schema.PLATFORMS.map((platform) => {
          const account = accountByPlatform.get(platform);
          return {
            platform,
            status: account?.status ?? ("pending_open" as const),
            note: account?.note ?? "",
            loginState: account?.loginState ?? ("unknown" as const),
            loginCheckedAt: account?.loginCheckedAt
              ? account.loginCheckedAt.toISOString()
              : null,
            realnameStatus: account?.realnameStatus ?? "待确认",
            revenueNote: account?.revenueNote ?? "待确认",
            nextStep: account?.nextStep ?? "",
          };
        }),
      };
    },
  }),

  createArticle: defineAction({
    description: "新建一篇空白文章并建好 7 平台+本地的发布槽位。",
    request: z.object({
      title: z.string().trim().min(1).max(200),
      body: z.string().max(50000).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.articles)
        .values({ title: args.title, body: args.body })
        .returning();
      if (!row) throw new Error("新建文章失败");
      await ensureSlots(ctx, row.id);
      await logEvent(ctx, row.id, "collect", "你", "手动新建", args.title);
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateArticle: defineAction({
    description: "保存文章标题、正文与摘要。来源通道/质检/草稿先行标记是服务端只读字段，不接受客户端写入。",
    request: z.object({
      id: z.number().int().positive(),
      title: z.string().trim().min(1).max(200),
      body: z.string().max(50000),
      summary: z.string().max(500),
      tone: z.string().trim().min(1).max(50).default("干货"),
      tags: z.string().max(300).default(""),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [current] = await db.select().from(schema.articles)
        .where(eq(schema.articles.id, args.id));
      if (!current) throw new Error("文章不存在");
      // 流水线稿选稿未回填禁止写正文（标题/摘要可改，清空旧草稿可）；草稿先行同理，
      // 正文由全自动重写覆盖，不许在详情里直接写成“已写稿”。
      if (
        isPipelineArticle(current)
        && args.body !== current.body
        && args.body.trim() !== ""
        && (!current.geminiPickReason.trim() || isDraftFirst(current))
      ) {
        throw new Error(
          !current.geminiPickReason.trim()
            ? "还不能写正文：自动选稿未完成，自动选稿完成前不越步写稿（标题/摘要可先改）"
            : "还不能改这份正文：它是草稿先行例外，未追认为自动写稿，请用 自动自动成稿覆盖",
        );
      }
      const bodyChanged = args.body !== current.body;
      const contentChanged = bodyChanged || args.title !== current.title || args.summary !== current.summary;
      const slotRows0 = await db.select().from(schema.articlePlatforms)
        .where(eq(schema.articlePlatforms.articleId, args.id));
      const alreadyPublished = slotRows0.some(
        (x) => x.status === "published" && (x.url.trim() !== "" || x.backfilledAt !== null));
      const wasApproved = isApproved(current) && !alreadyPublished && current.stage !== "retro";
      await db
        .update(schema.articles)
        .set({
          title: args.title,
          body: args.body,
          summary: args.summary,
          tone: args.tone,
          tags: args.tags,
          // 正文改了：旧质检/复查结论对不上新正文，作废重走，不许拿旧结论过门禁
          ...(bodyChanged && args.body.trim() !== ""
            ? { qcRed: "", qcVerdict: "", qc: "", geminiReviewStatus: "pending", geminiReviewReason: "", geminiReviewDiff: "" }
            : {}),
          // 就绪后改内容：就绪结论作废，按缺步重新判定后主任务再上传发布布（审核关不进人工审核）
          ...(contentChanged && wasApproved
            ? { humanReviewStatus: "pending", stage: "qc" as schema.Stage }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.articles.id, args.id));
      if (contentChanged && wasApproved) {
        const toutiaoSlot = slotRows0.find((x) => x.platform === "toutiao");
        if (toutiaoSlot?.status === "syncing") {
          await db.update(schema.articlePlatforms)
            .set({ status: "pending_publish", updatedAt: new Date() })
            .where(eq(schema.articlePlatforms.id, toutiaoSlot.id));
          await cancelAutoPublishTasks(ctx, args.id, "内容变更，主任务发布已取消，重新判定后主任务再上传发布");
        }
        await logEvent(ctx, args.id, "qc", "系统",
          "内容变更，重新质检/复查后进待主任务发布队列由主任务上传发布", "改标题/摘要/正文后旧质检复查结论作废，系统自动重查，齐了全自动直发（审核开时才进待审队列）");
      }
      if (contentChanged) await advancePipeline(ctx, args.id, { force: true });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteArticle: defineAction({
    description: "删除一篇文章及其配图与平台槽位记录。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.articleEvents).where(eq(schema.articleEvents.articleId, args.id));
      await db
        .delete(schema.articleImages)
        .where(eq(schema.articleImages.articleId, args.id));
      await db
        .delete(schema.articlePlatforms)
        .where(eq(schema.articlePlatforms.articleId, args.id));
      await db.delete(schema.articles).where(eq(schema.articles.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setPlatformStatus: defineAction({
    description:
      "备用手动回填某篇文章在某平台的发布状态（正常流程全自动直发、自动回填，不用你审核、不用手动）。标已发布/同步中/审核中走统一门禁：选稿/正文/质检/复查齐、非红灯、套图齐（1封面+3内页）、非草稿先行（人工审核默认关不拦，只有用户打开审核时才要求点通过），且外部平台账号已开通、登录已确认（本地单列免账号登录）；已发布还必须带真实链接或明确回填确认。未过门禁只能标待开通/待发布。",
    request: z.object({
      articleId: z.number().int().positive(),
      platform: platformEnum,
      status: publishStatusEnum,
      url: z.string().max(500).default(""),
      confirmPublished: z.boolean().default(false),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [article] = await db.select().from(schema.articles)
        .where(eq(schema.articles.id, args.articleId));
      if (!article) throw new Error("文章不存在");
      await ensureSlots(ctx, args.articleId);
      const rows = await db
        .select()
        .from(schema.articlePlatforms)
        .where(eq(schema.articlePlatforms.articleId, args.articleId));
      const existing = rows.find((r) => r.platform === args.platform);
      if (!existing) throw new Error("发布槽位不存在");
      const url = args.url.trim();
      if (url && !/^https?:\/\/\S+$/.test(url)) {
        throw new Error("发布链接格式不对：请填真实的 http(s) 原文链接，或留空并勾选确认已真实发布");
      }
      // 幂等：同一平台已回填已发布且链接相同，重复提交不重复记事件、不改时间
      if (
        args.status === "published" && existing.status === "published"
        && existing.backfilledAt !== null && existing.url === url
      ) {
        return { ok: true };
      }
      const submitted = args.status === "published" || args.status === "syncing" || args.status === "reviewing";
      if (submitted) {
        // 统一门禁：文章侧（真实缺步/非红灯/配图齐；审核默认关不拦）+ 平台侧（账号open且login confirmed，本地单列）
        const images = await db.select().from(schema.articleImages)
          .where(eq(schema.articleImages.articleId, args.articleId));
        const cfg = await loadSettings(ctx);
        const blockers = publishArticleBlockers(article, images.length, cfg.reviewEnabled === 1);
        if (args.platform !== "local") {
          const accounts = await db.select().from(schema.platformAccounts);
          const account = accounts.find((a) => a.platform === args.platform);
          if (!account || account.status !== "open") {
            blockers.push("该平台账号未开通，只能标待开通/待发布");
          } else if (account.loginState !== "confirmed") {
            blockers.push(account.loginState === "expired"
              ? "该平台登录已失效：停发，请本人登录并在平台页确认登录后再回填，不得假发"
              : "该平台登录待确认（未失效）：请本人登录并在平台页确认后再回填");
          }
        }
        if (blockers.length) {
          throw new Error(`发布门禁未过，不能标${args.status === "published" ? "已发布" : args.status === "syncing" ? "同步中" : "审核中"}：${[...new Set(blockers)].join("；")}`);
        }
        if (args.status === "published" && !url && !args.confirmPublished) {
          throw new Error("未真发不能标已发布：请回填真实发布链接，或勾选确认已真实发布");
        }
      }
      await db
        .update(schema.articlePlatforms)
        .set({
          status: args.status,
          url,
          publishedAt:
            args.status === "published"
              ? (existing.publishedAt ?? new Date())
              : null,
          backfilledAt: args.status === "published" ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(schema.articlePlatforms.id, existing.id));
      if (args.status === "published") {
        await logEvent(ctx, args.articleId, "publish", "你（备用手动回填）", `${args.platform} 已真实发布并回填`, url || "明确确认已真实发布");
        await setStage(ctx, args.articleId, "retro");
      }
      await db
        .update(schema.articles)
        .set({ updatedAt: new Date() })
        .where(eq(schema.articles.id, args.articleId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addTopic: defineAction({
    description: "手动往选题收件箱加一条选题，并按热度/时效/来源逐条评分（不给固定同分）。",
    request: z.object({
      title: z.string().trim().min(1).max(200),
      sourceUrl: z.string().max(500).default(""),
      heatReason: z.string().max(300).default(""),
    }),
    response: z.object({ id: z.number(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const sourceName = sourceNameFromUrl(args.sourceUrl, "");
      // 逐条推理评分，不写死同分；评分失败则 0 分入箱并明说，可在选题页重新评分
      const scored = await ctx.inference.complete(
        [
          "给下面这条手动加入的自媒体选题打三项 0-100 整数分：热度分（话题关注度与可写性）、时效分（越新鲜、越值得抢发越高；理由里没提时间就按一般时效判断，不要默认高分）、来源分（来源可信度与可核实性，无链接低、官方/大媒体高）。",
          "按这条选题本身的强弱果断给分，不要给千篇一律的中间分（如热度50/时效70/来源60）。",
          `标题：${args.title}\n来源：${sourceName || "（无链接）"}\n热度理由：${args.heatReason || "（无）"}`,
        ].join("\n\n"),
        {
          schema: z.object({
            heatScore: z.number().int().min(0).max(100),
            timelinessScore: z.number().int().min(0).max(100),
            sourceScore: z.number().int().min(0).max(100),
          }),
          timeout_secs: 120,
        },
      ).catch(() => null);
      const [row] = await db
        .insert(schema.topics)
        .values({
          title: args.title,
          sourceUrl: args.sourceUrl,
          heatReason: args.heatReason,
          category: classifyTopic(args.title, args.heatReason),
          heatScore: scored?.heatScore ?? 0,
          timelinessScore: scored?.timelinessScore ?? 0,
          sourceScore: scored?.sourceScore ?? 0,
          sourceName,
          status: "inbox",
        })
        .returning();
      if (!row) throw new Error("添加选题失败");
      ctx.invalidateQueries();
      return {
        id: row.id,
        detail: scored
          ? `选题已加入收件箱（综合 ${compositeScore(scored.heatScore, scored.timelinessScore, scored.sourceScore)}：热度${scored.heatScore} 时效${scored.timelinessScore} 来源${scored.sourceScore}）`
          : "选题已加入收件箱，但评分失败暂记 0 分，点「重新评分」补评",
      };
    },
  }),

  setTopicStatus: defineAction({
    description: "把选题标为已采用、已忽略或放回收件箱。",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(["inbox", "adopted", "ignored"]),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.topics)
        .set({ status: args.status })
        .where(eq(schema.topics.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteTopic: defineAction({
    description: "删除一条选题。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.topics).where(eq(schema.topics.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  clearIgnoredTopics: defineAction({
    description: "清空全部已忽略的选题。",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.topics).where(eq(schema.topics.status, "ignored"));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  patrolTopics: defineAction({
    description: "多分类巡查选题记入收件箱：实操/工具/玩法/热点/生活/科技为主，羊毛优惠全批最多 1 条。",
    request: z.object({}),
    response: z.object({ added: z.number() }),
    async handler(ctx) {
      const added = await patrol(ctx);
      return { added };
    },
  }),

  runOne: defineAction({
    description:
      "立即全自动跑一篇：选稿→写稿→配图→质检→复查一口气跑完，人工审核默认关、写完进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用手动发；不指定选题时均衡选一条（优先非羊毛）。",
    request: z.object({
      topicId: z.number().int().positive().optional(),
      topicTitle: z.string().trim().max(200).optional(),
    }),
    response: z.object({ articleId: z.number(), detail: z.string(), stage: stageEnum }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      let title = args.topicTitle?.trim() ?? "";
      let sourceNote = "";
      let topicId: number | null = null;
      if (args.topicId) {
        const [topic] = await db.select().from(schema.topics)
          .where(eq(schema.topics.id, args.topicId));
        if (topic) {
          title = topic.title;
          sourceNote = topic.heatReason;
          topicId = topic.id;
        }
      }
      if (!title) {
        const inbox = await db.select().from(schema.topics)
          .where(eq(schema.topics.status, "inbox"));
        const top = pickBalancedTopic(inbox);
        if (top) {
          title = top.title;
          sourceNote = top.heatReason;
          topicId = top.id;
        }
      }
      if (!title) {
        throw new Error("收件箱是空的：先去选题页巡查，或在任务页填一个选题再跑");
      }
      const started = await startPipelineArticle(ctx, title, sourceNote, "run", topicId);
      return { articleId: started.articleId, detail: started.detail, stage: started.stage };
    },
  }),

  autoRunArticle: defineAction({
    description:
      "把一篇未跑完/被打回/卡在人工审核的文章全自动跑完：自动选稿、写稿、配图、质检、复查（含按打回标签定向返工、选题弱自动换题），不用复制回填；人工审核默认关，跑完进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批），不用你审核。",
    request: z.object({ articleId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), detail: z.string(), stage: stageEnum }),
    async handler(ctx, args) {
      const ran = await runFullAutoArticle(ctx, args.articleId, "run");
      return { ok: ran.missing.length === 0, detail: ran.detail, stage: ran.stage };
    },
  }),

  runAutoIfEnabled: defineAction({
    description:
      "全自动排期入口（默认全自动开、人工审核关）：先把待主任务发布的存量稿入队（只入队不上传）（超每日上限的排队下一轮），再把未跑完/卡在人工审核/打回返工的存量稿全自动补完直发，最后均衡选一条新选题（优先非羊毛）全自动跑完进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批）；不用你审核、不用手动发，绝不假发、绝不假标记已发布。",
    request: z.object({}),
    response: z.object({ ran: z.boolean(), detail: z.string() }),
    async handler(ctx) {
      const cfg = await loadSettings(ctx);
      if (cfg.autoEnabled !== 1) {
        return { ran: false, detail: "全自动未开启" };
      }
      const db = ctx.db<typeof schema>();
      // 先入队已就绪的：存量待主任务发布的稿只入队，主任务领取上传，不用你审核、不用手动发
      const pendingPublish = await enqueuePendingMainPublish(ctx);
      if (pendingPublish.queued > 0) {
        return { ran: true, detail: pendingPublish.detail };
      }
      // 先清存量：未跑完的流水线稿、定向打回返工稿，全自动接着跑，不让你复制处理
      const articles = await db.select().from(schema.articles)
        .orderBy(asc(schema.articles.updatedAt));
      // 卡在人工审核的存量稿也算未跑完：系统自动补完缺步（如自动复查）后直发，不停等人工
      const stuck = articles.find((a) =>
        isPipelineArticle(a)
        && a.stage !== "publish" && a.stage !== "retro" && !isApproved(a)
        && !(a.humanReviewStatus === "rejected" && a.rejectReason === "无理由"));
      if (stuck) {
        const ran = await runFullAutoArticle(ctx, stuck.id, "auto");
        return { ran: true, detail: ran.detail };
      }
      const pendingBatch = (await db.select().from(schema.selectionBatches)
        .where(eq(schema.selectionBatches.status, "pending")))[0];
      if (pendingBatch) {
        const resolved = await resolveSelectionBatch(ctx, pendingBatch.id);
        return { ran: true, detail: resolved.detail };
      }
      // 每日上限只约束头条首发新稿（按今日已回填的头条已发布计），节奏不写死
      const today = shanghaiDateKey(new Date());
      const slots = await db.select().from(schema.articlePlatforms);
      const doneToday = slots.filter(
        (slot) =>
          slot.platform === "toutiao" &&
          slot.status === "published" &&
          (slot.url.trim() !== "" || slot.backfilledAt !== null) &&
          slot.publishedAt !== null &&
          shanghaiDateKey(slot.publishedAt) === today,
      ).length;
      if (doneToday >= cfg.dailyLimit) {
        const queued = articles.filter((a) => a.humanReviewStatus === "exempt" && a.stage === "publish").length;
        return {
          ran: false,
          detail: `今日头条首发已发布 ${doneToday} 篇，达到每日上限 ${cfg.dailyLimit} 篇${queued ? `，${queued} 篇已在队列排队明天/下一轮由主任务上传发布` : ""}，不用你操作（只约束头条首发，可在平台页调高，节奏不写死）`,
        };
      }
      let inbox = await db.select().from(schema.topics)
        .where(eq(schema.topics.status, "inbox"));
      if (inbox.length === 0) {
        await patrol(ctx).catch(() => 0);
        inbox = await db.select().from(schema.topics)
          .where(eq(schema.topics.status, "inbox"));
      }
      const top = pickBalancedTopic(inbox);
      if (!top) {
        return { ran: false, detail: "收件箱无可用选题，本轮跳过" };
      }
      const started = await startPipelineArticle(ctx, top.title, top.heatReason, "auto", top.id);
      const accounts = await db.select().from(schema.platformAccounts);
      const toutiao = accounts.find((a) => a.platform === "toutiao");
      const publishNote = !toutiao || toutiao.status !== "open"
        ? "头条账号未开通：待主任务发布被拦，开通并确认登录后主任务上传发布"
        : toutiao.loginState !== "confirmed"
          ? toutiao.loginState === "expired"
            ? "头条登录失效：主任务发布停发，请本人登录并在平台页确认后主任务上传发布"
            : "头条登录待确认（未失效）：在平台页确认已登录后主任务上传发布"
          : "头条已登录，写完进待主任务发布队列由主任务上传发布，不用你审核、不用手动发";
      return {
        ran: true,
        detail: `${started.detail}；${publishNote}。未假发。`,
      };
    },
  }),

  autoPublishArticle: defineAction({
    description: "把一篇文章入队待主任务发布（空间不自行上传、不派发上传任务，不再弹审批；这是被拦/失败后的一键重新入队，主任务排期时领取上传发布到头条，不用你审核、不用手动复制发布）。",
    request: z.object({ articleId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const result = await enqueueMainPublish(ctx, args.articleId, {
        reason: "发布页点「入队待主任务发布」重试",
      });
      return { ok: result.queued, detail: result.detail };
    },
  }),

  dispatchPendingAutoPublish: defineAction({
    description: "存量全自动推进：卡在人工审核或未跑完的流水线稿由系统自动补完选稿/写稿/配图/质检/复查后只入队待主任务发布，已就绪待发的同样只入队（空间不自行上传、不派发上传任务，不再弹审批；人工审核默认关，不用你审核、不用手动发；全自动直发受每日上限约束，超上限在队列排队下一轮由主任务发）。",
    request: z.object({}),
    response: z.object({ dispatched: z.number(), queued: z.number(), detail: z.string() }),
    async handler(ctx) {
      return resumeFullAuto(ctx);
    },
  }),


  listMainPublishQueue: defineAction({
    description: "主任务专用：列出待主任务发布队列（空间不自行上传、不再弹审批）。queueState=ready 的可发（已受每日上限约束，超上限标 queued_limit 排队、被拦标 blocked、已被领取标 claimed 防重复发）；发每篇前先 claimMainPublish 领取，再 getMainPublishPackage 取发布包上传发布，最后 reportAutoPublish 回填真实链接/审核中/失败。",
    request: z.object({}),
    response: z.object({
      dailyLimit: z.number(), doneToday: z.number(), remainingToday: z.number(),
      loginState: z.string(), accountStatus: z.string(),
      items: z.array(z.object({
        articleId: z.number(), title: z.string(), summary: z.string(), tags: z.string(),
        slotStatus: publishStatusEnum,
        queueState: z.enum(["ready", "queued_limit", "blocked", "claimed"]),
        blockers: z.array(z.string()), imageCount: z.number(), hasCover: z.boolean(),
        humanReviewStatus: z.string(), queuedAt: z.string(),
      })),
    }),
    async handler(ctx) {
      const queue = await mainPublishQueue(ctx);
      return {
        dailyLimit: queue.dailyLimit, doneToday: queue.doneToday,
        remainingToday: queue.remainingToday,
        loginState: queue.loginState, accountStatus: queue.accountStatus,
        items: queue.items.map((item) => ({
          articleId: item.article.id, title: item.article.title,
          summary: item.article.summary, tags: item.article.tags,
          slotStatus: item.slot.status, queueState: item.queueState,
          blockers: item.blockers, imageCount: item.imageCount,
          hasCover: Boolean(item.article.coverKey),
          humanReviewStatus: item.article.humanReviewStatus,
          queuedAt: item.slot.updatedAt.toISOString(),
        })),
      };
    },
  }),

  claimMainPublish: defineAction({
    description: "主任务专用：领取一篇待主任务发布的文章再上传发布（槽位标主任务发布中防重复发；已被领取未超时的拒绝重复领取，领取超 2 小时无回填可重领但须先在头条查重；超每日上限排队/被拦/登录失效时拒绝领取并说明）。领取后用 getMainPublishPackage 取包，发布后必须 reportAutoPublish 回填。",
    request: z.object({ articleId: z.number().int().positive() }),
    response: z.object({ claimed: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [article] = await db.select().from(schema.articles)
        .where(eq(schema.articles.id, args.articleId));
      if (!article) throw new Error("文章不存在");
      await ensureSlots(ctx, args.articleId);
      const slotRows = await db.select().from(schema.articlePlatforms)
        .where(eq(schema.articlePlatforms.articleId, args.articleId));
      const slot = slotRows.find((r) => r.platform === "toutiao");
      if (!slot) throw new Error("头条发布槽位不存在");
      if (slot.status === "published" && (slot.url.trim() !== "" || slot.backfilledAt !== null))
        return { claimed: false, detail: "头条已发布，不用重复发" };
      if (slot.status === "reviewing")
        return { claimed: false, detail: "头条已提交，平台审核中，不要重复发" };
      const queue = await mainPublishQueue(ctx);
      const item = queue.items.find((x) => x.article.id === args.articleId);
      if (!item)
        return { claimed: false, detail: "不在待主任务发布队列（未就绪/未进发布步/已打回），不要发" };
      const staleClaim = slot.status === "syncing"
        && Date.now() - slot.updatedAt.getTime() > 2 * 60 * 60_000;
      if (slot.status === "syncing" && !staleClaim)
        return { claimed: false, detail: "已被主任务领取、主任务发布中，防重复发，不要重复领取" };
      if (item.queueState === "blocked")
        return { claimed: false, detail: `待主任务发布被拦，不能领取：${item.blockers.join("；")}` };
      if (item.queueState === "queued_limit" && !staleClaim)
        return { claimed: false, detail: `今日头条首发已达每日上限 ${queue.dailyLimit} 篇，这篇排队中，明天/下一轮再领取` };
      if (staleClaim)
        await cancelAutoPublishTasks(ctx, args.articleId, "主任务领取超时无回填，重新领取（发布前先在头条查重）");
      await db.update(schema.articlePlatforms)
        .set({ status: "syncing", updatedAt: new Date() })
        .where(eq(schema.articlePlatforms.id, slot.id));
      const taskId = await logTask(ctx, "auto", "running",
        `主任务发布中：《${article.title}》头条首发（主任务上传，空间不自行上传）`, args.articleId);
      await db.update(schema.tasks).set({ progressStage: "publish" })
        .where(eq(schema.tasks.id, taskId));
      await logEvent(ctx, args.articleId, "publish", "主任务",
        staleClaim ? "主任务重新领取（上次领取超时，发布前先查重）" : "主任务已领取，正在上传发布",
        "空间不自行上传，不再弹审批；发完 reportAutoPublish 回填");
      ctx.invalidateQueries();
      return {
        claimed: true,
        detail: staleClaim
          ? "已重新领取（上次领取超 2 小时无回填）：发布前先在头条按标题查重，已有同题已发布/审核中就不要重复发，回报其真实链接"
          : "已领取：用 getMainPublishPackage 取发布包上传发布，发完必须 reportAutoPublish 回填",
      };
    },
  }),

  getMainPublishPackage: defineAction({
    description: "主任务专用：取单篇完整发布包（标题/摘要/正文/标签 + 封面与内页图，含文件名/顺序/插入位置/blobKey/url/类型/大小/localPath，dataBase64 能取到字节时一并返回、为空时主任务按 localPath 从空间目录复制落盘改成 filename 再上传）。先 claimMainPublish 领取再取包上传；正文不贴外链，勾头条首发，不标 AI 辅助生成，仅平台强制弹声明且图片确为 AI 生成时勾图片 AI 生成；发完 reportAutoPublish 回填，未真发不标已发布。",
    request: z.object({ articleId: z.number().int().positive() }),
    response: z.object({
      articleId: z.number(), title: z.string(), summary: z.string(),
      body: z.string(), tags: z.string(), tone: z.string(),
      slotStatus: publishStatusEnum, publishInstructions: z.string(),
      images: z.array(z.object({
        role: z.enum(["cover", "body"]), order: z.number(), filename: z.string(),
        blobKey: z.string(), url: z.string(), contentType: z.string(),
        sizeBytes: z.number(), etag: z.string(), caption: z.string(),
        source: z.string(), insertHint: z.string(), dataBase64: z.string(), localPath: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [article] = await db.select().from(schema.articles)
        .where(eq(schema.articles.id, args.articleId));
      if (!article) throw new Error("文章不存在");
      if (!isApproved(article))
        throw new Error("文章未就绪（未过审/未全自动直发），不能取发布包");
      await ensureSlots(ctx, args.articleId);
      const slotRows = await db.select().from(schema.articlePlatforms)
        .where(eq(schema.articlePlatforms.articleId, args.articleId));
      const slot = slotRows.find((r) => r.platform === "toutiao");
      if (!slot) throw new Error("头条发布槽位不存在");
      const bodyImages = await db.select().from(schema.articleImages)
        .where(eq(schema.articleImages.articleId, args.articleId))
        .orderBy(asc(schema.articleImages.sort), asc(schema.articleImages.id));
      const cfg = await loadSettings(ctx);
      const blockers = publishArticleBlockers(article, bodyImages.length, cfg.reviewEnabled === 1);
      if (blockers.length)
        throw new Error(`发布包未就绪：${blockers.join("；")}`);
      const headings = article.body.split("\n")
        .map((line) => line.trim())
        .filter((line) => /^#{1,3}\s+/.test(line))
        .map((line) => line.replace(/^#{1,3}\s+/, ""));
      const extOf = (blobKey: string, contentType: string) => {
        const fromKey = blobKey.match(/\.(jpe?g|png|webp|gif)$/i)?.[1]?.toLowerCase();
        if (fromKey) return fromKey === "jpeg" ? "jpg" : fromKey;
        if (contentType.includes("png")) return "png";
        if (contentType.includes("webp")) return "webp";
        if (contentType.includes("gif")) return "gif";
        return "jpg";
      };
      const imageOut = async (
        role: "cover" | "body", order: number, blobKey: string,
        caption: string, source: string, insertHint: string,
      ) => {
        const meta = await ctx.blobs.head(blobKey).catch(() => null);
        const contentType = meta?.contentType ?? "";
        const url = await ctx.blobs.getUrl(blobKey);
        let dataBase64 = "";
        // url 为绝对地址时顺手把字节带回，主任务可直接落盘；相对地址则靠 blobKey/url 落盘
        if (/^https?:\/\//.test(url)) {
          try {
            const resp = await fetch(url);
            if (resp.ok) {
              const bytes = new Uint8Array(await resp.arrayBuffer());
              let binary = "";
              for (let i = 0; i < bytes.length; i += 0x8000)
                binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
              dataBase64 = btoa(binary);
            }
          } catch { dataBase64 = ""; }
        }
        // 本地落盘路径：blobs/objects/<sha256(blobKey) 前 2 位>/<sha256(blobKey)>
        // 主任务与空间同机时可直接复制该文件改成 filename 上传，不经空间派发、不弹审批
        const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(blobKey));
        const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
        return {
          role, order, localPath: `blobs/objects/${hash.slice(0, 2)}/${hash}`,
          filename: role === "cover" ? `cover.${extOf(blobKey, contentType)}` : `body${order}.${extOf(blobKey, contentType)}`,
          blobKey, url, contentType,
          sizeBytes: meta?.sizeBytes ?? meta?.size ?? 0,
          etag: meta?.etag ?? "", caption, source, insertHint, dataBase64,
        };
      };
      const images = [];
      if (article.coverKey)
        images.push(await imageOut("cover", 0, article.coverKey, "", "", "封面图：设为文章封面"));
      for (let i = 0; i < bodyImages.length; i++) {
        const img = bodyImages[i];
        if (!img) continue;
        const heading = headings.length
          ? headings[Math.min(i, headings.length - 1)]
          : "";
        images.push(await imageOut("body", i + 1, img.blobKey, img.caption, img.source,
          heading ? `内页图 ${i + 1}：插在「${heading}」一节内/节后` : `内页图 ${i + 1}：按顺序均匀插入正文`));
      }
      return {
        articleId: article.id, title: article.title, summary: article.summary,
        body: article.body, tags: article.tags, tone: article.tone,
        slotStatus: slot.status,
        publishInstructions: [
          "发布到今日头条（头条号首发）：发布前先在作品管理按标题查重，已有同题已发布/审核中不要重复发，回报其真实链接与状态。",
          "标题/摘要/正文/标签用发布包原文（标题超平台字数上限只做最小缩短并在回填 detail 注明）；正文不贴任何外链。",
          "封面用 role=cover 的图，内页图按 order 与 insertHint 插入；必须配图，封面传不上不要发纯文字，回报 failed。",
          "勾选「头条首发」声明；不声明原创；不标 AI 辅助生成；仅平台强制弹出 AI 声明且图片确为 AI 生成时勾「图片 AI 生成」。",
          "登录失效/验证码无法处理停发，reportAutoPublish 报 failed 且 loginExpired=true，等本人登录；未真发绝不报 published。",
          "无论成败都 reportAutoPublish 回填 { articleId, platform: \"toutiao\", status, url, detail, loginExpired }。",
        ].join("\n"),
        images,
      };
    },
  }),

  reportAutoPublish: defineAction({
    description: "主任务发布后回填结果（主任务专用）：真发成功带真实链接报 published，平台审核中报 reviewing，失败/登录失效报 failed（失败自动回待主任务发布队列可重试，登录失效停发等本人登录）。未真发绝不报 published，服务端校验链接与门禁后才标已发布。",
    request: z.object({
      articleId: z.number().int().positive(),
      platform: platformEnum.default("toutiao"),
      status: z.enum(["published", "reviewing", "failed"]),
      url: z.string().max(500).default(""),
      detail: z.string().max(1000).default(""),
      loginExpired: z.boolean().default(false),
    }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [article] = await db.select().from(schema.articles)
        .where(eq(schema.articles.id, args.articleId));
      if (!article) throw new Error("文章不存在");
      await ensureSlots(ctx, args.articleId);
      const slotRows = await db.select().from(schema.articlePlatforms)
        .where(eq(schema.articlePlatforms.articleId, args.articleId));
      const slot = slotRows.find((r) => r.platform === args.platform);
      if (!slot) throw new Error("发布槽位不存在");
      const url = args.url.trim();
      if (url && !/^https?:\/\/\S+$/.test(url)) {
        throw new Error("发布链接格式不对：请回报真实的 http(s) 原文链接");
      }
      if (args.status === "published" && !url) {
        throw new Error("未拿到真实发布链接不能报已发布：平台审核中请报 reviewing");
      }
      // 幂等：同一链接重复回报不重复记事件
      if (args.status === "published" && slot.status === "published" && slot.url === url) {
        return { ok: true, detail: "已由主任务发布（重复回报未重复处理）" };
      }
      if (args.status !== "failed") {
        const images = await db.select().from(schema.articleImages)
          .where(eq(schema.articleImages.articleId, args.articleId));
        const cfg = await loadSettings(ctx);
        const blockers = publishArticleBlockers(article, images.length, cfg.reviewEnabled === 1);
        if (blockers.length && !isApproved(article)) {
          throw new Error(`主任务发布回报被拦：${blockers.join("；")}`);
        }
        await db.update(schema.platformAccounts)
          .set({ loginState: "confirmed", loginCheckedAt: new Date(), updatedAt: new Date() })
          .where(eq(schema.platformAccounts.platform, args.platform));
      }
      if (args.status === "published") {
        await db.update(schema.articlePlatforms).set({
          status: "published", url,
          publishedAt: slot.publishedAt ?? new Date(),
          backfilledAt: new Date(), updatedAt: new Date(),
        }).where(eq(schema.articlePlatforms.id, slot.id));
        await setStage(ctx, args.articleId, "retro");
        await finishAutoPublishTasks(ctx, args.articleId, "done",
          `主任务发布完成：《${article.title}》头条已发布 ${url}`);
        await logEvent(ctx, args.articleId, "publish", "主任务",
          "头条已由主任务发布", [url, args.detail].filter(Boolean).join("；"));
        ctx.invalidateQueries();
        return { ok: true, detail: `头条已由主任务发布：${url}` };
      }
      if (args.status === "reviewing") {
        await db.update(schema.articlePlatforms).set({
          status: "reviewing", url, updatedAt: new Date(),
        }).where(eq(schema.articlePlatforms.id, slot.id));
        await finishAutoPublishTasks(ctx, args.articleId, "done",
          `主任务已提交：《${article.title}》头条平台审核中`);
        await logEvent(ctx, args.articleId, "publish", "主任务",
          "头条已由主任务提交，平台审核中", [url, args.detail].filter(Boolean).join("；"));
        ctx.invalidateQueries();
        return { ok: true, detail: "头条已由主任务提交，平台审核中，主任务跟进" };
      }
      // failed：槽位回待主任务发布队列可重试；被打回/已撤销的不动槽位
      if (isApproved(article) && slot.status !== "published") {
        await db.update(schema.articlePlatforms)
          .set({ status: "pending_publish", updatedAt: new Date() })
          .where(eq(schema.articlePlatforms.id, slot.id));
      }
      if (args.loginExpired) {
        await db.update(schema.platformAccounts)
          .set({ loginState: "expired", loginCheckedAt: new Date(), updatedAt: new Date() })
          .where(eq(schema.platformAccounts.platform, args.platform));
      }
      await cancelAutoPublishTasks(ctx, args.articleId,
        `主任务发布失败：《${article.title}》${args.detail || "原因未明"}。不用手动发，处理后点「入队待主任务发布」重试`);
      await logEvent(ctx, args.articleId, "publish", "主任务",
        `主任务发布失败：${args.detail || "原因未明"}`,
        args.loginExpired ? "头条登录失效，请本人登录后在平台页确认，主任务再上传发布" : "不用手动发，点发布页「入队待主任务发布」重试");
      ctx.invalidateQueries();
      return {
        ok: false,
        detail: args.loginExpired
          ? "主任务发布停发：头条登录失效，请本人登录后在平台页确认，主任务再上传发布"
          : `主任务发布失败：${args.detail || "原因未明"}。不用手动发，可点「入队待主任务发布」重试`,
      };
    },
  }),

  updateSettings: defineAction({
    description: "更新全自动开关（默认开）、人工审核开关（默认关，关时全程全自动直发不拦）、每日上限、排期说明、四规则与默认写作参数。",
    request: z.object({
      autoEnabled: z.boolean().optional(),
      reviewEnabled: z.boolean().optional(),
      dailyLimit: z.number().int().min(0).max(20).optional(),
      scheduleNote: z.string().max(500).optional(),
      rules: z.string().max(2000).optional(),
      defaultWords: z.number().int().min(200).max(5000).optional(),
      defaultTone: z.string().max(200).optional(),
      coverStyle: z.string().max(200).optional(),
    }),
    response: z.object({ settings: settingsSchema }),
    async handler(ctx, args) {
      await loadSettings(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.settings)
        .set({
          ...(args.autoEnabled !== undefined
            ? { autoEnabled: args.autoEnabled ? 1 : 0 }
            : {}),
          ...(args.reviewEnabled !== undefined ? { reviewEnabled: args.reviewEnabled ? 1 : 0 } : {}),
          ...(args.dailyLimit !== undefined ? { dailyLimit: args.dailyLimit } : {}),
          ...(args.scheduleNote !== undefined
            ? { scheduleNote: args.scheduleNote }
            : {}),
          ...(args.rules !== undefined ? { rules: args.rules } : {}),
          ...(args.defaultWords !== undefined
            ? { defaultWords: args.defaultWords }
            : {}),
          ...(args.defaultTone !== undefined ? { defaultTone: args.defaultTone } : {}),
          ...(args.coverStyle !== undefined ? { coverStyle: args.coverStyle } : {}),
        })
        .where(eq(schema.settings.id, 1));
      // 关人工审核立即生效：卡在人工审核/未跑完的稿系统自动补完缺步后全自动直发，
      // 不留队列、不停等人工（打回无理由的稿尊重用户决定不自动重跑）。
      if (args.reviewEnabled === false) {
        await resumeFullAuto(ctx);
      }
      const cfg = await loadSettings(ctx);
      ctx.invalidateQueries();
      return { settings: settingsOut(cfg) };
    },
  }),

  updatePlatformAccount: defineAction({
    description: "更新平台账号的开通状态、登录态（发布前确认，失效停发）、实名/收益/下一步与备注。",
    request: z.object({
      platform: platformEnum,
      status: accountStatusEnum,
      note: z.string().max(300).default(""),
      loginState: loginStateEnum.optional(),
      realnameStatus: z.string().max(100).optional(),
      revenueNote: z.string().max(200).optional(),
      nextStep: z.string().max(200).optional(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await ensureSeed(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.platformAccounts)
        .set({
          status: args.status,
          note: args.note,
          ...(args.loginState !== undefined
            ? { loginState: args.loginState, loginCheckedAt: new Date() }
            : {}),
          ...(args.realnameStatus !== undefined
            ? { realnameStatus: args.realnameStatus }
            : {}),
          ...(args.revenueNote !== undefined ? { revenueNote: args.revenueNote } : {}),
          ...(args.nextStep !== undefined ? { nextStep: args.nextStep } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.platformAccounts.platform, args.platform));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  generateImage: defineAction({
    description: "为文章生成封面或正文配图；带 replaceImageId 时单独重绘那一张内页，不动其他图。",
    request: z.object({
      articleId: z.number().int().positive(),
      kind: z.enum(["cover", "body"]),
      prompt: z.string().trim().max(500).optional(),
      replaceImageId: z.number().int().positive().optional(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const cfg = await loadSettings(ctx);
      const db = ctx.db<typeof schema>();
      const [article] = await db
        .select()
        .from(schema.articles)
        .where(eq(schema.articles.id, args.articleId));
      if (!article) throw new Error("文章不存在");
      assertPickDone(article, "配图");
      assertBodyDone(article, "配图");
      if (args.replaceImageId) {
        const [img] = await db.select().from(schema.articleImages)
          .where(eq(schema.articleImages.id, args.replaceImageId));
        if (!img || img.articleId !== args.articleId) throw new Error("要替换的配图不属于这篇文章");
      }
      const prompt =
        args.prompt ||
        `Editorial illustration for an article titled "${article.title}". ${cfg.coverStyle}`;
      const media = await ctx.tool.generate_media(prompt, {
        orientation: "landscape",
      });
      if (args.kind === "cover") {
        await db
          .update(schema.articles)
          .set({ coverKey: media.blobKey, updatedAt: new Date() })
          .where(eq(schema.articles.id, args.articleId));
      } else if (args.replaceImageId) {
        await db
          .update(schema.articleImages)
          .set({ blobKey: media.blobKey, source: "AI 生成（单张重绘）" })
          .where(eq(schema.articleImages.id, args.replaceImageId));
      } else {
        const existing = await db
          .select()
          .from(schema.articleImages)
          .where(eq(schema.articleImages.articleId, args.articleId));
        await db.insert(schema.articleImages).values({
          articleId: args.articleId,
          blobKey: media.blobKey,
          caption: "",
          kind: "body",
          source: "AI 生成",
          sort: existing.length,
        });
      }
      await afterImageChange(ctx, args.articleId, "配图生成");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  uploadImage: defineAction({
    description: "上传图片作封面或正文配图；带 replaceImageId 时单独替换那一张内页。",
    request: z.object({
      articleId: z.number().int().positive(),
      kind: z.enum(["cover", "body"]),
      dataBase64: z.string().min(1),
      mimeType: z.string().min(1),
      replaceImageId: z.number().int().positive().optional(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      if (!args.mimeType.startsWith("image/")) {
        throw new Error("只能上传图片文件");
      }
      const db0 = ctx.db<typeof schema>();
      const [upArticle] = await db0.select().from(schema.articles)
        .where(eq(schema.articles.id, args.articleId));
      if (!upArticle) throw new Error("文章不存在");
      assertPickDone(upArticle, "配图");
      assertBodyDone(upArticle, "配图");
      if (args.replaceImageId) {
        const [img] = await db0.select().from(schema.articleImages)
          .where(eq(schema.articleImages.id, args.replaceImageId));
        if (!img || img.articleId !== args.articleId) throw new Error("要替换的配图不属于这篇文章");
      }
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ext = args.mimeType.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "png";
      const key = `uploads/${args.articleId}-${Date.now()}.${ext}`;
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      const db = ctx.db<typeof schema>();
      if (args.kind === "cover") {
        await db
          .update(schema.articles)
          .set({ coverKey: key, updatedAt: new Date() })
          .where(eq(schema.articles.id, args.articleId));
      } else if (args.replaceImageId) {
        await db
          .update(schema.articleImages)
          .set({ blobKey: key, source: "本地上传（单张替换）" })
          .where(eq(schema.articleImages.id, args.replaceImageId));
      } else {
        const existing = await db
          .select()
          .from(schema.articleImages)
          .where(eq(schema.articleImages.articleId, args.articleId));
        await db.insert(schema.articleImages).values({
          articleId: args.articleId,
          blobKey: key,
          caption: "",
          kind: "body",
          source: "本地上传",
          sort: existing.length,
        });
      }
      await afterImageChange(ctx, args.articleId, "你（上传）");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteImage: defineAction({
    description: "删除一张正文配图。",
    request: z.object({ imageId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [img] = await db.select().from(schema.articleImages)
        .where(eq(schema.articleImages.id, args.imageId));
      await db
        .delete(schema.articleImages)
        .where(eq(schema.articleImages.id, args.imageId));
      if (img) await afterImageChange(ctx, img.articleId, "你");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  removeCover: defineAction({
    description: "移除文章封面。",
    request: z.object({ articleId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.articles)
        .set({ coverKey: null, updatedAt: new Date() })
        .where(eq(schema.articles.id, args.articleId));
      await afterImageChange(ctx, args.articleId, "你");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  fillImageSet: defineAction({
    description: "补齐多图套图：缺封面补封面，内页补到至少 3 张（套图目标 1 封面 + 3~8 内页，风格统一）。",
    request: z.object({ articleId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const cfg = await loadSettings(ctx);
      const db = ctx.db<typeof schema>();
      const [article] = await db
        .select()
        .from(schema.articles)
        .where(eq(schema.articles.id, args.articleId));
      if (!article) throw new Error("文章不存在");
      assertPickDone(article, "配图");
      assertBodyDone(article, "配图");
      const existing = await db
        .select()
        .from(schema.articleImages)
        .where(eq(schema.articleImages.articleId, args.articleId));
      const jobs: Promise<void>[] = [];
      if (!article.coverKey) {
        jobs.push(
          ctx.tool
            .generate_media(
              `Editorial cover illustration for an article titled "${article.title}". ${cfg.coverStyle}`,
              { orientation: "landscape" },
            )
            .then(async (media) => {
              await db
                .update(schema.articles)
                .set({ coverKey: media.blobKey, updatedAt: new Date() })
                .where(eq(schema.articles.id, args.articleId));
            })
            .catch(() => undefined),
        );
      }
      const missing = Math.max(0, 3 - existing.length);
      for (let i = 0; i < missing; i++) {
        const sort = existing.length + i;
        jobs.push(
          ctx.tool
            .generate_media(
              `Editorial illustration, scene ${sort + 1} for an article titled "${article.title}", distinct scene, consistent visual style with the cover. ${cfg.coverStyle}`,
              { orientation: "landscape" },
            )
            .then(async (media) => {
              await db.insert(schema.articleImages).values({
                articleId: args.articleId,
                blobKey: media.blobKey,
                caption: "",
                kind: "body",
                source: "AI 生成",
                sort,
              });
            })
            .catch(() => undefined),
        );
      }
      if (jobs.length === 0) {
        const adv0 = await advancePipeline(ctx, args.articleId);
        ctx.invalidateQueries();
        return { ok: true, detail: `套图已齐：1 封面 + 内页不少于 3 张${adv0.stage === "publish" ? "，全自动直发" : adv0.stage === "human_review" ? "，人工审核开着才进待审队列" : adv0.missing.length ? `；还缺${adv0.missing.join("、")}` : ""}` };
      }
      await Promise.all(jobs);
      const [fresh] = await db.select().from(schema.articles).where(eq(schema.articles.id, args.articleId));
      const imgsNow = await db.select().from(schema.articleImages)
        .where(eq(schema.articleImages.articleId, args.articleId));
      await logEvent(ctx, args.articleId, "image", "配图生成",
        fresh?.coverKey && imgsNow.length > 0
          ? `封面已配，内页 ${imgsNow.length} 张`
          : `配图仍缺：封面${fresh?.coverKey ? "已配" : "未配"}、内页 ${imgsNow.length} 张`,
        "套图目标 1 封面+3~8 内页");
      const adv = await advancePipeline(ctx, args.articleId);
      ctx.invalidateQueries();
      return {
        ok: true,
        detail: adv.stage === "publish"
          ? "已补齐套图（1 封面 + 3~8 内页），全自动直发，不用你审核"
          : adv.stage === "human_review"
            ? "已补齐套图（1 封面 + 3~8 内页），人工审核开着才进待审队列"
          : `已补套图，现停在「${STAGE_LABEL[adv.stage]}」${adv.missing.length ? `：还缺${adv.missing.join("、")}` : ""}，每张可单独改`,
      };
    },
  }),

  reviewArticle: defineAction({
    description: "可选人工审核（默认关，全自动直发不用审核；只有用户打开审核时才用一键通过）：通过后进待主任务发布队列由主任务上传发布到头条首发，或打回（8 个原因标签定向返工，也可无理由直接打回停在当前阶段）；落库同写 5 秒撤销快照。",
    request: z.object({
      id: z.number().int().positive(),
      decision: z.enum(["approve", "reject"]),
      reasonTag: z.enum(["无理由", "选题弱", "标题差", "开头弱", "结构乱", "事实存疑", "太AI味", "配图差", "换角度"]).optional(),
    }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, args.id));
      if (!article) throw new Error("文章不存在");
      if (isApproved(article) && args.decision === "approve") {
        // 重复点通过不重复审核，但存量已过审未发的顺手入队待主任务发布
        const queuedResult = await enqueueMainPublish(ctx, args.id, {
          respectDailyLimit: article.humanReviewStatus === "exempt",
          reason: "已就绪稿入队待主任务发布（不用你审核、不用手动发）",
        });
        return { ok: true, detail: `已就绪，${queuedResult.detail}` };
      }
      // 一键过必须进人工审核阶段；打回不设阶段门槛：稿子停在任何未过审阶段
      // （选稿/写稿/配图/质检/复查待回填）都能直接打回，不用等它走到审核卡。
      if (args.decision === "approve"
        && (article.stage !== "human_review" || article.humanReviewStatus !== "pending")) {
        throw new Error(`还不能一键过：当前停在「${STAGE_LABEL[article.stage]}」阶段（人工审核默认关，系统补齐缺步后入队待主任务发布，不用等审核；不想发可以直接打回）`);
      }
      if (args.decision === "reject"
        && (isApproved(article) || article.stage === "publish" || article.stage === "retro")) {
        throw new Error("已就绪待主任务发布/已发布的稿子不能打回");
      }
      if (args.decision === "approve") {
        // 一键过服务端守卫只管稿件：红灯/待回填/无配图拒绝；头条开通/登录不拦审核，
        // 只拦主任务发布入队（被拦时写明原因，条件恢复后主任务上传发布）。
        const images = await db.select().from(schema.articleImages)
          .where(eq(schema.articleImages.articleId, args.id));
        const light = evaluateLight({
          hasCover: Boolean(article.coverKey), imageCount: images.length,
          qcRed: article.qcRed, qcVerdict: article.qcVerdict,
          geminiReviewStatus: article.geminiReviewStatus,
          geminiPickReason: article.geminiPickReason,
          draftFirst: isDraftFirst(article),
        });
        const pipeline = isPipelineArticle(article);
        const blockers: string[] = [];
        if (light.light === "red") blockers.push(`红灯停发（${light.lightReason}）`);
        if (pipeline && !article.geminiPickReason.trim())
          blockers.push("自动选稿未完成（点「全自动跑完」）");
        if (!article.body.trim() || isDraftFirst(article))
          blockers.push(isDraftFirst(article)
            ? "正文是草稿先行例外，未追认为自动写稿（点「全自动跑完」）"
            : pipeline ? "正文未写完（点「全自动跑完」）" : "正文为空");
        if (pipeline && article.geminiReviewStatus === "revise")
          blockers.push(`自动复查需改${article.geminiReviewReason ? `：${article.geminiReviewReason}` : ""}（回写稿改完再复查）`);
        else if (pipeline && article.geminiReviewStatus !== "pass")
          blockers.push("自动复查未完成（点「全自动跑完」）");
        if (!article.qcRed.trim() && !article.qcVerdict.trim())
          blockers.push("Muse 质检未完成（先在写作详情跑质检）");
        if (!article.coverKey || images.length < 3)
          blockers.push(`配图未齐（封面${article.coverKey ? "已配" : "未配"}、内页 ${images.length}/3 张，先补齐套图）`);
        if (blockers.length) {
          throw new Error(`一键过被拦：${[...new Set(blockers)].join("；")}。先修完再过，或打回定向返工。`);
        }
        // 过审即入队待主任务发布：先读槽位原状态进撤销快照（5 秒内撤销连槽位一起还原、
        // 主任务发布任务核对到已撤销会中止），再入队待主任务发布，不用手动发。
        await ensureSlots(ctx, args.id);
        const slotRows = await db.select().from(schema.articlePlatforms)
          .where(eq(schema.articlePlatforms.articleId, args.id));
        const toutiaoSlot = slotRows.find((r) => r.platform === "toutiao");
        await db.update(schema.articles).set({
          humanReviewStatus: "approved", stage: "publish", rejectReason: "", updatedAt: new Date(),
          ...reviewUndoFields({
            stage: article.stage, humanReviewStatus: article.humanReviewStatus,
            rejectReason: article.rejectReason,
            toutiaoSlotPrev: toutiaoSlot?.status ?? null,
          }),
        }).where(eq(schema.articles.id, args.id));
        const queuedResult = await enqueueMainPublish(ctx, args.id, {
          reason: "人工审核通过入队待主任务发布",
        });
        await logEvent(ctx, args.id, "human_review", "你",
          queuedResult.queued ? "人工审核通过，待主任务发布" : "人工审核通过，待主任务发布被拦",
          `${article.title}；${queuedResult.detail}`);
        ctx.invalidateQueries();
        return { ok: true, detail: `已通过，${queuedResult.detail}` };
      }
      // 不带标签打回就是无理由打回，不偷偷安一个理由；无理由不定向返工，停在当前阶段。
      const tag = args.reasonTag ?? "无理由";
      const target: Record<string, { stage: schema.Stage; where: string }> = {
        "无理由": { stage: article.stage, where: `停在「${STAGE_LABEL[article.stage]}」，不定向返工` },
        "选题弱": { stage: "select", where: "回②选稿：换选题重新自动选" },
        "标题差": { stage: "write", where: "回③写稿：只重拟标题，不动正文结构" },
        "开头弱": { stage: "write", where: "回③写稿：只重写开头钩子，后文不动" },
        "结构乱": { stage: "write", where: "回③写稿：重排小标题结构，素材保留" },
        "事实存疑": { stage: "qc", where: "回⑤质检：核事实红项，改完再复查" },
        "太AI味": { stage: "write", where: "回③写稿：自动润稿去 AI 味" },
        "配图差": { stage: "image", where: "回④配图：只换图，不动文案" },
        "换角度": { stage: "write", where: "回③写稿：换角度重写，选题保留" },
      };
      const dest = target[tag] ?? { stage: "write" as schema.Stage, where: "回写稿返工" };
      if (article.humanReviewStatus === "rejected" && article.rejectReason === tag) {
        return { ok: true, detail: `已打回（${tag}），停在「${STAGE_LABEL[article.stage]}」返工（重复提交未重复处理）` };
      }
      // 还没走到返工目标步就打回：只退不进，停在当前阶段，不越步跳到后面的阶段。
      const order = schema.STAGES as readonly schema.Stage[];
      const destStage = order[Math.min(order.indexOf(dest.stage), order.indexOf(article.stage))]
        ?? dest.stage;
      const where = destStage === dest.stage
        ? dest.where
        : `还没走到那步，先停在「${STAGE_LABEL[destStage]}」按「${tag}」返工`;
      await db.update(schema.articles).set({
        humanReviewStatus: "rejected", stage: destStage, rejectReason: tag, updatedAt: new Date(),
        ...reviewUndoFields({
          stage: article.stage, humanReviewStatus: article.humanReviewStatus,
          rejectReason: article.rejectReason, toutiaoSlotPrev: null,
        }),
      }).where(eq(schema.articles.id, args.id));
      await logEvent(ctx, args.id, "human_review", "你", `打回：${tag}`, where);
      ctx.invalidateQueries();
      return { ok: true, detail: tag === "无理由"
        ? `已打回（无理由）：${where}。`
        : `已打回（${tag}）：${where}。定向返工，不整篇重跑。` };
    },
  }),

  undoReview: defineAction({
    description: "撤销刚做的审核决定（通过/打回）：只认服务端快照、只在 5 秒窗口内（服务端留 15 秒含延迟）恢复审核前状态并取消主任务发布，已真发布的不能撤销。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [article] = await db.select().from(schema.articles).where(eq(schema.articles.id, args.id));
      if (!article) throw new Error("文章不存在");
      const snap = parseReviewUndo(article.reviewUndo);
      const at = article.reviewUndoAt?.getTime() ?? 0;
      if (!snap || !at || Date.now() - at > 15_000) {
        throw new Error("撤销窗口已过（5 秒），审核决定已生效；要改请重新审核/打回");
      }
      const slotRows = await db.select().from(schema.articlePlatforms)
        .where(eq(schema.articlePlatforms.articleId, args.id));
      if (slotRows.some((r) => r.status === "published" && (r.url.trim() !== "" || r.backfilledAt !== null))) {
        throw new Error("已经主任务发布完成，不能撤销审核");
      }
      await db.update(schema.articles).set({
        stage: snap.stage, humanReviewStatus: snap.humanReviewStatus,
        rejectReason: snap.rejectReason, reviewUndo: "", reviewUndoAt: null,
        updatedAt: new Date(),
      }).where(eq(schema.articles.id, args.id));
      // 通过时头条槽位被标待主任务发布/待主任务发布的，连槽位一起还原并取消主任务发布任务
      // （任务发布前会核对审核状态，看到已撤销会中止，不会误发）
      const toutiaoSlot = slotRows.find((r) => r.platform === "toutiao");
      if (toutiaoSlot && (toutiaoSlot.status === "pending_publish" || toutiaoSlot.status === "syncing")
        && (snap.toutiaoSlotPrev === "none" || snap.toutiaoSlotPrev === "pending_open"
          || snap.toutiaoSlotPrev === "pending_publish")) {
        await db.update(schema.articlePlatforms)
          .set({ status: snap.toutiaoSlotPrev, updatedAt: new Date() })
          .where(eq(schema.articlePlatforms.id, toutiaoSlot.id));
      }
      await cancelAutoPublishTasks(ctx, args.id, "审核已撤销，主任务发布已取消");
      await logEvent(ctx, args.id, "human_review", "你", "撤销审核决定",
        `5 秒内撤销，回到审核前：停在「${STAGE_LABEL[snap.stage]}」${snap.rejectReason ? `，打回原因「${snap.rejectReason}」` : ""}`);
      ctx.invalidateQueries();
      return { ok: true, detail: `已撤销，回到审核前（停在「${STAGE_LABEL[snap.stage]}」）` };
    },
  }),

  submitGeminiSelection: defineAction({
    description: "勾选 3-5 条候选，系统自动选 1 条（优先非羊毛）并全自动写完进待主任务发布队列由主任务上传发布，不用你审核、不用复制回填。",
    request: z.object({ topicIds: z.array(z.number().int().positive()).min(3).max(5) }),
    response: z.object({ batchId: z.number(), articleId: z.number(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (new Set(args.topicIds).size !== args.topicIds.length) {
        throw new Error("候选选题有重复，请勾选 3-5 条不同的选题");
      }
      for (const topicId of args.topicIds) {
        const [t] = await db.select().from(schema.topics).where(eq(schema.topics.id, topicId));
        if (!t) throw new Error(`选题 #${topicId} 不存在`);
        if (t.geminiStatus === "pending" && t.batchId !== null) {
          throw new Error(`《${t.title}》已在选稿批次 #${t.batchId} 待处理，点那批的「全自动处理」即可`);
        }
        if (t.status !== "inbox") throw new Error(`《${t.title}》不在收件箱，不能参加选稿`);
      }
      const [batch] = await db.insert(schema.selectionBatches).values({
        status: "pending", note: "全自动选稿处理中",
      }).returning();
      if (!batch) throw new Error("创建选稿批次失败");
      for (const topicId of args.topicIds) {
        await db.update(schema.topics).set({
          geminiStatus: "pending", geminiReason: "", batchId: batch.id,
        }).where(eq(schema.topics.id, topicId));
      }
      const resolved = await resolveSelectionBatch(ctx, batch.id);
      ctx.invalidateQueries();
      return { batchId: batch.id, articleId: resolved.articleId, detail: resolved.detail };
    },
  }),

  autoResolveBatch: defineAction({
    description: "把一批待处理的选稿候选全自动处理：自动选 1 条并写完进待主任务发布队列由主任务上传发布，不用你审核、不用复制回填。",
    request: z.object({ batchId: z.number().int().positive() }),
    response: z.object({ articleId: z.number(), detail: z.string() }),
    async handler(ctx, args) {
      const resolved = await resolveSelectionBatch(ctx, args.batchId);
      ctx.invalidateQueries();
      return resolved;
    },
  }),

  backfillGeminiSelection: defineAction({
    description: "助手回填选稿结论（界面已全自动，不用复制；仅供助手写入外部结论）：选中一条建文章。",
    request: z.object({
      batchId: z.number().int().positive(),
      pickedTopicId: z.number().int().positive(),
      pickReason: z.string().trim().min(1).max(500),
      rejected: z.array(z.object({
        topicId: z.number().int().positive(), reason: z.string().max(300),
      })).default([]),
    }),
    response: z.object({ articleId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [batch] = await db.select().from(schema.selectionBatches)
        .where(eq(schema.selectionBatches.id, args.batchId));
      if (!batch) throw new Error("选稿批次不存在");
      if (batch.status !== "pending") {
        throw new Error(`选稿批次 #${args.batchId} 已回填（${batch.note}），不能重复回填建文章`);
      }
      const [topic] = await db.select().from(schema.topics).where(eq(schema.topics.id, args.pickedTopicId));
      if (!topic) throw new Error("选中选题不存在");
      if (topic.batchId !== args.batchId || topic.geminiStatus !== "pending") {
        throw new Error(`选中选题不属于选稿批次 #${args.batchId} 待回填候选，不能回填`);
      }
      const rejectedIds = args.rejected.map((r) => r.topicId);
      if (new Set(rejectedIds).size !== rejectedIds.length || rejectedIds.includes(args.pickedTopicId)) {
        throw new Error("落选名单有重复或包含选中选题，请核对后回填");
      }
      for (const r of args.rejected) {
        const [rt] = await db.select().from(schema.topics).where(eq(schema.topics.id, r.topicId));
        if (!rt || rt.batchId !== args.batchId || rt.geminiStatus !== "pending") {
          throw new Error(`落选选题 #${r.topicId} 不属于选稿批次 #${args.batchId} 待回填候选，不能回填`);
        }
      }
      await db.update(schema.topics).set({
        geminiStatus: "picked", geminiReason: args.pickReason, status: "adopted",
      }).where(eq(schema.topics.id, args.pickedTopicId));
      for (const r of args.rejected) {
        await db.update(schema.topics).set({
          geminiStatus: "rejected", geminiReason: r.reason || "自动未选（未填理由）",
        }).where(eq(schema.topics.id, r.topicId));
      }
      await db.update(schema.selectionBatches).set({
        status: "done", finishedAt: new Date(), note: `自动选中：${topic.title}`,
      }).where(eq(schema.selectionBatches.id, args.batchId));
      const [article] = await db.insert(schema.articles).values({
        title: topic.title, summary: topic.heatReason, topicId: topic.id,
        stage: "write", geminiPickReason: args.pickReason,
        origin: "自动选稿", channel: "自动选稿 · 待写稿回填",
        publishPlan: "头条首发；72 小时后同步其他平台，其他平台另备不同稿",
      }).returning();
      if (!article) throw new Error("建文章失败");
      await ensureSlots(ctx, article.id);
      await logEvent(ctx, article.id, "collect", "Muse", "题材已收集", `${sourceNameFromUrl(topic.sourceUrl, topic.sourceName)} ${topic.sourceUrl}`.trim());
      await logEvent(ctx, article.id, "select", "Gemini", `选中：${topic.title}`, args.pickReason);
      ctx.invalidateQueries();
      return { articleId: article.id };
    },
  }),

  backfillGeminiPick: defineAction({
    description: "给已有文章回填自动选稿理由；回填后按缺步推进，齐了全自动直发（人工审核默认关）。",
    request: z.object({
      articleId: z.number().int().positive(),
      pickReason: z.string().trim().min(1).max(500),
    }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [current] = await db.select().from(schema.articles).where(eq(schema.articles.id, args.articleId));
      if (!current) throw new Error("文章不存在");
      if (current.geminiPickReason.trim()) {
        if (current.geminiPickReason.trim() === args.pickReason) {
          return { ok: true, detail: "自动选稿已回填（重复提交未重复处理）" };
        }
        throw new Error("自动选稿已回填，不能重复回填覆盖选稿理由");
      }
      if (current.stage === "publish" || current.stage === "retro" || isApproved(current)) {
        throw new Error("已过审/进发布/复盘，不能再回填 自动选稿");
      }
      // 自动选稿完成前已有正文 = 草稿先行例外：标注并作废其质检/复查结论，
      // 不追认为自动写稿，停写稿等自动成稿覆盖。
      const draftFirst = !current.geminiPickReason.trim() && Boolean(current.body.trim());
      await db.update(schema.articles).set({
        geminiPickReason: args.pickReason,
        ...(draftFirst
          ? {
              draftFirst: 1,
              channel: current.channel.includes(DRAFT_FIRST_MARK)
                ? current.channel
                : `${current.channel ? `${current.channel} · ` : ""}${DRAFT_FIRST_MARK}（选稿前已有正文，未追认为自动写稿）`,
              qcRed: "", qcVerdict: "", qc: "",
              geminiReviewStatus: "pending", geminiReviewReason: "", geminiReviewDiff: "",
              humanReviewStatus: "pending", rejectReason: "",
            }
          : {}),
        updatedAt: new Date(),
      }).where(eq(schema.articles.id, args.articleId));
      if (current.topicId) {
        await db.update(schema.topics).set({
          geminiStatus: "picked", geminiReason: args.pickReason,
        }).where(eq(schema.topics.id, current.topicId));
      }
      await logEvent(ctx, args.articleId, "select", "Gemini", `选中：${current.title}`, args.pickReason);
      if (draftFirst) {
        await logEvent(ctx, args.articleId, "write", "系统",
          "草稿先行例外：选稿前已有正文不追认为自动写稿，待自动成稿覆盖",
          "旧草稿的质检/复查结论已作废；回填 自动成稿后重新质检、复查");
      }
      const adv = await advancePipeline(ctx, args.articleId, { force: true });
      ctx.invalidateQueries();
      return {
        ok: true,
        detail: draftFirst
          ? `自动选稿已回填；现有正文是草稿先行例外，不追认为自动写稿，停在「${STAGE_LABEL[adv.stage]}」等自动成稿覆盖`
          : adv.stage === "publish"
            ? "自动选稿已回填，各步已齐，全自动直发"
            : `自动选稿已回填，停在「${STAGE_LABEL[adv.stage]}」：还缺${adv.missing.join("、")}`,
      };
    },
  }),

  backfillGeminiDraft: defineAction({
    description: "助手回填成稿（界面已全自动，不用复制；仅供助手写入外部成稿）（标题/摘要/正文/标签），自动质检；未配图停配图、未复查停复查，齐了全自动直发（人工审核默认关）。",
    request: z.object({
      articleId: z.number().int().positive(),
      title: z.string().trim().min(1).max(200),
      summary: z.string().max(500).default(""),
      body: z.string().trim().min(50).max(50000),
      tags: z.string().max(300).default(""),
    }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [current] = await db.select().from(schema.articles).where(eq(schema.articles.id, args.articleId));
      if (!current) throw new Error("文章不存在");
      if (!current.geminiPickReason.trim()) {
        throw new Error("还不能回填 自动成稿：自动选稿未完成，自动选稿完成前不越步写稿");
      }
      if (current.stage === "publish" || current.stage === "retro" || isApproved(current)) {
        throw new Error("已过审/进发布/复盘，不能再回填 自动成稿覆盖正文");
      }
      if (
        current.body === args.body && current.title === args.title
        && current.summary === args.summary && !isDraftFirst(current)
      ) {
        return { ok: true, detail: "自动成稿已回填（内容相同，重复提交未重复质检）" };
      }
      await db.update(schema.articles).set({
        title: args.title, summary: args.summary, body: args.body, tags: args.tags,
        channel: "自动写稿/润稿回填", stage: "write", draftFirst: 0,
        humanReviewStatus: "pending", rejectReason: "",
        // 新成稿要重新走复查，旧结论作废
        geminiReviewStatus: "pending", geminiReviewReason: "", geminiReviewDiff: "",
        updatedAt: new Date(),
      }).where(eq(schema.articles.id, args.articleId));
      await logEvent(ctx, args.articleId, "write", "Gemini", "成稿已回填", args.title);
      await runQcCheck(ctx, args.articleId).catch(async () => {
        await logEvent(ctx, args.articleId, "qc", "Muse", "质检未完成，待重试", "");
      });
      await logEvent(ctx, args.articleId, "gemini_review", "Gemini", "待回填：尚未收到 自动复查结论", "");
      // 未配图/未 自动复查不得直进人工审核，按缺步停在对应阶段
      const adv = await advancePipeline(ctx, args.articleId, { force: true });
      ctx.invalidateQueries();
      return {
        ok: true,
        detail: adv.stage === "publish"
          ? "自动成稿已回填，配图/质检/复查已齐，全自动直发"
          : `自动成稿已回填，停在「${STAGE_LABEL[adv.stage]}」：还缺${adv.missing.join("、")}，系统补齐后入队待主任务发布`,
      };
    },
  }),

  backfillGeminiReview: defineAction({
    description: "助手回填复查结论（界面已全自动，不用复制；仅供助手写入外部结论）：通过且各步齐了全自动直发（人工审核默认关），需改回写稿。",
    request: z.object({
      articleId: z.number().int().positive(),
      verdict: z.enum(["pass", "revise"]),
      reason: z.string().trim().min(1).max(1000),
      diff: z.string().max(2000).default(""),
    }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [current] = await db.select().from(schema.articles).where(eq(schema.articles.id, args.articleId));
      if (!current) throw new Error("文章不存在");
      assertPickDone(current, "回填 自动复查");
      assertBodyDone(current, "回填 自动复查");
      if (current.geminiReviewStatus === args.verdict
        && current.geminiReviewReason.trim() === args.reason) {
        return { ok: true, detail: "自动复查已回填（重复提交未重复处理）" };
      }
      if (current.geminiReviewStatus !== "pending") {
        throw new Error("自动复查已回填，不能重复回填覆盖结论；需改后回填新成稿再复查");
      }
      if (["collect", "select", "write"].includes(current.stage)) {
        throw new Error("还不能回填 自动复查：先完成写稿、配图、Muse 质检，复查不能越级");
      }
      if (current.stage === "publish" || current.stage === "retro" || isApproved(current)) {
        throw new Error("已过审/进发布/复盘，不能再回填 自动复查");
      }
      if (!current.qcVerdict.trim() && !current.qcRed.trim()) {
        throw new Error("还不能回填 自动复查：Muse 质检未完成，先质检再复查，不越步");
      }
      await db.update(schema.articles).set({
        geminiReviewStatus: args.verdict,
        geminiReviewReason: args.reason,
        geminiReviewDiff: args.diff,
        updatedAt: new Date(),
      }).where(eq(schema.articles.id, args.articleId));
      await logEvent(ctx, args.articleId, "gemini_review", "Gemini",
        args.verdict === "pass" ? "复查通过" : "复查需改，回写稿",
        [args.reason, args.diff ? `改后差异：${args.diff}` : ""].filter(Boolean).join("\n"));
      // 复查通过也要配图/质检齐了才进人工审核，缺步停对应阶段
      const adv = await advancePipeline(ctx, args.articleId, { force: true });
      ctx.invalidateQueries();
      return {
        ok: true,
        detail: args.verdict === "revise"
          ? "自动复查需改，已回写稿阶段"
          : adv.stage === "publish"
            ? "自动复查通过，全自动直发"
            : `自动复查通过，但停在「${STAGE_LABEL[adv.stage]}」：还缺${adv.missing.join("、")}`,
      };
    },
  }),

  runQc: defineAction({
    description: "Muse 质检一篇（只质检不写文案），红项写入审核卡与时间线。",
    request: z.object({ articleId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), detail: z.string() }),
    async handler(ctx, args) {
      const { red, verdict } = await runQcCheck(ctx, args.articleId);
      const adv = await advancePipeline(ctx, args.articleId);
      ctx.invalidateQueries();
      return { ok: true, detail: red
        ? `质检有红项：${red.split("\n")[0]}（停在「${STAGE_LABEL[adv.stage]}」）`
        : `质检通过：${verdict}${adv.stage === "publish" ? "，全自动直发" : adv.stage === "human_review" ? "，人工审核开着才进待审队列" : adv.missing.length ? `；还缺${adv.missing.join("、")}` : ""}` };
    },
  }),

  saveRetro: defineAction({
    description: "保存复盘：数据表现与结论，闭环到下轮选题。",
    request: z.object({
      articleId: z.number().int().positive(),
      metrics: z.string().max(500).default(""),
      note: z.string().max(2000).default(""),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [article] = await db.select().from(schema.articles)
        .where(eq(schema.articles.id, args.articleId));
      if (!article) throw new Error("文章不存在");
      const slots = await db.select().from(schema.articlePlatforms)
        .where(eq(schema.articlePlatforms.articleId, args.articleId));
      const published = slots.some(
        (x) => x.status === "published" && (x.url.trim() !== "" || x.backfilledAt !== null));
      if (!published) {
        throw new Error("还不能复盘：没有已回填的真实发布，先发布回填后再复盘");
      }
      if (article.stage === "retro" && article.retroMetrics === args.metrics && article.retroNote === args.note) {
        return { ok: true };
      }
      await db.update(schema.articles).set({
        retroMetrics: args.metrics, retroNote: args.note, stage: "retro", updatedAt: new Date(),
      }).where(eq(schema.articles.id, args.articleId));
      await logEvent(ctx, args.articleId, "retro", "你", "复盘已记录", [args.metrics, args.note].filter(Boolean).join("\n"));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  rescoreTopics: defineAction({
    description: "给收件箱选题按热度/时效/来源重新评分并校验综合分拉开、补来源名；只更新分数不删选题，拉不开显式报错不写全同分。",
    request: z.object({}),
    response: z.object({
      scored: z.number(), detail: z.string(),
      minComposite: z.number(), maxComposite: z.number(), distinctComposites: z.number(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.topics).where(eq(schema.topics.status, "inbox"));
      if (rows.length === 0) {
        return { scored: 0, detail: "收件箱为空，无选题可评分", minComposite: 0, maxComposite: 0, distinctComposites: 0 };
      }
      // 先补 source_name（由来源链接域名推导），评分成败都保留这一步
      for (const row of rows) {
        const name = sourceNameFromUrl(row.sourceUrl, row.sourceName);
        if (name && name !== row.sourceName) {
          await db.update(schema.topics).set({ sourceName: name }).where(eq(schema.topics.id, row.id));
          row.sourceName = name;
        }
      }
      const scoreSchema = z.object({ items: z.array(z.object({
        heatScore: z.number().int().min(0).max(100),
        timelinessScore: z.number().int().min(0).max(100),
        sourceScore: z.number().int().min(0).max(100),
      })) });
      type Score = z.infer<typeof scoreSchema>["items"][number];
      let lastError = "";
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const scores: Score[] = [];
          // 分批评分，避免一条长清单让模型偷懒给全同分
          for (let i = 0; i < rows.length; i += 6) {
            const batch = rows.slice(i, i + 6);
            const judged = await ctx.inference.complete(
              [
                "给下面选题逐条打三项 0-100 整数分：热度分（话题关注度与可写性）、时效分（越新鲜、越值得抢发越高，结合入库时长与理由里的日期判断）、来源分（来源可信度与可核实性，无链接/聚合站低，官方/大媒体高）。",
                "硬性要求：分数必须真实拉开差距——不要都给同一个分、不要全给 50、时效与来源不许给 0 占位；本批综合分（热度50%+时效30%+来源20%）尽量互不相同，最高与最低至少差 15 分。保持与输入相同的顺序和数量。",
                ...(attempt > 1 ? ["注意：上一轮分数太集中被判定无效，这一轮请按选题强弱果断拉开，弱的给低分、强的给高分。"] : []),
                ...batch.map((t, j) => {
                  const ageH = Math.max(0, Math.round((Date.now() - t.createdAt.getTime()) / 3600000));
                  return `${j + 1}. 标题：${t.title}\n来源：${t.sourceName || "（无链接）"}\n入库：约 ${ageH} 小时前\n理由：${t.heatReason || "（无）"}`;
                }),
              ].join("\n\n"),
              { schema: scoreSchema, timeout_secs: 180 },
            );
            if (judged.items.length !== batch.length) {
              throw new Error(`评分返回 ${judged.items.length} 条，与本批 ${batch.length} 条对不上`);
            }
            scores.push(...judged.items);
          }
          const composites = scores.map((v) => compositeScore(v.heatScore, v.timelinessScore, v.sourceScore));
          const distinct = new Set(composites).size;
          const min = Math.min(...composites);
          const max = Math.max(...composites);
          const spreadOk = scoresSpreadOk(composites);
          if (!spreadOk) {
            lastError = `综合分未拉开（${distinct} 个不同分，区间 ${min}-${max}）`;
            continue;
          }
          // 校验通过才写分数；只更新分数与来源名，不删选题、不动状态
          for (let i = 0; i < rows.length; i++) {
            const row = rows[i]; const v = scores[i];
            if (!row || !v) continue;
            await db.update(schema.topics).set({
              heatScore: v.heatScore, timelinessScore: v.timelinessScore, sourceScore: v.sourceScore,
              sourceName: sourceNameFromUrl(row.sourceUrl, row.sourceName),
            }).where(eq(schema.topics.id, row.id));
          }
          const detail = `选题重评分完成：${rows.length} 条综合分 ${min}-${max}，${distinct} 个不同分，已拉开；来源名已补齐`;
          await logTask(ctx, "patrol", "done", detail);
          ctx.invalidateQueries();
          return { scored: rows.length, detail, minComposite: min, maxComposite: max, distinctComposites: distinct };
        } catch (error) {
          lastError = error instanceof Error ? error.message : "未知错误";
        }
      }
      // 失败显式报错并记任务日志，不把全同分写进去冒充评过
      const detail = `选题重评分失败：${lastError}。未写入全同分，选题未删，来源名已补；请在选题页点「重新评分」重试。`;
      await logTask(ctx, "patrol", "failed", detail);
      ctx.invalidateQueries();
      throw new Error(detail);
    },
  }),

  aiPolish: defineAction({
    description: "Muse 质检辅助：对正文给润色/精简/扩写建议稿供确认（正式写稿走全自动），不直接覆盖。",
    request: z.object({
      body: z.string().min(1).max(50000),
      mode: z.enum(["polish", "shorten", "expand", "titles"]),
    }),
    response: z.object({ text: z.string() }),
    async handler(ctx, args) {
      const instruction =
        args.mode === "polish"
          ? "润色下面这篇文章：改顺句子、删冗余、保持原意与结构，返回完整正文。"
          : args.mode === "shorten"
            ? "把下面这篇文章精简到约七成篇幅，保留核心观点与结构，返回完整正文。"
            : args.mode === "expand"
              ? "扩写下面这篇文章：每节补具体例子或可执行细节，不编造数据，返回完整正文。"
              : "根据下面这篇文章，给出 5 个备选标题，每行一个，不要编号，不要解释。";
      const result = await ctx.inference.complete(`${instruction}\n\n${args.body}`, {
        schema: z.object({ text: z.string().min(1) }),
        timeout_secs: 240,
      });
      return { text: result.text };
    },
  }),
} satisfies ActionsModule;
