import { useCallback, useEffect, useRef, useState, type ReactNode, type TouchEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, fileToBase64 } from "@hatch/space-sdk/client";
import {
  PenLine,
  Plus,
  Play,
  Radar,
  ExternalLink,
  Trash2,
  Copy,
  Download,
  X,
  Sparkles,
  Check,
  ChevronRight,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Article = State["articles"][number];
type Topic = State["topics"][number];
type PlatformKey = Article["slots"][number]["platform"];
type PublishStatus = Article["slots"][number]["status"];
type AccountStatus = State["platformAccounts"][number]["status"];
type Tab = "topics" | "writing" | "publish" | "platform" | "tasks";

const TABS: { key: Tab; label: string }[] = [
  { key: "topics", label: "选题" },
  { key: "writing", label: "写作" },
  { key: "publish", label: "发布" },
  { key: "platform", label: "平台" },
  { key: "tasks", label: "任务" },
];

const PLATFORM_LABEL: Record<PlatformKey, string> = {
  wechat: "公众号",
  toutiao: "头条号",
  baijia: "百家号",
  zhihu: "知乎",
  xiaohongshu: "小红书",
  weibo: "微博",
  bilibili: "B站",
  local: "本地",
};
const PLATFORM_FULL: Record<PlatformKey, string> = {
  wechat: "微信公众号",
  toutiao: "头条号",
  baijia: "百家号",
  zhihu: "知乎",
  xiaohongshu: "小红书",
  weibo: "微博",
  bilibili: "B站专栏",
  local: "本地",
};
// 发布行顺序：头条号、百家号在前，本地最后（对照原版截图）
const ROW_ORDER: PlatformKey[] = [
  "toutiao",
  "baijia",
  "wechat",
  "zhihu",
  "xiaohongshu",
  "weibo",
  "bilibili",
  "local",
];
const BACKEND_URL: Partial<Record<PlatformKey, string>> = {
  toutiao: "https://mp.toutiao.com/",
  baijia: "https://baijiahao.baidu.com/",
  wechat: "https://mp.weixin.qq.com/",
  zhihu: "https://www.zhihu.com/creator/create-article",
};
const PUBLISH_LABEL: Record<PublishStatus, string> = {
  none: "待发布",
  pending_publish: "待发布",
  published: "已发布",
  reviewing: "审核中",
  syncing: "同步中",
  pending_open: "待开通",
};
type LoginState = State["platformAccounts"][number]["loginState"];
const LOGIN_LABEL: Record<LoginState, string> = {
  unknown: "登录待确认",
  confirmed: "已登录",
  expired: "登录失效",
};
const AI_DECLARATION_RULE =
  "AI 声明：不标「AI 辅助生成」；仅当平台强制弹出 AI 声明、且图片确为 AI 生成时，才勾选「图片 AI 生成」提交，其余情况不勾。";
const TRUE_PUBLISH_RULE =
  "主任务发布：人工审核默认关，写完进待主任务发布队列，由主任务上传发布头条首发（空间不自行上传，不再弹审批），不用你审核、不用手动复制发布；发完回填链接，未真发不标已发布。超每日上限在队列排队下一轮发。登录失效才停发等你本人登录，登录确认后主任务再上传发布。";
const DIVISION_RULE =
  "全自动：默认全自动开、人工审核关，系统自动选稿、写稿、配图、质检、复查，写完进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用手动发。选题以实操/工具/玩法/热点/生活为主，羊毛优惠只占小部分，正文不贴外链。头条首发 72 小时后再同步其他平台，其他平台另备不同稿。";
const ACCOUNT_LABEL: Record<AccountStatus, string> = {
  pending_open: "待开通",
  open: "已开通",
  reviewing: "审核中",
  disabled: "已停用",
};

type Stage = Article["stage"];
const STAGE_META: { key: Stage; label: string; actor: string }[] = [
  { key: "collect", label: "收集", actor: "Muse" },
  { key: "select", label: "选稿", actor: "全自动" },
  { key: "write", label: "写稿", actor: "全自动" },
  { key: "image", label: "配图", actor: "配图生成" },
  { key: "qc", label: "质检", actor: "Muse" },
  { key: "gemini_review", label: "自动复查", actor: "全自动" },
  { key: "human_review", label: "人工审核", actor: "全自动（默认关）" },
  { key: "publish", label: "发布", actor: "主任务" },
  { key: "retro", label: "复盘", actor: "你" },
];
const stageLabel = (stage: Stage) => STAGE_META.find((x) => x.key === stage)?.label ?? stage;
/** 进度条芯片：人工审核默认关时这步叫「入队」，不给用户看审核字样；只有用户打开审核才叫人工审核。 */
const chipLabel = (m: (typeof STAGE_META)[number], reviewEnabled: boolean) =>
  m.key === "human_review" && !reviewEnabled ? "入队" : m.label;
const LIGHT_META = {
  green: { label: "绿灯", color: "var(--green)", rule: "绿灯入队：自动选稿完成、配图齐、质检无红项、自动复查通过，进待主任务发布队列、主任务上传到头条，不用你审核、不用手动发" },
  yellow: { label: "黄灯", color: "var(--amber)", rule: "黄灯待补：有未跑完的步，系统自动补完后入队待主任务发布，不用你审核" },
  red: { label: "红灯", color: "var(--accent)", rule: "红灯停发：无配图、质检红项或自动复查需改，先全自动修再发；头条开通/登录只拦主任务领取发布" },
} as const;
/** 打回 8 标签定向返工 + 无理由整行：点一个立即打回，只退到对应步、不整篇重跑。 */
const REJECT_TAGS = [
  { tag: "无理由", dest: "就打回，不用选原因，停在当前阶段" },
  { tag: "选题弱", dest: "全自动换选题重跑" },
  { tag: "标题差", dest: "回③只重拟标题" },
  { tag: "开头弱", dest: "回③只重写开头钩子" },
  { tag: "结构乱", dest: "回③重排小标题结构" },
  { tag: "事实存疑", dest: "回⑤质检核事实" },
  { tag: "太AI味", dest: "回③自动润稿" },
  { tag: "配图差", dest: "回④只换图" },
  { tag: "换角度", dest: "回③换角度重写" },
] as const;
function pendingReview(data: State): Article[] {
  // 人工审核默认关：关时没有待审队列，稿子全自动入队主任务发布；只有用户打开审核才有队列
  if (!data.settings.reviewEnabled) return [];
  // 绿灯快审：绿灯排最前，一眼先过能过的；黄灯随后，红灯最后
  const rank = { green: 0, yellow: 1, red: 2 } as const;
  return data.articles
    .filter((a) => a.stage === "human_review" && a.humanReviewStatus === "pending")
    .slice()
    .sort((a, b) => rank[a.light] - rank[b.light]);
}
/** 未跑完按字段列全：打回+选稿/写稿/复查未完成，按篇去重（人工审核默认关，
 * 不列待审核；只有用户打开审核时才列）。不看 stage 猜，缺哪步列哪步。 */
function todoItems(data: State): { article: Article; reasons: string[] }[] {
  const out: { article: Article; reasons: string[] }[] = [];
  for (const a of data.articles) {
    if (a.stage === "publish" || a.stage === "retro") continue;
    const reasons: string[] = [];
    if (data.settings.reviewEnabled && a.stage === "human_review" && a.humanReviewStatus === "pending") reasons.push("待人工审核");
    if (a.humanReviewStatus === "rejected")
      reasons.push(`打回返工${a.rejectReason ? `·${a.rejectReason}` : ""}（停在${stageLabel(a.stage)}）`);
    const pipeline = a.topicId !== null || Boolean(a.geminiPickReason.trim()) || /Gemini|草稿生成|跑一篇|全自动/.test(a.origin);
    const draftFirst = a.draftFirst
      || (pipeline && !a.geminiPickReason.trim() && Boolean(a.body.trim()));
    if (pipeline && !a.geminiPickReason.trim()) reasons.push("自动选稿未完成");
    if (pipeline && (!a.body.trim() || draftFirst)) reasons.push("自动写稿未完成");
    if (pipeline && a.body.trim() && !draftFirst && a.geminiReviewStatus === "pending") reasons.push("自动复查未完成");
    if (pipeline && a.body.trim() && !draftFirst && a.geminiReviewStatus === "revise") reasons.push("自动复查需改");
    if (reasons.length) out.push({ article: a, reasons });
  }
  return out;
}
type Account = State["platformAccounts"][number];
/** 登录四态（首屏/平台页/发布页共用）：已登录绿、登录待确认黄、待开通灰、登录失效红。
 * 只有真失效（已开通且 loginState=expired）才标红、才算登录异常；
 * 待确认/待开通不标红、不计异常。本地不算。 */
function loginDisplay(a: Account): {
  key: "logged_in" | "pending_confirm" | "pending_open" | "expired";
  label: string;
  color: string;
} {
  if (a.status !== "open")
    return { key: "pending_open", label: ACCOUNT_LABEL[a.status], color: "var(--dim)" };
  if (a.loginState === "expired")
    return { key: "expired", label: "登录失效", color: "var(--accent)" };
  if (a.loginState === "confirmed")
    return { key: "logged_in", label: "已登录", color: "var(--green)" };
  return { key: "pending_confirm", label: "登录待确认", color: "var(--amber)" };
}
function loginExpiredAccounts(data: State) {
  return data.platformAccounts.filter(
    (a) => a.platform !== "local" && loginDisplay(a).key === "expired",
  );
}
function loginPendingAccounts(data: State) {
  return data.platformAccounts.filter(
    (a) => a.platform !== "local" && loginDisplay(a).key === "pending_confirm",
  );
}
function loginPendingOpenAccounts(data: State) {
  return data.platformAccounts.filter(
    (a) => a.platform !== "local" && loginDisplay(a).key === "pending_open",
  );
}
function loginStateLabel(a: Account): string {
  return `${PLATFORM_LABEL[a.platform]}·${loginDisplay(a).label}`;
}
function todoCount(data: State): number {
  return todoItems(data).length + data.batches.filter((b) => b.status === "pending").length;
}
function statusColor(status: PublishStatus): string {
  switch (status) {
    case "published":
      return "var(--green)";
    case "reviewing":
      return "var(--amber)";
    case "syncing":
      return "var(--blue)";
    default:
      return "var(--dim)";
  }
}

function cleanSummary(text: string): string {
  return text
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^>\s*/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
function wordCount(text: string): number {
  return text.replace(/\s/g, "").length;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fmtRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return fmtDate(iso);
}

type Slot = Article["slots"][number];
/** 已发布必须有真实回填：发布链接，或明确回填确认（backfilledAt）。无回填不算已发布、不显示绿色。 */
function isValidPublished(slot: Slot): boolean {
  return slot.status === "published" && (slot.url.trim() !== "" || slot.backfilledAt !== null);
}
function slotDisplayLabel(slot: Slot): string {
  if (slot.status === "published" && !isValidPublished(slot)) return "待回填";
  if (slot.platform === "toutiao" && slot.status === "syncing") return "主任务发布中";
  if (slot.platform === "toutiao" && slot.status === "pending_publish") return "待主任务发布";
  return PUBLISH_LABEL[slot.status];
}
function slotDisplayColor(slot: Slot): string {
  if (slot.status === "published" && !isValidPublished(slot)) return "var(--amber)";
  return statusColor(slot.status);
}
function overallStatus(article: Article): { label: string; color: string } {
  const external = article.slots.filter((slot) => slot.platform !== "local");
  if (external.some(isValidPublished)) return { label: "已发布", color: "var(--green)" };
  if (external.some((slot) => slot.status === "published"))
    return { label: "待回填", color: "var(--amber)" };
  if (external.some((slot) => slot.status === "reviewing"))
    return { label: "审核中", color: "var(--amber)" };
  if (external.some((slot) => slot.status === "syncing"))
    return { label: "主任务发布中", color: "var(--blue)" };
  if (external.some((slot) => slot.status === "pending_publish"))
    return {
      label: article.humanReviewStatus === "approved" || article.humanReviewStatus === "exempt"
        ? "待主任务发布" : "待发布",
      color: "var(--amber)",
    };
  return { label: "草稿", color: "var(--dim)" };
}
function todayToutiaoPublished(data: State): number {
  return data.articles.reduce(
    (sum, a) =>
      sum +
      a.slots.filter(
        (slot) => slot.platform === "toutiao" && isValidPublished(slot) && isToday(slot.publishedAt),
      ).length,
    0,
  );
}

function isToday(iso: string | null): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

async function copyText(text: string, label: string, setNotice: (s: string) => void) {
  if (!text.trim()) {
    setNotice(`${label}是空的，没什么可复制`);
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    setNotice(`已复制${label}`);
  } catch {
    setNotice("复制失败，请手动选择复制");
  }
}

function downloadMd(article: Article) {
  const url = URL.createObjectURL(
    new Blob([`# ${article.title}\n\n${article.body}\n`], { type: "text/markdown" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${article.title || "文章"}.md`;
  link.click();
  URL.revokeObjectURL(url);
}

/* 长文富文本：自动拆章节小标题、金句高亮、插图位，Markdown 与内联样式 HTML 一键复制不丢格式 */
function isHeadingLine(line: string): boolean {
  const t = line.trim();
  if (/^#{1,3}\s+/.test(t)) return true;
  if (/^[一二三四五六七八九十]+[、.．]/.test(t) && t.length <= 40) return true;
  if (/^第[一二三四五六七八九十0-9]+[章节部分]/.test(t) && t.length <= 40) return true;
  return false;
}
function headingText(line: string): string {
  return line.trim().replace(/^#{1,3}\s+/, "");
}
function bodyParagraphs(body: string): string[] {
  return body.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
}
/** 骨架快读：小标题 + 每节首句，审核时十几秒扫完整篇结构；没小标题就取各段首句。 */
function skeletonLines(body: string): { heading: string; first: string }[] {
  const firstSentence = (text: string) => {
    const clean = cleanSummary(text);
    const cut = clean.search(/[。！？]/);
    return cut >= 0 ? clean.slice(0, cut + 1) : clean;
  };
  const paras = bodyParagraphs(body);
  const sections: { heading: string; first: string }[] = [];
  let current: { heading: string; first: string } | null = null;
  for (const para of paras) {
    if (isHeadingLine(para)) {
      current = { heading: headingText(para), first: "" };
      sections.push(current);
    } else if (current && !current.first) {
      current.first = firstSentence(para);
    } else if (!current) {
      current = { heading: "开头", first: firstSentence(para) };
      sections.push(current);
    }
  }
  if (sections.some((s) => s.heading !== "开头")) return sections.slice(0, 8);
  return paras.filter((p) => !isHeadingLine(p)).slice(0, 6)
    .map((p, i) => ({ heading: `第${i + 1}段`, first: firstSentence(p) }));
}
function buildMarkdown(title: string, summary: string, body: string, imageCount: number): string {
  const parts: string[] = [`# ${title}`];
  if (summary.trim()) parts.push(`> ${summary.trim()}`);
  let imgIdx = 0;
  bodyParagraphs(body).forEach((para, i) => {
    if (isHeadingLine(para)) {
      parts.push(`## ${headingText(para)}`);
      if (imgIdx < imageCount) parts.push(`![插图位 ${++imgIdx}](在此插入第 ${imgIdx} 张内页图)`);
    } else {
      parts.push(para);
      if (i % 3 === 2 && imgIdx < imageCount)
        parts.push(`![插图位 ${++imgIdx}](在此插入第 ${imgIdx} 张内页图)`);
    }
  });
  while (imgIdx < imageCount) parts.push(`![插图位 ${++imgIdx}](在此插入第 ${imgIdx} 张内页图)`);
  return parts.join("\n\n") + "\n";
}
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function inlineRich(text: string): string {
  // **金句** 高亮；「引句」整段由外层处理
  return escapeHtml(text).replace(
    /\*\*([^*]+)\*\*/g,
    '<span style="background:#fff3cd;color:#7a4d00;padding:0 4px;border-radius:4px;font-weight:600;">$1</span>',
  );
}
function buildRichHtml(title: string, summary: string, body: string, imageCount: number): string {
  const out: string[] = [
    `<section style="font-family:'PingFang SC','Microsoft YaHei',sans-serif;color:#222;line-height:1.9;font-size:16px;">`,
    `<h1 style="font-size:24px;line-height:1.4;margin:0 0 16px;font-weight:700;">${escapeHtml(title)}</h1>`,
  ];
  if (summary.trim())
    out.push(
      `<p style="color:#666;background:#f6f6f6;border-radius:8px;padding:12px 14px;margin:0 0 18px;">${inlineRich(summary.trim())}</p>`,
    );
  let imgIdx = 0;
  const imageSlot = () => {
    imgIdx++;
    return `<p style="text-align:center;color:#999;border:1px dashed #ccc;border-radius:8px;padding:18px 0;margin:16px 0;">【插图位 ${imgIdx}：在此插入第 ${imgIdx} 张内页图】</p>`;
  };
  bodyParagraphs(body).forEach((para, i) => {
    if (isHeadingLine(para)) {
      out.push(
        `<h2 style="font-size:19px;line-height:1.5;margin:26px 0 12px;font-weight:700;color:#111;">${escapeHtml(headingText(para))}</h2>`,
      );
      if (imgIdx < imageCount) out.push(imageSlot());
    } else if (para.startsWith(">") || /^「[^」]{6,}」$/.test(para)) {
      const quote = para.replace(/^>\s*/, "");
      out.push(
        `<blockquote style="margin:18px 0;padding:12px 16px;background:#fff8e6;border-left:4px solid #f5b544;color:#5c4300;font-weight:600;">${inlineRich(quote)}</blockquote>`,
      );
    } else {
      out.push(`<p style="margin:0 0 14px;text-align:justify;">${inlineRich(para).replace(/\n/g, "<br/>")}</p>`);
      if (i % 3 === 2 && imgIdx < imageCount) out.push(imageSlot());
    }
  });
  while (imgIdx < imageCount) out.push(imageSlot());
  out.push("</section>");
  return out.join("\n");
}
async function copyRichHtml(html: string, plain: string, setNotice: (s: string) => void) {
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        }),
      ]);
      setNotice("已复制富文本，粘贴到平台编辑器不丢格式");
      return;
    }
    throw new Error("no ClipboardItem");
  } catch {
    try {
      await navigator.clipboard.writeText(html);
      setNotice("已复制内联样式 HTML 源码");
    } catch {
      setNotice("复制失败，请手动选择复制");
    }
  }
}

export function App() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("writing");
  const [direction, setDirection] = useState<"left" | "right">("right");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  // dirty 保护覆盖：切页签、收起详情、切换文章、审核卡内联编辑未保存
  const [pendingLeave, setPendingLeave] = useState<{ tab?: Tab; selectId?: number | null } | null>(null);
  const [showKeys, setShowKeys] = useState(false);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  // 吸顶偏移绑定真实页眉高度（含安全区），详情吸顶条不再写死 104px
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const apply = () =>
      document.documentElement.style.setProperty("--app-header-h", `${el.offsetHeight}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3200);
    return () => clearTimeout(timer);
  }, [notice]);

  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
    refetchInterval: (query) =>
      query.state.data?.tasks.some((t) => t.status === "running")
      || query.state.data?.articles.some((a) =>
        a.slots.some((slot) => slot.platform === "toutiao" && slot.status === "syncing"))
        ? 3000 : false,
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });

  const goTab = (next: Tab) => {
    if (next === tab) return;
    if (dirty) { setPendingLeave({ tab: next }); return; }
    const from = TABS.findIndex((t) => t.key === tab);
    const to = TABS.findIndex((t) => t.key === next);
    setDirection(to >= from ? "right" : "left");
    setTab(next);
  };
  // 键盘快捷键（桌面）：1-5 切页签、a 一键过、x 打回、j/k 切待审篇、? 帮助、Esc 关帮助。
  // 输入框/文本域/下拉里不触发，带修饰键不触发。
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "Escape") { setShowKeys(false); return; }
      if (e.key === "?" || (e.key === "/" && e.shiftKey)) { setShowKeys((v) => !v); return; }
      const tabIdx = ["1", "2", "3", "4", "5"].indexOf(e.key);
      if (tabIdx >= 0) {
        const next = TABS[tabIdx];
        if (next) goTab(next.key);
        return;
      }
      const reviewKey = { a: "approve", x: "reject", j: "next", k: "prev" }[e.key.toLowerCase()];
      if (reviewKey && tab === "writing") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("review-shortcut", { detail: reviewKey }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
  const requestSelect = (id: number | null) => {
    if (id === selectedId) return;
    if (dirty) { setPendingLeave({ selectId: id }); return; }
    setSelectedId(id);
  };
  const confirmLeave = () => {
    if (!pendingLeave) return;
    setDirty(false);
    if (pendingLeave.tab) {
      const from = TABS.findIndex((t) => t.key === tab);
      const to = TABS.findIndex((t) => t.key === pendingLeave.tab);
      setDirection(to >= from ? "right" : "left");
      setSelectedId(pendingLeave.selectId ?? null);
      setTab(pendingLeave.tab);
    } else {
      setSelectedId(pendingLeave.selectId ?? null);
    }
    setPendingLeave(null);
  };
  const openArticle = (id: number) => {
    if (dirty && (tab !== "writing" || id !== selectedId)) {
      setPendingLeave({ tab: "writing", selectId: id });
      return;
    }
    setSelectedId(id);
    if (tab !== "writing") {
      const from = TABS.findIndex((t) => t.key === tab);
      const to = TABS.findIndex((t) => t.key === "writing");
      setDirection(to >= from ? "right" : "left");
      setTab("writing");
    }
  };

  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, select, [data-noswipe]")) {
      touchRef.current = null;
      return;
    }
    touchRef.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touchRef.current;
    touchRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    const idx = TABS.findIndex((x) => x.key === tab);
    const next = dx < 0 ? TABS[idx + 1] : TABS[idx - 1];
    if (next) goTab(next.key);
  };

  const data = state.data;

  return (
    <div
      className="min-h-screen bg-[var(--bg)] text-[var(--text)]"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <header ref={headerRef} className="pt-safe sticky top-0 z-30 bg-[var(--bg)]">
        <h1 className="py-2 text-center text-[17px] font-bold tracking-wide">文章工作室</h1>
        <nav aria-label="主导航" className="border-b border-[var(--border)]">
          <div className="mx-auto flex max-w-3xl items-center justify-around overflow-visible px-3 pt-1.5 pb-2">
            {TABS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                aria-label={label}
                aria-current={tab === key ? "page" : undefined}
                onClick={() => goTab(key)}
                className={`flex shrink-0 items-center gap-1 rounded-2xl px-2.5 py-1.5 text-[15px] whitespace-nowrap sm:px-5 ${
                  tab === key
                    ? "bg-white font-semibold text-[#0a111f]"
                    : "text-[var(--dim)]"
                }`}
              >
                {label}
                {key === "topics" && data && data.topics.some((t) => t.status === "inbox") && (
                  <span aria-label={`选题收件箱 ${data.topics.filter((t) => t.status === "inbox").length} 条`} className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[11px] leading-none font-bold whitespace-nowrap text-white">
                    {data.topics.filter((t) => t.status === "inbox").length}
                  </span>
                )}
                {key === "writing" && data && todoCount(data) > 0 && (
                  <span aria-label={data.settings.reviewEnabled ? `待你处理 ${todoCount(data)} 项` : `未跑完 ${todoCount(data)} 项，系统自动补完入队`} className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--amber)] px-1 text-[11px] leading-none font-bold whitespace-nowrap text-[#0a111f]">
                    {todoCount(data)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </nav>
        {pendingLeave ? (
          <div role="alertdialog" aria-label="未保存编辑提示" className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1 rounded-xl border border-[var(--amber)] bg-[var(--surface)] px-3 py-2">
              有未保存的编辑（详情或审核卡内联），{pendingLeave.tab ? "切页" : "收起/切换文章"}会丢。先保存，或放弃离开。
            </span>
            <button type="button" onClick={() => setPendingLeave(null)} className="rounded-full bg-[var(--accent)] px-4 text-sm text-[var(--on-accent)]">留下保存</button>
            <button type="button" onClick={confirmLeave} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-sm">放弃离开</button>
          </div>
        ) : dirty ? (
          <p role="status" aria-label="有未保存编辑（吸顶提示）" className="mx-auto w-full max-w-3xl px-4 py-1.5 text-xs font-medium" style={{ color: "var(--amber)" }}>
            ● 有未保存编辑，切页/切换文章前先保存
          </p>
        ) : null}
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 pb-16">
        {state.isPending && <p className="py-16 text-center text-sm text-[var(--dim)]">加载中…</p>}
        {state.error && (
          <div className="py-16 text-center">
            <p className="text-sm text-[var(--accent)]">加载失败：{String(state.error)}</p>
            <button
              type="button"
              className="mt-4 rounded-full bg-[var(--accent)] px-5 text-sm text-[var(--on-accent)]"
              onClick={() => state.refetch()}
            >
              重试
            </button>
          </div>
        )}
        {data && data.tasks.some((t) => t.status === "running") && (
          <div role="status" aria-label="生成进度" className="mt-3 rounded-2xl border border-[var(--amber)] bg-[var(--surface)] px-4 py-3">
            {data.tasks.filter((t) => t.status === "running").slice(0, 1).map((t) => (
              <div key={t.id}>
                <p className="text-sm font-medium" style={{ color: "var(--amber)" }}>运行中 · {t.detail}</p>
                <div className="mt-2 flex flex-wrap gap-1" aria-label="流水线进度">
                  {STAGE_META.map((m) => {
                    const linked = data.articles.find((a) => a.id === t.articleId);
                    const cur = STAGE_META.findIndex((x) => x.key === (linked?.stage ?? t.progressStage));
                    const idx = STAGE_META.findIndex((x) => x.key === m.key);
                    return (
                      <span key={m.key} className="rounded-full px-2 py-0.5 text-[11px] whitespace-nowrap"
                        style={{
                          background: idx === cur ? "var(--amber)" : "var(--surface-alt)",
                          color: idx === cur ? "#0a111f" : idx < cur ? "var(--green)" : "var(--dim)",
                          fontWeight: idx === cur ? 700 : 400,
                        }}>{chipLabel(m, data.settings.reviewEnabled)}</span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        {data && (
          <div key={tab} className={direction === "right" ? "tab-in-right" : "tab-in-left"}>
            {tab === "writing" && (
              <WritingTab
                data={data}
                selectedId={selectedId}
                onSelect={requestSelect}
                onGoPlatform={() => goTab("platform")}
                onGoTab={goTab}
                onDirtyChange={setDirty}
                invalidate={invalidate}
                setNotice={setNotice}
              />
            )}
            {tab === "topics" && (
              <TopicsTab data={data} invalidate={invalidate} setNotice={setNotice} onOpen={openArticle} />
            )}
            {tab === "tasks" && (
              <TasksTab data={data} invalidate={invalidate} setNotice={setNotice} onOpen={openArticle} />
            )}
            {tab === "publish" && (
              <PublishTab data={data} invalidate={invalidate} setNotice={setNotice} onOpen={openArticle} onGoTab={goTab} />
            )}
            {tab === "platform" && (
              <>
                <PlatformTab data={data} invalidate={invalidate} setNotice={setNotice} />
                <SettingsTab data={data} invalidate={invalidate} setNotice={setNotice} />
              </>
            )}
          </div>
        )}
        {showKeys && (
          <div role="dialog" aria-label="快捷键与手势帮助" data-noswipe
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
            onClick={() => setShowKeys(false)}>
            <div className="w-full max-w-md rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5"
              onClick={(e) => e.stopPropagation()}>
              <p className="font-song text-[17px] font-bold">快捷键与手势</p>
              <dl className="mt-3 flex flex-col gap-2 text-sm leading-6">
                {[
                  ["1 – 5", "切页签（选题/写作/发布/平台/任务）"],
                  ["a", "审核卡一键过（仅人工审核开时；默认关，全自动入队主任务发布）"],
                  ["x", "打开/收起打回面板（无理由在最上面）"],
                  ["j / k", "下一篇 / 上一篇待审（仅人工审核开时）"],
                  ["? / Esc", "打开 / 关闭这张帮助"],
                  ["左右滑页", "切页签"],
                  ["审核卡左右滑", "切待审篇（仅人工审核开时）"],
                  ["文章卡左滑", "打开打回面板；右滑展开详情"],
                ].map(([key, desc]) => (
                  <div key={key} className="flex items-baseline gap-3">
                    <dt className="w-28 shrink-0 rounded-lg bg-[var(--surface-alt)] px-2 py-0.5 text-center font-mono text-xs font-semibold">{key}</dt>
                    <dd className="min-w-0 text-[var(--dim)]">{desc}</dd>
                  </div>
                ))}
              </dl>
              <button type="button" onClick={() => setShowKeys(false)} autoFocus
                className="mt-4 w-full rounded-full bg-[var(--accent)] py-2.5 text-sm font-medium text-[var(--on-accent)]">
                知道了
              </button>
            </div>
          </div>
        )}
        {notice && (
          <p
            role="status"
            className="fixed inset-x-4 bottom-safe-offset-6 z-40 mx-auto max-w-md rounded-xl bg-[var(--text)] px-4 py-3 text-center text-sm text-[var(--bg)] shadow-lg"
          >
            {notice}
            <button
              type="button"
              aria-label="关闭提示"
              className="ml-2 align-middle"
              onClick={() => setNotice("")}
            >
              <X size={14} />
            </button>
          </p>
        )}
      </main>
    </div>
  );
}

/* 平台发布行：固定槽位。头条首发由主任务上传发布（人工审核默认关；待主任务发布/主任务发布中/已发布），空间不自行上传，
   不用手动复制；复制包与手动回填只作备用收进折叠区。已发布必须有真实链接，不设一键假标记。 */
function PlatformRows({
  article,
  data,
  onlyActive,
  invalidate,
  setNotice,
}: {
  article: Article;
  data: State;
  onlyActive: boolean;
  invalidate: () => void;
  setNotice: (s: string) => void;
}) {
  const [backfillFor, setBackfillFor] = useState<PlatformKey | null>(null);
  const [backfillUrl, setBackfillUrl] = useState("");
  const [backfillConfirm, setBackfillConfirm] = useState(false);
  const [backfillError, setBackfillError] = useState("");
  const [showOthers, setShowOthers] = useState(false);
  const setSlot = useMutation({
    mutationFn: (args: Parameters<typeof api.setPlatformStatus>[0]) =>
      api.setPlatformStatus(args),
    onSuccess: () => {
      invalidate();
      setBackfillFor(null);
      setBackfillUrl("");
      setBackfillConfirm(false);
      setBackfillError("");
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "状态保存失败"),
  });
  const autoPublish = useMutation({
    mutationFn: () => api.autoPublishArticle({ articleId: article.id }),
    onSuccess: ({ detail }) => { invalidate(); setNotice(detail); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "入队失败，点重试"),
  });
  const accountByPlatform = new Map(data.platformAccounts.map((a) => [a.platform, a]));
  const slotByPlatform = new Map(article.slots.map((s) => [s.platform, s]));
  const rows = ROW_ORDER.map((platform) => slotByPlatform.get(platform)).filter(
    (slot): slot is Slot => {
      if (!slot) return false;
      if (!onlyActive) return true;
      if (slot.platform === "local" || slot.platform === "toutiao") return true;
      const account = accountByPlatform.get(slot.platform);
      return account?.status === "open" || account?.status === "reviewing" || slot.status !== "none";
    },
  );
  const btn =
    "rounded-xl border border-[var(--border)] bg-transparent px-3.5 py-2 text-[15px] leading-none";
  const statusOptions: PublishStatus[] = ["pending_publish", "syncing", "reviewing", "pending_open"];
  const gateBlockers = article.publishBlockers;
  // 头条首发主槽位展开（主任务发布状态在里面），其他平台默认折叠一行摘要，点开才看
  const mainRow = rows.find((r) => r.platform === "toutiao");
  const otherRows = rows.filter((r) => r.platform !== "toutiao");
  const visibleRows = showOthers || !mainRow ? rows : [mainRow];
  return (
    <div aria-label="各平台发布状态">
      <p className="py-2 text-xs leading-5 text-[var(--dim)]">{TRUE_PUBLISH_RULE}</p>
      {gateBlockers.length > 0 && (
        <p role="note" className="mb-2 rounded-xl border px-3 py-2 text-xs leading-5 font-medium"
          style={{ borderColor: "var(--amber)", color: "var(--amber)" }}>
          待主任务发布还差：{gateBlockers.join("；")}。系统自动补齐后进队列由主任务上传发布，不用你审核、不用手动发。
        </p>
      )}
      {visibleRows.map((slot) => {
        const account = accountByPlatform.get(slot.platform);
        const valid = isValidPublished(slot);
        const display: PublishStatus =
          slot.status === "none" && account?.status === "pending_open" && slot.platform !== "local"
            ? "pending_open"
            : slot.status === "none"
              ? "pending_publish"
              : slot.status;
        const backend = BACKEND_URL[slot.platform];
        const accountBlocker = slot.platform === "local" ? ""
          : account?.status !== "open" ? "待开通：开通并确认登录后主任务上传发布"
          : account.loginState === "expired" ? "登录失效：主任务发布停发，请本人登录并在平台页确认，主任务再上传发布"
          : account.loginState !== "confirmed" ? "登录待确认：在平台页确认已登录后主任务上传发布"
          : "";
        const accountBlockerColor = account && account.status === "open" && account.loginState === "expired"
          ? "var(--accent)"
          : account && account.status === "open" && account.loginState !== "confirmed"
            ? "var(--amber)"
            : "var(--dim)";
        const canBackfill = gateBlockers.length === 0 && !accountBlocker;
        const isMain = slot.platform === "toutiao";
        return (
          <div key={slot.platform}
            className={isMain
              ? "rounded-2xl bg-[var(--surface-raised)] px-3.5 py-3"
              : "border-t border-[var(--border-soft)] py-2.5 first:border-t-0"}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className={`${isMain ? "text-[17px]" : "w-14 text-[15px]"} shrink-0 font-semibold`}>
                {PLATFORM_LABEL[slot.platform]}
                {isMain && <span className="ml-1.5 rounded-full bg-[var(--accent)] px-2 py-0.5 align-middle text-[11px] font-bold text-[var(--on-accent)]">首发主槽位</span>}
              </span>
              <span
                className="flex min-w-28 shrink-0 items-center gap-1.5 text-[15px]"
                style={{ color: slotDisplayColor({ ...slot, status: display }) }}
              >
                {valid ? (
                  <span className="font-medium">
                    已发布{slot.publishedAt ? ` · ${fmtRelative(slot.publishedAt)}` : ""}
                  </span>
                ) : isMain ? (
                  <span className="font-medium" aria-label={`头条号发布状态：${slotDisplayLabel({ ...slot, status: display })}`}>
                    {slotDisplayLabel({ ...slot, status: display })}
                  </span>
                ) : (
                  <select
                    disabled={setSlot.isPending}
                    aria-label={`${PLATFORM_LABEL[slot.platform]}发布状态`}
                    value={display === "published" ? "pending_publish" : display}
                    onChange={(e) =>
                      setSlot.mutate({
                        articleId: article.id,
                        platform: slot.platform,
                        status: e.target.value as PublishStatus,
                        url: slot.url,
                        confirmPublished: false,
                      })
                    }
                    className="appearance-none bg-transparent font-medium"
                    style={{ color: slotDisplayColor({ ...slot, status: display }), minHeight: "1.5rem" }}
                  >
                    {statusOptions.map((st) => (
                      <option key={st} value={st}
                        disabled={(st === "syncing" || st === "reviewing") && !canBackfill}>
                        {PUBLISH_LABEL[st]}
                      </option>
                    ))}
                  </select>
                )}
                {slot.status === "published" && !valid && (
                  <span style={{ color: "var(--amber)" }}>待回填</span>
                )}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                {valid && slot.url && (
                  <a
                    href={slot.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`查看${PLATFORM_LABEL[slot.platform]}原文`}
                    className={`${btn} inline-block`}
                  >
                    查看原文
                  </a>
                )}
                {slot.platform === "local" ? (
                  <button
                    type="button"
                    className={btn}
                    aria-label="下载 Markdown"
                    onClick={() => downloadMd(article)}
                  >
                    下载 MD
                  </button>
                ) : backend ? (
                  <a
                    href={backend}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`打开${PLATFORM_LABEL[slot.platform]}后台`}
                    className={`${btn} inline-block`}
                  >
                    打开后台
                  </a>
                ) : null}
                {valid ? (
                  <button
                    type="button"
                    disabled={setSlot.isPending}
                    className={`${btn} disabled:opacity-50`}
                    aria-label={`撤销${PLATFORM_LABEL[slot.platform]}已发布回填`}
                    onClick={() =>
                      setSlot.mutate({
                        articleId: article.id,
                        platform: slot.platform,
                        status: "pending_publish",
                        url: "",
                        confirmPublished: false,
                      })
                    }
                  >
                    撤销回填
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canBackfill || setSlot.isPending}
                    title={!canBackfill ? (gateBlockers[0] ?? accountBlocker) : undefined}
                    aria-label={`备用手动回填${PLATFORM_LABEL[slot.platform]}已发布${!canBackfill ? "（发布门禁未过，已禁用）" : ""}`}
                    aria-expanded={backfillFor === slot.platform}
                    className={`${btn} text-[var(--dim)] disabled:opacity-40`}
                    onClick={() => {
                      setBackfillFor(backfillFor === slot.platform ? null : slot.platform);
                      setBackfillUrl(slot.url);
                      setBackfillConfirm(false);
                      setBackfillError("");
                    }}
                  >
                    备用回填
                  </button>
                )}
              </span>
            </div>
            {accountBlocker && slot.platform !== "local" && !valid && (
              <p className="mt-1.5 truncate text-xs leading-5" style={{ color: accountBlockerColor }}
                title={`${PLATFORM_LABEL[slot.platform]}${accountBlocker}，不得假发。`}>
                {PLATFORM_LABEL[slot.platform]}{accountBlocker}，不得假发。
              </p>
            )}
            {isMain && !valid && (
              slot.status === "syncing" ? (
                <p role="status" className="mt-2.5 rounded-xl border px-3 py-2 text-sm leading-6 font-medium"
                  style={{ borderColor: "var(--blue)", color: "var(--blue)" }}>
                  主任务发布中…主任务已领取，正在上传发布到头条（空间不自行上传，不再弹审批），不用你操作，发完回填链接。
                </p>
              ) : slot.status === "reviewing" ? (
                <p role="status" className="mt-2.5 rounded-xl border px-3 py-2 text-sm leading-6 font-medium"
                  style={{ borderColor: "var(--amber)", color: "var(--amber)" }}>
                  头条已由主任务提交，平台审核中，主任务跟进，不用你操作。
                </p>
              ) : article.humanReviewStatus === "approved" || article.humanReviewStatus === "exempt" ? (
                <div className="mt-2.5">
                  <button type="button" disabled={autoPublish.isPending}
                    onClick={() => autoPublish.mutate()}
                    aria-label={`入队待主任务发布：${article.title}，主任务上传发布，不用手动复制`}
                    className="w-full rounded-2xl bg-[var(--accent)] py-3 text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-50">
                    {autoPublish.isPending ? "入队中…" : slot.status === "pending_publish" ? "▶ 已在待主任务发布队列（点此重新检查）" : "▶ 入队待主任务发布"}
                  </button>
                  <p className="mt-1.5 text-xs leading-5 text-[var(--dim)]">
                    {todayToutiaoPublished(data) >= data.settings.dailyLimit
                      ? `今日头条首发已达每日上限 ${data.settings.dailyLimit} 篇，这篇在队列排队，明天/下一轮主任务领取上传发布，不用你操作（空间不自行上传，不再弹审批）。`
                      : "已进待主任务发布队列，主任务排期时领取上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用手动复制发布；发完回填链接。"}
                  </p>
                </div>
              ) : (
                <p className="mt-2.5 text-xs leading-5 text-[var(--dim)]">
                  全自动跑完后进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用手动发。
                </p>
              )
            )}
            {isMain && (
              <details className="mt-2.5">
                <summary className="cursor-pointer py-1 text-xs text-[var(--dim)]"
                  aria-label="备用手动复制发布包，一般不用，主任务上传发布">
                  备用：手动复制发布包（一般不用，主任务上传发布）
                </summary>
                <CopyPack articleId={article.id} platform="toutiao"
                  title={article.title} summary={article.summary} body={article.body}
                  tags={article.tags} imageCount={article.images.length} setNotice={setNotice} />
              </details>
            )}
            {backfillFor === slot.platform && !valid && (
              <form
                className="mt-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-alt)] p-3.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!canBackfill) {
                    setBackfillError(gateBlockers[0] ?? accountBlocker);
                    return;
                  }
                  if (!/^https?:\/\/\S+$/.test(backfillUrl.trim()) && !backfillConfirm) {
                    setBackfillError("请填真实发布链接，或勾选确认已真实发布");
                    return;
                  }
                  setBackfillError("");
                  setSlot.mutate({
                    articleId: article.id,
                    platform: slot.platform,
                    status: "published",
                    url: backfillUrl.trim(),
                    confirmPublished: backfillConfirm,
                  });
                }}
              >
                <label
                  className="text-xs text-[var(--dim)]"
                  htmlFor={`backfill-url-${article.id}-${slot.platform}`}
                >
                  {PLATFORM_LABEL[slot.platform]}真实发布链接
                </label>
                <input
                  id={`backfill-url-${article.id}-${slot.platform}`}
                  value={backfillUrl}
                  {...FIELDS.setPlatformStatus.url}
                  onChange={(e) => setBackfillUrl(e.target.value)}
                  placeholder="https://…（发布后把原文链接贴回来）"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
                />
                <label className="mt-2.5 flex items-start gap-2 text-sm leading-6">
                  <input
                    type="checkbox"
                    checked={backfillConfirm}
                    onChange={(e) => setBackfillConfirm(e.target.checked)}
                    className="mt-1.5 h-4 w-4 shrink-0"
                  />
                  <span>我确认已在{PLATFORM_LABEL[slot.platform]}真实发布（无链接时以此明确回填）</span>
                </label>
                {backfillError && (
                  <p className="mt-1.5 text-xs" style={{ color: "var(--accent)" }}>
                    {backfillError}
                  </p>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    type="submit"
                    disabled={setSlot.isPending}
                    className="flex-1 rounded-full bg-[var(--accent)] text-sm text-[var(--on-accent)] disabled:opacity-50"
                  >
                    保存回填，标已发布
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackfillFor(null)}
                    className="flex-1 rounded-full border border-[var(--border)] text-sm"
                  >
                    取消
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })}
      {mainRow && otherRows.length > 0 && (
        <button type="button" onClick={() => setShowOthers(!showOthers)} aria-expanded={showOthers}
          aria-label={showOthers ? "收起其他平台" : `展开其他平台 ${otherRows.length} 个（72 小时后同步，另备不同稿）`}
          className="mt-2 flex w-full items-center gap-2 rounded-xl border border-[var(--border-soft)] px-3.5 py-2.5 text-left text-sm text-[var(--dim)]">
          <span className="min-w-0 flex-1 truncate">
            其他平台 {otherRows.length} 个：{otherRows.map((r) => `${PLATFORM_LABEL[r.platform]}${slotDisplayLabel(r)}`).join(" · ")}
          </span>
          <span className="shrink-0 font-medium text-[var(--blue)]">{showOthers ? "收起 ↑" : "展开 ↓"}</span>
        </button>
      )}
    </div>
  );
}

/* 复制发布包（打勾清单）：复制一项自动打勾，进度存本机，关掉页面回来还在；
   复制中按钮禁用防连点，全部打勾显示可回填。 */
function CopyPack({
  articleId,
  platform,
  title,
  summary,
  body,
  tags,
  imageCount,
  setNotice,
}: {
  articleId: number;
  platform: PlatformKey;
  title: string;
  summary: string;
  body: string;
  tags: string;
  imageCount: number;
  setNotice: (s: string) => void;
}) {
  const storeKey = `copy-check-${articleId}-${platform}`;
  const [checked, setChecked] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch { return []; }
  });
  const [busy, setBusy] = useState<string | null>(null);
  const items: { key: string; label: string; run: () => Promise<void> }[] = [
    { key: "title", label: "标题", run: () => copyText(title, "标题", setNotice) },
    { key: "body", label: "正文", run: () => copyText(body, "正文", setNotice) },
    { key: "rich", label: "富文本 HTML", run: () => copyRichHtml(
        buildRichHtml(title, summary, body, imageCount),
        buildMarkdown(title, summary, body, imageCount), setNotice) },
    { key: "md", label: "Markdown", run: () => copyText(
        buildMarkdown(title, summary, body, imageCount), "Markdown", setNotice) },
    { key: "summary", label: "摘要", run: () => copyText(summary, "摘要", setNotice) },
    { key: "tags", label: "标签", run: () => copyText(tags, "标签", setNotice) },
  ];
  const done = items.filter((i) => checked.includes(i.key)).length;
  const doCopy = async (item: (typeof items)[number]) => {
    if (busy) return; // 防连点：复制进行中不重复触发
    setBusy(item.key);
    try {
      await item.run();
      setChecked((prev) => {
        const next = prev.includes(item.key) ? prev : [...prev, item.key];
        try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* 存不了就只记本次 */ }
        return next;
      });
    } finally { setBusy(null); }
  };
  return (
    <div className="mt-2.5" data-noswipe aria-label={`复制清单（${PLATFORM_LABEL[platform]}）：已复制 ${done}/${items.length}`}>
      <p className="flex flex-wrap items-center gap-2 text-xs font-medium">
        <span>复制清单 {done}/{items.length}</span>
        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--border)]" aria-hidden="true">
          <span className="block h-full rounded-full transition-all"
            style={{ width: `${(done / items.length) * 100}%`, background: "var(--green)" }} />
        </span>
        {done === items.length
          ? <span style={{ color: "var(--green)" }}>✓ 全复制完了（备用手动发布包，正常流程不用）</span>
          : <span className="text-[var(--dim)]">点一项复制一项，自动打勾</span>}
        {done > 0 && (
          <button type="button" className="ml-auto py-0.5 text-xs text-[var(--dim)] underline"
            aria-label="重置复制清单打勾"
            onClick={() => { setChecked([]); try { localStorage.removeItem(storeKey); } catch { /* ignore */ } }}>
            重置
          </button>
        )}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {items.map((item) => {
          const isDone = checked.includes(item.key);
          return (
            <button key={item.key} type="button" disabled={busy !== null}
              onClick={() => void doCopy(item)}
              aria-label={`复制${item.label}${isDone ? "（已复制过）" : ""}`}
              aria-pressed={isDone}
              className="flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[15px] leading-none disabled:opacity-50"
              style={isDone
                ? { borderColor: "var(--green)", color: "var(--green)", background: "rgba(47,214,163,0.10)" }
                : { borderColor: "var(--border)" }}>
              {isDone ? <Check size={15} /> : <Copy size={14} className="text-[var(--dim)]" />}
              {busy === item.key ? "复制中…" : item.label}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs leading-5 text-[var(--dim)]">
        富文本已拆章节小标题、金句高亮（正文里用 **金句** 或 &gt; 引句）、插图位，粘贴到平台编辑器不丢格式。{AI_DECLARATION_RULE}
      </p>
    </div>
  );
}

/** 流水线稿判定与服务端同口径；草稿先行 = 选稿前已有正文，不追认为 Gemini 写稿。 */
function isPipelineArticle(a: Article): boolean {
  return a.topicId !== null || /Gemini|草稿生成|跑一篇|全自动/.test(a.origin);
}
function isDraftFirst(a: Article): boolean {
  // 服务端 draftFirst 标记为准（不可编辑）；选稿前已有正文的存量稿同样按草稿先行显示
  return a.draftFirst
    || (isPipelineArticle(a) && !a.geminiPickReason.trim() && Boolean(a.body.trim()));
}

/** 一键过被拦原因（审核卡与绿灯批量快审共用，与服务端守卫同口径；头条开通/登录不拦审核）。 */
function reviewBlockers(article: Article): string[] {
  const pipeline = isPipelineArticle(article);
  const blockers: string[] = [];
  if (article.light === "red") blockers.push(`红灯停发（${article.lightReason}）`);
  if (pipeline && !article.geminiPickReason.trim()) blockers.push("自动选稿未完成（点全自动跑完）");
  if (!article.body.trim() || isDraftFirst(article))
    blockers.push(isDraftFirst(article)
      ? "正文是草稿先行例外，未追认为自动写稿（点全自动跑完自动重写）"
      : "正文未写完（点全自动跑完）");
  if (pipeline && article.geminiReviewStatus === "revise")
    blockers.push(`自动复查需改${article.geminiReviewReason ? `：${article.geminiReviewReason}` : ""}`);
  else if (pipeline && article.geminiReviewStatus !== "pass") blockers.push("自动复查未完成（点全自动跑完）");
  if (!article.qcRed.trim() && !article.qcVerdict.trim()) blockers.push("Muse 质检未完成（详情里跑质检）");
  if (!article.coverUrl || article.images.length < 3)
    blockers.push(`配图未齐（封面${article.coverUrl ? "已配" : "未配"}、内页 ${article.images.length}/3 张）`);
  return [...new Set(blockers)];
}

/** Gemini 改后差异 Diff 视图：认「- 旧 / + 新」「原：X → 新：Y」「改前/改后」写法，
 * 旧的红删线、新的绿底；认不出的行原样灰字显示，不丢字。 */
function DiffView({ diff }: { diff: string }) {
  const lines = diff.split(/\n|；|;/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const row = (kind: "del" | "add" | "plain", text: string, key: string) => (
    <p key={key} className="rounded-lg px-2.5 py-1.5 text-xs leading-5 break-words whitespace-pre-wrap"
      style={kind === "del"
        ? { background: "rgba(228,87,46,0.14)", color: "#ff9d7a", textDecoration: "line-through" }
        : kind === "add"
          ? { background: "rgba(47,214,163,0.14)", color: "#7fe8c8" }
          : { background: "var(--surface-alt)", color: "var(--dim)" }}>
      <span aria-hidden="true" className="mr-1.5 font-bold">{kind === "del" ? "−" : kind === "add" ? "+" : "·"}</span>
      {text}
    </p>
  );
  const out: ReactNode[] = [];
  lines.forEach((line, i) => {
    const arrow = line.split(/\s*(?:→|->|改为|改成)\s*/);
    if (arrow.length === 2 && arrow[0] && arrow[1]) {
      out.push(row("del", arrow[0].replace(/^(原|改前|旧)[：:]\s*/, ""), `${i}d`));
      out.push(row("add", arrow[1].replace(/^(新|改后)[：:]\s*/, ""), `${i}a`));
    } else if (/^[-−]/.test(line)) out.push(row("del", line.replace(/^[-−]\s*/, ""), `${i}`));
    else if (/^\+/.test(line)) out.push(row("add", line.replace(/^\+\s*/, ""), `${i}`));
    else if (/^(原|改前|旧)[：:]/.test(line)) out.push(row("del", line.replace(/^(原|改前|旧)[：:]\s*/, ""), `${i}`));
    else if (/^(新|改后)[：:]/.test(line)) out.push(row("add", line.replace(/^(新|改后)[：:]\s*/, ""), `${i}`));
    else out.push(row("plain", line, `${i}`));
  });
  return (
    <div aria-label={`改后差异 Diff：${diff}`} className="mt-1.5 flex flex-col gap-1">
      <p className="text-[11px] font-semibold text-[var(--dim)]">改后差异 Diff（红=删掉的旧文，绿=改后的新文）</p>
      {out}
    </div>
  );
}

/** 打回面板：顶部整行「无理由」一键打回，下面原因标签可选、点一个定向返工，不用打字。审核卡与文章卡共用。 */
function RejectTags({
  article,
  pending,
  onReject,
  onCancel,
}: {
  article: Article;
  pending: boolean;
  onReject: (tag: (typeof REJECT_TAGS)[number]["tag"]) => void;
  onCancel: () => void;
}) {
  return (
    <div aria-label={`打回：${article.title}（点一个立即打回，可无理由）`}
      className="rounded-2xl border-2 bg-[var(--surface)] p-3" style={{ borderColor: "var(--accent)" }}>
      <p className="text-[15px] font-bold" style={{ color: "var(--accent)" }}>
        ✕ 打回这篇 — 点一个立即打回，不用打字
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {REJECT_TAGS.map(({ tag, dest }) => (
          <button key={tag} type="button" disabled={pending}
            onClick={() => onReject(tag)}
            aria-label={tag === "无理由" ? `无理由打回，${dest}` : `打回原因 ${tag}，${dest}`}
            className={`rounded-2xl border bg-[var(--surface-alt)] px-3 py-3 text-left disabled:opacity-50${tag === "无理由" ? " col-span-2" : ""}`}
            style={{ borderColor: "var(--accent)" }}>
            <span className="block text-[15px] font-bold">✕ {tag}</span>
            <span className="block text-xs text-[var(--dim)]">{dest}</span>
          </button>
        ))}
      </div>
      <button type="button" onClick={onCancel}
        className="mt-2 rounded-full border border-[var(--border)] px-4 py-1.5 text-sm">取消，不打回了</button>
    </div>
  );
}

/** 文章卡上的醒目打回入口：没进人工审核的稿子也能直接打回，不用先点进详情找。 */
function ArticleRejectButton({
  article,
  invalidate,
  setNotice,
  onReviewed,
  open: openProp,
  onOpenChange,
}: {
  article: Article;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onReviewed: (id: number, detail: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [openInner, setOpenInner] = useState(false);
  const open = openProp ?? openInner;
  const setOpen = (v: boolean) => { setOpenInner(v); onOpenChange?.(v); };
  const review = useMutation({
    mutationFn: (args: Parameters<typeof api.reviewArticle>[0]) => api.reviewArticle(args),
    onSuccess: ({ detail }) => { setOpen(false); invalidate(); onReviewed(article.id, detail); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "打回失败"),
  });
  return (
    <>
      <button type="button" disabled={review.isPending} onClick={() => setOpen(!open)} aria-expanded={open}
        aria-label={`打回这篇：${article.title}，点开一键打回，可无理由`}
        className="ml-auto shrink-0 rounded-full bg-[var(--accent)] px-5 py-2.5 text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-50">
        ✕ 打回这篇
      </button>
      {open && (
        <div className="basis-full">
          <RejectTags article={article} pending={review.isPending}
            onReject={(tag) => review.mutate({ id: article.id, decision: "reject", reasonTag: tag })}
            onCancel={() => setOpen(false)} />
        </div>
      )}
    </>
  );
}

/* 人工审核卡（一屏一卡）：首屏封面+标题、质检一行、骨架快读；通过/打回底部固定栏，
   卡片滚出视口时固定栏自动隐藏，不遮下面文章列表。全部信息可展开，不截断。 */
function ReviewCard({
  article,
  data,
  invalidate,
  setNotice,
  onOpen,
  onDirtyChange,
  onReviewed,
  onSwipe,
}: {
  article: Article;
  data: State;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onOpen: (id: number) => void;
  onDirtyChange: (id: number, dirty: boolean) => void;
  onReviewed: (id: number, detail: string) => void;
  onSwipe: (dir: 1 | -1) => void;
}) {
  const [title, setTitle] = useState(article.title);
  const [summary, setSummary] = useState(article.summary);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [barVisible, setBarVisible] = useState(true);
  const cardRef = useRef<HTMLElement>(null);
  const light = LIGHT_META[article.light];
  const toutiao = data.platformAccounts.find((a) => a.platform === "toutiao");
  const review = useMutation({
    mutationFn: (args: Parameters<typeof api.reviewArticle>[0]) => api.reviewArticle(args),
    onSuccess: ({ detail }) => { setRejectOpen(false); invalidate(); onReviewed(article.id, detail); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "审核失败"),
  });
  const saveInline = useMutation({
    mutationFn: () => api.updateArticle({
      id: article.id, title: title.trim() || article.title, body: article.body,
      summary, tone: article.tone, tags: article.tags,
    }),
    onSuccess: () => { invalidate(); setNotice("标题/摘要已保存"); },
    onError: () => setNotice("保存失败"),
  });
  const regenCover = useMutation({
    mutationFn: () => api.generateImage({ articleId: article.id, kind: "cover" }),
    onSuccess: () => { invalidate(); setNotice("封面已换一张"); },
    onError: () => setNotice("换封面失败"),
  });
  const inlineDirty = title !== article.title || summary !== article.summary;
  useEffect(() => { onDirtyChange(article.id, inlineDirty); }, [article.id, inlineDirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(article.id, false), [article.id, onDirtyChange]);
  // 底部固定栏只在审核卡在视口内时显示，滚到文章列表不遮挡
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => setBarVisible(entries.some((e) => e.isIntersecting)),
      { rootMargin: "-72px 0px 0px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const blockers = reviewBlockers(article);
  const skeleton = skeletonLines(article.body);
  const qcOneLine = article.qcRed
    ? `质检红项：${cleanSummary(article.qcRed)}`
    : article.qcVerdict
      ? `质检：${cleanSummary(article.qcVerdict)}`
      : "质检：待质检（详情里跑质检）";
  const [approving, setApproving] = useState(false);
  const approve = async () => {
    if (blockers.length || approving) return;
    setApproving(true);
    try {
      // 一键过前自动保存内联标题/摘要改动，不丢编辑
      if (inlineDirty) await saveInline.mutateAsync();
      await review.mutateAsync({ id: article.id, decision: "approve" });
    } catch {
      // 错误已由 mutation onError 提示
    } finally {
      setApproving(false);
    }
  };
  // 快捷键：a 一键过、x 打回面板、j/k 下/上一篇（App 层派发，输入框里不触发）
  const approveRef = useRef(approve);
  approveRef.current = approve;
  useEffect(() => {
    const onKey = (e: Event) => {
      const action = (e as CustomEvent<string>).detail;
      if (action === "approve") void approveRef.current();
      else if (action === "reject") setRejectOpen((v) => !v);
      else if (action === "next") onSwipe(1);
      else if (action === "prev") onSwipe(-1);
    };
    window.addEventListener("review-shortcut", onKey);
    return () => window.removeEventListener("review-shortcut", onKey);
  }, [onSwipe]);
  // 手势：卡上左右滑切上一篇/下一篇（不决定），不触发页签滑动
  const swipeRef = useRef<{ x: number; y: number } | null>(null);
  const onCardTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    const target = e.target as HTMLElement;
    swipeRef.current = t && !target.closest("input, textarea, select, button, [data-noswipe]")
      ? { x: t.clientX, y: t.clientY } : null;
  };
  const onCardTouchEnd = (e: TouchEvent) => {
    const startPos = swipeRef.current;
    swipeRef.current = null;
    const t = e.changedTouches[0];
    if (!startPos || !t) return;
    const dx = t.clientX - startPos.x;
    const dy = t.clientY - startPos.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    e.stopPropagation();
    onSwipe(dx < 0 ? 1 : -1);
  };
  const greenFast = article.light === "green" && blockers.length === 0;
  return (
    <article ref={cardRef} aria-label={`待审核：${article.title}${greenFast ? "（绿灯快审，可直接一键过）" : ""}`}
      onTouchStart={onCardTouchStart} onTouchEnd={onCardTouchEnd}
      className="rounded-[var(--radius)] border-2 bg-[var(--surface)] px-3.5 pt-3 pb-24" style={{ borderColor: light.color }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap" style={{ background: light.color, color: "#0a111f" }}>
          {light.label} · 待你审核
        </span>
        <span className="min-w-0 flex-1 text-xs leading-5 text-[var(--dim)]">{article.lightReason}</span>
      </div>
      {greenFast && (
        <p className="mt-2 rounded-xl px-3 py-2 text-xs font-semibold"
          style={{ background: "rgba(47,214,163,0.12)", color: "var(--green)" }}>
          ✓ 绿灯快审：选稿/配图/质检/复查全齐，扫一眼骨架就能一键过（快捷键 a，左右滑切篇）
        </p>
      )}
      {/* 首屏：封面锁 84px + 标题/摘要内联改（取消全宽大图） */}
      <div className="mt-2.5 flex gap-3">
        <div className="w-[84px] shrink-0">
          {article.coverUrl ? (
            <img src={article.coverUrl} alt={`《${article.title}》封面`} className="aspect-[16/10] w-full rounded-xl object-cover" />
          ) : (
            <div className="flex aspect-[16/10] w-full items-center justify-center rounded-xl bg-[var(--surface-alt)] text-xs" style={{ color: "var(--accent)" }}>无封面·红灯</div>
          )}
          <button type="button" disabled={regenCover.isPending} onClick={() => regenCover.mutate()}
            aria-label="换封面" className="mt-1.5 w-full rounded-full border border-[var(--border)] px-2 text-xs disabled:opacity-50">
            {regenCover.isPending ? "换图中…" : "换封面"}
          </button>
        </div>
        <div className="min-w-0 flex-1">
          <label className="sr-only" htmlFor={`review-title-${article.id}`}>审核标题（可内联改）</label>
          <textarea id={`review-title-${article.id}`} value={title} {...FIELDS.updateArticle.title} rows={2}
            onChange={(e) => setTitle(e.target.value)}
            className="font-song w-full rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-1.5 text-[17px] leading-snug font-bold" />
          <label className="sr-only" htmlFor={`review-summary-${article.id}`}>审核摘要（可内联改）</label>
          <textarea id={`review-summary-${article.id}`} value={summary} {...FIELDS.updateArticle.summary} rows={2}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="摘要（3 行看完）"
            className="mt-1.5 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-1.5 text-[15px] leading-[22px]" />
          {inlineDirty && (
            <button type="button" disabled={saveInline.isPending} onClick={() => saveInline.mutate()}
              className="mt-1.5 rounded-full bg-[var(--blue)] px-4 text-xs font-medium text-[#0a111f] disabled:opacity-50">
              保存标题/摘要改动
            </button>
          )}
        </div>
      </div>
      {article.images.length > 0 ? (
        <div className="mt-2 flex gap-1.5" aria-label={`内页图 ${article.images.length} 张`}>
          {article.images.slice(0, 8).map((img) => (
            <img key={img.id} src={img.url} alt="内页配图缩略" className="aspect-[16/10] w-[calc(12.5%-6px)] min-w-9 rounded-md object-cover" />
          ))}
          <span className="self-center text-[11px] whitespace-nowrap text-[var(--dim)]">内页 {article.images.length} 张</span>
        </div>
      ) : (
        <p className="mt-2 text-xs" style={{ color: "var(--accent)" }}>无内页图（套图需 1 封面+3~8 内页）</p>
      )}
      {/* 质检一行：红项优先，一行扫完；全文在下方展开 */}
      <p aria-label={qcOneLine} className="mt-2.5 truncate rounded-xl bg-[var(--surface-alt)] px-3 py-2 text-xs leading-5 font-medium"
        style={{ color: article.qcRed ? "var(--accent)" : undefined }}>
        <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: light.color }} />
        {qcOneLine}
      </p>
      {/* 骨架快读：小标题+每节首句 */}
      {skeleton.length > 0 && (
        <div aria-label="骨架快读（小标题与每节首句）" className="mt-2.5">
          <p className="text-[11px] font-semibold text-[var(--dim)]">骨架快读 · {wordCount(article.body)} 字</p>
          <ol className="mt-1 flex flex-col gap-1">
            {skeleton.map((s, i) => (
              <li key={i} className="flex gap-2 text-[15px] leading-6">
                <span className="shrink-0 font-bold" style={{ color: "var(--blue)" }}>{i + 1}</span>
                <span className="min-w-0">
                  <span className="font-semibold">{s.heading}</span>
                  {s.first && <span className="text-[var(--dim)]"> — {s.first}</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {blockers.length > 0 && (
        <p role="alert" className="mt-2.5 rounded-xl border px-3 py-1.5 text-xs leading-5 font-medium"
          style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>
          一键过被拦：{[...new Set(blockers)].join("；")}，先修或打回。
        </p>
      )}
      <button type="button" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}
        className="mt-2.5 rounded-full border border-[var(--border)] px-4 py-1.5 text-xs text-[var(--dim)]">
        {showAll ? "收起全部信息" : "展开全部信息（选稿/复查/质检全文/发布/AI披露）"}
      </button>
      {showAll && (
        <dl className="mt-2 flex flex-col gap-1 text-xs leading-5">
          <div className="flex gap-1"><dt className="shrink-0 font-medium">自动：</dt>
            <dd className="min-w-0 break-words whitespace-pre-wrap text-[var(--dim)]">
              选稿{article.geminiPickReason ? `：${article.geminiPickReason}` : "未完成"} · 复查{article.geminiReviewStatus === "pass" ? `通过${article.geminiReviewReason ? `：${article.geminiReviewReason}` : ""}` : article.geminiReviewStatus === "revise" ? `需改：${article.geminiReviewReason}` : "未完成"}
            </dd></div>
          {article.geminiReviewDiff && <DiffView diff={article.geminiReviewDiff} />}
          <div className="flex gap-1"><dt className="shrink-0 font-medium" style={{ color: article.qcRed ? "var(--accent)" : undefined }}>Muse 质检{article.qcRed ? "红项" : ""}：</dt>
            <dd className="min-w-0 break-words whitespace-pre-wrap text-[var(--dim)]">{article.qcRed || article.qcVerdict || "待质检"}</dd></div>
          <div className="flex gap-1"><dt className="shrink-0 font-medium">发布/AI披露：</dt>
            <dd className="min-w-0 break-words whitespace-pre-wrap text-[var(--dim)]">
              {article.publishPlan || "头条首发，72 小时后同步、另备不同稿"}
              {toutiao ? `（头条${loginDisplay(toutiao).label}，通过后入队待主任务发布、主任务上传到头条，不用手动发）` : "（通过后入队待主任务发布、主任务上传到头条，不用手动发）"}；
              不标 AI 辅助生成，仅强制弹声明且图为 AI 生成时勾图片 AI 生成。
            </dd></div>
        </dl>
      )}
      {/* 底部固定通过/打回：卡在视口内恒显；打回面板从底部升起 */}
      {barVisible && (
        <div className="fixed inset-x-0 bottom-0 z-30" data-noswipe>
          <div className="mx-auto w-full max-w-3xl px-4 pb-safe">
            {rejectOpen && (
              <div className="mb-2 max-h-[62vh] overflow-y-auto rounded-2xl shadow-[0_-6px_24px_rgba(0,0,0,0.45)]">
                <RejectTags article={article} pending={review.isPending}
                  onReject={(tag) => review.mutate({ id: article.id, decision: "reject", reasonTag: tag })}
                  onCancel={() => setRejectOpen(false)} />
              </div>
            )}
            <div aria-label="审核操作（底部固定）"
              className="mb-3 flex gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-[0_-6px_24px_rgba(0,0,0,0.45)]">
              <button type="button" disabled={approving || review.isPending || blockers.length > 0}
                onClick={approve}
                aria-label={blockers.length ? `一键通过被拦：${blockers.join("；")}` : `通过并入队待主任务发布：${article.title}${inlineDirty ? "（先自动保存标题/摘要改动）" : ""}，不用手动发`}
                className="flex-1 rounded-full py-3 text-[15px] font-bold text-[#0a111f] disabled:opacity-40" style={{ background: "var(--green)" }}>
                {approving || review.isPending ? "处理中…" : blockers.length ? "一键过（被拦）" : inlineDirty ? "✓ 保存、通过并入队待主任务发布" : "✓ 通过并入队待主任务发布"}
              </button>
              <button type="button" onClick={() => setRejectOpen(!rejectOpen)} aria-expanded={rejectOpen}
                aria-label={`打回这篇：${article.title}，点开一键打回，可无理由`}
                className="flex-1 rounded-full bg-[var(--accent)] py-3 text-[15px] font-bold text-[var(--on-accent)]">
                ✕ 打回这篇
              </button>
              <button type="button" onClick={() => onOpen(article.id)}
                className="rounded-full border border-[var(--border)] px-3.5 text-sm text-[var(--dim)]">详情</button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

/** 完成态按事件结论判定：待回填/需改/红项/缺图一律黄点，不因阶段已越过就打绿勾。 */
function stageState(article: Article, meta: (typeof STAGE_META)[number], idx: number): "done" | "pending" | "current" | "todo" {
  // 草稿先行：写稿/配图/质检/复查/人工审核一律不打绿勾，旧结论不追认
  if (isDraftFirst(article) && ["write", "image", "qc", "gemini_review", "human_review"].includes(meta.key))
    return "pending";
  const events = article.events.filter((e) => e.stage === meta.key);
  const last = events[events.length - 1];
  const currentIdx = STAGE_META.findIndex((x) => x.key === article.stage);
  if (meta.key === "retro" && (article.retroNote || article.retroMetrics)) return "done";
  if (meta.key === "publish" && article.slots.some(isValidPublished)) return "done";
  if (meta.key === "human_review" && (article.humanReviewStatus === "approved" || article.humanReviewStatus === "exempt")) return "done";
  if (last) {
    const v = last.verdict.replace(/无红项/g, "");
    // 发布步：主任务发布中/平台审核中是进行中，被拦/失败是待处理，真发了才算完成
    if (meta.key === "publish") {
      if (/主任务发布失败|自动发布失败|待主任务发布被拦|自动发布被拦/.test(v)) return "pending";
      if (/待主任务发布|主任务发布中|主任务已领取|自动发布已派发|自动发布中|平台审核中|待自动发布|待发布/.test(v)) return "current";
      if (/已由主任务发布|已自动发布|真实发布/.test(v)) return "done";
    }
    if (/人工审核通过|复查通过|质检通过|免审|全自动直发/.test(v) && !/需改|红项|打回|未通过|排队|被拦/.test(v))
      return "done";
    if (/待回填|待人工|待重试|待处理|待质检|待配图|未完成|进行中|缺失|仍缺|无配图|需改|红项|打回|停发|未确认|还缺|停在|未配|待[^，。]*回填/.test(v))
      return "pending";
    if (/通过|完成|已|选中|记录|新建|免审|真实发布/.test(v)) return "done";
  }
  if (idx === currentIdx) return "current";
  if (idx < currentIdx) return "pending"; // 已越过但无完成证据，不打绿勾
  return "todo";
}

/* 九步流水线时间线：每步处理方/时间/结论一行，点开看证据 */
function Timeline({ article }: { article: Article }) {
  const [open, setOpen] = useState<string | null>(null);
  const currentIdx = STAGE_META.findIndex((x) => x.key === article.stage);
  return (
    <div aria-label="九步流水线时间线" className="mt-2 flex flex-col">
      {STAGE_META.map((meta, idx) => {
        const events = article.events.filter((e) => e.stage === meta.key);
        const last = events[events.length - 1];
        const isCurrent = idx === currentIdx;
        const state = stageState(article, meta, idx);
        const done = state === "done";
        return (
          <div key={meta.key} className="border-t border-[var(--border)] first:border-t-0">
            <button type="button" aria-expanded={open === meta.key}
              aria-label={`流水线第${idx + 1}步 ${meta.label}，${done ? "已完成" : state === "pending" ? "待回填/待处理" : isCurrent ? "进行中" : "待处理"}，${last?.verdict ?? ""}`}
              onClick={() => setOpen(open === meta.key ? null : meta.key)}
              className="flex w-full items-center gap-2.5 py-2 text-left">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                style={{
                  background: done ? "var(--green)" : state === "pending" || isCurrent ? "var(--amber)" : "var(--surface-alt)",
                  color: done || state === "pending" || isCurrent ? "#0a111f" : "var(--dim)",
                }}>{done ? "✓" : state === "pending" ? "!" : idx + 1}</span>
              <span className="w-[76px] shrink-0 text-sm font-semibold whitespace-nowrap">{meta.label}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-[var(--dim)]">
                {last ? `${last.actor} · ${last.verdict}` : isCurrent ? `${meta.actor} · ${meta.key === "publish" ? "主任务发布中" : "进行中"}` : `${meta.actor} · 待处理`}
              </span>
              <span className="shrink-0 text-xs whitespace-nowrap text-[var(--dim)]">
                {last ? fmtRelative(last.createdAt) : ""}
              </span>
            </button>
            {open === meta.key && (
              <div className="pb-2.5 pl-9 text-xs leading-5 text-[var(--dim)]">
                {events.length === 0 && <p>暂无记录{isCurrent ? "，当前停在这一步" : ""}。</p>}
                {events.map((e) => (
                  <p key={e.id} className="whitespace-pre-wrap break-words">
                    {fmtDate(e.createdAt)} · {e.actor} · {e.verdict}
                    {e.evidence ? `\n证据：${e.evidence}` : ""}
                  </p>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function WritingTab({
  data,
  selectedId,
  onSelect,
  onGoPlatform,
  onGoTab,
  onDirtyChange,
  invalidate,
  setNotice,
}: {
  data: State;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  onGoPlatform: () => void;
  onGoTab: (tab: Tab) => void;
  onDirtyChange: (dirty: boolean) => void;
  invalidate: () => void;
  setNotice: (s: string) => void;
}) {
  const create = useMutation({
    mutationFn: () => api.createArticle({ title: "未命名文章", body: "" }),
    onSuccess: ({ id }) => {
      invalidate();
      onSelect(id);
    },
    onError: () => setNotice("新建失败，请重试"),
  });
  const [detailDirty, setDetailDirty] = useState(false);
  const [reviewDirty, setReviewDirty] = useState<Record<number, boolean>>({});
  const reportReviewDirty = useCallback((id: number, d: boolean) => {
    setReviewDirty((prev) => (prev[id] === d ? prev : { ...prev, [id]: d }));
  }, []);
  const anyDirty = detailDirty || Object.values(reviewDirty).some(Boolean);
  useEffect(() => { onDirtyChange(anyDirty); }, [anyDirty, onDirtyChange]);
  // 一屏一卡：审核队列只显示当前一张，可跳过看下一篇（不决定）
  const [reviewIdx, setReviewIdx] = useState(0);
  // 5 秒撤销：通过/打回后底部撤销条倒计时，点撤销恢复审核前状态
  const [undo, setUndo] = useState<{ id: number; detail: string; expiresAt: number } | null>(null);
  const [undoLeft, setUndoLeft] = useState(0);
  const onReviewed = useCallback((id: number, detail: string) => {
    setUndo({ id, detail, expiresAt: Date.now() + 5000 });
  }, []);
  useEffect(() => {
    if (!undo) return;
    const tick = () => {
      const left = Math.ceil((undo.expiresAt - Date.now()) / 1000);
      setUndoLeft(left);
      if (left <= 0) setUndo(null);
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [undo]);
  const undoReview = useMutation({
    mutationFn: (id: number) => api.undoReview({ id }),
    onSuccess: ({ detail }) => { setUndo(null); invalidate(); setNotice(detail); },
    onError: (e) => { setUndo(null); setNotice(e instanceof Error ? e.message : "撤销失败"); },
  });
  const [rejectOpenId, setRejectOpenId] = useState<number | null>(null);
  const cardSwipeRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const swipeAtRef = useRef(0);
  const [batchApproving, setBatchApproving] = useState(false);
  const auto = data.settings.autoEnabled;
  const queue = pendingReview(data);
  const greenQueue = queue.filter((a) => a.light === "green" && reviewBlockers(a).length === 0);
  const batchApproveGreen = async () => {
    if (batchApproving || greenQueue.length === 0) return; // 防连点
    setBatchApproving(true);
    let ok = 0;
    let lastId = 0;
    for (const a of greenQueue) {
      try { await api.reviewArticle({ id: a.id, decision: "approve" }); ok++; lastId = a.id; }
      catch { /* 单篇被拦跳过，最后统一报数 */ }
    }
    setBatchApproving(false);
    invalidate();
    if (ok > 0) onReviewed(lastId, `绿灯快审：${ok}/${greenQueue.length} 篇一键过，主任务发布中`);
    setNotice(ok === greenQueue.length
      ? `绿灯 ${ok} 篇全部一键过，主任务发布中，不用手动发`
      : `绿灯快审过了 ${ok}/${greenQueue.length} 篇，其余被服务端拦下，看卡面原因`);
  };
  const autoRun = useMutation({
    mutationFn: (articleId: number) => api.autoRunArticle({ articleId }),
    onSuccess: ({ detail }) => { invalidate(); setNotice(detail); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "全自动运行失败，点重试"),
  });
  const autoBatch = useMutation({
    mutationFn: (batchId: number) => api.autoResolveBatch({ batchId }),
    onSuccess: ({ detail, articleId }) => { invalidate(); setNotice(detail); onSelect(articleId); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "全自动选稿失败，点重试"),
  });
  const todos = todoItems(data);
  const pendingBatches = data.batches.filter((b) => b.status === "pending");
  const todoTotal = todos.length + pendingBatches.length;
  const otherTodos = todos.filter((t) => !queue.some((a) => a.id === t.article.id));
  const running = data.tasks.filter((t) => t.status === "running").length;
  const loginExpired = loginExpiredAccounts(data);
  const loginPending = loginPendingAccounts(data);
  const todayPublished = todayToutiaoPublished(data);
  return (
    <section className="pt-3 pb-6">
      <div aria-label="首屏状态条" className="grid grid-cols-4 gap-1.5">
        <button type="button" onClick={() => document.getElementById(queue.length ? "review-queue" : "todo-list")?.scrollIntoView({ behavior: "smooth" })}
          aria-label={data.settings.reviewEnabled
            ? `待你处理 ${todoTotal} 项（含待审核与未跑完的稿，点直达）`
            : `未跑完 ${todoTotal} 项（系统自动补完入队，不用你审核，点直达）`}
          className="rounded-2xl border px-1 py-2 text-center" style={{ borderColor: todoTotal ? "var(--amber)" : "var(--border)", background: "var(--surface)" }}>
          <span className="block text-[17px] leading-6 font-bold" style={{ color: todoTotal ? "var(--amber)" : undefined }}>{todoTotal}</span>
          <span className="block text-[11px] whitespace-nowrap text-[var(--dim)]">{data.settings.reviewEnabled ? "待你处理" : "未跑完"}</span>
        </button>
        <button type="button" onClick={() => onGoTab("tasks")} aria-label={`运行中 ${running} 个任务，点去任务页`}
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-1 py-2 text-center">
          <span className="block text-[17px] leading-6 font-bold">{running}</span>
          <span className="block text-[11px] whitespace-nowrap text-[var(--dim)]">运行中</span>
        </button>
        <button type="button" onClick={() => onGoTab("publish")} aria-label={`今日已发布头条 ${todayPublished} 篇，点去发布页`}
          className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-1 py-2 text-center">
          <span className="block text-[17px] leading-6 font-bold" style={{ color: "var(--green)" }}>{todayPublished}</span>
          <span className="block text-[11px] whitespace-nowrap text-[var(--dim)]">今日头条已发</span>
        </button>
        <button type="button" onClick={onGoPlatform}
          aria-label={`登录失效 ${loginExpired.length} 个平台${loginPending.length ? `，登录待确认 ${loginPending.length} 个` : ""}，点去平台页`}
          className="rounded-2xl border px-1 py-2 text-center"
          style={{ borderColor: loginExpired.length ? "var(--accent)" : loginPending.length ? "var(--amber)" : "var(--border)", background: "var(--surface)" }}>
          <span className="block text-[17px] leading-6 font-bold"
            style={{ color: loginExpired.length ? "var(--accent)" : loginPending.length ? "var(--amber)" : undefined }}>
            {loginExpired.length || loginPending.length}
          </span>
          <span className="block text-[11px] whitespace-nowrap text-[var(--dim)]">
            {loginExpired.length ? "登录失效" : loginPending.length ? "登录待确认" : "登录正常"}
          </span>
        </button>
      </div>
      {loginExpired.length > 0 && (
        <button type="button" onClick={onGoPlatform}
          className="mt-2 w-full truncate rounded-2xl border px-3 py-2 text-left text-xs leading-5 font-medium"
          style={{ borderColor: "var(--accent)", color: "var(--accent)", background: "var(--surface)" }}
          title={`${loginExpired.map(loginStateLabel).join("、")}，真发布停发不假发，去平台页确认`}>
          ⚠ {loginExpired.map(loginStateLabel).join("、")}，真发布停发不假发，去平台页确认 →
        </button>
      )}
      {loginPending.length > 0 && (
        <button type="button" onClick={onGoPlatform}
          className="mt-2 w-full truncate rounded-2xl border px-3 py-2 text-left text-xs leading-5 font-medium"
          style={{ borderColor: "var(--amber)", color: "var(--amber)", background: "var(--surface)" }}
          title={`${loginPending.map(loginStateLabel).join("、")}，未失效，在平台页确认已登录后主任务上传发布`}>
          {loginPending.map(loginStateLabel).join("、")}，未失效，确认已登录后主任务上传发布 →
        </button>
      )}
      {(otherTodos.length > 0 || pendingBatches.length > 0) && (
        <div id="todo-list" style={{ scrollMarginTop: "calc(var(--app-header-h, 104px) + 8px)" }} aria-label="未跑完清单（点全自动跑完，不用复制）" className="mt-3 rounded-2xl border border-[var(--amber)] bg-[var(--surface)] px-3.5 py-2.5">
          <p className="text-sm font-semibold" style={{ color: "var(--amber)" }}>
            还没跑完 {otherTodos.length + pendingBatches.length} 项
            <span className="ml-1 text-xs font-normal text-[var(--dim)]">不用你复制处理，点「全自动跑完」系统自己选稿/写稿/配图/质检/复查</span>
          </p>
          <div className="mt-1.5 flex flex-col">
            {otherTodos.map(({ article, reasons }) => {
              const isRunning = data.tasks.some((t) => t.status === "running" && t.articleId === article.id);
              const rejected = article.humanReviewStatus === "rejected";
              return (
              <div key={article.id} className="flex items-center gap-2 border-t border-[var(--border)] py-2 first:border-t-0">
                <button type="button" onClick={() => onSelect(article.id)}
                  aria-label={`查看文章：${article.title}，${reasons.join("、")}`}
                  className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-medium">{article.title}</span>
                  <span className="block text-xs" style={{ color: "var(--amber)" }}>{reasons.join(" · ")}</span>
                </button>
                <button type="button"
                  disabled={autoRun.isPending || isRunning}
                  onClick={() => autoRun.mutate(article.id)}
                  aria-label={`${rejected ? "全自动返工" : "全自动跑完"}：${article.title}，系统自动选稿写稿配图质检复查，不用复制`}
                  className="shrink-0 rounded-full bg-[var(--amber)] px-3.5 py-2 text-xs font-bold text-[#0a111f] disabled:opacity-50">
                  {isRunning || (autoRun.isPending && autoRun.variables === article.id)
                    ? "全自动运行中…"
                    : rejected ? "▶ 全自动返工" : "▶ 全自动跑完"}
                </button>
              </div>
              );
            })}
            {pendingBatches.map((b) => (
              <div key={b.id} className="flex items-center gap-2 border-t border-[var(--border)] py-2 first:border-t-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">选稿候选 {b.topicIds.length} 条待选</span>
                  <span className="block text-xs" style={{ color: "var(--amber)" }}>{fmtDate(b.createdAt)} 交的候选，系统自动选 1 条并写完</span>
                </span>
                <button type="button" disabled={autoBatch.isPending}
                  onClick={() => autoBatch.mutate(b.id)}
                  aria-label="全自动处理这批选稿候选，系统自动选一条并写完，不用复制"
                  className="shrink-0 rounded-full bg-[var(--amber)] px-3.5 py-2 text-xs font-bold text-[#0a111f] disabled:opacity-50">
                  {autoBatch.isPending ? "全自动运行中…" : "▶ 全自动处理"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {queue.length > 0 && (() => {
        const idx = Math.min(reviewIdx, queue.length - 1);
        const current = queue[idx]!;
        const currentDirty = Boolean(reviewDirty[current.id]);
        return (
        <div id="review-queue" style={{ scrollMarginTop: "calc(var(--app-header-h, 104px) + 8px)" }} aria-label="人工审核专区（一屏一卡）" className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-song text-[17px] font-bold">
              人工审核（你打开的，默认关） <span className="text-sm font-normal text-[var(--dim)]">第 {idx + 1} / 共 {queue.length} 篇 · 平台页关掉审核就是全自动入队主任务发布</span>
            </h2>
            {greenQueue.length > 1 && (
              <button type="button" disabled={batchApproving} onClick={() => void batchApproveGreen()}
                aria-label={`绿灯快审：${greenQueue.length} 篇绿灯无拦截，全部一键过`}
                className="rounded-full px-4 py-1.5 text-xs font-bold text-[#0a111f] disabled:opacity-50"
                style={{ background: "var(--green)" }}>
                {batchApproving ? "快审中…" : `✓ 绿灯 ${greenQueue.length} 篇全过`}
              </button>
            )}
            {queue.length > 1 && (
              <span className="ml-auto flex items-center gap-1.5">
                <button type="button" disabled={idx === 0 || currentDirty}
                  onClick={() => setReviewIdx(idx - 1)}
                  aria-label={currentDirty ? "有未保存的标题/摘要改动，先保存再切卡" : "上一篇待审（不决定）"}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs disabled:opacity-40">
                  ← 上一篇
                </button>
                <button type="button" disabled={idx >= queue.length - 1 || currentDirty}
                  onClick={() => setReviewIdx(idx + 1)}
                  aria-label={currentDirty ? "有未保存的标题/摘要改动，先保存再切卡" : "下一篇待审（跳过这篇，不决定）"}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs disabled:opacity-40">
                  下一篇 →
                </button>
              </span>
            )}
          </div>
          {currentDirty && queue.length > 1 && (
            <p className="mt-1 text-xs" style={{ color: "var(--amber)" }}>标题/摘要有未保存改动，保存后才能切到下一篇。</p>
          )}
          <div className="mt-2.5">
            <ReviewCard key={current.id} article={current} data={data} invalidate={invalidate}
              setNotice={setNotice} onOpen={(id) => onSelect(id)} onDirtyChange={reportReviewDirty}
              onReviewed={onReviewed}
              onSwipe={(dir) => {
                if (currentDirty) { setNotice("标题/摘要有未保存改动，保存后才能切篇"); return; }
                const next = Math.min(queue.length - 1, Math.max(0, idx + dir));
                if (next !== idx) setReviewIdx(next);
                else setNotice(dir > 0 ? "已经是最后一篇待审" : "已经是第一篇待审");
              }} />
            <p className="mt-1.5 truncate text-center text-xs text-[var(--dim)]" title="手势：卡上左右滑切篇 · 快捷键 a 一键过 / x 打回 / j·k 切篇 / 1-5 切页签 / ? 看全部">
              手势：卡上左右滑切篇 · 快捷键 a 一键过 / x 打回 / j·k 切篇 / 1-5 切页签 / ? 看全部
            </p>
          </div>
        </div>
        );
      })()}
      {undo && undoLeft > 0 && (
        <div role="status" aria-label={`审核决定已生效，${undoLeft} 秒内可撤销`} data-noswipe
          className="fixed inset-x-0 z-40" style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 96px)" }}>
          <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-4">
            <p className="min-w-0 flex-1 rounded-2xl bg-[var(--text)] px-3.5 py-2.5 text-xs leading-5 text-[var(--bg)] shadow-lg">
              {undo.detail}
            </p>
            <button type="button" disabled={undoReview.isPending}
              onClick={() => undoReview.mutate(undo.id)}
              aria-label={`撤销刚才的审核决定（还剩 ${undoLeft} 秒）`}
              className="shrink-0 rounded-full bg-[var(--amber)] px-5 py-3 text-[15px] font-bold text-[#0a111f] shadow-lg disabled:opacity-50">
              {undoReview.isPending ? "撤销中…" : `撤销 ${undoLeft}s`}
            </button>
          </div>
        </div>
      )}
      {queue.length === 0 && todoTotal === 0 && data.articles.length > 0 && (
        <p role="status" className="mt-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium"
          style={{ background: "rgba(47,214,163,0.10)", color: "var(--green)" }}>
          ✓ 没有未跑完的稿，全自动流水线干净（不用你审核）。去任务页跑下一篇，或等全自动排期。
        </p>
      )}
      <div className="flex h-9 items-center justify-between">
        <button
          type="button"
          onClick={onGoPlatform}
          aria-label={`全自动${auto ? "开" : "关"}，点击去平台页设置`}
          className="flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1 pr-2.5 pl-2 text-xs"
        >
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ background: auto ? "var(--green)" : "var(--dim)" }}
          />
          全自动{auto ? "开" : "关"}
          <ChevronRight size={13} className="text-[var(--dim)]" />
        </button>
        <span className="flex items-center gap-2">
          <span className="text-xs text-[var(--dim)]">共 {data.articles.length} 篇</span>
          <button type="button" aria-label="新建文章" disabled={create.isPending}
            onClick={() => create.mutate()}
            className="flex items-center gap-1 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-medium text-[var(--on-accent)] disabled:opacity-50">
            <Plus size={15} /> 新建文章
          </button>
        </span>
      </div>

      {data.articles.length === 0 && (
        <div className="py-16 text-center">
          <PenLine size={36} className="mx-auto text-[var(--dim)]" />
          <p className="font-song mt-4 text-[17px]">还没有文章</p>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[var(--dim)]">
            三条路：任务页全自动跑一篇、选题页巡查挑一条全自动写、或自己新建一篇写。
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => onGoTab("tasks")}
              className="rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-[var(--on-accent)]">
              去任务页跑一篇
            </button>
            <button type="button" onClick={() => onGoTab("topics")}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm">
              去选题页巡查
            </button>
            <button type="button" disabled={create.isPending} onClick={() => create.mutate()}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm disabled:opacity-50">
              新建文章自己写
            </button>
          </div>
        </div>
      )}

      <div className="mt-2 flex flex-col gap-3">
        {data.articles.map((article) => {
          const selected = article.id === selectedId;
          const overall = overallStatus(article);
          return (
            <div key={article.id} className="flex flex-col gap-4">
              <article
                className="rounded-[var(--radius)] border bg-[var(--surface)] px-3.5 py-3"
                style={{ borderColor: selected ? "rgba(237,242,249,0.75)" : "var(--border-soft)" }}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  const target = e.target as HTMLElement;
                  cardSwipeRef.current = t && !target.closest("input, textarea, select, [data-noswipe]")
                    ? { id: article.id, x: t.clientX, y: t.clientY } : null;
                }}
                onTouchEnd={(e) => {
                  const startPos = cardSwipeRef.current;
                  cardSwipeRef.current = null;
                  const t = e.changedTouches[0];
                  if (!startPos || startPos.id !== article.id || !t) return;
                  const dx = t.clientX - startPos.x;
                  const dy = t.clientY - startPos.y;
                  if (Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
                  e.stopPropagation();
                  swipeAtRef.current = Date.now();
                  if (dx < 0) {
                    // 左滑：未过审直接打开打回面板
                    if (article.humanReviewStatus !== "approved" && article.humanReviewStatus !== "exempt"
                      && !article.slots.some(isValidPublished)) setRejectOpenId(article.id);
                    else setNotice("这篇已过审/已发布，不能打回");
                  } else if (!selected) onSelect(article.id);
                }}
              >
                <button
                  type="button"
                  className="block w-full text-left"
                  aria-label={`打开文章：${article.title}（左滑打回，右滑展开详情）`}
                  aria-expanded={selected}
                  onClick={() => { if (Date.now() - swipeAtRef.current < 350) return; onSelect(selected ? null : article.id); }}
                >
                  <span className="flex gap-3.5">
                    {article.coverUrl ? (
                      <img
                        src={article.coverUrl}
                        alt={`《${article.title}》封面`}
                        className="aspect-[16/10] w-[84px] shrink-0 self-start rounded-lg object-cover"
                      />
                    ) : (
                      <span className="flex aspect-[16/10] w-[84px] shrink-0 items-center justify-center self-start rounded-lg bg-[var(--surface-alt)] px-1 text-center text-[11px] text-[var(--dim)]">
                        无封面
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <h2 className="font-song line-clamp-2 text-[15px] leading-snug font-bold break-words">
                        {article.title}
                      </h2>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        <span aria-hidden="true" className="inline-block h-2 w-2 shrink-0 rounded-full"
                          style={{ background: LIGHT_META[article.light].color }} />
                        <span className="font-medium" style={{ color: overall.color }}>{overall.label}</span>
                        <span className="text-[var(--dim)]">{fmtRelative(article.updatedAt)}</span>
                        <span className="text-[var(--dim)]">
                          {STAGE_META.findIndex((x) => x.key === article.stage) + 1}/9 {stageLabel(article.stage)}
                        </span>
                        <span style={{ color: article.coverUrl && article.images.length >= 3 ? "var(--green)" : "var(--accent)" }}>
                          {article.coverUrl ? "封面✓" : "封面缺"} · 内页 {article.images.length}/3{article.images.length < 3 ? " 缺" : " ✓"}
                        </span>
                        {article.rejectReason && (
                          <span className="whitespace-nowrap" style={{ color: "var(--accent)" }}>打回：{article.rejectReason}</span>
                        )}
                        {isDraftFirst(article) && (
                          <span className="whitespace-nowrap" style={{ color: "var(--amber)" }}>草稿先行例外</span>
                        )}
                      </p>
                      <span className="mt-2 flex gap-1" aria-label={`流水线进度 ${stageLabel(article.stage)}`}>
                        {STAGE_META.map((m, i) => {
                          const st = stageState(article, m, i);
                          return (
                            <span key={m.key} title={`${m.label}：${st === "done" ? "已完成" : st === "pending" ? "待回填/待处理" : st === "current" ? "进行中" : "待处理"}`}
                              className="h-1 flex-1 rounded-full"
                              style={{ background: st === "done" ? "var(--green)" : st === "pending" || st === "current" ? "var(--amber)" : "var(--border)" }} />
                          );
                        })}
                      </span>
                      <p className="mt-1.5 line-clamp-2 text-[15px] leading-[22px] break-words text-[var(--dim)]">
                        {cleanSummary(article.summary) || cleanSummary(article.body).slice(0, 160) || "（暂无正文）"}
                      </p>
                    </span>
                  </span>
                </button>
                {article.humanReviewStatus !== "approved" && article.humanReviewStatus !== "exempt"
                  && !article.slots.some(isValidPublished) && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-[var(--dim)]">左滑卡片也能打回</span>
                    <ArticleRejectButton article={article} invalidate={invalidate} setNotice={setNotice}
                      onReviewed={onReviewed}
                      open={rejectOpenId === article.id}
                      onOpenChange={(v) => setRejectOpenId(v ? article.id : null)} />
                  </div>
                )}
              </article>
              {selected && (
                <ArticleDetail
                  key={article.id}
                  article={article}
                  data={data}
                  invalidate={invalidate}
                  setNotice={setNotice}
                  onDirtyChange={setDetailDirty}
                  onGoPublish={() => onGoTab("publish")}
                  onDeleted={() => onSelect(null)}
                />
              )}
            </div>
          );
        })}
      </div>

    </section>
  );
}

function ArticleDetail({
  article,
  data,
  invalidate,
  setNotice,
  onDirtyChange,
  onGoPublish,
  onDeleted,
}: {
  article: Article;
  data: State;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onGoPublish: () => void;
  onDeleted: () => void;
}) {
  const [title, setTitle] = useState(article.title);
  const [body, setBody] = useState(article.body);
  const [summary, setSummary] = useState(article.summary);
  const [tone, setTone] = useState(article.tone);
  const [tags, setTags] = useState(article.tags);
  const channel = article.channel;
  const qc = article.qc;
  const [titleError, setTitleError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [polishResult, setPolishResult] = useState<{ mode: string; text: string } | null>(null);
  const [imageKind, setImageKind] = useState<"cover" | "body">("cover");
  const [imagePrompt, setImagePrompt] = useState("");
  const [replaceTarget, setReplaceTarget] = useState<
    { kind: "cover" } | { kind: "body"; imageId: number; label: string } | null
  >(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const save = useMutation({
    mutationFn: () =>
      api.updateArticle({
        id: article.id,
        title: title.trim(),
        body,
        summary,
        tone,
        tags,
      }),
    onSuccess: () => {
      invalidate();
      setNotice("已保存");
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "保存失败"),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteArticle({ id: article.id }),
    onSuccess: () => {
      invalidate();
      onDeleted();
      setNotice("文章已删除");
    },
    onError: () => setNotice("删除失败"),
  });
  const genImage = useMutation({
    mutationFn: () =>
      api.generateImage({
        articleId: article.id,
        kind: replaceTarget ? replaceTarget.kind : imageKind,
        prompt: imagePrompt.trim() || undefined,
        replaceImageId:
          replaceTarget?.kind === "body" ? replaceTarget.imageId : undefined,
      }),
    onSuccess: () => {
      invalidate();
      setImagePrompt("");
      setNotice(replaceTarget ? "这一张已单独重绘" : "配图已生成");
      setReplaceTarget(null);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "生成配图失败"),
  });
  const upload = useMutation({
    mutationFn: async (file: File) => {
      const { dataBase64, mimeType } = await fileToBase64(file);
      return api.uploadImage({
        articleId: article.id,
        kind: replaceTarget ? replaceTarget.kind : imageKind,
        dataBase64,
        mimeType,
        replaceImageId:
          replaceTarget?.kind === "body" ? replaceTarget.imageId : undefined,
      });
    },
    onSuccess: () => {
      invalidate();
      setNotice(replaceTarget ? "这一张已单独替换" : "图片已上传");
      setReplaceTarget(null);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "上传失败"),
  });
  const deleteImage = useMutation({
    mutationFn: (imageId: number) => api.deleteImage({ imageId }),
    onSuccess: invalidate,
    onError: () => setNotice("删除配图失败"),
  });
  const removeCover = useMutation({
    mutationFn: () => api.removeCover({ articleId: article.id }),
    onSuccess: invalidate,
    onError: () => setNotice("移除封面失败"),
  });
  const fillSet = useMutation({
    mutationFn: () => api.fillImageSet({ articleId: article.id }),
    onSuccess: ({ detail }) => {
      invalidate();
      setNotice(detail);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "补齐套图失败"),
  });
  const polish = useMutation({
    mutationFn: (mode: "polish" | "shorten" | "expand" | "titles") =>
      api.aiPolish({ body, mode }),
    onSuccess: (result, mode) => setPolishResult({ mode, text: result.text }),
    onError: () => setNotice("质检建议生成失败"),
  });

  const autoRun = useMutation({
    mutationFn: () => api.autoRunArticle({ articleId: article.id }),
    onSuccess: ({ detail }) => { invalidate(); setNotice(detail); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "全自动运行失败，点重试"),
  });
  const runQc = useMutation({
    mutationFn: () => api.runQc({ articleId: article.id }),
    onSuccess: ({ detail }) => { invalidate(); setNotice(detail); },
    onError: () => setNotice("质检失败"),
  });
  const fieldsDirty = title !== article.title || body !== article.body || summary !== article.summary
    || tone !== article.tone || tags !== article.tags;
  const dirty = fieldsDirty || imagePrompt.trim() !== "";
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  const doSave = () => {
    if (!title.trim()) { setTitleError("标题不能为空"); return; }
    setTitleError("");
    save.mutate();
  };
  const overall = overallStatus(article);
  const imageCount = (article.coverUrl ? 1 : 0) + article.images.length;
  const pipeline = isPipelineArticle(article);
  const draftFirst = isDraftFirst(article);
  const bodyLocked = pipeline && (!article.geminiPickReason.trim() || draftFirst);
  const imageLocked = pipeline
    && (!article.geminiPickReason.trim() || !article.body.trim() || draftFirst);
  const inputCls =
    "mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-2.5";
  const labelCls = "mt-3.5 block text-[11px] text-[var(--dim)]";
  // 全自动处理区：缺哪步列哪步，点一个按钮系统跑完，不用复制回填
  const pickPending = pipeline && !article.geminiPickReason.trim();
  const draftPending = pipeline && (!article.body.trim() || draftFirst);
  const reviewPending = pipeline && !draftPending && article.geminiReviewStatus !== "pass";
  const rejected = article.humanReviewStatus === "rejected";
  const handlePending = pickPending || draftPending || reviewPending || rejected;
  const missingSteps = [
    pickPending ? "①选稿" : "",
    draftPending ? "②写稿" : "",
    reviewPending ? "③质检复查" : "",
    rejected && !pickPending && !draftPending && !reviewPending ? `打回返工·${article.rejectReason || "无理由"}` : "",
  ].filter(Boolean).join("、");
  const articleRunning = data.tasks.some((t) => t.status === "running" && t.articleId === article.id);

  const autoSection = (
    <div id={`handle-${article.id}`}
      style={{ scrollMarginTop: "calc(var(--app-header-h, 104px) + 56px)" }}
      aria-label={handlePending ? `全自动处理区：还差${missingSteps}` : "全自动结论"}
      className={handlePending
        ? "mt-3 rounded-2xl border border-[var(--amber)] bg-[var(--surface-alt)] p-3.5"
        : "mt-7"}>
      <h3 className="font-song text-[17px] font-bold">
        {handlePending ? "全自动处理 · 不用你复制" : "全自动结论"}
      </h3>
      {handlePending ? (
        <>
          <p className="mt-1.5 text-sm leading-6">
            还差 <b style={{ color: "var(--amber)" }}>{missingSteps}</b>。点下面按钮，系统自己选稿、写稿、配图、质检、复查，跑完进待主任务发布队列由主任务上传发布，不用你审核。
          </p>
          <button type="button"
            disabled={autoRun.isPending || articleRunning}
            onClick={() => autoRun.mutate()}
            aria-label={`全自动跑完这篇：${article.title}，系统自动选稿写稿配图质检复查，不用复制回填`}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--amber)] py-3 text-[15px] font-bold text-[#0a111f] disabled:opacity-50">
            <Play size={16} /> {articleRunning || autoRun.isPending ? "全自动运行中…（看任务进度）" : rejected ? "▶ 全自动返工这篇" : "▶ 全自动跑完这篇"}
          </button>
        </>
      ) : (
        <p className="mt-1 text-xs leading-5 text-[var(--dim)]">
          选稿理由：{article.geminiPickReason || "—"}；复查：
          {article.geminiReviewStatus === "pass" ? "通过" : article.geminiReviewStatus === "revise" ? "需改" : "未完成"}
          {article.geminiReviewReason ? ` · ${article.geminiReviewReason}` : ""}
        </p>
      )}
      {article.geminiReviewDiff && <DiffView diff={article.geminiReviewDiff} />}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" disabled={runQc.isPending || draftPending} onClick={() => runQc.mutate()}
          className="rounded-full border border-[var(--border)] px-4 text-sm disabled:opacity-40">
          {runQc.isPending ? "质检中…" : "重新质检"}
        </button>
        {!handlePending && pipeline && article.stage !== "publish" && article.stage !== "retro" && (
          <button type="button" disabled={autoRun.isPending || articleRunning} onClick={() => autoRun.mutate()}
            aria-label={`全自动重跑这篇：${article.title}`}
            className="rounded-full border border-[var(--border)] px-4 text-sm disabled:opacity-40">
            {autoRun.isPending ? "全自动运行中…" : "全自动重跑"}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <section
      data-noswipe
      aria-label={`文章详情：${article.title}`}
      className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5"
    >
      <div style={{ top: "var(--app-header-h, 104px)" }} className="sticky z-20 -mx-4 -mt-3.5 flex items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2">
        <span className="min-w-0 flex-1 truncate text-sm text-[var(--dim)]">
          {fieldsDirty ? "● 有未保存编辑" : dirty ? "● 有未提交输入" : "已保存"} · {stageLabel(article.stage)} · {wordCount(body)} 字
        </span>
        <button type="button" disabled={save.isPending || !fieldsDirty} onClick={doSave}
          aria-label="保存文章（吸顶）"
          className="shrink-0 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-40">
          {save.isPending ? "保存中…" : "保存"}
        </button>
      </div>
      {handlePending && autoSection}
      <h3 className="font-song mt-3 text-[17px] font-bold">
        流水线 <span className="text-sm font-normal text-[var(--dim)]">九步全程透明，点一步看证据</span>
      </h3>
      <Timeline article={article} />
      {draftFirst && (
        <p role="note" className="mt-2 rounded-xl border px-3 py-2 text-xs leading-5 font-medium"
          style={{ borderColor: "var(--amber)", color: "var(--amber)" }}>
          草稿先行例外：这份正文在自动选稿前就已存在，只作草稿参考。点「全自动跑完」会自动重写覆盖。
          {"全自动重写后才继续配图/质检/复查。"}
        </p>
      )}
      <p className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
        <span className="font-medium" style={{ color: overall.color }}>
          {overall.label}
        </span>
        {(channel || qc) && (
          <span className="text-[var(--dim)]">
            {[channel, qc].filter(Boolean).join(" · ")}
          </span>
        )}
        <span className="text-[var(--dim)]">{fmtRelative(article.updatedAt)}更新</span>
      </p>
      <p className="mt-0.5 text-xs text-[var(--dim)]">{wordCount(body)} 字</p>

      <label className={labelCls} htmlFor={`edit-title-${article.id}`}>标题</label>
      <textarea
        id={`edit-title-${article.id}`}
        value={title}
        {...FIELDS.updateArticle.title}
        rows={2}
        onChange={(e) => setTitle(e.target.value)}
        className={`font-song ${inputCls} text-[17px] leading-snug`}
      />
      {titleError && <p className="mt-1 text-xs text-[var(--accent)]">{titleError}</p>}

      <label className={labelCls} htmlFor={`edit-summary-${article.id}`}>摘要</label>
      <textarea
        id={`edit-summary-${article.id}`}
        value={summary}
        {...FIELDS.updateArticle.summary}
        rows={3}
        onChange={(e) => setSummary(e.target.value)}
        className={`${inputCls} text-[15px] leading-6`}
      />

      <label className={labelCls} htmlFor={`edit-tags-${article.id}`}>标签</label>
      <input
        id={`edit-tags-${article.id}`}
        value={tags}
        {...FIELDS.updateArticle.tags}
        onChange={(e) => setTags(e.target.value)}
        placeholder="#标签1 #标签2"
        className={`${inputCls} text-[15px]`}
      />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor={`edit-channel-${article.id}`}>来源通道（只读）</label>
          <input
            id={`edit-channel-${article.id}`}
            value={channel}
            readOnly
            aria-readonly="true"
            placeholder="系统记录，不可编辑"
            className={`${inputCls} text-[15px] opacity-70`}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor={`edit-qc-${article.id}`}>质检（只读）</label>
          <input
            id={`edit-qc-${article.id}`}
            value={qc}
            readOnly
            aria-readonly="true"
            placeholder="Muse 质检写入，不可编辑"
            className={`${inputCls} text-[15px] opacity-70`}
          />
        </div>
      </div>

      <p className={labelCls}>语气</p>
      <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label="语气">
        {["干货", "种草", "教程", "治愈", "搞笑", "口语"].map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={tone === option}
            onClick={() => setTone(option)}
            className={`rounded-full px-4 text-sm ${
              tone === option
                ? "bg-white font-semibold text-[#0a111f]"
                : "border border-[var(--border)] text-[var(--dim)]"
            }`}
          >
            {option}
          </button>
        ))}
      </div>

      <label className={labelCls} htmlFor={`edit-body-${article.id}`}>正文</label>
      {bodyLocked && (
        <p className="mt-1 text-xs font-medium" style={{ color: "var(--amber)" }}>
          {draftFirst
            ? "草稿先行例外：此处正文只读，点上方「全自动跑完」自动重写覆盖。"
            : "自动选稿完成前正文只读，点上方「全自动跑完」系统自己写。"}
        </p>
      )}
      <textarea
        id={`edit-body-${article.id}`}
        value={body}
        {...FIELDS.updateArticle.body}
        readOnly={bodyLocked}
        aria-readonly={bodyLocked || undefined}
        onChange={(e) => setBody(e.target.value)}
        placeholder={bodyLocked ? "点上方「全自动跑完」，系统自动写正文" : "在这里写正文…"}
        className={`font-song ${inputCls} min-h-[40vh] text-[15px] leading-7 ${bodyLocked ? "opacity-70" : ""}`}
      />

      <p className="mt-4 text-xs leading-5 text-[var(--dim)]">
        {DIVISION_RULE}下面是质检建议，正式写稿走全自动。
      </p>
      <div className="mt-2 flex flex-wrap gap-2" aria-label="Muse 质检建议">
        {(
          [
            ["titles", "备选标题"],
            ["polish", "润色"],
            ["shorten", "精简"],
            ["expand", "扩写"],
          ] as ["titles" | "polish" | "shorten" | "expand", string][]
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            disabled={polish.isPending || !body.trim()}
            onClick={() => polish.mutate(mode)}
            className="flex items-center gap-1 rounded-full border border-[var(--border)] px-3.5 text-sm disabled:opacity-40"
          >
            <Sparkles size={14} className="text-[var(--accent)]" />
            {polish.isPending ? "处理中…" : label}
          </button>
        ))}
      </div>

      {polishResult && (
        <div className="mt-3 rounded-[var(--radius)] border border-[var(--accent)] p-4">
          <p className="text-xs font-medium text-[var(--accent)]">
            {polishResult.mode === "titles" ? "备选标题（点一条采用）" : "质检建议稿（确认后替换正文）"}
          </p>
          {polishResult.mode === "titles" ? (
            <div className="mt-2 flex flex-col gap-1.5">
              {polishResult.text
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean)
                .map((line) => (
                  <button
                    key={line}
                    type="button"
                    onClick={() => {
                      setTitle(line);
                      setPolishResult(null);
                    }}
                    className="font-song rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-left text-[15px] break-words"
                  >
                    {line}
                  </button>
                ))}
            </div>
          ) : (
            <>
              <p className="font-song mt-2 max-h-64 overflow-y-auto text-[15px] leading-6 whitespace-pre-wrap break-words">
                {polishResult.text}
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={bodyLocked}
                  onClick={() => {
                    setBody(polishResult.text);
                    setPolishResult(null);
                  }}
                  className="flex-1 rounded-full bg-[var(--accent)] text-sm text-[var(--on-accent)]"
                >
                  采用，替换正文
                </button>
                <button
                  type="button"
                  onClick={() => setPolishResult(null)}
                  className="flex-1 rounded-full border border-[var(--border)] text-sm"
                >
                  放弃
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <h3 className="font-song mt-7 text-[17px] font-bold">
        配图{" "}
        <span className="text-[15px] font-normal text-[var(--dim)]">
          {imageCount} 张 · 套图 1 封面 + {article.images.length} 内页（目标 3~8 内页，必须配图、无配图不发）
        </span>
      </h3>
      {imageLocked && (
        <p className="mt-2 text-xs font-medium" style={{ color: "var(--amber)" }}>
          {"正文还没全自动写完，先点上方「全自动跑完」，配图会一并自动配齐。"}
        </p>
      )}
      {(!article.coverUrl || article.images.length < 3) && (
        <button
          type="button"
          disabled={fillSet.isPending || imageLocked}
          onClick={() => fillSet.mutate()}
          className="mt-2.5 rounded-full bg-[var(--accent)] px-4 text-sm text-[var(--on-accent)] disabled:opacity-50"
        >
          {fillSet.isPending ? "补齐中…" : "补齐套图（封面 + 至少 3 内页）"}
        </button>
      )}
      {replaceTarget && (
        <p className="mt-2.5 flex flex-wrap items-center gap-2 text-sm" style={{ color: "var(--amber)" }}>
          正在单独改：{replaceTarget.kind === "cover" ? "封面" : replaceTarget.label}
          ，填画面要求后点「生成配图」，或点「上传图片」替换这一张，其他图不动。
          <button
            type="button"
            onClick={() => setReplaceTarget(null)}
            className="rounded-full border border-[var(--border)] px-3 text-sm text-[var(--text)]"
          >
            取消单独改
          </button>
        </p>
      )}
      {imageCount > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4">
          {article.coverUrl && (
            <figure>
              <img
                src={article.coverUrl}
                alt="文章封面"
                className="aspect-[16/10] w-[84px] rounded-lg object-cover"
              />
              <figcaption className="mt-1.5 flex items-center gap-2 text-xs text-[var(--dim)]">
                <span className="min-w-0 break-words">
                  封面{channel ? ` · ${channel}` : ""}
                </span>
                <button
                  type="button"
                  aria-label="单独改封面"
                  onClick={() => setReplaceTarget({ kind: "cover" })}
                  className="shrink-0 py-0.5 text-[var(--blue)]"
                  style={{ minHeight: "1.5rem" }}
                >
                  单独改
                </button>
                <button
                  type="button"
                  aria-label="删除封面"
                  disabled={removeCover.isPending}
                  onClick={() => removeCover.mutate()}
                  className="shrink-0 py-0.5 text-[var(--accent)]"
                  style={{ minHeight: "1.5rem" }}
                >
                  删除
                </button>
              </figcaption>
            </figure>
          )}
          {article.images.map((img, idx) => (
            <figure key={img.id}>
              <img
                src={img.url}
                alt={img.caption || "正文配图"}
                className="aspect-[16/10] w-full rounded-2xl object-cover"
              />
              <figcaption className="mt-1.5 flex items-center gap-2 text-xs text-[var(--dim)]">
                <span className="min-w-0 break-words">
                  {img.kind === "cover" ? "封面" : "正文"}
                  {img.source ? ` · ${img.source}` : ""}
                </span>
                <button
                  type="button"
                  aria-label={`单独改第 ${idx + 1} 张内页图`}
                  onClick={() =>
                    setReplaceTarget({ kind: "body", imageId: img.id, label: `内页 ${idx + 1}` })
                  }
                  className="shrink-0 py-0.5 text-[var(--blue)]"
                  style={{ minHeight: "1.5rem" }}
                >
                  单独改
                </button>
                <button
                  type="button"
                  aria-label="删除这张配图"
                  disabled={deleteImage.isPending}
                  onClick={() => deleteImage.mutate(img.id)}
                  className="shrink-0 py-0.5 text-[var(--accent)]"
                  style={{ minHeight: "1.5rem" }}
                >
                  删除
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <select
          aria-label="配图类型"
          value={imageKind}
          onChange={(e) => setImageKind(e.target.value as "cover" | "body")}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 text-[15px]"
        >
          <option value="cover">封面</option>
          <option value="body">正文</option>
        </select>
        <button
          type="button"
          disabled={imageLocked || upload.isPending}
          onClick={() => fileInput.current?.click()}
          className="px-1 text-[15px] underline underline-offset-4 disabled:opacity-40 disabled:no-underline"
        >
          上传图片
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          aria-label="上传图片文件"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload.mutate(file);
            e.target.value = "";
          }}
        />
      </div>
      <div className="mt-3 flex gap-2.5">
        <input
          aria-label="画面要求"
          value={imagePrompt}
          {...FIELDS.generateImage.prompt}
          onChange={(e) => setImagePrompt(e.target.value)}
          placeholder="画面要求（留空按文章主题生成）"
          className="min-w-0 flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-alt)] px-4 text-[15px]"
        />
        <button
          type="button"
          disabled={genImage.isPending || imageLocked}
          onClick={() => genImage.mutate()}
          className="shrink-0 rounded-2xl bg-[var(--accent)] px-5 py-3 text-[15px] font-medium text-[var(--on-accent)] disabled:opacity-50"
        >
          {genImage.isPending ? "生成中…" : "生成配图"}
        </button>
      </div>

      <h3 className="font-song mt-7 text-[17px] font-bold">长文富文本发布包</h3>
      <CopyPack
        articleId={article.id}
        platform="toutiao"
        title={title}
        summary={summary}
        body={body}
        tags={tags}
        imageCount={article.images.length}
        setNotice={setNotice}
      />
      {!handlePending && autoSection}

      <h3 className="font-song mt-7 text-[17px] font-bold">各平台状态 <span className="text-sm font-normal text-[var(--dim)]">只看状态，发布操作在发布页</span></h3>
      <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4" aria-label="各平台发布状态（只读）">
        {ROW_ORDER.map((platform) => {
          const slot = article.slots.find((x) => x.platform === platform);
          const account = data.platformAccounts.find((a) => a.platform === platform);
          const display: PublishStatus = slot && slot.status === "none" && account?.status === "pending_open" && platform !== "local"
            ? "pending_open" : slot?.status === "none" ? "pending_publish" : (slot?.status ?? "pending_publish");
          return (
            <span key={platform} className="flex items-center justify-between gap-1.5 rounded-lg bg-[var(--surface-alt)] px-2.5 py-1.5 text-xs whitespace-nowrap">
              <span className="text-[var(--dim)]">{PLATFORM_LABEL[platform]}</span>
              <span className="font-medium" style={{ color: slot ? slotDisplayColor({ ...slot, status: display }) : statusColor(display) }}>
                {slot ? slotDisplayLabel({ ...slot, status: display }) : PUBLISH_LABEL[display]}
              </span>
            </span>
          );
        })}
      </div>
      <button type="button" onClick={onGoPublish}
        className="mt-3 w-full rounded-full border border-[var(--border)] text-sm">
        去发布页看主任务发布状态 →
      </button>

      <button
        type="button"
        disabled={save.isPending}
        onClick={doSave}
        className="mt-5 w-full rounded-full bg-[var(--accent)] py-3 text-[15px] font-medium text-[var(--on-accent)] disabled:opacity-50"
      >
        {save.isPending ? "保存中…" : "保存文章"}
      </button>
      <div className="mt-2.5 flex gap-2">
        <button
          type="button"
          onClick={() =>
            copyText(buildMarkdown(title, summary, body, article.images.length), "Markdown 全文", setNotice)
          }
          className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] text-sm"
        >
          <Copy size={15} /> 复制 Markdown
        </button>
        <button
          type="button"
          onClick={() => downloadMd(article)}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] text-sm"
        >
          <Download size={15} /> 下载 Markdown
        </button>
      </div>
      {confirmDelete ? (
        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
            className="flex-1 rounded-full bg-[var(--accent)] text-sm text-[var(--on-accent)] disabled:opacity-50"
          >
            {remove.isPending ? "删除中…" : "确认删除这篇文章"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(false)}
            className="flex-1 rounded-full border border-[var(--border)] text-sm"
          >
            取消
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmDelete(true)}
          className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full border border-[var(--border)] text-sm text-[var(--dim)]"
        >
          <Trash2 size={15} /> 删除文章
        </button>
      )}
    </section>
  );
}

function RetroBox({ article, invalidate, setNotice }: {
  article: Article; invalidate: () => void; setNotice: (s: string) => void;
}) {
  const [metrics, setMetrics] = useState(article.retroMetrics);
  const [note, setNote] = useState(article.retroNote);
  const save = useMutation({
    mutationFn: () => api.saveRetro({ articleId: article.id, metrics, note }),
    onSuccess: () => { invalidate(); setNotice("复盘已保存，结论带进下轮选题"); },
    onError: () => setNotice("复盘保存失败"),
  });
  const published = article.slots.some(isValidPublished);
  if (!published && !article.retroNote) return null;
  return (
    <details className="mt-3" data-noswipe open={published && !article.retroNote}>
      <summary className="cursor-pointer py-1 text-[15px] font-medium" aria-label={`复盘：${article.title}`}>
        ⑨复盘{article.retroNote ? "（已记录）" : "（已发布，记数据与结论）"}
      </summary>
      <input aria-label="复盘数据（阅读/收益等）" value={metrics} {...FIELDS.saveRetro.metrics} onChange={(e) => setMetrics(e.target.value)}
        placeholder="数据：阅读 / 点赞 / 收益（如 百家阅读 7）"
        className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 text-sm" />
      <textarea aria-label="复盘结论" value={note} {...FIELDS.saveRetro.note} rows={2} onChange={(e) => setNote(e.target.value)}
        placeholder="结论：这类题还写不写、标题/配图下次怎么改"
        className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-2 text-sm leading-6" />
      <button type="button" disabled={save.isPending} onClick={() => save.mutate()}
        className="mt-2 rounded-full bg-[var(--accent)] px-5 text-sm text-[var(--on-accent)] disabled:opacity-50">
        保存复盘
      </button>
    </details>
  );
}

function PublishTab({
  data,
  invalidate,
  setNotice,
  onOpen,
  onGoTab,
}: {
  data: State;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onOpen: (id: number) => void;
  onGoTab: (tab: Tab) => void;
}) {
  const todayPublished = todayToutiaoPublished(data);
  return (
    <section className="pt-4">
      <div className="flex items-baseline justify-between">
        <h2 className="font-song text-[17px] font-bold">发布</h2>
        <span className="text-sm text-[var(--dim)]">
          今日头条首发 {todayPublished}/{data.settings.dailyLimit} 篇
        </span>
      </div>
      <p className="mt-1 text-xs leading-5 text-[var(--dim)]">
        写完进待主任务发布队列、由主任务上传发布到头条（人工审核默认关，空间不自行上传，不再弹审批），不用你审核、不用手动发；这里看待主任务发布/主任务发布中状态与链接。只显示已开通的平台 + 本地；账号与登录态在平台页更新。每日上限只约束全自动头条首发，超上限在队列排队下一轮由主任务发，默认一天两篇早晚报、可弹性增减不写死；头条首发 72 小时后再同步其他平台，其他平台另备不同稿。
      </p>
      <p className="mt-1 text-xs leading-5 text-[var(--dim)]">{AI_DECLARATION_RULE}</p>
      {data.articles.length === 0 && (
        <div className="py-16 text-center">
          <p className="font-song text-[17px]">还没有可发布的文章</p>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[var(--dim)]">
            先跑一篇走完选稿、写稿、配图、质检、复查，进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用你手动发。
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => onGoTab("tasks")}
              className="rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-[var(--on-accent)]">去任务页跑一篇</button>
            <button type="button" onClick={() => onGoTab("writing")}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm">去写作页看看</button>
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-col gap-4">
        {data.articles.map((article) => (
          <article
            key={article.id}
            className="rounded-[var(--radius)] border border-[var(--border-soft)] bg-[var(--surface)] px-4 py-3.5"
          >
            <div className="flex gap-3.5">
              {article.coverUrl ? (
                <img
                  src={article.coverUrl}
                  alt={`《${article.title}》封面`}
                  className="aspect-[16/10] w-[84px] shrink-0 self-start rounded-lg object-cover"
                />
              ) : (
                <div className="flex aspect-[16/10] w-[84px] shrink-0 items-center justify-center self-start rounded-lg bg-[var(--surface-alt)] px-1 text-center text-[11px] text-[var(--dim)]">
                  无封面
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="font-song text-[15px] leading-snug font-bold break-words">
                  {article.title}
                </h3>
                <p className="mt-1 line-clamp-2 text-[15px] leading-[22px] break-words text-[var(--dim)]">
                  {cleanSummary(article.summary) || cleanSummary(article.body).slice(0, 120)}
                </p>
                <p className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-[var(--dim)]">
                  <span>{wordCount(article.body)} 字</span>
                  {article.tags && <span className="break-words">{article.tags}</span>}
                  <span style={{ color: article.coverUrl && article.images.length >= 3 ? "var(--green)" : "var(--accent)" }}>
                    {article.coverUrl ? "封面✓" : "封面缺"} · 内页 {article.images.length}/3{article.images.length < 3 ? " 缺" : " ✓"}
                  </span>
                </p>
              </div>
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--dim)]">
              <span className="rounded-full bg-[var(--surface-alt)] px-2 py-0.5 whitespace-nowrap">
                {STAGE_META.findIndex((x) => x.key === article.stage) + 1}/9 {stageLabel(article.stage)}
              </span>
              <span className="min-w-0 break-words">{article.publishPlan || "头条首发；72 小时后同步其他平台，其他平台另备不同稿"}</span>
              <button type="button" onClick={() => onOpen(article.id)} className="py-0.5 text-[var(--blue)]">看流水线</button>
            </p>
            <RetroBox article={article} invalidate={invalidate} setNotice={setNotice} />
            <div className="mt-3 border-t border-[var(--border)] pt-1">
              <PlatformRows
                article={article}
                data={data}
                onlyActive
                invalidate={invalidate}
                setNotice={setNotice}
              />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function TopicsTab({
  data,
  invalidate,
  setNotice,
  onOpen,
}: {
  data: State;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onOpen: (id: number) => void;
}) {
  const [filter, setFilter] = useState<Topic["status"]>("inbox");
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [heatReason, setHeatReason] = useState("");
  const [titleError, setTitleError] = useState("");
  const [checked, setChecked] = useState<number[]>([]);
  const [sortBy, setSortBy] = useState<"composite" | "heat" | "timeliness" | "source" | "newest">("composite");
  const [categoryFilter, setCategoryFilter] = useState<string>("全部");

  const patrol = useMutation({
    mutationFn: () => api.patrolTopics({}),
    onSuccess: ({ added }) => {
      invalidate();
      setNotice(added > 0 ? `巡查完成，新增 ${added} 条选题` : "巡查完成，没有新增选题");
    },
    onError: () => setNotice("巡查失败，稍后再试"),
  });
  const run = useMutation({
    mutationFn: (topicId: number) => api.runOne({ topicId }),
    onSuccess: ({ articleId, detail }) => {
      invalidate();
      setNotice(detail);
      onOpen(articleId);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "全自动运行失败，请重试"),
  });
  const setStatus = useMutation({
    mutationFn: (args: { id: number; status: Topic["status"] }) => api.setTopicStatus(args),
    onSuccess: invalidate,
    onError: () => setNotice("操作失败"),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteTopic({ id }),
    onSuccess: invalidate,
    onError: () => setNotice("删除失败"),
  });
  const add = useMutation({
    mutationFn: () => api.addTopic({ title: title.trim(), sourceUrl, heatReason }),
    onSuccess: ({ detail }) => {
      invalidate();
      setTitle("");
      setSourceUrl("");
      setHeatReason("");
      setShowAdd(false);
      setNotice(detail);
    },
    onError: () => setNotice("添加失败"),
  });

  const submitSelection = useMutation({
    mutationFn: () => api.submitGeminiSelection({ topicIds: checked }),
    onSuccess: ({ detail, articleId }) => { invalidate(); setChecked([]); setNotice(detail); onOpen(articleId); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "全自动选稿失败，请重试"),
  });
  const autoBatch = useMutation({
    mutationFn: (batchId: number) => api.autoResolveBatch({ batchId }),
    onSuccess: ({ detail, articleId }) => { invalidate(); setNotice(detail); onOpen(articleId); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "全自动选稿失败，请重试"),
  });
  const rescore = useMutation({
    mutationFn: () => api.rescoreTopics({}),
    onSuccess: ({ detail }) => { invalidate(); setNotice(detail); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "重评分失败，稍后再试"),
  });
  const pendingBatches = data.batches.filter((b) => b.status === "pending");
  const counts = {
    inbox: data.topics.filter((t) => t.status === "inbox").length,
    adopted: data.topics.filter((t) => t.status === "adopted").length,
    ignored: data.topics.filter((t) => t.status === "ignored").length,
  };
  const inboxMix = data.topics.filter((t) => t.status === "inbox")
    .reduce<Record<string, number>>((acc, t) => { const c = t.category || "其他"; acc[c] = (acc[c] ?? 0) + 1; return acc; }, {});
  const list = data.topics.filter((t) => t.status === filter)
    .filter((t) => categoryFilter === "全部" || (t.category || "其他") === categoryFilter)
    .slice().sort((a, b) =>
    sortBy === "heat" ? b.heatScore - a.heatScore
    : sortBy === "timeliness" ? b.timelinessScore - a.timelinessScore
    : sortBy === "source" ? b.sourceScore - a.sourceScore
    : sortBy === "newest" ? b.id - a.id
    : b.compositeScore - a.compositeScore);

  return (
    <section className="pt-4">
      <div className="flex items-center justify-between">
        <h2 className="font-song text-[17px] font-bold">选题收件箱</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm"
          >
            手动加
          </button>
          <button
            type="button"
            disabled={patrol.isPending}
            onClick={() => patrol.mutate()}
            className="flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 text-sm text-[var(--on-accent)] disabled:opacity-50"
          >
            <Radar size={16} />
            {patrol.isPending ? "巡查中…" : "巡查热点"}
          </button>
        </div>
      </div>

      <p className="mt-2 text-xs leading-5 text-[var(--dim)]">
        多分类巡查：实操/工具/玩法/热点/生活/科技为主，羊毛优惠全批最多 1 条，不做只薅羊毛的账号。点一条「全自动写这篇」或勾 3-5 条自动选稿，系统自己写完进待主任务发布队列由主任务上传发布，不用你审核。
      </p>
      {showAdd && (
        <form
          className="mt-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) {
              setTitleError("选题标题不能为空");
              return;
            }
            setTitleError("");
            add.mutate();
          }}
        >
          <label className="text-[11px] text-[var(--dim)]" htmlFor="topic-title">选题标题</label>
          <input
            id="topic-title"
            value={title}
            {...FIELDS.addTopic.title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
            placeholder="想写什么"
          />
          {titleError && <p className="mt-1 text-xs text-[var(--accent)]">{titleError}</p>}
          <label className="mt-3 block text-[11px] text-[var(--dim)]" htmlFor="topic-url">来源链接（可选）</label>
          <input
            id="topic-url"
            value={sourceUrl}
            {...FIELDS.addTopic.sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
            placeholder="https://…"
          />
          <label className="mt-3 block text-[11px] text-[var(--dim)]" htmlFor="topic-reason">热度理由（可选）</label>
          <input
            id="topic-reason"
            value={heatReason}
            {...FIELDS.addTopic.heatReason}
            onChange={(e) => setHeatReason(e.target.value)}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
            placeholder="为什么现在值得写"
          />
          <button
            type="submit"
            disabled={add.isPending}
            className="mt-4 w-full rounded-full bg-[var(--accent)] text-sm text-[var(--on-accent)] disabled:opacity-50"
          >
            {add.isPending ? "评分中…" : "加入收件箱（自动评分）"}
          </button>
        </form>
      )}

      <div className="mt-4 flex gap-2" role="tablist" aria-label="选题状态筛选">
        {(
          [
            ["inbox", `收件箱 ${counts.inbox}`],
            ["adopted", `已采用 ${counts.adopted}`],
            ["ignored", `已忽略 ${counts.ignored}`],
          ] as [Topic["status"], string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={`rounded-full px-3.5 text-sm ${
              filter === key
                ? "bg-[var(--text)] font-medium text-[var(--bg)]"
                : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="选题分类筛选">
        {["全部", "实操教程", "工具玩法", "热点解读", "生活消费", "科技数码", "羊毛优惠", "其他"].map((c) => {
          const n = c === "全部" ? counts.inbox : (inboxMix[c] ?? 0);
          return (
            <button key={c} type="button" role="tab" aria-selected={categoryFilter === c}
              onClick={() => setCategoryFilter(c)}
              aria-label={`分类 ${c}，收件箱 ${n} 条`}
              className={`rounded-full px-3 text-xs ${categoryFilter === c ? "bg-[var(--text)] font-medium text-[var(--bg)]" : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"}`}>
              {c} {n}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="text-[11px] text-[var(--dim)]" htmlFor="topic-sort">排序</label>
        <select id="topic-sort" aria-label="选题排序" value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
          <option value="composite">综合分</option>
          <option value="heat">热度</option>
          <option value="timeliness">时效</option>
          <option value="source">来源</option>
          <option value="newest">最新</option>
        </select>
        <button type="button" disabled={rescore.isPending} onClick={() => rescore.mutate()}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm disabled:opacity-50">
          {rescore.isPending ? "评分中…" : "重新评分（热度/时效/来源）"}
        </button>
        <span className="text-xs text-[var(--dim)]">综合=热度50%+时效30%+来源20%</span>
      </div>
      {filter === "inbox" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
          <span className="min-w-0 flex-1 text-sm">
            已勾选 <b>{checked.length}</b>/5 条候选
            <span className="text-[var(--dim)]">（勾 3-5 条，系统自动选 1 条并写完）</span>
          </span>
          <button type="button" disabled={checked.length < 3 || checked.length > 5 || submitSelection.isPending}
            onClick={() => submitSelection.mutate()}
            aria-label="全自动选稿并写完"
            className="rounded-full bg-[var(--accent)] px-4 text-sm font-medium text-[var(--on-accent)] disabled:opacity-40">
            {submitSelection.isPending ? "全自动选稿写稿中…" : "▶ 全自动选稿并写完"}
          </button>
        </div>
      )}
      {pendingBatches.map((batch) => (
        <div key={batch.id} aria-label={`选稿候选待处理批次 ${batch.id}`}
          className="mt-3 rounded-[var(--radius)] border border-[var(--amber)] bg-[var(--surface)] p-4">
          <p className="text-sm font-semibold" style={{ color: "var(--amber)" }}>
            选稿候选 {batch.topicIds.length} 条待选 · {fmtDate(batch.createdAt)}
          </p>
          <p className="mt-1 text-xs leading-5 text-[var(--dim)]">
            不用复制：点下面按钮，系统从这批里自动选 1 条（优先非羊毛）并全自动写完进待主任务发布队列由主任务上传发布，不用你审核。
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {batch.topicIds.map((topicId) => {
              const t = data.topics.find((x) => x.id === topicId);
              return t ? (
                <li key={topicId} className="truncate text-sm text-[var(--dim)]">
                  · [{t.category || "其他"}] {t.title}（综合 {t.compositeScore}）
                </li>
              ) : null;
            })}
          </ul>
          <button type="button" disabled={autoBatch.isPending}
            onClick={() => autoBatch.mutate(batch.id)}
            aria-label="全自动处理这批选稿候选，系统自动选一条并写完，不用复制"
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--amber)] py-3 text-[15px] font-bold text-[#0a111f] disabled:opacity-50">
            <Play size={16} /> {autoBatch.isPending ? "全自动选稿写稿中…" : "▶ 全自动处理这批（自动选+写完）"}
          </button>
        </div>
      ))}

      {list.length === 0 && (
        <div className="py-14 text-center">
          <Radar size={32} className="mx-auto text-[var(--dim)]" />
          <p className="font-song mt-3 text-[15px]">
            {filter === "inbox" ? "收件箱是空的" : filter === "adopted" ? "还没有采用的选题" : "没有已忽略的选题"}
          </p>
          <p className="mx-auto mt-1.5 max-w-xs text-sm leading-6 text-[var(--dim)]">
            {filter === "inbox"
              ? "巡查多分类选题记入候选，点一条全自动写，或勾 3-5 条自动选稿；也可以手动加一条。"
              : filter === "adopted"
                ? "在收件箱全自动写一条或自动选稿，选中的会出现在这里。"
                : "忽略的选题会收在这里，可随时放回收件箱。"}
          </p>
          {filter === "inbox" && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button type="button" disabled={patrol.isPending} onClick={() => patrol.mutate()}
                className="rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-[var(--on-accent)] disabled:opacity-50">
                {patrol.isPending ? "巡查中…" : "巡查热点"}
              </button>
              <button type="button" onClick={() => setShowAdd(true)}
                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm">手动加一条</button>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2">
        {list.map((topic) => (
          <article
            key={topic.id}
            className="rounded-[var(--radius)] border border-[var(--border-soft)] bg-[var(--surface)] px-3.5 py-3"
          >
            <div className="flex items-start gap-2.5">
              {topic.status === "inbox" && (
                <input type="checkbox" aria-label={`勾选候选：${topic.title}`}
                  checked={checked.includes(topic.id)}
                  disabled={!checked.includes(topic.id) && checked.length >= 5}
                  onChange={(e) => setChecked((c) => e.target.checked ? [...c, topic.id] : c.filter((x) => x !== topic.id))}
                  className="mt-1 h-5 w-5 shrink-0 accent-[#e4572e]" />
              )}
              <h3 className="font-song line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug font-bold break-words">
                {topic.title}
              </h3>
              <span className="shrink-0 rounded-full bg-[var(--surface-alt)] px-2 py-0.5 text-xs font-bold whitespace-nowrap text-[var(--accent)]">
                综合 {topic.compositeScore}
              </span>
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs whitespace-nowrap text-[var(--dim)]"
              aria-label={`评分 热度${topic.heatScore} 时效${topic.timelinessScore} 来源${topic.sourceScore}`}>
              <span>热 <b style={{ color: topic.heatScore >= 70 ? "var(--green)" : topic.heatScore >= 45 ? "var(--amber)" : "var(--accent)" }}>{topic.heatScore}</b></span>
              <span>时 <b style={{ color: topic.timelinessScore >= 70 ? "var(--green)" : topic.timelinessScore >= 45 ? "var(--amber)" : "var(--accent)" }}>{topic.timelinessScore}</b></span>
              <span>源 <b style={{ color: topic.sourceScore >= 70 ? "var(--green)" : topic.sourceScore >= 45 ? "var(--amber)" : "var(--accent)" }}>{topic.sourceScore}</b></span>
              <span className="rounded-full bg-[var(--surface-alt)] px-2 py-0.5 font-medium"
                style={{ color: topic.category === "羊毛优惠" ? "var(--amber)" : "var(--blue)" }}>
                {topic.category || "其他"}
              </span>
              {topic.geminiStatus === "pending" && <span className="rounded-full px-2 py-0.5 font-medium" style={{ background: "var(--amber)", color: "#0a111f" }}>待自动选稿</span>}
              {topic.geminiStatus === "picked" && <span className="rounded-full px-2 py-0.5 font-medium" style={{ background: "var(--green)", color: "#0a111f" }}>已选中</span>}
              {topic.geminiStatus === "rejected" && <span>已落选</span>}
            </p>
            {topic.geminiReason && (
              <p className="mt-1.5 text-xs leading-5 break-words text-[var(--dim)]">
                自动{topic.geminiStatus === "picked" ? "选中" : "落选"}理由：{topic.geminiReason}
              </p>
            )}
            {topic.heatReason && (
              <p className="mt-1 line-clamp-2 text-xs leading-5 break-words text-[var(--dim)]">
                {topic.heatReason}
              </p>
            )}
            <p className="mt-2 flex h-6 items-center gap-2 text-xs text-[var(--dim)]">
              <span>{fmtDate(topic.createdAt)}</span>
              <span>· {topic.sourceName || (topic.sourceUrl ? topic.sourceUrl.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : "来源未填")}</span>
              {topic.sourceUrl && (
                <a
                  href={topic.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-0.5 py-1 text-[var(--blue)]"
                  aria-label={`查看选题来源：${topic.title}`}
                >
                  来源 <ExternalLink size={12} />
                </a>
              )}
            </p>
            <div className="mt-1 flex gap-2">
              {topic.status !== "adopted" && (
                <button
                  type="button"
                  disabled={run.isPending}
                  onClick={() => run.mutate(topic.id)}
                  className="flex items-center gap-1 rounded-full bg-[var(--accent)] px-3.5 text-sm text-[var(--on-accent)] disabled:opacity-50"
                >
                  <Play size={14} />
                  {run.isPending ? "全自动写稿中…" : "▶ 全自动写这篇"}
                </button>
              )}
              {topic.status === "inbox" && (
                <button
                  type="button"
                  disabled={setStatus.isPending}
                  onClick={() => setStatus.mutate({ id: topic.id, status: "ignored" })}
                  className="rounded-full border border-[var(--border)] px-3.5 text-sm text-[var(--dim)] disabled:opacity-50"
                >
                  忽略
                </button>
              )}
              {topic.status !== "inbox" && (
                <button
                  type="button"
                  disabled={setStatus.isPending}
                  onClick={() => setStatus.mutate({ id: topic.id, status: "inbox" })}
                  className="rounded-full border border-[var(--border)] px-3.5 text-sm text-[var(--dim)] disabled:opacity-50"
                >
                  放回收件箱
                </button>
              )}
              <button
                type="button"
                disabled={remove.isPending}
                aria-label={`删除选题：${topic.title}`}
                onClick={() => remove.mutate(topic.id)}
                className="ml-auto flex w-9 items-center justify-center rounded-full text-[var(--dim)] disabled:opacity-50"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function TasksTab({
  data,
  invalidate,
  setNotice,
  onOpen,
}: {
  data: State;
  invalidate: () => void;
  setNotice: (s: string) => void;
  onOpen: (id: number) => void;
}) {
  const [topicTitle, setTopicTitle] = useState("");
  const inboxSorted = data.topics.filter((t) => t.status === "inbox")
    .slice().sort((a, b) => b.compositeScore - a.compositeScore);
  const inboxTop = inboxSorted.find((t) => t.category !== "羊毛优惠") ?? inboxSorted[0];
  const run = useMutation({
    mutationFn: () =>
      api.runOne(topicTitle.trim() ? { topicTitle: topicTitle.trim() } : {}),
    onSuccess: ({ articleId, detail }) => {
      invalidate();
      setTopicTitle("");
      setNotice(detail);
      onOpen(articleId);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "生成失败，请重试"),
  });

  return (
    <section className="pt-4">
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <label className="text-[11px] text-[var(--dim)]" htmlFor="run-topic">
          选题（留空则均衡选一条，优先非羊毛）
        </label>
        <input
          id="run-topic"
          value={topicTitle}
          {...FIELDS.runOne.topicTitle}
          onChange={(e) => setTopicTitle(e.target.value)}
          placeholder={inboxTop ? `下一条：${inboxTop.title}` : "收件箱为空，先填一个选题或去巡查"}
          className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
        />
        <button
          type="button"
          disabled={run.isPending}
          onClick={() => run.mutate()}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] py-3 text-[15px] font-medium text-[var(--on-accent)] disabled:opacity-50"
        >
          <Play size={18} />
          {run.isPending ? "全自动运行中：选稿→写稿→配图→质检→复查…" : "▶ 立即全自动跑一篇"}
        </button>
        <p className="mt-2 text-center text-xs leading-5 text-[var(--dim)]">
          一口气全自动跑完：选稿→写稿→配图（套图 1 封面 + 3~8 内页）→质检→复查，跑完进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用手动发。选题均衡选、优先非羊毛。登录失效才停发等你本人登录，不得假发、未真发不标已发布。
        </p>
      </div>

      <h2 className="font-song mt-6 text-[17px] font-bold">任务日志</h2>
      {data.tasks.length === 0 && (
        <div className="py-12 text-center">
          <Play size={30} className="mx-auto text-[var(--dim)]" />
          <p className="font-song mt-3 text-[15px]">还没有跑过任务</p>
          <p className="mx-auto mt-1.5 max-w-xs text-sm leading-6 text-[var(--dim)]">
            点上方「立即全自动跑一篇」，运行进度和结果都会记在这里。
          </p>
        </div>
      )}
      <div className="mt-3 flex flex-col gap-2.5">
        {data.tasks.map((task) => (
          <div
            key={task.id}
            className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
          >
            <p className="flex h-6 items-center gap-2 text-xs text-[var(--dim)]">
              <span
                className="rounded-full px-2 py-0.5 font-medium"
                style={{
                  background: "var(--surface-alt)",
                  color:
                    task.status === "done"
                      ? "var(--blue)"
                      : task.status === "failed"
                        ? "var(--accent)"
                        : "var(--amber)",
                }}
              >
                {task.kind === "run" ? "手动跑" : task.kind === "auto" ? "全自动" : "巡查"} ·{" "}
                {task.status === "done" ? "完成" : task.status === "failed" ? "失败" : "进行中"}
              </span>
              <span>{fmtDate(task.createdAt)}</span>
            </p>
            <p className="mt-1 text-sm leading-6 break-words">{task.detail}</p>
            {(() => {
              const linked = data.articles.find((a) => a.id === task.articleId);
              const stageKey = linked?.stage ?? task.progressStage;
              if (!stageKey) return null;
              const cur = STAGE_META.findIndex((x) => x.key === stageKey);
              return (
              <div className="mt-2 flex flex-wrap gap-1" aria-label={`任务进度 ${stageLabel(stageKey as Stage)}${linked ? "（与文章阶段同步）" : ""}`}>
                {STAGE_META.map((m, idx) => {
                  const st = linked ? stageState(linked, m, idx) : null;
                  const isCur = idx === cur;
                  return (
                    <span key={m.key} className="rounded-full px-2 py-0.5 text-[11px] whitespace-nowrap"
                      style={{
                        background: isCur ? "var(--amber)" : "var(--surface-alt)",
                        color: isCur ? "#0a111f" : st === "done" ? "var(--green)" : st === "pending" ? "var(--amber)" : "var(--dim)",
                        fontWeight: isCur ? 700 : 400,
                      }}>{chipLabel(m, data.settings.reviewEnabled)}</span>
                  );
                })}
              </div>
              );
            })()}
            {task.articleId && (
              <button
                type="button"
                onClick={() => onOpen(task.articleId as number)}
                className="mt-1 flex items-center gap-0.5 py-1 text-sm text-[var(--blue)]"
              >
                打开文章 <ChevronRight size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function PlatformTab({
  data,
  invalidate,
  setNotice,
}: {
  data: State;
  invalidate: () => void;
  setNotice: (s: string) => void;
}) {
  const settings = data.settings;
  const [scheduleNote, setScheduleNote] = useState(settings.scheduleNote);
  const [rules, setRules] = useState(settings.rules);
  const [editingNote, setEditingNote] = useState(false);
  const [editingRules, setEditingRules] = useState(false);

  const update = useMutation({
    mutationFn: (args: Parameters<typeof api.updateSettings>[0]) => api.updateSettings(args),
    onSuccess: invalidate,
    onError: () => setNotice("保存失败"),
  });
  const updateAccount = useMutation({
    mutationFn: (args: Parameters<typeof api.updatePlatformAccount>[0]) =>
      api.updatePlatformAccount(args),
    onSuccess: invalidate,
    onError: () => setNotice("保存失败"),
  });

  const todayPublished = todayToutiaoPublished(data);
  const expiredPlatforms = loginExpiredAccounts(data);
  const pendingPlatforms = loginPendingAccounts(data);
  const pendingOpenPlatforms = loginPendingOpenAccounts(data);
  const ruleLines = settings.rules.split("\n").filter((l) => l.trim());

  return (
    <section className="pt-4">
      <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoEnabled}
            aria-label="全自动开关"
            disabled={update.isPending}
            onClick={() => update.mutate({ autoEnabled: !settings.autoEnabled })}
            className="relative h-9 w-16 shrink-0 rounded-full transition-colors"
            style={{ background: settings.autoEnabled ? "var(--accent)" : "var(--border)" }}
          >
            <span
              className="absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all"
              style={{ left: settings.autoEnabled ? "32px" : "4px" }}
            />
          </button>
          <div className="min-w-0">
            <p className="text-[17px] font-bold">全自动{settings.autoEnabled ? "开" : "关"}</p>
            <p className="mt-0.5 text-sm leading-6 break-words text-[var(--dim)]">
              {settings.scheduleNote}
            </p>
          </div>
        </div>

        <p className="mt-3 text-sm leading-6 text-[var(--dim)]">
          全自动开（默认开）= 按排期自动选稿、写稿、配图、质检、复查一口气跑完（含清未跑完/卡住的存量稿），写完进待主任务发布队列、由主任务上传发布到头条（空间不自行上传，不再弹审批），不用你审核、不用手动发；必须配图（无配图不发）。选题均衡、优先非羊毛。登录四态：已登录绿、待确认黄、待开通灰、真失效才标红停发；待确认在平台页确认已登录后主任务上传发布，不得假发。默认一天两篇早晚报只是默认节奏，可弹性增减、不写死；每日上限可调，且只约束头条首发，不约束其他平台另稿与 72 小时同步。
        </p>
        <div className="mt-4 flex items-center gap-4 border-t border-[var(--border)] pt-4">
          <button type="button" role="switch" aria-checked={settings.reviewEnabled}
            aria-label="人工审核开关"
            disabled={update.isPending}
            onClick={() => update.mutate({ reviewEnabled: !settings.reviewEnabled })}
            className="relative h-9 w-16 shrink-0 rounded-full transition-colors"
            style={{ background: settings.reviewEnabled ? "var(--amber)" : "var(--border)" }}>
            <span className="absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all"
              style={{ left: settings.reviewEnabled ? "32px" : "4px" }} />
          </button>
          <div className="min-w-0">
            <p className="text-[17px] font-bold">人工审核{settings.reviewEnabled ? "开" : "关（默认）"}</p>
            <p className="mt-0.5 text-sm leading-6 text-[var(--dim)]">
              关（默认）：一切全自动，写完进待主任务发布队列由主任务上传发布，不进待审队列、不停等你点头；缺步系统自己补，超每日上限在队列排队下一轮由主任务发。只有你自己打开时，稿子才进待审队列等你一键过。两种都不用你手动发。
            </p>
          </div>
        </div>
        <ul className="mt-3 flex flex-col gap-1.5 text-xs leading-5 text-[var(--dim)]" aria-label="红黄绿灯规则">
          {(Object.values(LIGHT_META)).map((m) => (
            <li key={m.label} className="flex gap-2">
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: m.color }} />
              <span className="min-w-0 break-words">{m.rule}</span>
            </li>
          ))}
        </ul>
        {expiredPlatforms.length > 0 && (
          <p className="mt-2 truncate text-xs leading-5 font-medium" style={{ color: "var(--accent)" }}
            title={`登录失效：${expiredPlatforms.map(loginStateLabel).join("、")}。真发布停发不假发，请本人登录后在下方矩阵改回「已登录」。`}>
            ⚠ 登录失效：{expiredPlatforms.map(loginStateLabel).join("、")}，停发不假发，请本人登录后改回「已登录」。
          </p>
        )}
        {pendingPlatforms.length > 0 && (
          <p className="mt-2 truncate text-xs leading-5 font-medium" style={{ color: "var(--amber)" }}
            title={`登录待确认：${pendingPlatforms.map(loginStateLabel).join("、")}。未失效，在平台页确认已登录后主任务上传发布。`}>
            登录待确认：{pendingPlatforms.map(loginStateLabel).join("、")}，未失效，确认已登录后主任务上传发布。
          </p>
        )}
        {pendingOpenPlatforms.length > 0 && (
          <p className="mt-2 truncate text-xs leading-5 text-[var(--dim)]"
            title={`待开通：${pendingOpenPlatforms.map((a) => PLATFORM_LABEL[a.platform]).join("、")}。开通后确认登录。`}>
            待开通：{pendingOpenPlatforms.map((a) => PLATFORM_LABEL[a.platform]).join("、")}，开通后确认登录。
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px]">
          <span>
            今日头条首发 {todayPublished}/{settings.dailyLimit} 篇
          </span>
          <span className="flex items-center gap-2">
            每日上限（只约束头条首发）
            <select
              aria-label="每日上限"
              value={settings.dailyLimit}
              onChange={(e) => update.mutate({ dailyLimit: Number(e.target.value) })}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 text-[15px]"
            >
              {[0, 1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n} 篇
                </option>
              ))}
            </select>
          </span>
        </div>

        <div className="mt-3">
          <button
            type="button"
            className="py-1 text-xs text-[var(--blue)]"
            onClick={() => {
              if (editingNote) update.mutate({ scheduleNote });
              setEditingNote((v) => !v);
            }}
          >
            {editingNote ? "保存排期说明" : "编辑排期说明"}
          </button>
          {editingNote && (
            <textarea
              aria-label="排期说明"
              value={scheduleNote}
              {...FIELDS.updateSettings.scheduleNote}
              onChange={(e) => setScheduleNote(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm leading-6"
            />
          )}
        </div>
      </div>

      <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-song text-[15px] font-bold">发布结构与分工规则</h2>
          <button
            type="button"
            className="py-1 text-xs text-[var(--blue)]"
            onClick={() => {
              if (editingRules) update.mutate({ rules });
              setEditingRules((v) => !v);
            }}
          >
            {editingRules ? "保存" : "编辑"}
          </button>
        </div>
        {editingRules ? (
          <textarea
            aria-label="发布结构与分工规则，每行一条"
            value={rules}
            {...FIELDS.updateSettings.rules}
            onChange={(e) => setRules(e.target.value)}
            rows={5}
            className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm leading-6"
          />
        ) : (
          <ol className="mt-2 flex flex-col gap-2">
            {ruleLines.map((line, i) => (
              <li key={i} className="flex gap-2.5 text-sm leading-6">
                <span className="font-song flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-white">
                  {i + 1}
                </span>
                <span className="min-w-0 break-words">{line}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="font-song text-[15px] font-bold">分工 · AI 声明 · 真发布</h2>
        <ul className="mt-2 flex flex-col gap-2 text-sm leading-6 text-[var(--dim)]">
          <li>{DIVISION_RULE}</li>
          <li>{AI_DECLARATION_RULE}</li>
          <li>{TRUE_PUBLISH_RULE}</li>
          <li>登录态保留供主任务发布共用；主任务发布前确认登录态，失效停发并提示本人登录，登录确认后主任务再上传发布。</li>
        </ul>
      </div>

      <h2 className="font-song mt-6 text-[17px] font-bold">平台矩阵</h2>
      <p className="mt-1 text-xs leading-5 text-[var(--dim)]">
        7 个目标平台 + 本地（网易号/搜狐号/一点号等有收益的平台可再加）；状态、登录态、实名、收益、下一步可更新，平台以有收益为准，活动页由助手判断是否参加。已开通的平台会出现在发布页。
      </p>
      <div className="mt-3 flex flex-col gap-2.5">
        {ROW_ORDER.map((platform) => {
          const account = data.platformAccounts.find((a) => a.platform === platform);
          if (!account) return null;
          const publishedCount = data.articles.reduce(
            (sum, a) =>
              sum +
              a.slots.filter((s) => s.platform === platform && isValidPublished(s)).length,
            0,
          );
          return (
            <PlatformRow
              key={platform}
              account={account}
              publishedCount={publishedCount}
              onSave={(args) => updateAccount.mutate({ platform, ...args })}
            />
          );
        })}
      </div>
    </section>
  );
}

function PlatformRow({
  account,
  publishedCount,
  onSave,
}: {
  account: State["platformAccounts"][number];
  publishedCount: number;
  onSave: (args: {
    status: AccountStatus;
    note: string;
    loginState?: LoginState;
    realnameStatus?: string;
    revenueNote?: string;
    nextStep?: string;
  }) => void;
}) {
  const [note, setNote] = useState(account.note);
  const [realnameStatus, setRealnameStatus] = useState(account.realnameStatus);
  const [revenueNote, setRevenueNote] = useState(account.revenueNote);
  const [nextStep, setNextStep] = useState(account.nextStep);
  const dirty =
    note !== account.note ||
    realnameStatus !== account.realnameStatus ||
    revenueNote !== account.revenueNote ||
    nextStep !== account.nextStep;
  const fields = { note, realnameStatus, revenueNote, nextStep };
  const inputCls =
    "min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm";
  return (
    <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-song w-24 shrink-0 text-[15px] font-bold">
          {PLATFORM_FULL[account.platform]}
        </span>
        {account.platform !== "local" && (
          <span className="shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
            style={{ color: loginDisplay(account).color, borderColor: loginDisplay(account).color }}>
            {loginDisplay(account).label}
          </span>
        )}
        <span className="shrink-0 text-xs text-[var(--dim)]">已发布 {publishedCount} 篇</span>
        <select
          aria-label={`${PLATFORM_FULL[account.platform]}账号状态`}
          value={account.status}
          onChange={(e) => onSave({ status: e.target.value as AccountStatus, ...fields })}
          className="ml-auto rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-sm"
        >
          {(Object.keys(ACCOUNT_LABEL) as AccountStatus[]).map((st) => (
            <option key={st} value={st}>
              {ACCOUNT_LABEL[st]}
            </option>
          ))}
        </select>
      </div>
      {account.platform !== "local" && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-[var(--dim)]">登录态</span>
          <select
            aria-label={`${PLATFORM_FULL[account.platform]}登录态`}
            value={account.loginState}
            onChange={(e) =>
              onSave({
                status: account.status,
                ...fields,
                loginState: e.target.value as LoginState,
              })
            }
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-sm"
            style={{ color: loginDisplay(account).color }}
          >
            {(Object.keys(LOGIN_LABEL) as LoginState[]).map((st) => (
              <option key={st} value={st}>
                {LOGIN_LABEL[st]}
              </option>
            ))}
          </select>
          {account.loginCheckedAt && (
            <span className="text-xs text-[var(--dim)]">
              {fmtRelative(account.loginCheckedAt)}确认
            </span>
          )}
          {loginDisplay(account).key === "expired" && (
            <span className="text-xs font-medium" style={{ color: "var(--accent)" }}>
              真失效，停发中，请本人登录
            </span>
          )}
          {loginDisplay(account).key === "pending_confirm" && (
            <span className="text-xs" style={{ color: "var(--amber)" }}>未失效，确认已登录后主任务上传发布</span>
          )}
          {loginDisplay(account).key === "pending_open" && (
            <span className="text-xs text-[var(--dim)]">开通后确认登录</span>
          )}
        </div>
      )}
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="flex items-center gap-2 text-[11px] text-[var(--dim)]">
          实名
          <input
            aria-label={`${PLATFORM_FULL[account.platform]}实名状态`}
            value={realnameStatus}
            {...FIELDS.updatePlatformAccount.realnameStatus}
            onChange={(e) => setRealnameStatus(e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="flex items-center gap-2 text-[11px] text-[var(--dim)]">
          收益
          <input
            aria-label={`${PLATFORM_FULL[account.platform]}收益`}
            value={revenueNote}
            {...FIELDS.updatePlatformAccount.revenueNote}
            onChange={(e) => setRevenueNote(e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="flex items-center gap-2 text-[11px] text-[var(--dim)]">
          下一步
          <input
            aria-label={`${PLATFORM_FULL[account.platform]}下一步`}
            value={nextStep}
            {...FIELDS.updatePlatformAccount.nextStep}
            onChange={(e) => setNextStep(e.target.value)}
            placeholder="如 本人登录确认"
            className={inputCls}
          />
        </label>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <input
          aria-label={`${PLATFORM_FULL[account.platform]}备注`}
          value={note}
          {...FIELDS.updatePlatformAccount.note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="备注（账号名、开通进度…）"
          className={inputCls}
        />
        {dirty && (
          <button
            type="button"
            onClick={() => onSave({ status: account.status, ...fields })}
            className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent)] px-3 text-sm text-[var(--on-accent)]"
          >
            <Check size={14} /> 保存
          </button>
        )}
      </div>
    </div>
  );
}

function SettingsTab({
  data,
  invalidate,
  setNotice,
}: {
  data: State;
  invalidate: () => void;
  setNotice: (s: string) => void;
}) {
  const settings = data.settings;
  const [words, setWords] = useState(String(settings.defaultWords));
  const [tone, setTone] = useState(settings.defaultTone);
  const [coverStyle, setCoverStyle] = useState(settings.coverStyle);
  const [confirmClear, setConfirmClear] = useState(false);

  const update = useMutation({
    mutationFn: (args: Parameters<typeof api.updateSettings>[0]) => api.updateSettings(args),
    onSuccess: () => {
      invalidate();
      setNotice("设置已保存");
    },
    onError: () => setNotice("保存失败"),
  });
  const clearIgnored = useMutation({
    mutationFn: () => api.clearIgnoredTopics({}),
    onSuccess: () => {
      invalidate();
      setConfirmClear(false);
      setNotice("已忽略选题已清空");
    },
    onError: () => setNotice("清空失败"),
  });

  const exportAll = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        articles: data.articles.map((a) => ({
          title: a.title,
          summary: a.summary,
          body: a.body,
          tags: a.tags,
          slots: a.slots,
          createdAt: a.createdAt,
        })),
        topics: data.topics,
      },
      null,
      2,
    );
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "文章工作室导出.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="pt-4">
      <h2 className="font-song text-[17px] font-bold">设置</h2>
      <div className="mt-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="font-song text-[15px] font-bold">默认写作参数</p>
        <label className="mt-3 block text-[11px] text-[var(--dim)]" htmlFor="set-words">
          目标字数（200–5000）
        </label>
        <input
          id="set-words"
          type="number"
          {...FIELDS.updateSettings.defaultWords}
          value={words}
          onChange={(e) => setWords(e.target.value)}
          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
        />
        <label className="mt-3 block text-[11px] text-[var(--dim)]" htmlFor="set-tone">
          写作风格
        </label>
        <input
          id="set-tone"
          value={tone}
          {...FIELDS.updateSettings.defaultTone}
          onChange={(e) => setTone(e.target.value)}
          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
        />
        <label className="mt-3 block text-[11px] text-[var(--dim)]" htmlFor="set-cover">
          配图风格
        </label>
        <input
          id="set-cover"
          value={coverStyle}
          {...FIELDS.updateSettings.coverStyle}
          onChange={(e) => setCoverStyle(e.target.value)}
          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm"
        />
        <button
          type="button"
          disabled={update.isPending}
          onClick={() =>
            update.mutate({
              defaultWords: Math.min(5000, Math.max(200, Number(words) || 1200)),
              defaultTone: tone,
              coverStyle,
            })
          }
          className="mt-4 w-full rounded-full bg-[var(--accent)] text-sm text-[var(--on-accent)] disabled:opacity-50"
        >
          保存设置
        </button>
      </div>

      <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="font-song text-[15px] font-bold">数据</p>
        <p className="mt-1 text-sm text-[var(--dim)]">
          文章 {data.articles.length} 篇 · 选题 {data.topics.length} 条 · 任务日志{" "}
          {data.tasks.length} 条
        </p>
        <button
          type="button"
          onClick={exportAll}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-[var(--border)] text-sm"
        >
          <Download size={16} /> 导出全部（JSON）
        </button>
        {confirmClear ? (
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              disabled={clearIgnored.isPending}
              onClick={() => clearIgnored.mutate()}
              className="flex-1 rounded-full bg-[var(--accent)] text-sm text-[var(--on-accent)] disabled:opacity-50"
            >
              确认清空已忽略
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="flex-1 rounded-full border border-[var(--border)] text-sm"
            >
              取消
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="mt-2.5 w-full rounded-full border border-[var(--border)] text-sm text-[var(--dim)]"
          >
            清空已忽略选题
          </button>
        )}
      </div>
    </section>
  );
}
