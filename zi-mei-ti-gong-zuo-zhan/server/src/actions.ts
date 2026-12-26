import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

// 自媒体工作站 = 完整生产平台总站（液态玻璃深蓝）。
// 挑一挑（选题/语气/平台含本地可零选）→ 做内容（图文/视频分镜/套图/长文/音乐，
// 参考图图生图参数、通道可选未接入诚实标注）→ 预览审核 Draft-First 硬卡点 →
// 一源多态差异化发布包半自动复制手动发 → 任务队列 Fallback/断点重试。
// daily_tools 表保留但界面不展示（无日抛趣玩入口）。

const PLATFORMS = [
  "local",
  "douyin",
  "bilibili",
  "xiaohongshu",
  "kuaishou",
  "weibo",
  "shipinhao",
  "x",
  "youtube",
  "tiktok",
] as const;
type Platform = (typeof PLATFORMS)[number];
const PLATFORM_LABELS: Record<Platform, string> = {
  local: "本地",
  douyin: "抖音",
  bilibili: "B站",
  xiaohongshu: "小红书",
  kuaishou: "快手",
  weibo: "微博",
  shipinhao: "视频号",
  x: "X",
  youtube: "YouTube",
  tiktok: "TikTok",
};
const KINDS = ["graphic", "video", "article", "set", "music"] as const;
type Kind = (typeof KINDS)[number];
const KIND_LABELS: Record<Kind, string> = {
  graphic: "图文/笔记",
  video: "视频口播脚本+分镜",
  article: "文章长文",
  set: "套图",
  music: "音乐",
};

// 通道：只有 muse（云端 AI）与 template（模板）真接入；其余诚实标未接入，
// 选中不得假装生成成功。全云端、无本地模型、无 config UI。
const CHANNELS = ["flow", "gemini", "gpt", "muse", "byte", "template"] as const;
type Channel = (typeof CHANNELS)[number];
const CHANNEL_META: Record<
  Channel,
  { label: string; connected: boolean; supportsImg2Img: boolean; note: string }
> = {
  flow: { label: "Flow", connected: false, supportsImg2Img: false, note: "未接入" },
  gemini: { label: "Gemini", connected: false, supportsImg2Img: false, note: "未接入" },
  gpt: { label: "GPT", connected: false, supportsImg2Img: false, note: "未接入" },
  muse: {
    label: "Muse",
    connected: true,
    supportsImg2Img: true,
    note: "已接入 · 参考图用于理解构图/风格并注入生成",
  },
  byte: { label: "字节", connected: false, supportsImg2Img: false, note: "未接入" },
  template: {
    label: "模板",
    connected: true,
    supportsImg2Img: false,
    note: "已接入 · 离线框架，该通道不支持图生图",
  },
};
const IMG_MODES = ["style_transfer", "consistent_subject", "edit"] as const;
const IMG_MODE_LABELS: Record<(typeof IMG_MODES)[number], string> = {
  style_transfer: "参考风格",
  consistent_subject: "参考构图/主体一致",
  edit: "局部重绘",
};

const platformEnum = z.enum(PLATFORMS);
const kindEnum = z.enum(KINDS);
const channelEnum = z.enum(CHANNELS);
const imgModeEnum = z.enum(IMG_MODES);

/* ---------- 语气：6 预设 + 自定义，真实提示词可查看/编辑/恢复默认 ---------- */

export const TONE_PRESETS = [
  {
    key: "干货",
    name: "干货",
    prompt:
      "你是一位干货型自媒体作者。信息密度高、条理清楚：先给结论，再分点展开，每点给可执行步骤和具体例子；不说废话、不堆形容词，结尾给一句可直接照做的行动建议。",
  },
  {
    key: "种草",
    name: "种草",
    prompt:
      "你是一位真实体验型种草作者。像朋友安利一样写：先说自己用下来的真实感受，突出亮点和适合谁、不适合谁，带具体场景细节，不夸大、不编造功效，结尾给购买/尝试建议。",
  },
  {
    key: "教程",
    name: "教程",
    prompt:
      "你是一位手把手教学的教程作者。面向新手分步骤讲解：每步说清做什么、为什么、注意什么，提前提醒常见坑；用词简单，步骤编号清楚，结尾给检查清单。",
  },
  {
    key: "吐槽",
    name: "吐槽",
    prompt:
      "你是一位犀利幽默的吐槽作者。点出槽点要具体、有画面感，节奏快、包袱自然；只吐槽事和产品，不人身攻击、不引战，结尾落回一句有用的结论。",
  },
  {
    key: "治愈",
    name: "治愈",
    prompt:
      "你是一位温柔治愈型作者。语速舒缓、画面感强，多写光线、声音、触感等细节；句子短而柔和，不说教，给人放松和被陪伴的感觉，结尾留一句温暖的话。",
  },
  {
    key: "搞笑",
    name: "搞笑",
    prompt:
      "你是一位搞笑型作者。包袱密集、节奏快、口语化玩梗但不低俗；开头三秒抛冲突或反差，中间不断有小转折，结尾用一句金句或反转收住，方便评论区接梗。",
  },
] as const;

const toneShape = z.object({
  id: z.number().nullable(),
  presetKey: z.string(),
  name: z.string(),
  prompt: z.string(),
  isPreset: z.boolean(),
  isOverridden: z.boolean(),
});

async function mergedTones(ctx: Ctx): Promise<z.infer<typeof toneShape>[]> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.tones).orderBy(asc(schema.tones.id));
  const overrides = new Map(rows.filter((r) => r.presetKey).map((r) => [r.presetKey, r]));
  const presets = TONE_PRESETS.map((p) => {
    const o = overrides.get(p.key);
    return {
      id: o ? o.id : null,
      presetKey: p.key,
      name: o ? o.name : p.name,
      prompt: o ? o.prompt : p.prompt,
      isPreset: true,
      isOverridden: Boolean(o),
    };
  });
  const custom = rows
    .filter((r) => !r.presetKey)
    .map((r) => ({
      id: r.id,
      presetKey: "",
      name: r.name,
      prompt: r.prompt,
      isPreset: false,
      isOverridden: false,
    }));
  return [...presets, ...custom];
}

/* ---------- 选题库 ---------- */

const topicShape = z.object({
  id: z.number(),
  title: z.string(),
  note: z.string(),
  createdAt: z.string(),
});

/* ---------- 草稿（含分镜/套图/音乐结构化产物） ---------- */

const shotShape = z.object({
  id: z.string(),
  visual: z.string(),
  voice: z.string(),
  duration: z.string(),
  prompt: z.string(),
  status: z.enum(["pending", "running", "done", "failed"]),
  retries: z.number().default(0),
});
const pageShape = z.object({
  id: z.string(),
  role: z.enum(["cover", "inner"]),
  title: z.string(),
  text: z.string(),
  prompt: z.string(),
  status: z.enum(["pending", "running", "done", "failed"]),
});
const extraShape = z.object({
  shots: z.array(shotShape).default([]),
  pages: z.array(pageShape).default([]),
  music: z
    .object({
      style: z.string().default(""),
      lyrics: z.string().default(""),
      prompt: z.string().default(""),
      note: z.string().default(""),
    })
    .nullable()
    .default(null),
});
type Extra = z.infer<typeof extraShape>;

function parseExtra(raw: string): Extra {
  try {
    const parsed = extraShape.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    /* ignore */
  }
  return { shots: [], pages: [], music: null };
}

const draftShape = z.object({
  id: z.number(),
  title: z.string(),
  kind: kindEnum,
  tone: z.string(),
  platforms: z.array(platformEnum),
  body: z.string(),
  tags: z.string(),
  source: z.enum(["ai", "template", "manual"]),
  requirement: z.string(),
  channel: z.string(),
  reviewStatus: z.enum(["pending", "approved"]),
  extra: extraShape,
  refUrls: z.array(z.string()),
  imgMode: z.string(),
  strength: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

function parsePlatforms(raw: string): Platform[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (p): p is Platform =>
          typeof p === "string" && (PLATFORMS as readonly string[]).includes(p),
      );
    }
  } catch {
    /* ignore */
  }
  return [];
}

async function toDraft(
  ctx: Ctx,
  row: typeof schema.drafts.$inferSelect,
): Promise<z.infer<typeof draftShape>> {
  let refKeys: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.refBlobKeys);
    if (Array.isArray(parsed)) refKeys = parsed.filter((k): k is string => typeof k === "string");
  } catch {
    /* ignore */
  }
  const refUrls = await Promise.all(refKeys.map((k) => ctx.blobs.getUrl(k)));
  return {
    id: row.id,
    title: row.title,
    kind: (KINDS as readonly string[]).includes(row.kind) ? row.kind : "graphic",
    tone: row.tone,
    platforms: parsePlatforms(row.platforms),
    body: row.body,
    tags: row.tags,
    source: row.source,
    requirement: row.requirement,
    channel: row.channel,
    reviewStatus: row.reviewStatus,
    extra: parseExtra(row.extra),
    refUrls,
    imgMode: row.imgMode,
    strength: row.strength,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function templateDraft(
  requirement: string,
  kind: Kind,
  toneName: string,
  pageCount: number,
): { title: string; body: string; tags: string; extra: Extra } {
  const topic = requirement.trim();
  const extra: Extra = { shots: [], pages: [], music: null };
  let body: string;
  if (kind === "video") {
    const beats: [string, string, string][] = [
      ["主体特写，字幕打出标题", `${topic}，先别急着动手，看完这条少走弯路。`, "0-3s"],
      ["背景画面 + 问题特写", "先说清背景和你要解决的问题，很多人第一步就错了。", "3-10s"],
      ["步骤演示，每步停一秒给画面", "按步骤演示关键动作，节奏别太快，让人跟得上。", "10-35s"],
      ["坑点对比镜头：错误 vs 正确", "最容易踩的坑单独拎出来讲，这一步决定成败。", "35-50s"],
      ["成果全景 + 结尾字幕", "最后总结一句结论，评论区告诉我你卡在哪一步。", "50-60s"],
    ];
    extra.shots = beats.map(([visual, voice, duration], i) => ({
      id: `shot-${i + 1}`,
      visual,
      voice,
      duration,
      prompt: `${topic}，${visual}，竖屏 9:16，真实感画面，字幕安全区留白`,
      status: "pending" as const,
      retries: 0,
    }));
    body = beats.map((b, i) => `【镜${i + 1} ${b[2]}】画面：${b[0]}\n口播：${b[1]}`).join("\n\n");
  } else if (kind === "set") {
    extra.pages = [
      {
        id: "page-0",
        role: "cover" as const,
        title: topic,
        text: "封面大字标题 + 一句钩子，画面主体居中、留白干净。",
        prompt: `${topic}，封面，竖版 3:4，大标题排版，风格统一，画面干净`,
        status: "pending" as const,
      },
      ...Array.from({ length: pageCount }, (_, i) => ({
        id: `page-${i + 1}`,
        role: "inner" as const,
        title: `第 ${i + 1} 页要点`,
        text: `围绕「${topic}」展开第 ${i + 1} 个要点：一句结论 + 一句解释 + 一个具体例子。`,
        prompt: `${topic}，内页 ${i + 1}，竖版 3:4，与封面同风格同配色，图文混排`,
        status: "pending" as const,
      })),
    ];
    body = extra.pages
      .map((p) => `${p.role === "cover" ? "【封面】" : "【内页】"}${p.title}\n${p.text}`)
      .join("\n\n");
  } else if (kind === "music") {
    extra.music = {
      style: `${toneName}风，流行编曲，副歌记忆点强`,
      lyrics: `【主歌】\n${topic}，把故事慢慢唱给你听\n【副歌】\n把这一刻留住，让旋律替我说完`,
      prompt: `${topic}，${toneName}风格中文流行歌，钢琴与弦乐铺底，副歌上扬，适合短视频 BGM`,
      note: "已生成歌词与音乐提示词；音频合成通道未接入，可复制提示词到音乐工具生成。",
    };
    body = `风格：${extra.music.style}\n\n${extra.music.lyrics}\n\n音乐提示词：${extra.music.prompt}`;
  } else if (kind === "article") {
    body = [
      `# ${topic}`,
      ``,
      `## 背景`,
      `${topic}。先交代为什么值得聊、适合谁看。`,
      ``,
      `> 金句位：把全文最想让人记住的一句话放这里。`,
      ``,
      `## 核心内容`,
      `按「是什么 → 怎么做 → 注意什么」的顺序展开，每节给一个具体例子，语气保持${toneName}。`,
      ``,
      `[插图位：核心步骤示意图]`,
      ``,
      `## 避坑清单`,
      `把常见误区逐条列出，并给出替代做法。`,
      ``,
      `## 结尾`,
      `用一句话收束观点，并抛出一个可讨论的问题。`,
    ].join("\n");
  } else {
    body = [
      `${topic} ✨`,
      ``,
      `先说结论：这件事值得做，但顺序别搞反。`,
      ``,
      `① 先把目标定清楚，别一上来就堆工具/材料；`,
      `② 按步骤推进，每一步都留个记录，方便复盘；`,
      `③ 最容易翻车的地方单独提醒，提前避开。`,
      ``,
      `语气走${toneName}风，结尾记得问一句：你们会怎么选？`,
    ].join("\n");
  }
  return { title: topic, body, tags: `${toneName}, ${KIND_LABELS[kind]}, 实测分享`, extra };
}

/* ---------- 发布包：一源多态差异化改写，严禁原样群发 ---------- */

const publishShape = z.object({
  id: z.number(),
  draftId: z.number(),
  platform: platformEnum,
  title: z.string(),
  body: z.string(),
  tags: z.string(),
  status: z.enum(["pending", "copied", "published"]),
  publishedUrl: z.string(),
  coverRatio: z.string(),
  variantNote: z.string(),
  createdAt: z.string(),
});

function toPublish(row: typeof schema.publishItems.$inferSelect): z.infer<typeof publishShape> {
  return {
    id: row.id,
    draftId: row.draftId,
    platform: (PLATFORMS as readonly string[]).includes(row.platform)
      ? (row.platform as Platform)
      : "local",
    title: row.title,
    body: row.body,
    tags: row.tags,
    status: row.status,
    publishedUrl: row.publishedUrl,
    coverRatio: row.coverRatio,
    variantNote: row.variantNote,
    createdAt: row.createdAt.toISOString(),
  };
}

const PLATFORM_ADAPT: Record<
  Exclude<Platform, "local">,
  { coverRatio: string; note: string; title: (t: string) => string; body: (b: string) => string; tagSuffix: string }
> = {
  douyin: {
    coverRatio: "9:16 竖屏",
    note: "抖音版：短钩子标题、竖屏封面、口播节奏正文",
    title: (t) => `${t}，别划走`,
    body: (b) => `先说结论，照着做就行。\n\n${b}\n\n评论区告诉我你卡在哪一步。`,
    tagSuffix: "抖音热门, 涨知识",
  },
  bilibili: {
    coverRatio: "16:9 横屏",
    note: "B站版：横屏封面、分区标签、信息密度更高的简介",
    title: (t) => `【实测】${t}`,
    body: (b) => `${b}\n\n— 分区建议：生活/知识；简介里放时间轴方便跳转。`,
    tagSuffix: "B站, 实测, 教程",
  },
  xiaohongshu: {
    coverRatio: "3:4 竖图",
    note: "小红书版：情绪标题、竖图封面、分段笔记体",
    title: (t) => `${t} ✨ 亲测整理`,
    body: (b) => `${b}\n\n姐妹们/朋友们按这个顺序来，真的少走弯路，收藏起来慢慢看～`,
    tagSuffix: "小红书, 笔记灵感, 收藏",
  },
  kuaishou: {
    coverRatio: "9:16 竖屏",
    note: "快手版：接地气标题、竖屏、直白口播",
    title: (t) => `${t}，老铁看过来`,
    body: (b) => `${b}\n\n觉得有用点个关注，下期接着讲。`,
    tagSuffix: "快手, 生活妙招",
  },
  weibo: {
    coverRatio: "1:1 方图",
    note: "微博版：话题式短文案、方图",
    title: (t) => `#${t.replace(/\s+/g, "")}#`,
    body: (b) => `${b.split("\n").slice(0, 6).join("\n")}\n\n转发给需要的朋友。`,
    tagSuffix: "微博, 热议",
  },
  shipinhao: {
    coverRatio: "9:16 竖屏",
    note: "视频号版：稳重标题、竖屏、适合转发到群",
    title: (t) => t,
    body: (b) => `${b}\n\n欢迎转发给家人朋友一起看。`,
    tagSuffix: "视频号, 生活",
  },
  x: {
    coverRatio: "16:9 横图",
    note: "X 版：短钩子 + 长串结构",
    title: (t) => t.slice(0, 60),
    body: (b) => `${b.split("\n").filter(Boolean).slice(0, 4).join("\n")}\n\n🧵 完整版见下串。`,
    tagSuffix: "thread",
  },
  youtube: {
    coverRatio: "16:9 横屏",
    note: "YouTube 版：横屏封面、描述区放章节与链接位",
    title: (t) => `${t} | Full Guide`,
    body: (b) => `${b}\n\nChapters:\n00:00 Intro\n00:30 Main\n\nSubscribe for more.`,
    tagSuffix: "youtube, guide",
  },
  tiktok: {
    coverRatio: "9:16 竖屏",
    note: "TikTok 版：英文钩子标题位、竖屏、快节奏",
    title: (t) => `${t} 👀 watch till the end`,
    body: (b) => `${b}\n\nFollow for part 2.`,
    tagSuffix: "tiktok, fyp",
  },
};

/* ---------- 生成任务队列：Fallback / 断点重试 ---------- */

const genTaskShape = z.object({
  id: z.number(),
  prompt: z.string(),
  channel: z.enum(["text", "image", "music"]),
  status: z.enum(["pending", "running", "done", "failed"]),
  resultText: z.string(),
  resultUrl: z.string(),
  error: z.string(),
  provider: z.string(),
  attempt: z.number(),
  fallbackNote: z.string(),
  checkpoint: z.string(),
  createdAt: z.string(),
});

async function toGenTask(
  ctx: Ctx,
  row: typeof schema.genTasks.$inferSelect,
  knownUrl = "",
): Promise<z.infer<typeof genTaskShape>> {
  return {
    id: row.id,
    prompt: row.prompt,
    channel: row.channel,
    status: row.status,
    resultText: row.resultText,
    resultUrl: knownUrl || (row.resultBlobKey ? await ctx.blobs.getUrl(row.resultBlobKey) : ""),
    error: row.error,
    provider: row.provider,
    attempt: row.attempt,
    fallbackNote: row.fallbackNote,
    checkpoint: row.checkpoint,
    createdAt: row.createdAt.toISOString(),
  };
}

/* ---------- 日抛趣玩数据表保留（界面无入口） ---------- */

const toolShape = z.object({
  id: z.number(),
  name: z.string(),
  quota: z.string(),
  billing: z.string(),
  verdict: z.string(),
  url: z.string(),
  usedCount: z.number(),
  usedDate: z.string(),
});
const toolFields = {
  name: z.string().trim().min(1, "工具名不能为空").max(100),
  quota: z.string().max(100),
  billing: z.string().max(100),
  verdict: z.string().max(500),
  url: z.string().max(500),
};
function toTool(row: typeof schema.dailyTools.$inferSelect): z.infer<typeof toolShape> {
  return {
    id: row.id,
    name: row.name,
    quota: row.quota,
    billing: row.billing,
    verdict: row.verdict,
    url: row.url,
    usedCount: row.usedCount,
    usedDate: row.usedDate,
  };
}

export const Actions = {
  /* 通道清单（诚实标注接入状态与 supportsImg2Img） */
  listChannels: defineAction({
    description: "列出可选生成通道及接入状态：Flow/Gemini/GPT/Muse/字节/模板，未接入如实标注。",
    request: z.object({}),
    response: z.object({
      channels: z.array(
        z.object({
          key: channelEnum,
          label: z.string(),
          connected: z.boolean(),
          supportsImg2Img: z.boolean(),
          note: z.string(),
        }),
      ),
    }),
    async handler() {
      return {
        channels: CHANNELS.map((key) => ({ key, ...CHANNEL_META[key] })),
      };
    },
  }),

  /* 选题库 */
  listTopics: defineAction({
    description: "列出选题库里的全部选题，最新加入的在前。",
    request: z.object({}),
    response: z.object({ topics: z.array(topicShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.topics).orderBy(desc(schema.topics.id));
      return {
        topics: rows.map((r) => ({
          id: r.id,
          title: r.title,
          note: r.note,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  createTopic: defineAction({
    description: "往选题库加入一条选题。",
    request: z.object({
      title: z.string().trim().min(1, "选题不能为空").max(200),
      note: z.string().max(500).default(""),
    }),
    response: z.object({ topic: topicShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.topics)
        .values({ title: args.title, note: args.note })
        .returning();
      if (!row) throw new Error("加入失败，请重试");
      ctx.invalidateQueries();
      return {
        topic: {
          id: row.id,
          title: row.title,
          note: row.note,
          createdAt: row.createdAt.toISOString(),
        },
      };
    },
  }),

  deleteTopic: defineAction({
    description: "从选题库删除一条选题。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.topics).where(eq(schema.topics.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /* 语气 */
  listTones: defineAction({
    description: "列出 6 个语气预设（干货/种草/教程/吐槽/治愈/搞笑，含真实提示词与用户覆盖）与自定义语气。",
    request: z.object({}),
    response: z.object({ tones: z.array(toneShape) }),
    async handler(ctx) {
      return { tones: await mergedTones(ctx) };
    },
  }),

  createTone: defineAction({
    description: "新增一种自定义语气（名称 + 真实提示词）。",
    request: z.object({
      name: z.string().trim().min(1, "语气名不能为空").max(30),
      prompt: z.string().trim().min(1, "写下这种语气的提示词").max(1000),
    }),
    response: z.object({ tones: z.array(toneShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.insert(schema.tones).values({ presetKey: "", name: args.name, prompt: args.prompt });
      ctx.invalidateQueries();
      return { tones: await mergedTones(ctx) };
    },
  }),

  updateTone: defineAction({
    description: "修改一种语气的名称与真实提示词：预设语气传 presetKey 写入覆盖，自定义语气传 id。",
    request: z.object({
      id: z.number().int().positive().nullable().default(null),
      presetKey: z.string().max(30).default(""),
      name: z.string().trim().min(1, "语气名不能为空").max(30),
      prompt: z.string().trim().min(1, "写下这种语气的提示词").max(1000),
    }),
    response: z.object({ tones: z.array(toneShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.presetKey) {
        const [existing] = await db
          .select()
          .from(schema.tones)
          .where(eq(schema.tones.presetKey, args.presetKey));
        if (existing) {
          await db
            .update(schema.tones)
            .set({ name: args.name, prompt: args.prompt, updatedAt: new Date() })
            .where(eq(schema.tones.id, existing.id));
        } else {
          await db.insert(schema.tones).values({
            presetKey: args.presetKey,
            name: args.name,
            prompt: args.prompt,
          });
        }
      } else if (args.id != null) {
        await db
          .update(schema.tones)
          .set({ name: args.name, prompt: args.prompt, updatedAt: new Date() })
          .where(eq(schema.tones.id, args.id));
      } else {
        throw new Error("没指定要改哪种语气");
      }
      ctx.invalidateQueries();
      return { tones: await mergedTones(ctx) };
    },
  }),

  resetTone: defineAction({
    description: "把一种预设语气恢复为默认提示词（清除用户覆盖）。",
    request: z.object({ presetKey: z.string().trim().min(1).max(30) }),
    response: z.object({ tones: z.array(toneShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.tones).where(eq(schema.tones.presetKey, args.presetKey));
      ctx.invalidateQueries();
      return { tones: await mergedTones(ctx) };
    },
  }),

  deleteTone: defineAction({
    description: "删除一种自定义语气（预设语气请用 resetTone 恢复默认）。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ tones: z.array(toneShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.tones).where(eq(schema.tones.id, args.id));
      if (row?.presetKey) throw new Error("预设语气不能删，可以恢复默认");
      await db.delete(schema.tones).where(eq(schema.tones.id, args.id));
      ctx.invalidateQueries();
      return { tones: await mergedTones(ctx) };
    },
  }),

  /* 一句话生成草稿：五种模式、通道、参考图图生图参数、平台可零选=本地 */
  generateDraft: defineAction({
    description:
      "一句话生成草稿并存入草稿箱（Draft-First 待审核）：模式含图文/视频分镜/套图/长文/音乐，通道未接入会明确报错不假装成功，AI 失败降级模板并标注，平台可零选或只选本地。",
    request: z.object({
      requirement: z.string().trim().min(1, "先写一句话要求，再点生成").max(500),
      kind: kindEnum,
      toneName: z.string().max(30).default("干货"),
      tonePrompt: z.string().max(1000).default(""),
      platforms: z.array(platformEnum).max(10).default([]),
      channel: channelEnum.default("muse"),
      // 兼容旧调用：method=template 等价 channel=template
      method: z.enum(["ai", "template"]).optional(),
      pageCount: z.number().int().min(3).max(8).default(5),
      refImages: z
        .array(
          z.object({
            dataBase64: z.string().max(8_000_000),
            mimeType: z.string().max(50),
            name: z.string().max(200).default(""),
          }),
        )
        .max(3, "参考图最多 3 张")
        .default([]),
      imgMode: imgModeEnum.default("style_transfer"),
      strength: z.number().int().min(0).max(100).default(60),
    }),
    response: z.object({
      draft: draftShape,
      note: z.string(),
    }),
    async handler(ctx, args) {
      const channel: Channel = args.method === "template" ? "template" : args.channel;
      const meta = CHANNEL_META[channel];
      if (!meta.connected) {
        throw new Error(
          `「${meta.label}」通道未接入，不能生成。请改选 Muse 或模板通道（不会用假结果冒充）。`,
        );
      }
      if (args.refImages.length > 0 && !meta.supportsImg2Img) {
        throw new Error(`「${meta.label}」通道不支持图生图：参考图不会被使用。请改选 Muse 通道，或移除参考图。`);
      }
      for (const img of args.refImages) {
        if (img.mimeType !== "image/jpeg" && img.mimeType !== "image/png") {
          throw new Error("参考图只支持 JPG / PNG，请换一张再传。");
        }
      }
      // 语气真实提示词：以服务端存的（可编辑/恢复默认）为准，生成时实际注入
      const tones = await mergedTones(ctx);
      const tone = tones.find((t) => t.name === args.toneName);
      const tonePrompt = tone?.prompt || args.tonePrompt;
      const toneName = tone?.name ?? args.toneName;

      // 参考图落 blob，随草稿保存
      const refKeys: string[] = [];
      for (const [i, img] of args.refImages.entries()) {
        const key = `ref/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`;
        const bytes = Uint8Array.from(atob(img.dataBase64), (c) => c.charCodeAt(0));
        await ctx.blobs.put(key, bytes, { contentType: img.mimeType });
        refKeys.push(key);
      }

      let title = "";
      let body = "";
      let tags = "";
      let extra: Extra = { shots: [], pages: [], music: null };
      let source: "ai" | "template" = "template";
      let note = "模板生成";
      if (channel === "muse") {
        try {
          const targetPlatforms = args.platforms.filter((p) => p !== "local");
          const platformNote =
            targetPlatforms.length > 0
              ? `目标平台：${targetPlatforms.map((p) => PLATFORM_LABELS[p]).join("、")}，按这些平台的习惯写母稿。`
              : "本地草稿，不针对任何平台，写通用母稿。";
          const kindGuide: Record<Kind, string> = {
            graphic: "图文/笔记：分段文案，有钩子、可直接发布，shots 与 pages 留空数组，music 为 null。",
            video:
              "视频口播脚本+分镜：body 给完整口播脚本；shots 给 4-6 个分镜，每镜含画面描述 visual、口播 voice、时长 duration（如 0-3s）、生图/生视频提示词 prompt，status 一律 pending，retries 0。pages 留空，music 为 null。",
            set: `套图：1 张封面 + ${args.pageCount} 张内页，风格统一。pages 第一项 role=cover，其余 role=inner，每页含 title、text、prompt（竖版 3:4、同风格同配色），status 一律 pending。body 汇总每页文案。shots 留空，music 为 null。`,
            article:
              "文章长文：body 用 Markdown，自动拆章节小标题（##）、金句用引用块 > 高亮、标注 [插图位：说明]。shots 与 pages 留空，music 为 null。",
            music:
              "音乐：music 给 style（曲风/编曲）、lyrics（主歌/副歌歌词）、prompt（可复制到音乐生成工具的提示词）、note 说明音频合成通道未接入。body 汇总风格+歌词+提示词。shots 与 pages 留空。",
          };
          const refNote =
            args.refImages.length > 0
              ? `用户上传了 ${args.refImages.length} 张参考图，图生图模式：${IMG_MODE_LABELS[args.imgMode]}，重绘强度 strength=${args.strength}/100。请先理解参考图的构图/风格/主体，再按该模式与强度把参考要素写进文案与每镜/每页 prompt。`
              : "";
          const result = await ctx.inference.complete(
            [
              `为自媒体创作者写一条${KIND_LABELS[args.kind]}草稿。`,
              `一句话要求：${args.requirement}`,
              platformNote,
              refNote,
              kindGuide[args.kind],
              `给出标题、正文和 5 个以内的标签（不带 # 号）。不要编造具体数据、价格或出处。`,
            ]
              .filter(Boolean)
              .join("\n"),
            {
              schema: z.object({
                title: z.string().min(1),
                body: z.string().min(1),
                tags: z.array(z.string()).max(8),
                shots: z
                  .array(
                    z.object({
                      visual: z.string(),
                      voice: z.string(),
                      duration: z.string(),
                      prompt: z.string(),
                    }),
                  )
                  .max(10)
                  .default([]),
                pages: z
                  .array(
                    z.object({
                      role: z.enum(["cover", "inner"]),
                      title: z.string(),
                      text: z.string(),
                      prompt: z.string(),
                    }),
                  )
                  .max(9)
                  .default([]),
                music: z
                  .object({
                    style: z.string(),
                    lyrics: z.string(),
                    prompt: z.string(),
                    note: z.string(),
                  })
                  .nullable()
                  .default(null),
              }),
              system: `你是一位经验丰富的中文自媒体编辑，熟悉各平台的内容风格与审核边界。\n语气要求（${toneName}）：${tonePrompt}`,
              timeout_secs: 120,
              ...(args.refImages.length > 0
                ? {
                    images: args.refImages.map((img) => ({
                      dataBase64: img.dataBase64,
                      mimeType: img.mimeType as "image/jpeg" | "image/png",
                      filename: img.name || undefined,
                    })),
                  }
                : {}),
            },
          );
          title = result.title;
          body = result.body;
          tags = result.tags.join(", ");
          extra = {
            shots: result.shots.map((s, i) => ({
              id: `shot-${i + 1}`,
              ...s,
              status: "pending" as const,
              retries: 0,
            })),
            pages: result.pages.map((p, i) => ({
              id: `page-${i}`,
              ...p,
              status: "pending" as const,
            })),
            music: result.music,
          };
          // 结构化产物缺失时用模板骨架补齐分镜/套图/音乐，不让界面空转
          if (
            (args.kind === "video" && extra.shots.length === 0) ||
            (args.kind === "set" && extra.pages.length === 0) ||
            (args.kind === "music" && !extra.music)
          ) {
            extra = templateDraft(args.requirement, args.kind, toneName, args.pageCount).extra;
          }
          source = "ai";
          note = `Muse 通道生成 · 语气「${toneName}」提示词已注入${args.refImages.length ? ` · 参考图 ${args.refImages.length} 张（${IMG_MODE_LABELS[args.imgMode]}，强度 ${args.strength}）` : ""}`;
        } catch {
          const fallback = templateDraft(args.requirement, args.kind, toneName, args.pageCount);
          title = fallback.title;
          body = fallback.body;
          tags = fallback.tags;
          extra = fallback.extra;
          source = "template";
          note = "Muse 通道生成失败，已自动降级为模板生成（Fallback）";
        }
      } else {
        const fallback = templateDraft(args.requirement, args.kind, toneName, args.pageCount);
        title = fallback.title;
        body = fallback.body;
        tags = fallback.tags;
        extra = fallback.extra;
        note = "模板生成";
      }
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.drafts)
        .values({
          title,
          kind: args.kind,
          tone: toneName,
          platforms: JSON.stringify(args.platforms),
          body,
          tags,
          source,
          requirement: args.requirement,
          channel,
          reviewStatus: "pending",
          extra: JSON.stringify(extra),
          refBlobKeys: JSON.stringify(refKeys),
          imgMode: args.imgMode,
          strength: args.strength,
        })
        .returning();
      if (!row) throw new Error("草稿保存失败，请重试");
      ctx.invalidateQueries();
      return { draft: await toDraft(ctx, row), note };
    },
  }),

  listDrafts: defineAction({
    description: "列出草稿箱里的全部草稿（含审核状态、通道、分镜/套图/音乐产物），最近更新的在前。",
    request: z.object({}),
    response: z.object({ drafts: z.array(draftShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.drafts).orderBy(desc(schema.drafts.updatedAt));
      return { drafts: await Promise.all(rows.map((r) => toDraft(ctx, r))) };
    },
  }),

  createDraft: defineAction({
    description: "手动新建一条草稿（待审核，平台可零选/只选本地）。",
    request: z.object({
      title: z.string().trim().min(1, "标题不能为空").max(200),
      kind: kindEnum.default("graphic"),
      tone: z.string().max(30).default(""),
      platforms: z.array(platformEnum).max(10).default([]),
      body: z.string().max(20000).default(""),
      tags: z.string().max(300).default(""),
    }),
    response: z.object({ draft: draftShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .insert(schema.drafts)
        .values({
          title: args.title,
          kind: args.kind,
          tone: args.tone,
          platforms: JSON.stringify(args.platforms),
          body: args.body,
          tags: args.tags,
          source: "manual",
          channel: "manual",
          reviewStatus: "pending",
        })
        .returning();
      if (!row) throw new Error("新建失败，请重试");
      ctx.invalidateQueries();
      return { draft: await toDraft(ctx, row) };
    },
  }),

  updateDraft: defineAction({
    description: "更新一条草稿的标题、正文、标签、类型、语气或目标平台；编辑后回到待审核。",
    request: z.object({
      id: z.number().int().positive(),
      title: z.string().trim().min(1, "标题不能为空").max(200),
      kind: kindEnum,
      tone: z.string().max(30).default(""),
      platforms: z.array(platformEnum).max(10).default([]),
      body: z.string().max(20000).default(""),
      tags: z.string().max(300).default(""),
    }),
    response: z.object({ draft: draftShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.drafts)
        .set({
          title: args.title,
          kind: args.kind,
          tone: args.tone,
          platforms: JSON.stringify(args.platforms),
          body: args.body,
          tags: args.tags,
          reviewStatus: "pending",
          updatedAt: new Date(),
        })
        .where(eq(schema.drafts.id, args.id))
        .returning();
      if (!row) throw new Error("这条草稿不存在，可能已被删除");
      ctx.invalidateQueries();
      return { draft: await toDraft(ctx, row) };
    },
  }),

  updateDraftExtra: defineAction({
    description: "保存草稿的分镜/套图/音乐结构化产物（单镜/单页微调后调用）；保存后回到待审核。",
    request: z.object({
      id: z.number().int().positive(),
      extra: extraShape,
    }),
    response: z.object({ draft: draftShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.drafts)
        .set({
          extra: JSON.stringify(args.extra),
          reviewStatus: "pending",
          updatedAt: new Date(),
        })
        .where(eq(schema.drafts.id, args.id))
        .returning();
      if (!row) throw new Error("这条草稿不存在，可能已被删除");
      ctx.invalidateQueries();
      return { draft: await toDraft(ctx, row) };
    },
  }),

  approveDraft: defineAction({
    description: "预览审核放行/撤回：未审核（pending）的草稿不得入发布队列，审核确认后才放行。",
    request: z.object({
      id: z.number().int().positive(),
      approved: z.boolean(),
    }),
    response: z.object({ draft: draftShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.drafts)
        .set({
          reviewStatus: args.approved ? "approved" : "pending",
          updatedAt: new Date(),
        })
        .where(eq(schema.drafts.id, args.id))
        .returning();
      if (!row) throw new Error("这条草稿不存在，可能已被删除");
      ctx.invalidateQueries();
      return { draft: await toDraft(ctx, row) };
    },
  }),

  retryShot: defineAction({
    description: "单镜重试：只重跑指定分镜的画面/口播/提示词，其余分镜不动，状态与重试次数落库。",
    request: z.object({
      draftId: z.number().int().positive(),
      shotId: z.string().min(1).max(50),
      channel: channelEnum.default("muse"),
    }),
    response: z.object({ draft: draftShape, note: z.string() }),
    async handler(ctx, args) {
      const meta = CHANNEL_META[args.channel];
      if (!meta.connected) {
        throw new Error(`「${meta.label}」通道未接入，单镜重试请改选 Muse 或模板。`);
      }
      const db = ctx.db<typeof schema>();
      const [draft] = await db
        .select()
        .from(schema.drafts)
        .where(eq(schema.drafts.id, args.draftId));
      if (!draft) throw new Error("这条草稿不存在");
      const extra = parseExtra(draft.extra);
      const idx = extra.shots.findIndex((s) => s.id === args.shotId);
      const shot = extra.shots[idx];
      if (!shot) throw new Error("这一镜不存在");
      let note = "单镜已重试（模板变体）";
      let next = {
        ...shot,
        visual: `${shot.visual}（换角度重拍）`,
        retries: shot.retries + 1,
        status: "done" as const,
      };
      if (args.channel === "muse") {
        try {
          const r = await ctx.inference.complete(
            `重写一条短视频的第 ${idx + 1} 个分镜。主题要求：${draft.requirement || draft.title}\n原画面：${shot.visual}\n原口播：${shot.voice}\n时长保持 ${shot.duration}。给出新的画面描述、口播和生图/生视频提示词，和原版明显不同但衔接上下文。`,
            {
              schema: z.object({
                visual: z.string().min(1),
                voice: z.string().min(1),
                prompt: z.string().min(1),
              }),
              timeout_secs: 90,
            },
          );
          next = { ...shot, ...r, retries: shot.retries + 1, status: "done" as const };
          note = "单镜已用 Muse 通道重试成功，其余分镜未动";
        } catch {
          note = "Muse 通道重试失败，已 Fallback 模板变体并标注";
        }
      }
      extra.shots[idx] = next;
      const [row] = await db
        .update(schema.drafts)
        .set({ extra: JSON.stringify(extra), reviewStatus: "pending", updatedAt: new Date() })
        .where(eq(schema.drafts.id, args.draftId))
        .returning();
      if (!row) throw new Error("保存失败，请重试");
      ctx.invalidateQueries();
      return { draft: await toDraft(ctx, row), note };
    },
  }),

  deleteDraft: defineAction({
    description: "删除一条草稿。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.drafts).where(eq(schema.drafts.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /* 辅助发布包队列：审核硬卡点 + 本地不入队 + 逐平台差异化 */
  enqueuePublish: defineAction({
    description:
      "把已审核放行的草稿按所选平台加入辅助发布包队列，逐平台差异化改写标题/正文/标签/封面比例；零选或只选本地不入队，未审核会被拒绝。",
    request: z.object({
      draftId: z.number().int().positive(),
      platforms: z.array(platformEnum).max(10).default([]),
    }),
    response: z.object({ added: z.number(), note: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [draft] = await db
        .select()
        .from(schema.drafts)
        .where(eq(schema.drafts.id, args.draftId));
      if (!draft) throw new Error("这条草稿不存在");
      const targets = args.platforms.filter(
        (p): p is Exclude<Platform, "local"> => p !== "local",
      );
      if (targets.length === 0) {
        return { added: 0, note: "本地草稿不入发布队列，已保存在草稿箱。" };
      }
      if (draft.reviewStatus !== "approved") {
        throw new Error("未审核不得入发布队列：请先在预览里逐项检查并点「审核确认，放行入队」。");
      }
      await db.insert(schema.publishItems).values(
        targets.map((p) => {
          const adapt = PLATFORM_ADAPT[p];
          return {
            draftId: draft.id,
            platform: p,
            title: adapt.title(draft.title),
            body: adapt.body(draft.body),
            tags: [draft.tags, adapt.tagSuffix].filter(Boolean).join(", "),
            status: "pending" as const,
            coverRatio: adapt.coverRatio,
            variantNote: adapt.note,
          };
        }),
      );
      ctx.invalidateQueries();
      return {
        added: targets.length,
        note: `已按 ${targets.length} 个平台差异化生成发布包（非原样群发），去「发布」逐个复制到创作者后台手动发。`,
      };
    },
  }),

  listPublishItems: defineAction({
    description: "列出辅助发布包队列（待复制、已复制、已发布），最新在前。",
    request: z.object({}),
    response: z.object({ items: z.array(publishShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.publishItems)
        .orderBy(desc(schema.publishItems.id))
        .limit(100);
      return { items: rows.map(toPublish) };
    },
  }),

  editPublishItem: defineAction({
    description: "逐平台微调一条发布包的标题、正文或标签（发布前人工调整）。",
    request: z.object({
      id: z.number().int().positive(),
      title: z.string().trim().min(1, "标题不能为空").max(300),
      body: z.string().max(20000).default(""),
      tags: z.string().max(500).default(""),
    }),
    response: z.object({ item: publishShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.publishItems)
        .set({ title: args.title, body: args.body, tags: args.tags, updatedAt: new Date() })
        .where(eq(schema.publishItems.id, args.id))
        .returning();
      if (!row) throw new Error("这条发布包不存在");
      ctx.invalidateQueries();
      return { item: toPublish(row) };
    },
  }),

  updatePublishItem: defineAction({
    description:
      "更新一条发布包的状态或发布链接；标「已发布」必须传 confirmed=true 表示已在创作者后台真发，没真发不得标已发布。",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(["pending", "copied", "published"]),
      publishedUrl: z.string().max(500).default(""),
      confirmed: z.boolean().default(false),
    }),
    response: z.object({ item: publishShape }),
    async handler(ctx, args) {
      if (args.status === "published" && !args.confirmed) {
        throw new Error("没真发不得标已发布：请先复制发布包到创作者后台手动发布，再回来确认。");
      }
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.publishItems)
        .set({ status: args.status, publishedUrl: args.publishedUrl, updatedAt: new Date() })
        .where(eq(schema.publishItems.id, args.id))
        .returning();
      if (!row) throw new Error("这条发布包不存在");
      ctx.invalidateQueries();
      return { item: toPublish(row) };
    },
  }),

  deletePublishItem: defineAction({
    description: "从发布包队列删除一条。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.publishItems).where(eq(schema.publishItems.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /* 生成任务队列 */
  listGenTasks: defineAction({
    description: "列出生成任务队列及每个任务的状态、通道、Fallback 与断点信息，最新在前。",
    request: z.object({}),
    response: z.object({ tasks: z.array(genTaskShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.genTasks)
        .orderBy(desc(schema.genTasks.id))
        .limit(50);
      return { tasks: await Promise.all(rows.map((r) => toGenTask(ctx, r))) };
    },
  }),

  createGenTask: defineAction({
    description: "新建一个生成任务加入队列（文案/配图/音乐通道），状态为待处理，等待执行回填。",
    request: z.object({
      prompt: z.string().trim().min(1, "先写生成要求").max(1000),
      channel: z.enum(["text", "image", "music"]).default("text"),
      provider: channelEnum.default("muse"),
    }),
    response: z.object({ task: genTaskShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const meta = CHANNEL_META[args.provider];
      const [row] = await db
        .insert(schema.genTasks)
        .values({
          prompt: args.prompt,
          channel: args.channel,
          status: "pending",
          provider: args.provider,
          checkpoint: meta.connected
            ? "已入队，等待执行"
            : `「${meta.label}」通道未接入，等待接入或 agent 回填；立即执行将 Fallback 到 Muse 并标注`,
        })
        .returning();
      if (!row) throw new Error("任务创建失败，请重试");
      ctx.invalidateQueries();
      return { task: await toGenTask(ctx, row) };
    },
  }),

  listPendingGenTasks: defineAction({
    description: "列出待处理（pending）的生成任务，供 agent 拉取执行后用 updateGenTask 回填。",
    request: z.object({}),
    response: z.object({
      tasks: z.array(
        z.object({
          id: z.number(),
          prompt: z.string(),
          channel: z.enum(["text", "image", "music"]),
          provider: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.genTasks)
        .where(eq(schema.genTasks.status, "pending"))
        .orderBy(asc(schema.genTasks.id))
        .limit(50);
      return {
        tasks: rows.map((r) => ({
          id: r.id,
          prompt: r.prompt,
          channel: r.channel,
          provider: r.provider,
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  updateGenTask: defineAction({
    description: "回填一个生成任务的执行结果：状态、结果文本、失败原因、Fallback 与断点说明。",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(["pending", "running", "done", "failed"]),
      resultText: z.string().max(20000).default(""),
      error: z.string().max(1000).default(""),
      fallbackNote: z.string().max(500).default(""),
      checkpoint: z.string().max(500).default(""),
    }),
    response: z.object({ task: genTaskShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.genTasks)
        .set({
          status: args.status,
          resultText: args.resultText,
          error: args.error,
          fallbackNote: args.fallbackNote,
          checkpoint: args.checkpoint,
          updatedAt: new Date(),
        })
        .where(eq(schema.genTasks.id, args.id))
        .returning();
      if (!row) throw new Error("这个任务不存在");
      ctx.invalidateQueries();
      return { task: await toGenTask(ctx, row) };
    },
  }),

  runGenTask: defineAction({
    description:
      "立即执行/断点重试一个生成任务：文案生成文本、配图生成图片、音乐生成歌词与提示词；主通道未接入或失败时 Fallback 并如实标注，不重头生成已有结果。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ task: genTaskShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [task] = await db.select().from(schema.genTasks).where(eq(schema.genTasks.id, args.id));
      if (!task) throw new Error("这个任务不存在");
      const attempt = task.attempt + 1;
      await db
        .update(schema.genTasks)
        .set({
          status: "running",
          error: "",
          attempt,
          checkpoint: `第 ${attempt} 次执行中${task.resultText || task.resultBlobKey ? "（断点重试，保留已有结果）" : ""}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.genTasks.id, args.id));
      ctx.invalidateQueries();

      const provider = (CHANNELS as readonly string[]).includes(task.provider)
        ? (task.provider as Channel)
        : "muse";
      const meta = CHANNEL_META[provider];
      let fallbackNote = "";
      if (!meta.connected) {
        fallbackNote = `主通道「${meta.label}」未接入，已 Fallback 到 Muse 通道执行`;
      }
      let resultText = task.resultText;
      let resultBlobKey = task.resultBlobKey;
      let resultUrl = "";
      let error = "";
      try {
        if (task.channel === "image") {
          const media = await ctx.tool.generate_media(task.prompt, { orientation: "portrait" });
          resultBlobKey = media.blobKey;
          resultUrl = media.url;
        } else if (task.channel === "music") {
          resultText = await ctx.inference.complete(
            `按下面的要求创作音乐方案：曲风/编曲、主歌+副歌歌词、可复制到音乐生成工具的提示词。明确说明音频合成通道未接入、这是歌词与提示词成品。\n要求：${task.prompt}`,
            { schema: z.string(), timeout_secs: 120 },
          );
        } else if (provider === "template") {
          resultText = `【模板生成】\n${task.prompt}\n\n先说结论，再分点展开，每点给具体例子，结尾抛一个可讨论的问题。`;
        } else {
          resultText = await ctx.inference.complete(
            `按下面的要求生成自媒体内容，直接输出成品，不要解释过程：\n${task.prompt}`,
            { schema: z.string(), timeout_secs: 120 },
          );
        }
      } catch (e) {
        // Fallback：文案/音乐降级模板框架，配图无备用则如实失败可断点重试
        if (task.channel === "image") {
          error = e instanceof Error ? e.message : "配图生成失败";
        } else {
          fallbackNote = `${fallbackNote ? `${fallbackNote}；` : ""}Muse 通道失败，已 Fallback 模板框架`;
          resultText = `【模板 Fallback】\n${task.prompt}\n\n先说结论，再分点展开，每点给具体例子，结尾抛一个可讨论的问题。`;
        }
      }
      const [done] = await db
        .update(schema.genTasks)
        .set({
          status: error ? "failed" : "done",
          resultText,
          resultBlobKey,
          error,
          fallbackNote,
          checkpoint: error
            ? `第 ${attempt} 次失败，可断点重试（不重头生成）`
            : `第 ${attempt} 次完成${fallbackNote ? "（含 Fallback）" : ""}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.genTasks.id, args.id))
        .returning();
      ctx.invalidateQueries();
      return { task: await toGenTask(ctx, done ?? task, resultUrl) };
    },
  }),

  deleteGenTask: defineAction({
    description: "从生成任务队列删除一个任务。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.genTasks).where(eq(schema.genTasks.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  /* 日抛趣玩数据保留（界面无入口，仅供数据不丢失） */
  listTools: defineAction({
    description: "列出历史每日额度工具卡数据（界面已无日抛趣玩入口，仅保留数据）。",
    request: z.object({}),
    response: z.object({ tools: z.array(toolShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.dailyTools).orderBy(asc(schema.dailyTools.id));
      return { tools: rows.map(toTool) };
    },
  }),

  createTool: defineAction({
    description: "新增一张每日额度工具卡（历史数据接口）。",
    request: z.object(toolFields),
    response: z.object({ tool: toolShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.dailyTools).values(args).returning();
      if (!row) throw new Error("新增失败，请重试");
      ctx.invalidateQueries();
      return { tool: toTool(row) };
    },
  }),

  updateTool: defineAction({
    description: "编辑一张每日额度工具卡（历史数据接口）。",
    request: z.object({ id: z.number().int().positive(), ...toolFields }),
    response: z.object({ tool: toolShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const { id, ...fields } = args;
      const [row] = await db
        .update(schema.dailyTools)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(schema.dailyTools.id, id))
        .returning();
      if (!row) throw new Error("这张卡不存在，可能已被删除");
      ctx.invalidateQueries();
      return { tool: toTool(row) };
    },
  }),

  markToolUsed: defineAction({
    description: "标记某张工具卡今日用量（历史数据接口）。",
    request: z.object({
      id: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      usedCount: z.number().int().min(0).max(100000),
    }),
    response: z.object({ tool: toolShape }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.dailyTools)
        .set({ usedCount: args.usedCount, usedDate: args.date, updatedAt: new Date() })
        .where(eq(schema.dailyTools.id, args.id))
        .returning();
      if (!row) throw new Error("这张卡不存在，可能已被删除");
      ctx.invalidateQueries();
      return { tool: toTool(row) };
    },
  }),

  deleteTool: defineAction({
    description: "删除一张每日额度工具卡（历史数据接口）。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.dailyTools).where(eq(schema.dailyTools.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
