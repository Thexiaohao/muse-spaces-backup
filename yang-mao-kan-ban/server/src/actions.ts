import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, gt, inArray, lt, ne, or } from "drizzle-orm";
import * as schema from "./schema";
import { CATEGORIES } from "./schema";

const category = z.enum(CATEGORIES);
const grade = z.enum(["S", "A", "B", "C", "none"]);
const status = z.enum(["pending", "claimable", "claimed", "abandoned", "expired"]);
const verifyState = z.enum(["pending", "verified", "rumor", "unverified"]);
const researchStatus = z.enum(["none", "done", "interrupted"]);

const dealShape = z.object({
  id: z.number(),
  title: z.string(),
  summary: z.string(),
  body: z.string(),
  comments: z.string(),
  category,
  grade,
  status,
  verified: z.boolean(),
  verifyState,
  researchStatus,
  researchConclusion: z.string(),
  threshold: z.string(),
  deadline: z.string().nullable(),
  link: z.string(),
  officialLink: z.string(),
  source: z.string(),
  benefit: z.string(),
  note: z.string(),
  manualLocked: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const dealInput = {
  title: z.string().trim().min(1, "标题不能为空").max(200),
  summary: z.string().trim().max(300).default(""),
  body: z.string().trim().max(800).default(""),
  comments: z.string().trim().max(1000).default(""),
  category: category.default("其他特别福利"),
  grade: grade.default("none"),
  status: status.default("pending"),
  verified: z.boolean().default(false),
  verifyState: verifyState.default("pending"),
  researchStatus: researchStatus.default("none"),
  researchConclusion: z.string().trim().max(500).default(""),
  threshold: z.string().trim().max(120).default(""),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "截止日期格式不对").nullable().default(null),
  link: z.string().trim().max(2000).default(""),
  officialLink: z.string().trim().max(2000).default(""),
  source: z.string().trim().max(120).default(""),
  benefit: z.string().trim().max(200).default(""),
  note: z.string().trim().max(1000).default(""),
};

type DealRow = typeof schema.deals.$inferSelect;
type DealInput = z.infer<z.ZodObject<typeof dealInput>>;

function toDeal(row: DealRow): z.infer<typeof dealShape> {
  return {
    id: row.id, title: row.title, summary: row.summary, body: row.body, comments: row.comments, category: row.category,
    grade: row.grade, status: row.status, verified: row.verified,
    verifyState: row.verifyState, researchStatus: row.researchStatus,
    researchConclusion: row.researchConclusion,
    threshold: row.threshold, deadline: row.deadline, link: row.link,
    officialLink: row.officialLink,
    source: row.source, benefit: row.benefit, note: row.note,
    manualLocked: row.manualLocked,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}

/** 规则：未核实不许标 S 级；待核实状态必然未核实。 */
function enforceRules<T extends { grade: string; status: string; verified: boolean; verifyState?: string }>(v: T): T {
  if (v.status === "pending") v.verified = false;
  if (v.verified) v.verifyState = "verified";
  else if (v.verifyState === "verified") v.verifyState = "pending";
  if (v.grade === "S" && !v.verified) {
    throw new Error("未核实的条目不能标 S 级，先核实再定级。");
  }
  return v;
}

/* ---------- 查重库 ----------
 * 指纹 = 规范化链接 / 规范化标题 / 语义指纹（产品+档位+福利形态）。
 * 条目在看板上时指纹挂 dealId；删掉或清理后指纹脱钩保留 90 天，
 * 巡查再报同一条直接判重、不复活。已领取/已放弃是终局：指纹永久保留，
 * 且按语义拦截——同产品+同福利形态（免费1个月/金额/折扣）换来源、
 * 换标题写法、换链接也判重，不再放出来。
 * 同一条汇总帖拆出的子项靠 #锚点区分，所以规范化保留锚点、只剥跟踪参数。 */
const SEEN_TTL_MS = 90 * 86_400_000;
const TRACKING_PARAMS = /^(utm_|ref$|referrer|source$|spm|share|fbclid|gclid|igshid|si$|s$|t$|from$|channel)/i;

function normalizeLink(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
    let path = url.pathname.replace(/\/+$/, "");
    const linuxTopic = host === "linux.do" && path.match(/^\/t\/(?:topic\/)?(\d+)/);
    if (linuxTopic) path = `/t/${linuxTopic[1]}`;
    const xStatus = (host === "x.com" || host === "twitter.com") && path.match(/\/status\/(\d+)/);
    if (xStatus) return `x.com/status/${xStatus[1]}${url.hash.toLowerCase()}`;
    const entries: [string, string][] = [];
    url.searchParams.forEach((v, k) => { if (!TRACKING_PARAMS.test(k)) entries.push([k, v]); });
    const params = entries
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join("&");
    return `${host}${path}${params ? `?${params}` : ""}${url.hash.toLowerCase()}`;
  } catch {
    return text.toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  }
}

/** 标题规范化：去标点空格与「说法/待核实」这类尾巴，只留可比对的实词。 */
function normalizeTitle(raw: string): string {
  return raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[【】[\]()（）「」『』《》〈〉"'“”‘’]/g, "")
    .replace(/(说法待核实|说法|待核实|风险提醒|更新|汇总|合集|帖子|分享)\s*$/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** 字符二元组 Dice 相似度，0~1。 */
function titleSimilarity(a: string, b: string): number {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length < 4 || nb.length < 4) return na.includes(nb) || nb.includes(na) ? 0.9 : 0;
  const grams = (s: string) => {
    const set = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      set.set(g, (set.get(g) ?? 0) + 1);
    }
    return set;
  };
  const ga = grams(na);
  const gb = grams(nb);
  let overlap = 0;
  for (const [g, count] of ga) overlap += Math.min(count, gb.get(g) ?? 0);
  return (2 * overlap) / (na.length - 1 + nb.length - 1);
}

type SeenRow = typeof schema.seenFingerprints.$inferSelect;
type TerminalStatus = "claimed" | "abandoned";
const TERMINAL_LABEL: Record<TerminalStatus, string> = { claimed: "已领取", abandoned: "已放弃" };
function terminalStatusOf(status: string | undefined): TerminalStatus | null {
  return status === "claimed" || status === "abandoned" ? status : null;
}

/* ---------- 语义指纹：产品 + 档位 + 福利形态 ----------
 * 终局条目（已领取/已放弃）靠它拦截同款复活：标题写法、来源、链接
 * 全变了，只要产品相同、档位不冲突、福利形态相同就判重。
 * 时长/金额都写明且不同（如免费1个月 vs 免费4个月）是不同福利，不拦。 */
interface SemanticSig { families: string[]; tier: string; forms: string[] }

const PRODUCT_LEXICON: [string, RegExp][] = [
  ["chatgpt", /chat\s?gpt|\bgpt\b|gpt[-\s]?\d|openai/i],
  ["codex", /codex/i],
  ["gemini", /gemini|google\s?ai/i],
  ["claude", /claude/i],
  ["grok", /grok/i],
  ["perplexity", /perplexity/i],
  ["cursor", /cursor/i],
  ["windsurf", /windsurf/i],
  ["copilot", /copilot/i],
  ["kiro", /kiro/i],
  ["trae", /trae/i],
  ["antigravity", /antigravity/i],
  ["notion", /notion/i],
  ["canva", /canva/i],
  ["figma", /figma/i],
  ["adobe", /adobe|photoshop|premiere/i],
  ["jetbrains", /jetbrains|intellij|pycharm|webstorm/i],
  ["github", /github/i],
  ["gitlab", /gitlab/i],
  ["vercel", /vercel/i],
  ["cloudflare", /cloudflare/i],
  ["raycast", /raycast/i],
  ["linear", /linear/i],
  ["zcode", /zcode/i],
  ["glm", /智谱|\bglm\b/i],
  ["deepseek", /deepseek/i],
  ["kimi", /kimi|moonshot|月之暗面/i],
  ["doubao", /豆包/],
  ["qwen", /千问|通义|qwen/i],
  ["ernie", /文心|ernie/i],
  ["hunyuan", /混元/],
  ["minimax", /minimax/i],
  ["spark", /讯飞|星火/],
  ["microsoft365", /microsoft\s?365|office\s?365|\bm365\b/i],
  ["onedrive", /onedrive/i],
  ["icloud", /icloud/i],
  ["youtube", /youtube/i],
  ["spotify", /spotify/i],
  ["netflix", /netflix/i],
  ["aws", /\baws\b|亚马逊云/i],
  ["azure", /azure/i],
  ["oracle", /oracle|甲骨文/i],
  ["digitalocean", /digitalocean/i],
  ["vultr", /vultr/i],
  ["hetzner", /hetzner/i],
  ["tencent-cloud", /腾讯云/],
  ["aliyun", /阿里云/],
  ["huawei-cloud", /华为云/],
  ["baidu-netdisk", /百度网盘|百度云/],
  ["quark", /夸克/],
  ["bilibili", /哔哩|bilibili|b站/i],
  ["zhihu", /知乎/],
  ["xiaohongshu", /小红书/],
];

/** 档位：写明了且不同（Plus vs Pro vs Go）视为不同产品档，不互拦；
 *  一边没写档位（如只写 GPT）则与写明的兼容。Advanced 与 Pro 同档。 */
function extractTier(text: string): string {
  const t = text.toLowerCase();
  if (/\bplus\b/.test(t)) return "plus";
  if (/\bmax\b/.test(t)) return "max";
  if (/\bultra\b/.test(t)) return "ultra";
  if (/\badvanced\b/.test(t) || /\bpro\b/.test(t) || /专业版/.test(t)) return "pro";
  if (/\bgo\b/.test(t)) return "go";
  if (/\bteam\b/.test(t) || /团队版/.test(t)) return "team";
  if (/\bbusiness\b/.test(t) || /企业版/.test(t)) return "business";
  if (/\benterprise\b/.test(t)) return "enterprise";
  if (/\bpremium\b/.test(t) || /高级版/.test(t)) return "premium";
  return "";
}

const CN_NUM: Record<string, number> = {
  一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十二: 12,
};
function durationDays(n: number, unit: string): number {
  if (unit === "年" || unit.startsWith("year")) return Math.round(n * 360);
  if (unit === "月" || unit.startsWith("month")) return Math.round(n * 30);
  if (unit === "周" || unit === "星期" || unit.startsWith("week")) return Math.round(n * 7);
  return Math.round(n);
}

/** 福利形态：免费时长 free:<天>d / 金额 usd:<n>、cny:<n> / 额度 token:<n> /
 *  折扣 off:<折> / 只说免费没写时长 free。金额须带赠送/额度语境，
 *  免得把原价 $20/月 当成福利形态。 */
function extractBenefitForms(text: string): string[] {
  const forms = new Set<string>();
  const add = (re: RegExp, fn: (m: RegExpExecArray) => string | null) => {
    let m: RegExpExecArray | null;
    const r = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
    while ((m = r.exec(text)) !== null) {
      const f = fn(m);
      if (f) forms.add(f);
      if (m.index === r.lastIndex) r.lastIndex += 1;
    }
  };
  add(/(?:免费|白嫖|赠送|获赠|赠|送|免费领|领)\s*(\d+(?:\.\d+)?)\s*(?:个)?(月|天|日|年|周|星期)/,
    (m) => `free:${durationDays(Number(m[1]), m[2] ?? "月")}d`);
  add(/(\d+(?:\.\d+)?)\s*(?:个)?(月|天|日|年|周|星期)\s*(?:免费|白嫖)/,
    (m) => `free:${durationDays(Number(m[1]), m[2] ?? "月")}d`);
  add(/(?:免费|白嫖|赠送|获赠|赠|送|免费领|领)\s*(十二|一|二|两|三|四|五|六|七|八|九|十)\s*(?:个)?(月|天|日|年|周|星期)/,
    (m) => `free:${durationDays(CN_NUM[m[1] ?? ""] ?? 0, m[2] ?? "月")}d`);
  add(/(十二|一|二|两|三|四|五|六|七|八|九|十)\s*(?:个)?(月|天|日|年|周|星期)\s*(?:免费|白嫖)/,
    (m) => `free:${durationDays(CN_NUM[m[1] ?? ""] ?? 0, m[2] ?? "月")}d`);
  add(/(?:免费|白嫖)\s*半年|半年\s*(?:免费|白嫖)/, () => "free:180d");
  add(/\bfree\s+(\d+(?:\.\d+)?)\s*(months?|days?|years?|weeks?)\b/i,
    (m) => `free:${durationDays(Number(m[1]), (m[2] ?? "month").toLowerCase())}d`);
  add(/(\d+(?:\.\d+)?)[-\s]?(months?|days?|years?|weeks?)\s+(?:free|trial)\b/i,
    (m) => `free:${durationDays(Number(m[1]), (m[2] ?? "month").toLowerCase())}d`);
  add(/\$\s*(\d+(?:\.\d+)?)/, (m) => {
    const around = text.slice(Math.max(0, m.index - 14), m.index + 20);
    return /免费|赠|送|额度|credit|bonus|free/i.test(around) ? `usd:${Number(m[1])}` : null;
  });
  add(/(\d+(?:\.\d+)?)\s*(美元|美金|刀|元)/, (m) => {
    const around = text.slice(Math.max(0, m.index - 14), m.index + 20);
    if (!/免费|赠|送|额度|credit|bonus|红包|券/.test(around)) return null;
    return m[2] === "元" ? `cny:${Number(m[1])}` : `usd:${Number(m[1])}`;
  });
  add(/(\d+(?:\.\d+)?)\s*(亿|万)?\s*(tokens?|积分|点数|credits?)/i, (m) => {
    const mult = m[2] === "亿" ? 1e8 : m[2] === "万" ? 1e4 : 1;
    return `token:${Math.round(Number(m[1]) * mult)}`;
  });
  add(/(\d+(?:\.\d+)?)\s*%\s*off/i, (m) => `off:${Math.round((10 - Number(m[1]) / 10) * 10) / 10}`);
  add(/(\d+(?:\.\d+)?)\s*折/, (m) => `off:${Number(m[1])}`);
  if (forms.size === 0 && /免费|白嫖|\bfree\b/i.test(text)) forms.add("free");
  return [...forms];
}

const GENERIC_STOPWORDS = new Set([
  "free", "month", "months", "day", "days", "year", "years", "week", "weeks",
  "plus", "pro", "max", "ultra", "advanced", "premium", "team", "business",
  "the", "for", "with", "and", "reddit", "linux", "twitter", "india",
  "indian", "live", "stream", "trial", "offer", "deal", "claim",
]);

/** 语义签名：标题优先（标题写了产品/形态就只看标题，免得简介里的
 *  其它数字串扰），标题没写全再退到简介+价值字段。产品不在词表里时
 *  用标题里的英文词作家族标记，终局拦截仍能靠它+形态命中。 */
function semanticSig(title: string, summary = "", benefit = ""): SemanticSig | null {
  const pick = (text: string) => {
    const families = PRODUCT_LEXICON.filter(([, re]) => re.test(text)).map(([f]) => f);
    return { families, tier: extractTier(text), forms: extractBenefitForms(text) };
  };
  const fromTitle = pick(title);
  const rest = pick(`${summary} ${benefit}`);
  let families = fromTitle.families.length ? fromTitle.families : rest.families;
  if (families.length === 0) {
    families = [...new Set((title.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? [])
      .filter((w) => !GENERIC_STOPWORDS.has(w) && !/^\d+$/.test(w)))].slice(0, 4);
  }
  const forms = fromTitle.forms.length ? fromTitle.forms : rest.forms;
  const tier = fromTitle.tier || rest.tier;
  if (families.length === 0 || forms.length === 0) return null;
  return { families, tier, forms };
}

/** 反馈用的产品关键词：优先词表命中的产品家族（chatgpt/gemini/claude…），
 *  没命中就退到标题里的英文词；都没有则空，靠分类聚合。 */
function productKeywords(title: string, summary = "", benefit = ""): string[] {
  const text = `${title} ${summary} ${benefit}`;
  const families = PRODUCT_LEXICON.filter(([, re]) => re.test(text)).map(([f]) => f);
  if (families.length > 0) return families;
  return [...new Set((title.toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? [])
    .filter((w) => !GENERIC_STOPWORDS.has(w) && !/^\d+$/.test(w)))].slice(0, 4);
}

/** 两边形态都写明且无交集 = 不同福利（免费1个月 vs 免费4个月），不许误拦。 */
function formsConflict(a: SemanticSig | null, b: SemanticSig | null): boolean {
  if (!a || !b) return false;
  const specified = (s: SemanticSig) => s.forms.filter((f) => f !== "free");
  const fa = specified(a);
  const fb = specified(b);
  return fa.length > 0 && fb.length > 0 && !fa.some((f) => fb.includes(f));
}

/** 探针是否命中一条终局签名。已放弃更严：终局或探针只说「免费」没写
 *  时长时也拦（用户点了放弃就别再放出来）；已领取只拦形态明确相同的，
 *  免得挡住之后真出的不同时长新福利。 */
function semanticTerminalHit(
  probe: SemanticSig | null, terminal: SemanticSig | null, status: TerminalStatus,
): boolean {
  if (!probe || !terminal) return false;
  if (!probe.families.some((f) => terminal.families.includes(f))) return false;
  if (probe.tier && terminal.tier && probe.tier !== terminal.tier) return false;
  if (probe.forms.some((f) => terminal.forms.includes(f))) return true;
  if (status === "abandoned" && (probe.forms.includes("free") || terminal.forms.includes("free"))) {
    return true;
  }
  return false;
}

function semanticFingerprints(sig: SemanticSig): string[] {
  const out: string[] = [];
  for (const family of sig.families) {
    for (const form of sig.forms) out.push(`semantic:${family}|${sig.tier}|${form}`);
  }
  return out;
}

function parseSemanticFingerprint(fp: string): SemanticSig | null {
  const m = fp.match(/^semantic:([^|]+)\|([^|]*)\|(.+)$/);
  if (!m) return null;
  return { families: [m[1] ?? ""], tier: m[2] ?? "", forms: [m[3] ?? ""] };
}

function fingerprintsFor(title: string, link: string): { fingerprint: string; kind: "link" | "title" }[] {
  const out: { fingerprint: string; kind: "link" | "title" }[] = [];
  const normTitle = normalizeTitle(title);
  if (normTitle) out.push({ fingerprint: `title:${normTitle}`, kind: "title" });
  const normLink = normalizeLink(link);
  if (normLink) out.push({ fingerprint: `link:${normLink}`, kind: "link" });
  return out;
}

interface FingerprintItem {
  id: number | null; title: string; category: string; link: string;
  status?: string; summary?: string; benefit?: string;
}

/** 把一条的指纹记进查重库；detach=true 表示条目已删，只留指纹防复活。
 *  终局条目（已领取/已放弃）额外记语义指纹，且全部指纹永久保留：
 *  条目日后被删、被清理，换个来源标题再报同款也拦得住。 */
async function rememberFingerprints(
  ctx: Ctx,
  item: FingerprintItem,
  detach = false,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const now = new Date();
  const terminal = terminalStatusOf(item.status);
  const fps: { fingerprint: string; kind: "link" | "title" | "semantic" }[] =
    fingerprintsFor(item.title, item.link);
  if (terminal) {
    const sig = semanticSig(item.title, item.summary ?? "", item.benefit ?? "");
    if (sig) {
      for (const fingerprint of semanticFingerprints(sig)) {
        fps.push({ fingerprint, kind: "semantic" });
      }
    }
  }
  for (const fp of fps) {
    const [existing] = await db.select().from(schema.seenFingerprints)
      .where(eq(schema.seenFingerprints.fingerprint, fp.fingerprint));
    if (!existing) {
      await db.insert(schema.seenFingerprints).values({
        ...fp, dealId: detach ? null : item.id,
        title: item.title, category: item.category,
        permanent: !!terminal, terminalStatus: terminal ?? "",
        firstSeenAt: now, lastSeenAt: now,
      });
    } else {
      await db.update(schema.seenFingerprints).set({
        dealId: detach ? null : (item.id ?? existing.dealId),
        title: item.title || existing.title,
        category: item.category || existing.category,
        // 终局标记只升不降：已永久的指纹不被普通写入洗掉，
        // 取消终局走 clearTerminalFingerprints 显式清除。
        permanent: existing.permanent || !!terminal,
        terminalStatus: terminal ?? existing.terminalStatus,
        hits: existing.hits + 1,
        lastSeenAt: now,
      }).where(eq(schema.seenFingerprints.id, existing.id));
    }
  }
}

/** 用户把终局改回待处理（取消已领取/已放弃）时，撤掉它的终局拦截：
 *  语义指纹删掉，标题/链接指纹恢复 90 天普通查重。 */
async function clearTerminalFingerprints(ctx: Ctx, dealId: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  await db.delete(schema.seenFingerprints).where(and(
    eq(schema.seenFingerprints.dealId, dealId),
    eq(schema.seenFingerprints.kind, "semantic"),
  ));
  await db.update(schema.seenFingerprints)
    .set({ permanent: false, terminalStatus: "" })
    .where(eq(schema.seenFingerprints.dealId, dealId));
}

/** 建/补查重索引：现有条目补指纹，过期脱钩指纹清掉，指向已删条目的指纹脱钩。 */
async function ensureFingerprintIndex(ctx: Ctx): Promise<{ deals: DealRow[]; seen: SeenRow[] }> {
  const db = ctx.db<typeof schema>();
  const deals = await db.select().from(schema.deals)
    .orderBy(desc(schema.deals.createdAt), desc(schema.deals.id));
  const dealIds = new Set(deals.map((d) => d.id));
  let seen = await db.select().from(schema.seenFingerprints);
  const cutoff = new Date(Date.now() - SEEN_TTL_MS);
  // 终局指纹永久保留，不进 90 天过期清理。
  const expired = seen.filter((s) => s.dealId == null && !s.permanent && s.lastSeenAt < cutoff);
  if (expired.length > 0) {
    await db.delete(schema.seenFingerprints)
      .where(inArray(schema.seenFingerprints.id, expired.map((s) => s.id)));
    seen = seen.filter((s) => !expired.includes(s));
  }
  const orphaned = seen.filter((s) => s.dealId != null && !dealIds.has(s.dealId));
  for (const s of orphaned) {
    await db.update(schema.seenFingerprints).set({ dealId: null })
      .where(eq(schema.seenFingerprints.id, s.id));
    s.dealId = null;
  }
  const known = new Map(seen.map((s) => [s.fingerprint, s]));
  const now = new Date();
  for (const deal of deals) {
    const terminal = terminalStatusOf(deal.status);
    const fps: { fingerprint: string; kind: "link" | "title" | "semantic" }[] =
      fingerprintsFor(deal.title, deal.link);
    if (terminal) {
      // 存量终局条目（改版前已领取/已放弃的）在这里补齐语义指纹与永久标记。
      const sig = semanticSig(deal.title, deal.summary, deal.benefit);
      if (sig) {
        for (const fingerprint of semanticFingerprints(sig)) {
          fps.push({ fingerprint, kind: "semantic" });
        }
      }
    }
    for (const fp of fps) {
      const existing = known.get(fp.fingerprint);
      if (!existing) {
        const [row] = await db.insert(schema.seenFingerprints).values({
          ...fp, dealId: deal.id, title: deal.title, category: deal.category,
          permanent: !!terminal, terminalStatus: terminal ?? "",
          firstSeenAt: deal.createdAt, lastSeenAt: now,
        }).returning();
        if (row) { seen.push(row); known.set(fp.fingerprint, row); }
      } else if (terminal && (!existing.permanent || existing.terminalStatus !== terminal)) {
        await db.update(schema.seenFingerprints)
          .set({ permanent: true, terminalStatus: terminal, dealId: existing.dealId ?? deal.id })
          .where(eq(schema.seenFingerprints.id, existing.id));
        existing.permanent = true;
        existing.terminalStatus = terminal;
        existing.dealId = existing.dealId ?? deal.id;
      }
    }
  }
  return { deals, seen };
}

interface DuplicateHit {
  kind: "existing" | "seen" | "possible" | "terminal";
  deal: DealRow | null;
  matchedTitle: string;
  similarity: number;
  reason: string;
  terminalStatus: TerminalStatus | null;
}

/** 查重，顺序：①终局语义拦截（已领取/已放弃同产品+同福利形态，
 *  换来源换标题换链接也拦）②标题全等/模糊≥0.88、或同链接且标题相近
 *  ③已删条目的指纹（含终局永久语义指纹）④模糊 0.78~0.88 只报
 *  「可能重复」。同链接但标题完全不同是汇总帖子项，不判重。
 *  两边福利形态都写明且不同（免费1个月 vs 免费4个月）是不同福利，
 *  即使标题只差一个数字也不判重。 */
async function findDuplicate(
  ctx: Ctx,
  probe: { title: string; link: string; summary?: string; benefit?: string },
  excludeId?: number,
): Promise<DuplicateHit | null> {
  const { deals, seen } = await ensureFingerprintIndex(ctx);
  const normTitle = normalizeTitle(probe.title);
  const normLink = normalizeLink(probe.link);
  const probeSig = semanticSig(probe.title, probe.summary ?? "", probe.benefit ?? "");
  let possible: DuplicateHit | null = null;

  // ① 看板上的终局条目：语义命中直接拦，不新建、不合并翻状态。
  for (const deal of deals) {
    if (deal.id === excludeId) continue;
    const terminal = terminalStatusOf(deal.status);
    if (!terminal) continue;
    const dealSig = semanticSig(deal.title, deal.summary, deal.benefit);
    if (semanticTerminalHit(probeSig, dealSig, terminal)) {
      return {
        kind: "terminal", deal, matchedTitle: deal.title, similarity: 1,
        reason: `同款福利${TERMINAL_LABEL[terminal]}，不再放出`,
        terminalStatus: terminal,
      };
    }
  }

  // ② 现有条目标题/链接查重；形态冲突的跳过（不同福利）。
  for (const deal of deals) {
    if (deal.id === excludeId) continue;
    const dealSig = semanticSig(deal.title, deal.summary, deal.benefit);
    if (formsConflict(probeSig, dealSig)) continue;
    const sim = titleSimilarity(probe.title, deal.title);
    const sameLink = !!normLink && normalizeLink(deal.link) === normLink;
    const terminal = terminalStatusOf(deal.status);
    if (normTitle && normalizeTitle(deal.title) === normTitle) {
      return { kind: "existing", deal, matchedTitle: deal.title, similarity: 1, reason: "标题相同", terminalStatus: terminal };
    }
    if (sim >= 0.88) {
      return { kind: "existing", deal, matchedTitle: deal.title, similarity: sim, reason: "标题高度相似", terminalStatus: terminal };
    }
    if (sameLink && sim >= 0.5) {
      return { kind: "existing", deal, matchedTitle: deal.title, similarity: sim, reason: "同一链接同一条", terminalStatus: terminal };
    }
    if (sim >= 0.78 && (!possible || sim > possible.similarity)) {
      possible = { kind: "possible", deal, matchedTitle: deal.title, similarity: sim, reason: "标题相近，可能是同题更新", terminalStatus: terminal };
    }
  }

  // ③ 脱钩指纹：终局语义指纹永久拦截，其余 90 天内判 seen 不复活。
  const detached = seen.filter((s) => s.dealId == null);
  for (const s of detached) {
    if (s.kind !== "semantic") continue;
    const terminal = terminalStatusOf(s.terminalStatus);
    if (!terminal) continue;
    if (semanticTerminalHit(probeSig, parseSemanticFingerprint(s.fingerprint), terminal)) {
      return {
        kind: "terminal", deal: null, matchedTitle: s.title, similarity: 1,
        reason: `同款福利${TERMINAL_LABEL[terminal]}，不再放出`,
        terminalStatus: terminal,
      };
    }
  }
  for (const s of detached) {
    if (s.kind === "semantic") continue;
    const terminal = terminalStatusOf(s.terminalStatus);
    if (s.title && formsConflict(probeSig, semanticSig(s.title))) continue;
    if (s.kind === "title" && normTitle && s.fingerprint === `title:${normTitle}`) {
      return {
        kind: terminal ? "terminal" : "seen", deal: null, matchedTitle: s.title, similarity: 1,
        reason: terminal ? `同款福利${TERMINAL_LABEL[terminal]}，不再放出` : "之前报过，已清理/删除",
        terminalStatus: terminal,
      };
    }
    if (s.title) {
      const sim = titleSimilarity(probe.title, s.title);
      const sameLink = s.kind === "link" && !!normLink && s.fingerprint === `link:${normLink}`;
      if (sim >= 0.88 || (sameLink && sim >= 0.5)) {
        return {
          kind: terminal ? "terminal" : "seen", deal: null, matchedTitle: s.title, similarity: sim,
          reason: terminal ? `同款福利${TERMINAL_LABEL[terminal]}，不再放出` : "之前报过，已清理/删除",
          terminalStatus: terminal,
        };
      }
    }
  }
  return possible;
}

async function getAutoCleanup(ctx: Ctx): Promise<boolean> {
  const [row] = await ctx.db<typeof schema>().select().from(schema.settings)
    .where(eq(schema.settings.key, "auto_cleanup"));
  return row?.value === "1";
}

/** 格局偏好存服务端 settings：空间 iframe 里 localStorage 存不住，
 *  每次打开都变回单列，所以以服务端为准，localStorage 只作即时缓存。 */
async function getLayoutColumns(ctx: Ctx): Promise<1 | 2> {
  const [row] = await ctx.db<typeof schema>().select().from(schema.settings)
    .where(eq(schema.settings.key, "layout_columns"));
  return row?.value === "2" ? 2 : 1;
}

/** 清理：只删已过期、以及已过截止日还没领的条目。已领取/已放弃是终局
 *  台账，永不物理删除（默认「待处理」筛选不展示，切到对应筛选才看得到），
 *  这样语义拦截一直有据可查，不会删掉后换个标题就复活。 */
async function runCleanup(ctx: Ctx): Promise<number> {
  const db = ctx.db<typeof schema>();
  const today = new Date().toISOString().slice(0, 10);
  const rows = await db.select().from(schema.deals).where(
    or(
      eq(schema.deals.status, "expired"),
      and(
        inArray(schema.deals.status, ["pending", "claimable"]),
        lt(schema.deals.deadline, today),
      ),
    ),
  );
  if (rows.length === 0) return 0;
  for (const row of rows) await rememberFingerprints(ctx, row, true);
  await db.delete(schema.deals).where(inArray(schema.deals.id, rows.map((r) => r.id)));
  ctx.invalidateQueries();
  return rows.length;
}

export const Actions = {
  listDeals: defineAction({
    description: "列出全部羊毛情报，纯按录入时间倒序（最新在上），等级不参与排序；同时返回自动清理开关、格局偏好（一列/两列）、查重库条数、每条的推荐反馈（less 减少推荐/more 多推荐，看板据此把 less 条目从待处理隐藏）和侧聊通知（打开中/已打开/失败，未关闭的）。",
    request: z.object({}),
    response: z.object({
      deals: z.array(dealShape), autoCleanup: z.boolean(), lastChecked: z.string().nullable(),
      layoutColumns: z.union([z.literal(1), z.literal(2)]),
      seenCount: z.number(),
      feedbacks: z.array(z.object({
        dealId: z.number(), direction: z.enum(["less", "more"]),
      })),
      pendingRequests: z.array(z.object({
        dealId: z.number(), kind: z.enum(["research", "chat"]),
      })),
      sideNotices: z.array(z.object({
        id: z.number(), dealId: z.number(), title: z.string(), chatName: z.string(),
        kind: z.enum(["research", "chat"]),
        status: z.enum(["pending", "done", "failed"]),
        createdAt: z.string(),
      })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const { deals: rows, seen } = await ensureFingerprintIndex(ctx);
      const latest = rows.reduce<string | null>((acc, r) => {
        const iso = r.updatedAt.toISOString();
        return acc == null || iso > acc ? iso : acc;
      }, null);
      // 卡死的旁聊请求自动判失败解锁：条目已删的立刻失败；
      // 聊天 10 分钟、研究 60 分钟没回写的也判失败，用户能重新点。
      const dealIds = new Set(rows.map((r) => r.id));
      const requests = await db.select().from(schema.sideRequests)
        .orderBy(desc(schema.sideRequests.createdAt), desc(schema.sideRequests.id));
      const now = Date.now();
      for (const req of requests) {
        if (req.status !== "pending") continue;
        const staleMs = req.kind === "chat" ? 10 * 60_000 : 60 * 60_000;
        if (!dealIds.has(req.dealId) || now - req.createdAt.getTime() > staleMs) {
          await db.update(schema.sideRequests)
            .set({ status: "failed", updatedAt: new Date() })
            .where(eq(schema.sideRequests.id, req.id));
          req.status = "failed";
        }
      }
      const titleById = new Map(rows.map((r) => [r.id, r.title]));
      // 同一条目只挂最新一条横幅：研究/聊天共用同一个旁聊名，
      // 历史重复请求（重复点击、两种类各一条）不再叠出两条同名通知。
      const noticeDealIds = new Set<number>();
      const notices = requests
        .filter((r) => {
          if (r.dismissed || now - r.createdAt.getTime() >= 48 * 3_600_000) return false;
          if (noticeDealIds.has(r.dealId)) return false;
          noticeDealIds.add(r.dealId);
          return true;
        })
        .slice(0, 6)
        .map((r) => ({
          id: r.id, dealId: r.dealId,
          title: r.dealTitle || titleById.get(r.dealId) || "",
          chatName: r.chatName || `羊毛讨论·${(r.dealTitle || titleById.get(r.dealId) || "").slice(0, 24)}`,
          kind: r.kind, status: r.status,
          createdAt: r.createdAt.toISOString(),
        }));
      const feedbackRows = await db.select({
        dealId: schema.feedback.dealId, direction: schema.feedback.direction,
      }).from(schema.feedback);
      return {
        deals: rows.map(toDeal), autoCleanup: await getAutoCleanup(ctx), lastChecked: latest,
        layoutColumns: await getLayoutColumns(ctx),
        seenCount: seen.length,
        feedbacks: feedbackRows,
        pendingRequests: requests
          .filter((r) => r.status === "pending")
          .map((r) => ({ dealId: r.dealId, kind: r.kind })),
        sideNotices: notices,
      };
    },
  }),

  addDeal: defineAction({
    description: "手动往看板加一条羊毛情报，默认待核实；手动添加的条目带手动锁，巡查不覆盖；与现有条目重复、或与已领取/已放弃的同款福利重复时拒绝并指出是哪条。",
    request: z.object(dealInput),
    response: z.object({ deal: dealShape }),
    async handler(ctx, args) {
      const values = enforceRules({ ...args });
      const dup = await findDuplicate(ctx, {
        title: values.title, link: values.link, summary: values.summary, benefit: values.benefit,
      });
      if (dup?.kind === "existing") {
        throw new Error(`看板上已有重复条目「${dup.matchedTitle}」，不用再加。`);
      }
      if (dup?.kind === "terminal" && dup.terminalStatus) {
        throw new Error(`同款福利${TERMINAL_LABEL[dup.terminalStatus]}「${dup.matchedTitle}」，不再放出；真要再加先把那条改回待处理。`);
      }
      const [row] = await ctx.db<typeof schema>().insert(schema.deals)
        .values({ ...values, manualLocked: true }).returning();
      if (!row) throw new Error("添加失败，请重试");
      await rememberFingerprints(ctx, row);
      ctx.invalidateQueries();
      return { deal: toDeal(row) };
    },
  }),

  updateDeal: defineAction({
    description: "手动修改一条情报的全部字段，修改后带手动锁，巡查不覆盖。",
    request: z.object({ id: z.number().int().positive(), ...dealInput }),
    response: z.object({ deal: dealShape }),
    async handler(ctx, args) {
      const { id, ...fields } = args;
      const values = enforceRules({ ...fields });
      const [row] = await ctx.db<typeof schema>().update(schema.deals)
        .set({ ...values, manualLocked: true, updatedAt: new Date() })
        .where(eq(schema.deals.id, id)).returning();
      if (!row) throw new Error("这条已经不存在了");
      if (!terminalStatusOf(row.status)) await clearTerminalFingerprints(ctx, row.id);
      await rememberFingerprints(ctx, row);
      ctx.invalidateQueries();
      return { deal: toDeal(row) };
    },
  }),

  setStatus: defineAction({
    description: "手动标记状态：待核实/可领/已领取/已放弃/已过期；手动标记带锁，巡查不覆盖；已领取/已放弃是终局，之后同产品同福利形态的条目巡查再报也不放出，改回待处理才解除拦截。",
    request: z.object({ id: z.number().int().positive(), status }),
    response: z.object({ deal: dealShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [cur] = await db.select().from(schema.deals).where(eq(schema.deals.id, args.id));
      if (!cur) throw new Error("这条已经不存在了");
      const next = enforceRules({
        grade: cur.grade, status: args.status,
        verified: args.status === "pending" ? false : cur.verified,
      });
      const [row] = await db.update(schema.deals)
        .set({ status: args.status, verified: next.verified, verifyState: next.verified ? "verified" as const : (cur.verifyState === "verified" ? "pending" as const : cur.verifyState), manualLocked: true, updatedAt: new Date() })
        .where(eq(schema.deals.id, args.id)).returning();
      if (!row) throw new Error("这条已经不存在了");
      if (terminalStatusOf(row.status)) await rememberFingerprints(ctx, row);
      else await clearTerminalFingerprints(ctx, row.id);
      ctx.invalidateQueries();
      return { deal: toDeal(row) };
    },
  }),

  setGrade: defineAction({
    description: "手动定级 S/A/B/C/未评级；未核实不许标 S 级；手动定级带锁，巡查不覆盖。",
    request: z.object({ id: z.number().int().positive(), grade }),
    response: z.object({ deal: dealShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [cur] = await db.select().from(schema.deals).where(eq(schema.deals.id, args.id));
      if (!cur) throw new Error("这条已经不存在了");
      enforceRules({ grade: args.grade, status: cur.status, verified: cur.verified });
      const [row] = await db.update(schema.deals)
        .set({ grade: args.grade, manualLocked: true, updatedAt: new Date() })
        .where(eq(schema.deals.id, args.id)).returning();
      if (!row) throw new Error("这条已经不存在了");
      ctx.invalidateQueries();
      return { deal: toDeal(row) };
    },
  }),

  setVerified: defineAction({
    description: "手动标记核实结果；标已核实时待核实自动转可领，取消核实时 S 级自动降为未评级。",
    request: z.object({ id: z.number().int().positive(), verified: z.boolean() }),
    response: z.object({ deal: dealShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [cur] = await db.select().from(schema.deals).where(eq(schema.deals.id, args.id));
      if (!cur) throw new Error("这条已经不存在了");
      const [row] = await db.update(schema.deals).set({
        verified: args.verified,
        verifyState: args.verified ? "verified" as const : "pending" as const,
        status: args.verified && cur.status === "pending" ? "claimable" : cur.status,
        grade: !args.verified && cur.grade === "S" ? "none" : cur.grade,
        manualLocked: true, updatedAt: new Date(),
      }).where(eq(schema.deals.id, args.id)).returning();
      if (!row) throw new Error("这条已经不存在了");
      ctx.invalidateQueries();
      return { deal: toDeal(row) };
    },
  }),

  setManualLock: defineAction({
    description: "手动锁定或解除锁定一条情报；锁定后巡查写入不覆盖它。",
    request: z.object({ id: z.number().int().positive(), locked: z.boolean() }),
    response: z.object({ deal: dealShape }),
    async handler(ctx, args) {
      const [row] = await ctx.db<typeof schema>().update(schema.deals)
        .set({ manualLocked: args.locked, updatedAt: new Date() })
        .where(eq(schema.deals.id, args.id)).returning();
      if (!row) throw new Error("这条已经不存在了");
      ctx.invalidateQueries();
      return { deal: toDeal(row) };
    },
  }),

  checkDuplicate: defineAction({
    description: "巡查写入前先查重：传标题和链接（有简介/价值也一并传，语义匹配更准），查查重库（现有条目+90天内删掉/清理掉的指纹+已领取/已放弃的永久语义指纹）；duplicate=true 就不要再写，terminalStatus=claimed/abandoned 表示同款福利用户已领取/已放弃、换来源换标题也不许再放出来，possible=true 是同题相近、除非价值或截止明显不同否则也不要单独成条。",
    request: z.object({
      title: z.string().trim().min(1).max(200),
      link: z.string().trim().max(2000).default(""),
      summary: z.string().trim().max(300).default(""),
      benefit: z.string().trim().max(200).default(""),
    }),
    response: z.object({
      duplicate: z.boolean(), possible: z.boolean(),
      matchedTitle: z.string(), matchedId: z.number().nullable(),
      reason: z.string(), similarity: z.number(),
      terminalStatus: z.enum(["claimed", "abandoned", ""]),
    }),
    async handler(ctx, args) {
      const hit = await findDuplicate(ctx, args);
      if (!hit) {
        return { duplicate: false, possible: false, matchedTitle: "", matchedId: null, reason: "", similarity: 0, terminalStatus: "" as const };
      }
      return {
        duplicate: hit.kind !== "possible",
        possible: hit.kind === "possible",
        matchedTitle: hit.matchedTitle,
        matchedId: hit.deal?.id ?? null,
        reason: hit.reason,
        similarity: Math.round(hit.similarity * 100) / 100,
        terminalStatus: hit.terminalStatus ?? ("" as const),
      };
    },
  }),

  ingestDeal: defineAction({
    description: "巡查写入一条情报：写入前先读 getFeedbackPreferences 看用户偏好（减少推荐多的分类/产品少报、多推荐的多留意），再用 checkDuplicate 查重；本接口也会查重，重复的合并更新原条目不新建，90天内删掉/清理过的同条直接判重不复活；已领取/已放弃是终局，同产品+同福利形态（如 ChatGPT Plus 免费1个月）换来源、换标题写法、换链接再报也直接拒绝（skipped_done，matchedTitle 是命中的终局条目），不新建也不翻状态；同产品不同福利形态（免费1个月 vs 免费4个月）是新福利，正常写入；已有条目带手动锁时跳过不覆盖；筛选从严：没明确价值数字、没领取入口、纯汇总转述的子项不要单独成条，宁缺毋滥；未核实不许标 S 级；body 写压缩正文，一段讲清是什么、怎么领、有什么坑，只写核查到的事实，未明的写未明；comments 写帖子评论要点，一行一条，只挑有用的回帖（到账/踩坑/资格反馈），没看评论就留空，不要混进 body。",
    request: z.object(dealInput),
    response: z.object({
      deal: dealShape.nullable(),
      action: z.enum(["created", "updated", "skipped_manual_lock", "duplicate_seen", "skipped_done"]),
      matchedTitle: z.string(),
    }),
    async handler(ctx, args) {
      const values: DealInput = enforceRules({ ...args });
      const db = ctx.db<typeof schema>();
      const hit = await findDuplicate(ctx, {
        title: values.title, link: values.link, summary: values.summary, benefit: values.benefit,
      });
      if (hit?.kind === "terminal") {
        return {
          deal: hit.deal ? toDeal(hit.deal) : null,
          action: "skipped_done" as const, matchedTitle: hit.matchedTitle,
        };
      }
      if (hit?.kind === "seen") {
        return { deal: null, action: "duplicate_seen" as const, matchedTitle: hit.matchedTitle };
      }
      const existing = hit?.kind === "existing" ? hit.deal : null;
      if (!existing) {
        const [row] = await db.insert(schema.deals)
          .values({ ...values, manualLocked: false }).returning();
        if (!row) throw new Error("写入失败，请重试");
        await rememberFingerprints(ctx, row);
        ctx.invalidateQueries();
        return { deal: toDeal(row), action: "created" as const, matchedTitle: "" };
      }
      if (existing.manualLocked) {
        return { deal: toDeal(existing), action: "skipped_manual_lock" as const, matchedTitle: existing.title };
      }
      if (existing.status === "claimed" || existing.status === "abandoned" || existing.status === "expired") {
        await rememberFingerprints(ctx, existing);
        return { deal: toDeal(existing), action: "skipped_done" as const, matchedTitle: existing.title };
      }
      const [row] = await db.update(schema.deals)
        .set({
          ...values,
          researchStatus: values.researchStatus === "none" ? existing.researchStatus : values.researchStatus,
          researchConclusion: values.researchConclusion || existing.researchConclusion,
          updatedAt: new Date(),
        })
        .where(eq(schema.deals.id, existing.id)).returning();
      if (!row) throw new Error("写入失败，请重试");
      await rememberFingerprints(ctx, row);
      ctx.invalidateQueries();
      return { deal: toDeal(row), action: "updated" as const, matchedTitle: existing.title };
    },
  }),

  dedupeBoard: defineAction({
    description: "查重清理看板：把标题相同/高度相似、同链接同条、或与已领取/已放弃同产品同福利形态的重复条目合并成一条（终局条目优先保留，其次手动锁定、已核实、内容更全的），删掉其余重复条，指纹留在查重库防复活；同产品不同福利形态不合并；返回合并删除条数与被删标题。",
    request: z.object({}),
    response: z.object({ removed: z.number(), removedTitles: z.array(z.string()) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const { deals } = await ensureFingerprintIndex(ctx);
      const parent = new Map<number, number>(deals.map((d) => [d.id, d.id]));
      const find = (id: number): number => {
        let root = id;
        while (parent.get(root) !== root) root = parent.get(root) ?? root;
        return root;
      };
      const sigById = new Map(deals.map((d) => [d.id, semanticSig(d.title, d.summary, d.benefit)]));
      for (let i = 0; i < deals.length; i++) {
        for (let j = i + 1; j < deals.length; j++) {
          const a = deals[i];
          const b = deals[j];
          if (!a || !b) continue;
          const sigA = sigById.get(a.id) ?? null;
          const sigB = sigById.get(b.id) ?? null;
          if (formsConflict(sigA, sigB)) continue;
          const termA = terminalStatusOf(a.status);
          const termB = terminalStatusOf(b.status);
          const semanticDup = (termA && semanticTerminalHit(sigB, sigA, termA))
            || (termB && semanticTerminalHit(sigA, sigB, termB));
          const sim = titleSimilarity(a.title, b.title);
          const sameLink = !!a.link && normalizeLink(a.link) === normalizeLink(b.link);
          const dup = semanticDup
            || normalizeTitle(a.title) === normalizeTitle(b.title)
            || sim >= 0.88 || (sameLink && sim >= 0.5);
          if (dup) parent.set(find(a.id), find(b.id));
        }
      }
      const groups = new Map<number, DealRow[]>();
      for (const deal of deals) {
        const root = find(deal.id);
        groups.set(root, [...(groups.get(root) ?? []), deal]);
      }
      const score = (d: DealRow) =>
        (d.manualLocked ? 8 : 0) + (d.verified ? 2 : 0)
        + (d.body ? 1 : 0) + (d.comments ? 1 : 0);
      // 终局优先保留：组里有已领取/已放弃时，被合并掉的必须是那条
      // 还挂在待处理里的重复条，不能反过来把终局台账删掉留重复条展示。
      const terminalRank = (d: DealRow) =>
        d.status === "claimed" ? 2 : d.status === "abandoned" ? 1 : 0;
      const removedTitles: string[] = [];
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        const sorted = [...group].sort((a, b) =>
          terminalRank(b) - terminalRank(a)
          || score(b) - score(a) || a.createdAt.getTime() - b.createdAt.getTime());
        const keeper = sorted[0];
        if (!keeper) continue;
        const losers = sorted.slice(1);
        const merged = { ...keeper };
        for (const loser of losers) {
          if (!merged.summary && loser.summary) merged.summary = loser.summary;
          if (loser.body.length > merged.body.length) merged.body = loser.body;
          if (loser.comments.length > merged.comments.length) merged.comments = loser.comments;
          if (!merged.threshold && loser.threshold) merged.threshold = loser.threshold;
          if (!merged.deadline && loser.deadline) merged.deadline = loser.deadline;
          if (!merged.link && loser.link) merged.link = loser.link;
          if (!merged.officialLink && loser.officialLink) merged.officialLink = loser.officialLink;
          if (!merged.benefit && loser.benefit) merged.benefit = loser.benefit;
          if (!merged.researchConclusion && loser.researchConclusion) {
            merged.researchConclusion = loser.researchConclusion;
            merged.researchStatus = loser.researchStatus;
          }
        }
        await db.update(schema.deals).set({
          summary: merged.summary, body: merged.body, comments: merged.comments,
          threshold: merged.threshold, deadline: merged.deadline, link: merged.link,
          officialLink: merged.officialLink, benefit: merged.benefit,
          researchConclusion: merged.researchConclusion, researchStatus: merged.researchStatus,
          updatedAt: new Date(),
        }).where(eq(schema.deals.id, keeper.id));
        for (const loser of losers) {
          await rememberFingerprints(ctx, loser, true);
          await db.delete(schema.dealMessages).where(eq(schema.dealMessages.dealId, loser.id));
          await db.delete(schema.sideRequests).where(eq(schema.sideRequests.dealId, loser.id));
          await db.delete(schema.deals).where(eq(schema.deals.id, loser.id));
          removedTitles.push(loser.title);
        }
        await rememberFingerprints(ctx, { ...keeper, link: merged.link });
      }
      if (removedTitles.length > 0) ctx.invalidateQueries();
      return { removed: removedTitles.length, removedTitles: removedTitles.slice(0, 20) };
    },
  }),

  deleteDeal: defineAction({
    description: "删掉一条情报，删了不能恢复；指纹留在查重库 90 天，巡查不会把同一条报回来；删的是已领取/已放弃条目时语义指纹永久保留，同产品同福利形态换标题再报也不放出。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [deal] = await db.select().from(schema.deals).where(eq(schema.deals.id, args.id));
      if (deal) await rememberFingerprints(ctx, deal, true);
      await db.delete(schema.dealMessages).where(eq(schema.dealMessages.dealId, args.id));
      await db.delete(schema.sideRequests).where(eq(schema.sideRequests.dealId, args.id));
      await db.delete(schema.deals).where(eq(schema.deals.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  cleanup: defineAction({
    description: "清理一次：删除已过期和已过截止日未领的条目；已领取、已放弃是终局台账永不删除（默认筛选不展示），巡查同款不再放出；返回删除条数。",
    request: z.object({}),
    response: z.object({ removed: z.number() }),
    async handler(ctx) {
      return { removed: await runCleanup(ctx) };
    },
  }),

  setAutoCleanup: defineAction({
    description: "开关自动清理；打开后每次打开看板自动执行一次清理，并立即清理一次。",
    request: z.object({ enabled: z.boolean() }),
    response: z.object({ autoCleanup: z.boolean(), removed: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.insert(schema.settings)
        .values({ key: "auto_cleanup", value: args.enabled ? "1" : "0" })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: args.enabled ? "1" : "0" } });
      const removed = args.enabled ? await runCleanup(ctx) : 0;
      ctx.invalidateQueries();
      return { autoCleanup: args.enabled, removed };
    },
  }),

  setLayoutColumns: defineAction({
    description: "记住看板格局（一列/两列）到服务端，下次打开按上次的选择恢复。",
    request: z.object({ columns: z.union([z.literal(1), z.literal(2)]) }),
    response: z.object({ layoutColumns: z.union([z.literal(1), z.literal(2)]) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.insert(schema.settings)
        .values({ key: "layout_columns", value: String(args.columns) })
        .onConflictDoUpdate({ target: schema.settings.key, set: { value: String(args.columns) } });
      return { layoutColumns: args.columns };
    },
  }),
  setResearch: defineAction({
    description: "标记研究状态：未研究/已完成/已中断，可带研究结论；手动标记带锁。",
    request: z.object({
      id: z.number().int().positive(), researchStatus,
      researchConclusion: z.string().trim().max(500).default(""),
    }),
    response: z.object({ deal: dealShape }),
    async handler(ctx, args) {
      const [row] = await ctx.db<typeof schema>().update(schema.deals)
        .set({ researchStatus: args.researchStatus, researchConclusion: args.researchConclusion, manualLocked: true, updatedAt: new Date() })
        .where(eq(schema.deals.id, args.id)).returning();
      if (!row) throw new Error("这条已经不存在了");
      ctx.invalidateQueries();
      return { deal: toDeal(row) };
    },
  }),

  requestSideChat: defineAction({
    description: "点深入研究/聊天只发请求：写入旁聊请求队列并派任务去建「羊毛讨论·」旁聊，旁聊打开后必须在主界面（主聊天）通知用户侧聊已打开，看板顶部也会挂通知横幅；同一条目研究/聊天共用同一个旁聊，已有待处理请求时不重复派（不分种类），新请求顶掉同条目的旧横幅，卡死的旧请求自动判失败可重发。",
    request: z.object({
      dealId: z.number().int().positive(),
      kind: z.enum(["research", "chat"]),
    }),
    response: z.object({
      requestId: z.number(), already: z.boolean(), spawned: z.boolean(), chatName: z.string(),
      state: z.enum(["pending", "failed"]),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [deal] = await db.select().from(schema.deals).where(eq(schema.deals.id, args.dealId));
      if (!deal) throw new Error("这条已经不存在了");
      const chatName = `羊毛讨论·${deal.title.slice(0, 24)}`;
      // 同一条目只许一条待处理请求，不分研究/聊天：两者建的是同一个旁聊，
      // 各派一条就会叠出两条同名横幅、还可能建出两个同名侧聊。
      const [pending] = await db.select().from(schema.sideRequests).where(
        and(
          eq(schema.sideRequests.dealId, args.dealId),
          eq(schema.sideRequests.status, "pending"),
        ),
      );
      if (pending) {
        const staleMs = pending.kind === "chat" ? 10 * 60_000 : 60 * 60_000;
        if (Date.now() - pending.createdAt.getTime() <= staleMs) {
          return {
            requestId: pending.id, already: true, spawned: false,
            chatName: pending.chatName || chatName, state: "pending" as const,
          };
        }
        await db.update(schema.sideRequests)
          .set({ status: "failed", dismissed: true, updatedAt: new Date() })
          .where(eq(schema.sideRequests.id, pending.id));
      }
      // 新请求顶掉同条目的旧横幅（已打开/已失败的都算），顶部永远只挂最新一条。
      await db.update(schema.sideRequests)
        .set({ dismissed: true, updatedAt: new Date() })
        .where(and(
          eq(schema.sideRequests.dealId, args.dealId),
          eq(schema.sideRequests.dismissed, false),
        ));
      let row: typeof schema.sideRequests.$inferSelect | undefined;
      try {
        [row] = await db.insert(schema.sideRequests)
          .values({
            dealId: args.dealId, dealTitle: deal.title, chatName,
            kind: args.kind, status: "pending",
          }).returning();
      } catch {
        // 并发连点撞上「一条目一条 pending」唯一索引：当作已在打开中，不再派第二单。
        const [raced] = await db.select().from(schema.sideRequests).where(
          and(
            eq(schema.sideRequests.dealId, args.dealId),
            eq(schema.sideRequests.status, "pending"),
          ),
        );
        if (raced) {
          return {
            requestId: raced.id, already: true, spawned: false,
            chatName: raced.chatName || chatName, state: "pending" as const,
          };
        }
        throw new Error("请求没发出去，请重试");
      }
      if (!row) throw new Error("请求没发出去，请重试");
      const facts = [
        `标题：${deal.title}`,
        deal.summary && `简介：${deal.summary}`,
        deal.body && `压缩正文：${deal.body}`,
        deal.comments && `评论要点：\n${deal.comments}`,
        `分类：${deal.category}；等级：${deal.grade}；状态：${deal.status}；核实：${deal.verifyState}`,
        deal.benefit && `价值/优惠：${deal.benefit}`,
        deal.threshold && `门槛：${deal.threshold}`,
        deal.deadline ? `截止：${deal.deadline}` : "截止：未明/无截止",
        deal.source && `来源：${deal.source}`,
        deal.link && `来源链接：${deal.link}`,
        deal.officialLink && `官方链接：${deal.officialLink}`,
        deal.researchConclusion && `已有研究结论：${deal.researchConclusion}`,
        deal.note && `备注：${deal.note}`,
      ].filter(Boolean).join("\n");
      const notifyMain = `旁聊真建好、拿到它的 chat_id 后，必须先在主界面（主聊天）通知用户一句：「侧聊已打开：${chatName}，去旁聊列表打开${args.kind === "research" ? "看研究" : "聊"}」，然后再调用 completeSideRequest 回写，chatId 填那个旁聊的 chat_id。用户明确要求点了聊天要在主界面通知侧聊已打开，这一步不能省，也不要只在旁聊里说话。没建好、或拿不到 chat_id，就不许通知「已打开」，改调用 completeSideRequest 且 outcome="failed"。`;
      const message = args.kind === "research"
        ? `用户在羊毛看板点了「深入研究」。请建一个名为「${chatName}」的旁聊（先查旁聊列表，已有同名旁聊就复用、不要再建第二个同名的），在旁聊里深入研究这条羊毛：核实说法真假、用户能不能领、门槛与截止、怎么操作、有什么坑，结论简洁直给发在旁聊里。只核查，不替用户注册、绑卡或付款，不索要个人信息。${notifyMain}completeSideRequest 的 requestId=${row.id}，conclusion 写一句话结论。\n\n条目信息：\n${facts}`
        : `用户在羊毛看板点了「聊天」。请建一个名为「${chatName}」的旁聊（先查旁聊列表，已有同名旁聊就复用、不要再建第二个同名的），把下面条目信息作为上下文带进旁聊，先简短打个招呼并问用户想核查什么（能不能领/值不值得/怎么操作/有什么坑），等用户在旁聊里继续聊。只核查，不替用户注册、绑卡或付款，不索要个人信息。${notifyMain}completeSideRequest 的 requestId=${row.id}，conclusion 留空。\n\n条目信息：\n${facts}`;
      let spawned = false;
      try {
        const res = await ctx.agent.spawnTask(message, {
          expectsAction: "completeSideRequest",
          dedupeKey: `side-${args.kind}-${args.dealId}-${row.id}`,
        });
        spawned = res.ok;
      } catch {
        spawned = false;
      }
      if (!spawned) {
        await db.update(schema.sideRequests)
          .set({ status: "failed", updatedAt: new Date() })
          .where(eq(schema.sideRequests.id, row.id));
      }
      ctx.invalidateQueries();
      return {
        requestId: row.id, already: false, spawned, chatName,
        state: spawned ? "pending" as const : "failed" as const,
      };
    },
  }),

  completeSideRequest: defineAction({
    description: "旁聊建好/研究完成后回写：outcome=done 必须带 chatId（真建好的旁聊 id），没带不标完成、横幅不会假报「已打开」；旁聊没建成就 outcome=failed。深入研究带一句话结论时同步更新条目的研究状态与结论。重复回写幂等：已完成的再回写不会把用户关掉的横幅复活，已被更新请求顶掉的旧请求回写会被拒绝。",
    request: z.object({
      requestId: z.number().int().positive(),
      conclusion: z.string().trim().max(500).default(""),
      chatId: z.string().trim().max(100).default(""),
      outcome: z.enum(["done", "failed"]).default("done"),
    }),
    response: z.object({
      ok: z.boolean(),
      status: z.enum(["pending", "done", "failed", "not_found"]),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [req] = await db.select().from(schema.sideRequests)
        .where(eq(schema.sideRequests.id, args.requestId));
      if (!req) return { ok: false, status: "not_found" as const };
      // 已完成：重复回写只补 chatId，绝不把 dismissed 翻回去复活横幅。
      if (req.status === "done") {
        if (args.chatId && !req.chatId) {
          await db.update(schema.sideRequests)
            .set({ chatId: args.chatId, updatedAt: new Date() })
            .where(eq(schema.sideRequests.id, req.id));
        }
        return { ok: true, status: "done" as const };
      }
      // 已被更新的请求顶掉（用户重点了）：旧任务迟到回写不许再挂一条横幅。
      const [newer] = await db.select({ id: schema.sideRequests.id }).from(schema.sideRequests)
        .where(and(
          eq(schema.sideRequests.dealId, req.dealId),
          gt(schema.sideRequests.id, req.id),
        ));
      if (newer) {
        if (req.status === "pending") {
          await db.update(schema.sideRequests)
            .set({ status: "failed", dismissed: true, updatedAt: new Date() })
            .where(eq(schema.sideRequests.id, req.id));
          ctx.invalidateQueries();
        }
        return { ok: false, status: "failed" as const };
      }
      if (args.outcome === "failed") {
        if (req.status === "pending") {
          await db.update(schema.sideRequests)
            .set({ status: "failed", dismissed: false, updatedAt: new Date() })
            .where(eq(schema.sideRequests.id, req.id));
          ctx.invalidateQueries();
        }
        return { ok: true, status: "failed" as const };
      }
      // done 必须证明旁聊真存在：没有 chatId 不标完成，横幅留在「打开中」
      // 直到超时判失败，也好过报一个旁聊列表里找不到的「已打开」。
      if (!args.chatId) return { ok: false, status: req.status };
      await db.update(schema.sideRequests)
        .set({ status: "done", chatId: args.chatId, dismissed: false, updatedAt: new Date() })
        .where(eq(schema.sideRequests.id, req.id));
      // 同条目其它未关横幅一并关掉，顶部只留这一条。
      await db.update(schema.sideRequests)
        .set({ dismissed: true, updatedAt: new Date() })
        .where(and(
          eq(schema.sideRequests.dealId, req.dealId),
          ne(schema.sideRequests.id, req.id),
          eq(schema.sideRequests.dismissed, false),
        ));
      if (req.kind === "research" && args.conclusion) {
        await db.update(schema.deals)
          .set({ researchStatus: "done", researchConclusion: args.conclusion, updatedAt: new Date() })
          .where(eq(schema.deals.id, req.dealId));
      }
      ctx.invalidateQueries();
      return { ok: true, status: "done" as const };
    },
  }),

  dismissSideNotice: defineAction({
    description: "关闭看板顶部的侧聊通知横幅（用户点了「知道了」）；同条目的历史重复横幅一并关闭，不用一条条点。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [req] = await db.select().from(schema.sideRequests)
        .where(eq(schema.sideRequests.id, args.id));
      if (!req) return { ok: false };
      await db.update(schema.sideRequests)
        .set({ dismissed: true, updatedAt: new Date() })
        .where(eq(schema.sideRequests.dealId, req.dealId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setFeedback: defineAction({
    description: "记录用户对一条情报的推荐反馈：direction=less 减少推荐（该条目从待处理隐藏，但不是已放弃终局，不拦截同产品不同福利），more 多推荐（条目保留并标记）；同一条重复点同方向取消反馈，点反方向切换；同时快照分类与产品关键词供巡查聚合。返回生效后的方向，null 表示已取消。",
    request: z.object({
      dealId: z.number().int().positive(),
      direction: z.enum(["less", "more"]),
    }),
    response: z.object({
      dealId: z.number(), direction: z.enum(["less", "more"]).nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [deal] = await db.select().from(schema.deals)
        .where(eq(schema.deals.id, args.dealId));
      if (!deal) throw new Error("这条已经不存在了");
      const [existing] = await db.select().from(schema.feedback)
        .where(eq(schema.feedback.dealId, args.dealId));
      const snapshot = {
        category: deal.category,
        keywords: productKeywords(deal.title, deal.summary, deal.benefit).join(","),
        title: deal.title,
      };
      if (existing && existing.direction === args.direction) {
        await db.delete(schema.feedback).where(eq(schema.feedback.id, existing.id));
        ctx.invalidateQueries();
        return { dealId: args.dealId, direction: null };
      }
      if (existing) {
        await db.update(schema.feedback)
          .set({ direction: args.direction, ...snapshot, updatedAt: new Date() })
          .where(eq(schema.feedback.id, existing.id));
      } else {
        await db.insert(schema.feedback)
          .values({ dealId: args.dealId, direction: args.direction, ...snapshot });
      }
      ctx.invalidateQueries();
      return { dealId: args.dealId, direction: args.direction };
    },
  }),

  getFeedbackPreferences: defineAction({
    description: "巡查写入前先读用户的推荐偏好：返回 less（减少推荐）/more（多推荐）总数、按分类和按产品关键词的 less/more 计数与净值（more-less），以及最近反馈的条目标题。巡查据此调整：净值为负的分类/产品少报甚至不报（除非价值明显更高），净值为正的多留意同类；单条 less 只代表不想看那条本身，不等于同产品不同福利也不能报，结合计数与最近标题判断，不要一刀切整类。",
    request: z.object({}),
    response: z.object({
      totalLess: z.number(), totalMore: z.number(),
      byCategory: z.array(z.object({
        category: z.string(), less: z.number(), more: z.number(), net: z.number(),
      })),
      byKeyword: z.array(z.object({
        keyword: z.string(), less: z.number(), more: z.number(), net: z.number(),
      })),
      recent: z.array(z.object({
        dealId: z.number(), title: z.string(), category: z.string(),
        keywords: z.array(z.string()),
        direction: z.enum(["less", "more"]), updatedAt: z.string(),
      })),
    }),
    async handler(ctx) {
      const rows = await ctx.db<typeof schema>().select().from(schema.feedback)
        .orderBy(desc(schema.feedback.updatedAt), desc(schema.feedback.id));
      const aggregate = (keysOf: (r: typeof rows[number]) => string[]) => {
        const map = new Map<string, { less: number; more: number }>();
        for (const r of rows) {
          for (const key of keysOf(r)) {
            const entry = map.get(key) ?? { less: 0, more: 0 };
            entry[r.direction] += 1;
            map.set(key, entry);
          }
        }
        return [...map.entries()]
          .map(([key, v]) => ({ key, less: v.less, more: v.more, net: v.more - v.less }))
          .sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || (b.less + b.more) - (a.less + a.more));
      };
      return {
        totalLess: rows.filter((r) => r.direction === "less").length,
        totalMore: rows.filter((r) => r.direction === "more").length,
        byCategory: aggregate((r) => (r.category ? [r.category] : []))
          .map(({ key, ...v }) => ({ category: key, ...v })),
        byKeyword: aggregate((r) => r.keywords.split(",").filter(Boolean))
          .map(({ key, ...v }) => ({ keyword: key, ...v })),
        recent: rows.slice(0, 30).map((r) => ({
          dealId: r.dealId, title: r.title, category: r.category,
          keywords: r.keywords.split(",").filter(Boolean),
          direction: r.direction, updatedAt: r.updatedAt.toISOString(),
        })),
      };
    },
  }),

  backfillBodies: defineAction({
    description: "给还没有压缩正文的条目补一段正文：只根据条目已有字段压缩成是什么、怎么领、有什么坑，不编造步骤与事实，未明的写未明；已有正文的条目不动，可重复调用。",
    request: z.object({}),
    response: z.object({ filled: z.number(), remaining: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.deals)
        .where(eq(schema.deals.body, ""));
      let filled = 0;
      for (let i = 0; i < rows.length; i += 5) {
        await Promise.all(rows.slice(i, i + 5).map(async (deal) => {
          const facts = [
            `标题：${deal.title}`,
            deal.summary && `简介：${deal.summary}`,
            `分类：${deal.category}；状态：${deal.status}；核实：${deal.verifyState}`,
            deal.benefit && `价值/优惠：${deal.benefit}`,
            deal.threshold && `门槛：${deal.threshold}`,
            deal.deadline ? `截止：${deal.deadline}` : "截止：未明/无截止",
            deal.researchConclusion && `研究结论：${deal.researchConclusion}`,
            deal.note && `备注：${deal.note}`,
          ].filter(Boolean).join("\n");
          try {
            const res = await ctx.inference.complete(
              `把下面这条羊毛情报压缩成一段正文，150字以内，一段话讲清三件事：这是什么、怎么领、有什么坑。只用给定的信息，不编造领取步骤、链接、日期或资格；没写明的直接写未明或待核。传闻、未核实的说法要保留这个属性，不要写成事实。不要标题，不要分点，不要重复标题原话，不要写链接，不要写发布时间，状态用中文说（待核实/可领），不要出现 pending 这类英文状态词。\n\n${facts}`,
              { schema: z.object({ body: z.string() }) },
            );
            const body = res.body.trim().slice(0, 800);
            if (!body) return;
            await db.update(schema.deals).set({ body })
              .where(and(eq(schema.deals.id, deal.id), eq(schema.deals.body, "")));
            filled += 1;
          } catch {
            // 单条失败留空，下次调用再补，不中断整批。
          }
        }));
      }
      if (filled > 0) ctx.invalidateQueries();
      return { filled, remaining: rows.length - filled };
    },
  }),

  listSideRequests: defineAction({
    description: "列出待处理的深入研究/聊天请求队列（旁聊未建或研究未完成），供巡查拾取；拾取后先查旁聊列表、已有同名「羊毛讨论·」旁聊就复用不要重建，建好拿到 chat_id 后主界面通知用户侧聊已打开、再 completeSideRequest 回写并带 chatId（没建好就 outcome=failed，不要假报已打开）。条目已删或卡死的请求自动判失败，不再列出。",
    request: z.object({}),
    response: z.object({
      requests: z.array(z.object({
        id: z.number(), dealId: z.number(), title: z.string(), chatName: z.string(),
        kind: z.enum(["research", "chat"]), createdAt: z.string(),
      })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.sideRequests)
        .where(eq(schema.sideRequests.status, "pending"))
        .orderBy(asc(schema.sideRequests.createdAt), asc(schema.sideRequests.id));
      const deals = rows.length
        ? await db.select({ id: schema.deals.id, title: schema.deals.title }).from(schema.deals)
            .where(inArray(schema.deals.id, rows.map((r) => r.dealId)))
        : [];
      const titles = new Map(deals.map((d) => [d.id, d.title]));
      const now = Date.now();
      const live = [];
      for (const r of rows) {
        const staleMs = r.kind === "chat" ? 10 * 60_000 : 60 * 60_000;
        if (!titles.has(r.dealId) || now - r.createdAt.getTime() > staleMs) {
          await db.update(schema.sideRequests)
            .set({ status: "failed", updatedAt: new Date() })
            .where(eq(schema.sideRequests.id, r.id));
        } else {
          live.push(r);
        }
      }
      return {
        requests: live.map((r) => ({
          id: r.id, dealId: r.dealId,
          title: r.dealTitle || titles.get(r.dealId) || "",
          chatName: r.chatName,
          kind: r.kind, createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),
} satisfies ActionsModule;
