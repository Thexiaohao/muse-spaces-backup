import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { api, type ApiResponse } from "./api";
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

type Deal = ApiResponse<typeof api, "listDeals">["deals"][number];
type Status = Deal["status"];
type Grade = Deal["grade"];
type Category = Deal["category"];
type VerifyState = Deal["verifyState"];
type Research = Deal["researchStatus"];
type StatusFilter = "todo" | "all" | "today" | "expiring" | "claimable" | "pending" | "claimed" | "abandoned" | "expired";
type GradeFilter = "all" | "high" | Grade;
type SortKey = "newest" | "deadline" | "grade";

/** 十类各有固定色，只做小胶囊/圆点点缀，不染标题正文。 */
const CATEGORIES: { name: Category; color: string }[] = [
  { name: "GPT", color: "--cat-gpt" },
  { name: "Gemini", color: "--cat-gemini" },
  { name: "Claude", color: "--cat-claude" },
  { name: "学生福利", color: "--cat-student" },
  { name: "开发工具", color: "--cat-dev" },
  { name: "国内羊毛", color: "--cat-domestic" },
  { name: "住宅IP与VPS", color: "--cat-vps" },
  { name: "外卡", color: "--cat-card" },
  { name: "其他特别福利", color: "--cat-other" },
  { name: "科技动态", color: "--cat-tech" },
];
const CATEGORY_COLOR: Record<Category, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.name, c.color]),
) as Record<Category, string>;
/** 快捷筛选片：默认「待处理」只看待核实+可领，已领取/已放弃/已过期不混进来。 */
const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "todo", label: "待处理" },
  { key: "claimable", label: "可领" },
  { key: "pending", label: "待核实" },
  { key: "today", label: "今日新增" },
  { key: "expiring", label: "快过期" },
  { key: "claimed", label: "已领取" },
  { key: "abandoned", label: "已放弃" },
  { key: "all", label: "全部" },
];
const GRADE_FILTERS: { key: GradeFilter; label: string }[] = [
  { key: "all", label: "全部等级" },
  { key: "high", label: "A级以上" },
  { key: "S", label: "S级" },
  { key: "A", label: "A级" },
  { key: "B", label: "B级" },
  { key: "C", label: "C级" },
  { key: "none", label: "未评级" },
];
const SORTS: { key: SortKey; label: string }[] = [
  { key: "newest", label: "最新在上" },
  { key: "deadline", label: "截止最近" },
  { key: "grade", label: "等级最高" },
];
const GRADE_RANK: Record<Grade, number> = { S: 0, A: 1, B: 2, C: 3, none: 4 };
const STATUSES: { key: Status; label: string }[] = [
  { key: "pending", label: "待核实" },
  { key: "claimable", label: "可领" },
  { key: "claimed", label: "已领取" },
  { key: "abandoned", label: "已放弃" },
  { key: "expired", label: "已过期" },
];
const GRADES: { key: Grade; label: string }[] = [
  { key: "S", label: "S级" }, { key: "A", label: "A级" }, { key: "B", label: "B级" },
  { key: "C", label: "C级" }, { key: "none", label: "未评级" },
];
const STATUS_LABEL: Record<Status, string> = {
  pending: "待核实", claimable: "可领", claimed: "已领取", abandoned: "已放弃", expired: "已过期",
};
/** 等级：S 金 / A 绿 / B 蓝 / C 灰。 */
const GRADE_COLOR: Record<Grade, string> = {
  S: "--tag-gold", A: "--tag-green", B: "--tag-blue", C: "--tag-grey", none: "--tag-grey",
};
/** 状态：待核实琥珀 / 可领青 / 已领取蓝 / 已放弃与已过期灰。 */
const STATUS_COLOR: Record<Status, string> = {
  pending: "--tag-amber", claimable: "--tag-teal", claimed: "--tag-blue",
  abandoned: "--tag-grey", expired: "--tag-grey",
};
const RESEARCH_LABEL: Record<Research, string> = {
  none: "未研究", done: "已完成", interrupted: "已中断",
};
const RESEARCH_COLOR: Record<Research, string> = {
  none: "--tag-grey", done: "--tag-emerald", interrupted: "--tag-amber",
};

/** 卡面小胶囊：等级/状态/研究三枚同尺寸 48×20px、10.5px 字，不挤标题；
 *  研究胶囊在底行最左，分类胶囊在右上截止胶囊下面。 */
const cardPillClass =
  "flex h-[20px] w-[48px] shrink-0 items-center justify-center rounded-full text-[10.5px] leading-none whitespace-nowrap";

/** 彩色胶囊：半透明同色底 + 同色边框 + 亮色字。 */
function tagStyle(colorVar: string, dashed = false): CSSProperties {
  return {
    color: `var(${colorVar})`,
    backgroundColor: `color-mix(in srgb, var(${colorVar}) 13%, transparent)`,
    border: `1px ${dashed ? "dashed" : "solid"} color-mix(in srgb, var(${colorVar}) 45%, transparent)`,
  };
}
function Tag({ color, dashed, children }: { color: string; dashed?: boolean; children: string }) {
  return (
    <span
      className="inline-flex h-[20px] shrink-0 items-center rounded-full px-2 text-[10.5px] leading-none font-medium whitespace-nowrap"
      style={tagStyle(color, dashed)}
    >
      {children}
    </span>
  );
}

function isToday(iso: string): boolean {
  const d = new Date(iso); const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}
function deadlineEnd(deadline: string): Date {
  return new Date(`${deadline}T23:59:59`);
}
function countdown(deadline: string | null): string {
  if (!deadline) return "无截止";
  const ms = deadlineEnd(deadline).getTime() - Date.now();
  if (ms < 0) return `已过${Math.ceil(-ms / 86_400_000)}天`;
  const totalHours = Math.floor(ms / 3_600_000);
  const days = Math.floor(totalHours / 24);
  if (days >= 1) return `剩${days}天`;
  if (totalHours >= 1) return `剩${totalHours}时`;
  return "今天截止";
}
function isUrgent(deadline: string | null): boolean {
  if (!deadline) return false;
  const ms = deadlineEnd(deadline).getTime() - Date.now();
  return ms >= 0 && ms <= 2 * 86_400_000;
}
function isExpiring(deal: Deal): boolean {
  if (!deal.deadline) return false;
  if (deal.status !== "pending" && deal.status !== "claimable") return false;
  const ms = deadlineEnd(deal.deadline).getTime() - Date.now();
  return ms >= 0 && ms <= 7 * 86_400_000;
}
/** 卡片底部价值只留一小段短语，完整价值在展开里看。 */
function shortBenefit(raw: string): string {
  const text = raw.trim();
  if (!text) return "";
  let first = (text.split(/[；;。\n]/)[0] ?? text).trim();
  first = first.replace(/[（(][^）)]*[）)]?\s*$/, "").trim();
  first = first.replace(/(?:至|到)\d{4}[-/]\d{1,2}[-/]\d{1,2}.*$/, "").trim();
  const commaHead = (first.split(/[，,、]/)[0] ?? first).trim();
  if (commaHead.length >= 4 && commaHead.length <= 10
    && /[\d$¥%]|免费|额度|折|抵扣|优惠/.test(commaHead)) {
    first = commaHead;
  }
  if (first.length > 10) {
    const total = text.match(/合计\s*(\d+(?:\.\d+)?\s*元)/);
    if (total?.[1] && /免费/.test(text)) return `免费领${total[1].replace(/\s/g, "")}`;
    const patterns: [RegExp, ((m: RegExpMatchArray) => string)?][] = [
      [/双倍额度|额度翻倍/],
      [/(?:首月|首年|前\d+个?月)\s*\$[\d,.]+(?:\/[月天年])?/,
        (m) => m[0].replace(/\s/g, "").replace(/个(?=月\$)/, "")],
      [/免费档?\s*\d+(?:\.\d+)?\s*(?:GiB|GB|TB|MB)(?:\/[天月])?/i,
        (m) => m[0].replace(/\s/g, "").replace(/^免费档/, "免费")],
      [/\$[\d,.]+\s*(?:抵扣金|额度|优惠券|券)/, (m) => m[0].replace(/\s/g, "")],
      [/Token\s*优惠/i, () => "Token优惠"],
      [/免费(?:领|得)?\s*\d+\s*(?:个?月|天|年|元|美元)/, (m) => m[0].replace(/\s/g, "")],
      [/\$[\d,.]+(?:\/[月天年])?/],
      [/[\d,.]+\s*(?:元|美元|%|折|倍额度|倍|个?月|天|积分)/, (m) => m[0].replace(/\s/g, "")],
      [/免费[^，。；;、\s]{0,4}/],
    ];
    for (const [re, fmt] of patterns) {
      const m = first.match(re) ?? text.match(re);
      if (m?.[0]) { first = fmt ? fmt(m) : m[0].trim(); break; }
    }
  }
  return first.length > 10 ? first.slice(0, 10) : first;
}
/** 时间只到小时，如 12/25 11时。 */
function stamp(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}时`;
}
function postedAt(iso: string): string {
  return stamp(iso);
}
/** 跳转胶囊直接标站名：X跳转 / L跳转 / 官网跳转，不写废话。 */
function jumpLabel(deal: Deal): string {
  if (!deal.link && deal.officialLink) return "官网跳转";
  const source = deal.source.trim();
  const probe = `${source} ${deal.link}`.toLowerCase();
  if (/linux\.do|linuxdo/.test(probe) || /^l站?$/.test(source.toLowerCase())) return "L跳转";
  if (/^x(?![a-z0-9])/i.test(source) || /(?:^|\/\/|\.)x\.com|twitter\.com/.test(deal.link.toLowerCase())) return "X跳转";
  if (source) {
    const name = source.replace(/站$/, "").replace(/帖子?$/, "").trim();
    if (name && name.length <= 8) return `${name}跳转`;
  }
  try {
    const host = new URL(deal.link).hostname.replace(/^www\./, "");
    const name = (host.split(".")[0] ?? "").trim();
    if (name && name.length <= 10) return `${name}跳转`;
  } catch { /* 无链接时下面兜底 */ }
  return "无链接";
}

/** 备注/说明展示前清洗：长链接、来源X、来源日期不贴进正文，跳转走胶囊。 */
function cleanNote(raw: string): string {
  return raw
    .replace(/[（(]\s*\d{4}[-/]\d{1,2}[-/]\d{1,2}[^）)]*[）)]/g, "")
    .replace(/https?:\/\/[^\s，。；;、）)]+/gi, "")
    .replace(/(?:^|\s)(?:www\.)?[a-z0-9-]+\.(?:com|cn|do|io|net|org|dev|app)\/[^\s，。；;、）)]*/gi, " ")
    .replace(/来源\s*[:：]?\s*(?:x|l站?|linux\.do|官网|原帖)?\s*(?=[。；;，,、）)]|$)/gi, "")
    .replace(/[（(]\s*[）)]/g, "")
    .replace(/\s+([，。；;、）)])/g, "$1")
    .replace(/([，。；;、])\1+/g, "$1")
    .replace(/^[，。；;、\s]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** 简介和标题说的是同一句就不重复显示，卡面少一行噪音。 */
function summaryIsRedundant(title: string, summary: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const t = norm(title);
  const s = norm(summary);
  if (!s) return true;
  return t.includes(s) || s.includes(t);
}

interface FormState {
  title: string; summary: string; body: string; comments: string; category: Category; grade: Grade; status: Status;
  verified: boolean; verifyState: VerifyState; researchStatus: Research;
  researchConclusion: string; threshold: string; deadline: string; link: string;
  officialLink: string; source: string; benefit: string; note: string;
}
const EMPTY_FORM: FormState = {
  title: "", summary: "", body: "", comments: "", category: "其他特别福利", grade: "none", status: "pending",
  verified: false, verifyState: "pending", researchStatus: "none", researchConclusion: "",
  threshold: "", deadline: "", link: "", officialLink: "", source: "", benefit: "", note: "",
};
type Feedback = "less" | "more";

const iconBtn = "pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]";
/** 六胶囊定版：三排两列、等宽等高 36px、全圆角、字 13px。 */
const capsule = "pressable flex h-9 min-h-0 w-full items-center justify-center rounded-full px-1 text-[13px] font-medium whitespace-nowrap disabled:opacity-35";
/**
 * 胶囊配色收敛克制：以黑白灰中性底为主，只留一点强调色给跳转与已请求状态。
 * neutral 中性灰 / emphasis 中性灰加粗（研究、聊天）/ accent 跳转淡金 /
 * active 已请求或已复制 / selected 已领取或已放弃选中（黑白反色）/
 * greyed 互斥灰掉（选了已领取则已放弃灰掉，反之亦然）。
 */
type CapsuleVariant = "neutral" | "emphasis" | "accent" | "active" | "selected" | "greyed";
function capsuleStyle(variant: CapsuleVariant = "neutral"): CSSProperties {
  switch (variant) {
    case "emphasis":
      return {
        color: "var(--text)",
        backgroundColor: "var(--surface2)",
        border: "1px solid transparent",
        fontWeight: 600,
      };
    case "accent":
      return {
        color: "var(--accent)",
        backgroundColor: "var(--accent-tint)",
        border: "1px solid color-mix(in srgb, var(--accent) 28%, transparent)",
        fontWeight: 600,
      };
    case "active":
      return {
        color: "var(--accent)",
        backgroundColor: "var(--accent-tint)",
        border: "1px solid color-mix(in srgb, var(--accent) 45%, transparent)",
        fontWeight: 600,
        opacity: 1,
      };
    case "selected":
      return {
        color: "var(--primary-text)",
        backgroundColor: "var(--primary-bg)",
        border: "1px solid var(--primary-bg)",
        fontWeight: 600,
        opacity: 1,
      };
    case "greyed":
      return {
        color: "var(--dim)",
        backgroundColor: "transparent",
        border: "1px solid var(--border)",
        opacity: 0.45,
      };
    default:
      return {
        color: "var(--text)",
        backgroundColor: "var(--surface2)",
        border: "1px solid transparent",
      };
  }
}

function Chevron({ open, size = 16, faint = false }: { open: boolean; size?: number; faint?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className={`shrink-0 text-[var(--dim)] ${faint ? "opacity-50" : ""}`}
      style={{
        transform: open ? "rotate(180deg)" : "rotate(0deg)",
        transition: "transform 0.3s var(--ease-spring)",
      }}>
      <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * 桌面离散滚轮平滑：滚轮一格原本一步瞬移，这里把目标位置累加起来，
 * 用 rAF + 指数缓动（时间常数约 110ms，60fps 下每帧追赶约 14%）平滑追赶，
 * 连续滚动目标叠加，松手后自然收尾。只劫持离散滚轮格：
 * 触控板像素级小步进（deltaMode=0 且 |deltaY|<40）、触摸、键盘、拖滚动条
 * 全部原生；内层可滚区域（文本框、下拉等）里的滚轮也放行原生。
 * prefers-reduced-motion 时完全不启用。
 */
function useSmoothWheel() {
  useEffect(() => {
    const scroller = document.querySelector<HTMLElement>("[data-generated-space-root]")
      ?? (document.scrollingElement as HTMLElement | null);
    if (!scroller) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let target = scroller.scrollTop;
    let lastSet = scroller.scrollTop;
    let raf = 0;
    let lastTime = 0;

    const maxScroll = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      target = scroller.scrollTop;
      lastSet = target;
    };
    const step = (now: number) => {
      const dt = Math.min(64, Math.max(1, now - lastTime));
      lastTime = now;
      // 用户拖了滚动条/键盘改了位置：当前位置与上次设定对不上就交还原生。
      if (Math.abs(scroller.scrollTop - lastSet) > 2) { stop(); return; }
      target = Math.min(maxScroll(), Math.max(0, target));
      const diff = target - scroller.scrollTop;
      if (Math.abs(diff) < 0.5) {
        scroller.scrollTop = target;
        lastSet = target;
        raf = 0;
        return;
      }
      const next = scroller.scrollTop + diff * (1 - Math.exp(-dt / 110));
      scroller.scrollTop = next;
      lastSet = scroller.scrollTop;
      raf = requestAnimationFrame(step);
    };
    const onWheel = (e: WheelEvent) => {
      if (reduced.matches || e.ctrlKey || e.defaultPrevented) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const discrete = e.deltaMode !== 0 || Math.abs(e.deltaY) >= 40;
      if (!discrete) return; // 触控板小步进：原生
      // 事件落在内层可滚元素里（文本框等）：原生，不劫持。
      let el = e.target instanceof HTMLElement ? e.target : null;
      while (el && el !== scroller) {
        const oy = getComputedStyle(el).overflowY;
        if ((oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 1) return;
        el = el.parentElement;
      }
      e.preventDefault();
      const delta = e.deltaMode === 1 ? e.deltaY * 40
        : e.deltaMode === 2 ? e.deltaY * scroller.clientHeight * 0.9
        : e.deltaY;
      if (!raf) { target = scroller.scrollTop; lastSet = target; }
      target = Math.min(maxScroll(), Math.max(0, target + delta));
      if (!raf) {
        lastTime = performance.now();
        raf = requestAnimationFrame(step);
      }
    };
    const onInterrupt = () => { if (raf) stop(); };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    scroller.addEventListener("touchstart", onInterrupt, { passive: true });
    scroller.addEventListener("pointerdown", onInterrupt);
    window.addEventListener("keydown", onInterrupt);
    return () => {
      scroller.removeEventListener("wheel", onWheel);
      scroller.removeEventListener("touchstart", onInterrupt);
      scroller.removeEventListener("pointerdown", onInterrupt);
      window.removeEventListener("keydown", onInterrupt);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
}

export function App() {
  useSmoothWheel();
  const queryClient = useQueryClient();
  const dealsQuery = useQuery({
    queryKey: ["deals"],
    queryFn: () => api.listDeals({}),
    // 有侧聊正在打开时轮询，横幅自动从「打开中」翻到「已打开」。
    refetchInterval: (query) =>
      query.state.data?.sideNotices.some((n) => n.status === "pending") ? 8000 : false,
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["deals"] });

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("todo");
  const [categoryFilter, setCategoryFilter] = useState<Category | "all">("all");
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("newest");
  const [openPanel, setOpenPanel] = useState<"category" | "grade" | "sort" | null>(null);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  // 格局：一列（默认）/ 两列。偏好以服务端 settings 为准（空间 iframe 里
  // localStorage 存不住，每次打开变回单列），localStorage 只作即时缓存：
  // 先按缓存画，服务端值回来再对齐（见下方同步 effect）；切换时写服务端。
  // 窄屏（<640px）即使选了两列也自动一列：两列时卡内标题会被左右胶囊挤没，
  // 偏好不丢，窗口变宽自动恢复两列。
  const [columns, setColumns] = useState<1 | 2>(() => {
    try {
      return window.localStorage.getItem("yangmao-layout-columns") === "2" ? 2 : 1;
    } catch {
      return 1;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("yangmao-layout-columns", String(columns));
    } catch { /* 缓存存不了不影响服务端记忆 */ }
  }, [columns]);
  // 两列只在宽屏真正分列；窄屏保持单列原顺序。
  const [wideScreen, setWideScreen] = useState(
    () => window.matchMedia("(min-width: 640px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const onChange = () => setWideScreen(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const twoCol = columns === 2 && wideScreen;
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState<{ msg: string; key: number } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const deals = useMemo(() => dealsQuery.data?.deals ?? [], [dealsQuery.data]);
  const autoCleanup = dealsQuery.data?.autoCleanup ?? false;
  const pendingSet = useMemo(
    () => new Set((dealsQuery.data?.pendingRequests ?? []).map((r) => `${r.dealId}:${r.kind}`)),
    [dealsQuery.data],
  );
  const feedbackMap = useMemo(
    () => new Map((dealsQuery.data?.feedbacks ?? []).map((f) => [f.dealId, f.direction])),
    [dealsQuery.data],
  );
  // 同一条目只显示最新一条横幅（服务端已合并，这里再兜一层防历史重复）。
  const sideNotices = useMemo(() => {
    const seen = new Set<number>();
    return (dealsQuery.data?.sideNotices ?? []).filter((n) => {
      if (seen.has(n.dealId)) return false;
      seen.add(n.dealId);
      return true;
    });
  }, [dealsQuery.data]);
  // 研究/聊天共用同一个旁聊：任一已打开，两个按钮都算「侧聊已开」。
  const doneSet = useMemo(
    () => new Set(sideNotices.filter((n) => n.status === "done")
      .flatMap((n) => [`${n.dealId}:research`, `${n.dealId}:chat`])),
    [sideNotices],
  );

  const showToast = useCallback((msg: string, ms = 2200) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ msg, key: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);
  const fail = (e: unknown) => showToast(e instanceof Error ? e.message : "操作失败，请重试");

  const save = useMutation({
    mutationFn: (v: FormState) => api.addDeal({ ...v, deadline: v.deadline || null }),
    onSuccess: () => {
      setFormOpen(false); setForm(EMPTY_FORM); setFormError("");
      showToast("已记到看板");
    },
    onError: (e) => setFormError(e instanceof Error ? e.message : "保存失败，请重试。"),
    onSettled: invalidate,
  });
  const setStatus = useMutation({
    mutationFn: (a: { id: number; status: Status }) => api.setStatus(a),
    onError: fail, onSettled: invalidate,
  });
  const feedback = useMutation({
    mutationFn: (a: { dealId: number; direction: Feedback }) => api.setFeedback(a),
    onSuccess: (r) => showToast(
      r.direction === "less" ? "已减少推荐，巡查会少报这类（全部里可取消）"
        : r.direction === "more" ? "已多推荐，巡查会多留意这类"
        : "已取消反馈",
      3000,
    ),
    onError: fail, onSettled: invalidate,
  });
  const cleanup = useMutation({
    mutationFn: () => api.cleanup({}),
    onSuccess: (r) => showToast(r.removed > 0 ? `已清理 ${r.removed} 条` : "无可清理"),
    onError: fail, onSettled: invalidate,
  });
  const toggleAuto = useMutation({
    mutationFn: (enabled: boolean) => api.setAutoCleanup({ enabled }),
    onSuccess: (r) => showToast(r.autoCleanup ? "自动清理已开启" : "自动清理已关闭"),
    onError: fail, onSettled: invalidate,
  });
  const requestSide = useMutation({
    mutationFn: (a: { dealId: number; kind: "research" | "chat" }) => api.requestSideChat(a),
    onSuccess: (r) => {
      if (r.state === "failed") {
        showToast("侧聊没发出去，再点一次", 4000);
      } else if (r.already) {
        showToast(`侧聊「${r.chatName}」打开中，好了主界面会通知你`, 4000);
      } else {
        showToast(`正在打开侧聊「${r.chatName}」，打开后主界面会通知你`, 4500);
      }
    },
    onError: fail, onSettled: invalidate,
  });
  const dedupe = useMutation({
    mutationFn: () => api.dedupeBoard({}),
    onSuccess: (r) => showToast(
      r.removed > 0 ? `查重完成，合并删除 ${r.removed} 条重复` : "查重完成，没有重复条目",
      3500,
    ),
    onError: fail, onSettled: invalidate,
  });
  const dismissNotice = useMutation({
    mutationFn: (id: number) => api.dismissSideNotice({ id }),
    onError: fail, onSettled: invalidate,
  });

  // 格局记忆：首次拿到服务端值时对齐（本次已手动切过就不覆盖）；
  // 切换立即生效并写服务端，写失败回滚并提示，不假装记住。
  const layoutTouched = useRef(false);
  const layoutSynced = useRef(false);
  useEffect(() => {
    if (!dealsQuery.data || layoutSynced.current) return;
    layoutSynced.current = true;
    if (!layoutTouched.current) setColumns(dealsQuery.data.layoutColumns);
  }, [dealsQuery.data]);
  function toggleColumns() {
    const next: 1 | 2 = columns === 2 ? 1 : 2;
    layoutTouched.current = true;
    // 切换后总高度变了，按滚动比例恢复位置，尽量停在原来那批卡附近。
    const scroller = document.querySelector<HTMLElement>("[data-generated-space-root]")
      ?? (document.scrollingElement as HTMLElement | null);
    const range = scroller ? scroller.scrollHeight - scroller.clientHeight : 0;
    const ratio = scroller && range > 0 ? scroller.scrollTop / range : 0;
    setColumns(next);
    if (scroller && ratio > 0) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const nextRange = scroller.scrollHeight - scroller.clientHeight;
        if (nextRange > 0) scroller.scrollTop = ratio * nextRange;
      }));
    }
    api.setLayoutColumns({ columns: next })
      .then(() => {
        queryClient.setQueryData<ApiResponse<typeof api, "listDeals">>(
          ["deals"],
          (old) => (old ? { ...old, layoutColumns: next } : old),
        );
      })
      .catch(() => {
        setColumns(columns);
        showToast("格局没存住，再点一次", 3000);
      });
  }

  const autoRan = useRef(false);
  useEffect(() => {
    if (autoCleanup && !autoRan.current && dealsQuery.data) {
      autoRan.current = true;
      api.cleanup({}).then(() => invalidate()).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCleanup, dealsQuery.data]);

  // 垃圾桶：短按清一次，长按开关自动清理（开启发光 + 小提醒）。
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const [trashPressing, setTrashPressing] = useState(false);
  function trashDown() {
    longPressed.current = false;
    setTrashPressing(true);
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      setTrashPressing(false);
      toggleAuto.mutate(!autoCleanup);
    }, 600);
  }
  function trashUp() {
    setTrashPressing(false);
    if (pressTimer.current) clearTimeout(pressTimer.current);
  }
  function trashClick() {
    if (longPressed.current) { longPressed.current = false; return; }
    cleanup.mutate();
  }

  const matchesStatus = (d: Deal, key: StatusFilter): boolean => {
    // 减少推荐：只隐藏这一条本身（待处理类筛选里不出现），不是已放弃；
    // 「全部」和已领取/已放弃筛选里还在，能再点一次取消。排序不变，不连坐整类。
    if (feedbackMap.get(d.id) === "less"
      && (key === "todo" || key === "claimable" || key === "pending"
        || key === "today" || key === "expiring")) return false;
    switch (key) {
      case "all": return true;
      case "todo": return d.status === "pending" || d.status === "claimable";
      case "today": return isToday(d.createdAt) && d.status !== "abandoned" && d.status !== "expired";
      case "expiring": return isExpiring(d);
      default: return d.status === key;
    }
  };
  const statusCount = (key: StatusFilter): number => deals.filter((d) => matchesStatus(d, key)).length;
  // 分类/等级计数只算当前状态筛选内的，数字和点进去看到的一致。
  const inStatus = deals.filter((d) => matchesStatus(d, statusFilter));
  const categoryCount = (c: Category) => inStatus.filter((d) => d.category === c).length;
  const gradeCount = (g: GradeFilter) => inStatus.filter((d) =>
    g === "all" ? true : g === "high" ? d.grade === "S" || d.grade === "A" : d.grade === g).length;
  const claimableCount = statusCount("claimable");
  const filtersDirty = statusFilter !== "todo" || categoryFilter !== "all"
    || gradeFilter !== "all" || sortKey !== "newest" || search.trim() !== "";
  function clearFilters() {
    setStatusFilter("todo"); setCategoryFilter("all"); setGradeFilter("all");
    setSortKey("newest"); setSearch(""); setOpenPanel(null);
  }

  const visible = useMemo(() => {
    const keywords = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = deals.filter((d) => {
      if (!matchesStatus(d, statusFilter)) return false;
      if (categoryFilter !== "all" && d.category !== categoryFilter) return false;
      if (gradeFilter === "high" && d.grade !== "S" && d.grade !== "A") return false;
      if (gradeFilter !== "all" && gradeFilter !== "high" && d.grade !== gradeFilter) return false;
      if (keywords.length === 0) return true;
      const haystack = [d.title, d.summary, d.body, d.comments, d.category, d.threshold,
        d.source, d.benefit, d.note, d.researchConclusion].join(" ").toLowerCase();
      return keywords.every((kw) => haystack.includes(kw));
    });
    if (sortKey === "deadline") {
      return [...filtered].sort((a, b) =>
        (a.deadline ?? "9999-99-99").localeCompare(b.deadline ?? "9999-99-99")
        || b.createdAt.localeCompare(a.createdAt));
    }
    if (sortKey === "grade") {
      return [...filtered].sort((a, b) =>
        GRADE_RANK[a.grade] - GRADE_RANK[b.grade]
        || b.createdAt.localeCompare(a.createdAt));
    }
    return filtered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deals, feedbackMap, statusFilter, categoryFilter, gradeFilter, sortKey, search]);

  // 最新排序时按天分组，杂乱的长列表有个落点。
  const groups = useMemo(() => {
    if (sortKey !== "newest") return [{ label: "", items: visible }];
    const today: Deal[] = []; const yesterday: Deal[] = []; const earlier: Deal[] = [];
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
    for (const d of visible) {
      const t = new Date(d.createdAt).getTime();
      if (t >= startOfToday.getTime()) today.push(d);
      else if (t >= startOfToday.getTime() - 86_400_000) yesterday.push(d);
      else earlier.push(d);
    }
    return [
      { label: "今日", items: today },
      { label: "昨日", items: yesterday },
      { label: "更早", items: earlier },
    ].filter((g) => g.items.length > 0);
  }, [visible, sortKey]);

  const expandedVisible = visible.filter((d) => expanded.has(d.id)).length;
  // 卡片回调全部稳定引用 + DealCard memo：展开一张、打字搜索时
  // 不再整列卡片跟着重渲染，长列表滚动和点按都不顿。
  const toggleExpand = useCallback((id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);
  const { mutate: requestSideMutate } = requestSide;
  const { mutate: setStatusMutate } = setStatus;
  const { mutate: feedbackMutate } = feedback;
  const cardRequest = useCallback(
    (dealId: number, kind: "research" | "chat") => requestSideMutate({ dealId, kind }),
    [requestSideMutate],
  );
  const cardSetStatus = useCallback(
    (id: number, status: Status) => setStatusMutate({ id, status }),
    [setStatusMutate],
  );
  const cardFeedback = useCallback(
    (dealId: number, direction: Feedback) => feedbackMutate({ dealId, direction }),
    [feedbackMutate],
  );
  const allExpanded = visible.length > 0 && expandedVisible === visible.length;

  function openAdd() { setForm(EMPTY_FORM); setFormError(""); setFormOpen(true); }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) { setFormError("先写个标题，不然之后认不出来是哪条。"); return; }
    if (form.grade === "S" && !form.verified) { setFormError("未核实不能标 S 级，先核实再定级。"); return; }
    save.mutate(form);
  }

  /** 复制成功由按钮自己短暂变「已复制 ✓」，这里只报失败。 */
  const copyLink = useCallback(async (url: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch { ok = false; }
      document.body.removeChild(ta);
      if (!ok) showToast("复制失败，长按链接手动复制");
      return ok;
    }
  }, [showToast]);

  const inputClass = "w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]";
  const labelClass = "block pb-1 text-sm font-medium text-[var(--text)]";
  const gradeLabel = GRADE_FILTERS.find((g) => g.key === gradeFilter)?.label ?? "全部等级";
  const sortLabel = SORTS.find((s) => s.key === sortKey)?.label ?? "最新在上";

  const filterItem = (active: boolean) =>
    `pressable flex h-10 min-h-0 w-full items-center gap-2 rounded-2xl px-3 text-left text-[13px] ${
      active ? "bg-[var(--accent-tint)] font-semibold text-[var(--accent)]" : "text-[var(--text)]"
    }`;

  const renderCard = (deal: Deal, layout: "stacked" | "face" = "stacked") => (
    <DealCard
      key={deal.id}
      deal={deal}
      layout={layout}
      open={expanded.has(deal.id)}
      onToggle={toggleExpand}
      researchPending={pendingSet.has(`${deal.id}:research`)}
      chatPending={pendingSet.has(`${deal.id}:chat`)}
      researchDone={doneSet.has(`${deal.id}:research`)}
      chatDone={doneSet.has(`${deal.id}:chat`)}
      onRequest={cardRequest}
      onSetStatus={cardSetStatus}
      onCopy={copyLink}
      feedback={feedbackMap.get(deal.id) ?? null}
      onFeedback={cardFeedback}
    />
  );
  const renderDetail = (deal: Deal, side: "left" | "right") => (
    <DealDetailCell
      key={`detail-${deal.id}`}
      deal={deal}
      side={side}
      onToggle={toggleExpand}
      researchPending={pendingSet.has(`${deal.id}:research`)}
      chatPending={pendingSet.has(`${deal.id}:chat`)}
      researchDone={doneSet.has(`${deal.id}:research`)}
      chatDone={doneSet.has(`${deal.id}:chat`)}
      onRequest={cardRequest}
      onSetStatus={cardSetStatus}
      onCopy={copyLink}
      feedback={feedbackMap.get(deal.id) ?? null}
      onFeedback={cardFeedback}
    />
  );

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]"
      onContextMenu={(e) => {
        // 长按不弹菜单、不选字；输入框保留粘贴菜单。
        if (!(e.target as HTMLElement).closest("input,textarea")) e.preventDefault();
      }}>
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className={`mx-auto w-full px-4 pt-5 pb-36 ${columns === 2 ? "max-w-5xl" : "max-w-3xl"}`}>
        <header className="no-select flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] leading-7 font-bold tracking-tight">羊毛看板</h1>
            <p className="pt-0.5 text-[12px] leading-4 whitespace-nowrap text-[var(--dim)] tabular-nums">
              待处理 {statusCount("todo")} 条 · {claimableCount} 条可领 · 核查 {stamp(dealsQuery.data?.lastChecked ?? null)}
            </p>
          </div>
          <button
            type="button"
            aria-label={columns === 2 ? "切换为一列格局" : "切换为两列格局"}
            title={columns === 2 ? "切换为一列格局" : "切换为两列格局"}
            aria-pressed={columns === 2}
            onClick={toggleColumns}
            className={iconBtn}
          >
            {/* 图标画当前格局：一列=两条宽块，两列=四宫格。 */}
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              {columns === 2 ? (
                <>
                  <rect x="4" y="4" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.8" />
                  <rect x="13" y="4" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.8" />
                  <rect x="4" y="13" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.8" />
                  <rect x="13" y="13" width="7" height="7" rx="2" stroke="currentColor" strokeWidth="1.8" />
                </>
              ) : (
                <>
                  <rect x="4" y="4" width="16" height="7" rx="2" stroke="currentColor" strokeWidth="1.8" />
                  <rect x="4" y="13" width="16" height="7" rx="2" stroke="currentColor" strokeWidth="1.8" />
                </>
              )}
            </svg>
          </button>
          <button
            type="button"
            aria-label={allExpanded ? "全部收起" : "全部展开"}
            onClick={() => setExpanded(allExpanded ? new Set() : new Set(visible.map((d) => d.id)))}
            className={iconBtn}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"
              style={{
                transform: allExpanded ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 0.34s var(--ease-spring)",
              }}>
              <path d="M6 5l6 6 6-6M6 12l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            aria-label={`清理过期条目，短按清理一次，长按${autoCleanup ? "关闭" : "开启"}自动清理`}
            aria-pressed={autoCleanup}
            onPointerDown={trashDown}
            onPointerUp={trashUp}
            onPointerLeave={trashUp}
            onPointerCancel={trashUp}
            onContextMenu={(e) => e.preventDefault()}
            onClick={trashClick}
            className={`${iconBtn} touch-none select-none ${autoCleanup ? "trash-on" : ""} ${trashPressing ? "trash-pressing" : ""}`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m3 0l-.8 12.2a1 1 0 01-1 .8H7.8a1 1 0 01-1-.8L6 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </header>

        {sideNotices.length > 0 && (
          <section aria-label="侧聊通知" className="no-select mt-3 space-y-2">
            {sideNotices.map((n) => (
              <div key={n.id}
                className="panel-in flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-[13px]"
                style={n.status === "done"
                  ? { borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)", backgroundColor: "var(--accent-tint)" }
                  : { borderColor: "var(--border)", backgroundColor: "var(--surface)" }}>
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: n.status === "done" ? "var(--tag-green)"
                      : n.status === "pending" ? "var(--tag-amber)" : "var(--urgent)",
                  }} />
                <p className="min-w-0 flex-1 leading-5">
                  {n.status === "done" && <>侧聊已打开：<strong>{n.chatName}</strong>，去旁聊列表打开{n.kind === "research" ? "看研究" : "聊"}</>}
                  {n.status === "pending" && <>正在打开侧聊「{n.chatName}」…打开后主界面会通知你</>}
                  {n.status === "failed" && <>侧聊没打开成功（{n.title || "条目已不存在"}），重新点一次聊天</>}
                </p>
                <button type="button" aria-label={`关闭通知：${n.chatName}`}
                  onClick={() => dismissNotice.mutate(n.id)}
                  className="pressable min-h-0 shrink-0 rounded-full px-2 py-1 text-[12px] font-medium text-[var(--dim)]">
                  知道了
                </button>
              </div>
            ))}
          </section>
        )}

        <div className="relative mt-4">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--dim)]">
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
            <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            aria-label="搜索情报" placeholder="搜标题、门槛、来源…"
            value={search} onChange={(e) => setSearch(e.target.value)}
            className="h-10 min-h-0 w-full rounded-full border border-[var(--border)] bg-[var(--surface)] pr-3.5 pl-9 text-[14px] outline-none placeholder:text-[var(--dim)] focus:border-[var(--accent)]"
          />
        </div>

        <div className="no-select mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="状态快捷筛选">
          {STATUS_FILTERS.map((s) => {
            const active = statusFilter === s.key;
            return (
              <button key={s.key} type="button" aria-pressed={active}
                aria-label={`${s.label}，${statusCount(s.key)}条`}
                onClick={() => setStatusFilter(s.key)}
                className="pressable flex h-8 min-h-0 items-center gap-1 rounded-full px-3 text-[13px] tabular-nums"
                style={active
                  ? { backgroundColor: "var(--primary-bg)", color: "var(--primary-text)", fontWeight: 600 }
                  : { backgroundColor: "var(--surface)", color: "var(--dim)", border: "1px solid var(--border)" }}>
                {s.label}
                <span className={active ? "opacity-70" : "opacity-60"}>{statusCount(s.key)}</span>
              </button>
            );
          })}
        </div>

        <div className="no-select mt-2 grid grid-cols-3 gap-2">
          <button
            type="button" aria-expanded={openPanel === "category"}
            aria-label={`分类筛选，当前${categoryFilter === "all" ? "全部分类" : categoryFilter}`}
            onClick={() => setOpenPanel(openPanel === "category" ? null : "category")}
            className="pressable flex h-9 min-h-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px]"
          >
            <span className="min-w-0 flex-1 truncate text-left font-semibold">
              {categoryFilter === "all" ? "全部分类" : categoryFilter}
            </span>
            <Chevron open={openPanel === "category"} />
          </button>
          <button
            type="button" aria-expanded={openPanel === "grade"}
            aria-label={`等级筛选，当前${gradeLabel}`}
            onClick={() => setOpenPanel(openPanel === "grade" ? null : "grade")}
            className="pressable flex h-9 min-h-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px]"
          >
            <span className="min-w-0 flex-1 truncate text-left font-semibold">{gradeLabel}</span>
            <Chevron open={openPanel === "grade"} />
          </button>
          <button
            type="button" aria-expanded={openPanel === "sort"}
            aria-label={`排序，当前${sortLabel}`}
            onClick={() => setOpenPanel(openPanel === "sort" ? null : "sort")}
            className="pressable flex h-9 min-h-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-[13px]"
          >
            <span className="min-w-0 flex-1 truncate text-left font-semibold">{sortLabel}</span>
            <Chevron open={openPanel === "sort"} />
          </button>
        </div>

        {openPanel === "category" && (
          <section aria-label="分类列表" className="panel-in panel-solid no-select mt-2.5 rounded-[24px] border border-[var(--border)] p-2 shadow-lg">
            <button type="button" aria-pressed={categoryFilter === "all"}
              onClick={() => { setCategoryFilter("all"); setOpenPanel(null); }}
              className={filterItem(categoryFilter === "all")}>
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#8e8e93]" aria-hidden="true" />
              <span className="flex-1">全部分类</span>
              <span className="text-[var(--dim)] tabular-nums">{inStatus.length}</span>
            </button>
            <div className="grid grid-cols-2 gap-1">
              {CATEGORIES.map((c) => (
                <button key={c.name} type="button" aria-pressed={categoryFilter === c.name}
                  onClick={() => { setCategoryFilter(c.name); setOpenPanel(null); }}
                  className={filterItem(categoryFilter === c.name)}>
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: `var(${c.color})` }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="text-[var(--dim)] tabular-nums">{categoryCount(c.name)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {openPanel === "grade" && (
          <section aria-label="等级列表" className="panel-in panel-solid no-select mt-2.5 rounded-[24px] border border-[var(--border)] p-2 shadow-lg">
            <div className="grid grid-cols-2 gap-1">
              {GRADE_FILTERS.map((g) => (
                <button key={g.key} type="button" aria-pressed={gradeFilter === g.key}
                  onClick={() => { setGradeFilter(g.key); setOpenPanel(null); }}
                  className={filterItem(gradeFilter === g.key)}>
                  <span className="min-w-0 flex-1 truncate">{g.label}</span>
                  <span className="text-[var(--dim)] tabular-nums">{gradeCount(g.key)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {openPanel === "sort" && (
          <section aria-label="排序列表" className="panel-in panel-solid no-select mt-2.5 rounded-[24px] border border-[var(--border)] p-2 shadow-lg">
            <div className="grid grid-cols-3 gap-1">
              {SORTS.map((s) => (
                <button key={s.key} type="button" aria-pressed={sortKey === s.key}
                  onClick={() => { setSortKey(s.key); setOpenPanel(null); }}
                  className={`${filterItem(sortKey === s.key)} justify-center`}>
                  {s.label}
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="no-select mt-3.5 flex items-center gap-2 text-[12px] text-[var(--dim)] tabular-nums">
          <p className="min-w-0 flex-1 truncate">
            显示 {visible.length} 条{expandedVisible > 0 ? ` · 已展开 ${expandedVisible}` : ""}
            {dealsQuery.data ? ` · 查重库 ${dealsQuery.data.seenCount} 指纹` : ""}
          </p>
          {filtersDirty && (
            <button type="button" onClick={clearFilters}
              className="pressable min-h-0 shrink-0 rounded-full px-2 py-1 font-medium text-[var(--accent)]">
              清除筛选
            </button>
          )}
          <button type="button" disabled={dedupe.isPending}
            aria-label="查重清理，合并重复条目"
            onClick={() => dedupe.mutate()}
            className="pressable min-h-0 shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--text)] disabled:opacity-50">
            {dedupe.isPending ? "查重中…" : "查重清理"}
          </button>
        </div>

        {formOpen && (
          <form ref={formRef} onSubmit={submit} aria-label="添加情报"
            className="panel-in mt-4 space-y-3 rounded-[24px] border border-[var(--border)] bg-[var(--surface)] p-4"
            style={{ boxShadow: "var(--card-shadow)" }}>
            <h2 className="text-lg font-semibold">加一条情报</h2>
            <div>
              <label htmlFor="f-title" className={labelClass}>标题 *</label>
              <input id="f-title" value={form.title} {...FIELDS.addDeal.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="完整标题，会整段展示" className={inputClass} />
            </div>
            <div>
              <label htmlFor="f-summary" className={labelClass}>小简介</label>
              <textarea id="f-summary" value={form.summary} {...FIELDS.addDeal.summary} rows={2}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
                placeholder="一两句说清是什么、值多少" className={inputClass} />
            </div>
            <div>
              <label htmlFor="f-body" className={labelClass}>压缩正文</label>
              <textarea id="f-body" value={form.body} {...FIELDS.addDeal.body} rows={4}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                placeholder="一段讲清是什么、怎么领、有什么坑（展开区第一段）" className={inputClass} />
            </div>
            <div>
              <label htmlFor="f-comments" className={labelClass}>评论要点</label>
              <textarea id="f-comments" value={form.comments} {...FIELDS.addDeal.comments} rows={3}
                onChange={(e) => setForm({ ...form, comments: e.target.value })}
                placeholder="帖子回帖里有用的，一行一条（展开区单独成评论区）" className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="f-category" className={labelClass}>分类</label>
                <select id="f-category" value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as Category })} className={inputClass}>
                  {CATEGORIES.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="f-status" className={labelClass}>状态</label>
                <select id="f-status" value={form.status}
                  onChange={(e) => {
                    const s = e.target.value as Status;
                    setForm({
                      ...form, status: s,
                      verified: s === "pending" ? false : form.verified,
                      verifyState: s === "pending" && form.verifyState === "verified" ? "pending" : form.verifyState,
                    });
                  }} className={inputClass}>
                  {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="f-grade" className={labelClass}>等级</label>
                <select id="f-grade" value={form.grade}
                  onChange={(e) => setForm({ ...form, grade: e.target.value as Grade })} className={inputClass}>
                  {GRADES.map((g) => (
                    <option key={g.key} value={g.key} disabled={g.key === "S" && !form.verified}>
                      {g.label}{g.key === "S" && !form.verified ? "（未核实不可标）" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="f-deadline" className={labelClass}>截止日期</label>
                <input id="f-deadline" type="date" value={form.deadline}
                  onChange={(e) => setForm({ ...form, deadline: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label htmlFor="f-verify" className={labelClass}>核实状态</label>
                <select id="f-verify" value={form.verifyState}
                  onChange={(e) => {
                    const v = e.target.value as VerifyState;
                    setForm({ ...form, verifyState: v, verified: v === "verified" });
                  }} className={inputClass}>
                  <option value="pending">待核</option>
                  <option value="verified">已核实</option>
                  <option value="rumor">传闻</option>
                  <option value="unverified">未核实</option>
                </select>
              </div>
              <div>
                <label htmlFor="f-research" className={labelClass}>研究状态</label>
                <select id="f-research" value={form.researchStatus}
                  onChange={(e) => setForm({ ...form, researchStatus: e.target.value as Research })} className={inputClass}>
                  <option value="none">未研究</option>
                  <option value="done">已完成</option>
                  <option value="interrupted">已中断</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="f-conclusion" className={labelClass}>研究结论</label>
              <input id="f-conclusion" value={form.researchConclusion} {...FIELDS.addDeal.researchConclusion}
                onChange={(e) => setForm({ ...form, researchConclusion: e.target.value })}
                placeholder="比如：可领 / 帖子说法待核" className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="f-benefit" className={labelClass}>价值/优惠</label>
                <input id="f-benefit" value={form.benefit} {...FIELDS.addDeal.benefit}
                  onChange={(e) => setForm({ ...form, benefit: e.target.value })}
                  placeholder="比如：免费 2 个月" className={inputClass} />
              </div>
              <div>
                <label htmlFor="f-threshold" className={labelClass}>门槛</label>
                <input id="f-threshold" value={form.threshold} {...FIELDS.addDeal.threshold}
                  onChange={(e) => setForm({ ...form, threshold: e.target.value })}
                  placeholder="比如：企业邮箱 / 新用户" className={inputClass} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="f-source" className={labelClass}>来源</label>
                <input id="f-source" value={form.source} {...FIELDS.addDeal.source}
                  onChange={(e) => setForm({ ...form, source: e.target.value })}
                  placeholder="L站 / X / 官网" className={inputClass} />
              </div>
              <div>
                <label htmlFor="f-note" className={labelClass}>备注</label>
                <input id="f-note" value={form.note} {...FIELDS.addDeal.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  placeholder="领取路径之类" className={inputClass} />
              </div>
            </div>
            <div>
              <label htmlFor="f-link" className={labelClass}>来源链接</label>
              <input id="f-link" inputMode="url" value={form.link} {...FIELDS.addDeal.link}
                onChange={(e) => setForm({ ...form, link: e.target.value })}
                placeholder="帖子/来源链接（可选）" className={inputClass} />
            </div>
            <div>
              <label htmlFor="f-official" className={labelClass}>官方链接</label>
              <input id="f-official" inputMode="url" value={form.officialLink} {...FIELDS.addDeal.officialLink}
                onChange={(e) => setForm({ ...form, officialLink: e.target.value })}
                placeholder="活动官方页（可选）" className={inputClass} />
            </div>
            {formError && <p role="alert" className="text-sm" style={{ color: "var(--urgent)" }}>{formError}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={save.isPending}
                className="pressable min-h-11 flex-1 rounded-full bg-[var(--primary-bg)] font-semibold text-[var(--primary-text)] disabled:opacity-60">
                {save.isPending ? "保存中…" : "记到看板"}
              </button>
              <button type="button" onClick={() => setFormOpen(false)}
                className="pressable min-h-11 rounded-full border border-[var(--border)] px-5 text-[var(--dim)]">取消</button>
            </div>
          </form>
        )}

        <section aria-label="情报列表" className="pt-3">
          {dealsQuery.isPending && <p className="py-10 text-center text-[var(--dim)]">加载中…</p>}
          {dealsQuery.error && (
            <div className="py-10 text-center">
              <p className="text-[var(--dim)]">看板没加载出来。</p>
              <button type="button" onClick={() => dealsQuery.refetch()}
                className="pressable mt-3 min-h-11 rounded-full bg-[var(--primary-bg)] px-5 font-semibold text-[var(--primary-text)]">重新加载</button>
            </div>
          )}
          {dealsQuery.data && deals.length === 0 && !formOpen && (
            <div className="py-14 text-center">
              <p className="text-lg font-semibold">看板是空的</p>
              <p className="mx-auto max-w-sm pt-2 text-sm leading-6 text-[var(--dim)]">
                巡查到的新情报会按时间倒序记进来，最新在最上面；也可以手动记一条。
              </p>
              <button type="button" onClick={openAdd}
                className="pressable mt-4 min-h-11 rounded-full bg-[var(--primary-bg)] px-5 font-semibold text-[var(--primary-text)]">加第一条</button>
            </div>
          )}
          {dealsQuery.data && deals.length > 0 && visible.length === 0 && (
            <div className="py-10 text-center">
              <p className="text-[var(--dim)]">这个筛选下没有条目。</p>
              <button type="button" onClick={clearFilters}
                className="pressable mt-3 min-h-11 rounded-full bg-[var(--primary-bg)] px-5 font-semibold text-[var(--primary-text)]">回到待处理</button>
            </div>
          )}

          {groups.map((group) => (
            <div key={group.label || "all"}>
              {group.label && visible.length > 6 && (
                <h2 className="no-select pt-4 pb-2 text-[12px] font-semibold text-[var(--dim)]">
                  {group.label} · {group.items.length} 条
                </h2>
              )}
              {twoCol ? (
                /* 两列同行展开：没展开的卡两两一行；点开一张，卡面留在原列，
                   展开内容占同一行另一边（左卡面左详右，右卡详左面右），
                   同行原本另一张顺延到下一行，不丢失、不留空档。收起恢复原样。 */
                <div className="flex flex-col gap-3">
                  {buildTwoColRows(group.items, expanded).map((row, ri) => (
                    <div key={ri} className="flex items-start gap-3">
                      {row.map((cell, ci) => (
                        <div key={`${cell.kind}-${cell.deal.id}`} className="min-w-0 flex-1">
                          {cell.kind === "face"
                            ? renderCard(cell.deal, "face")
                            : renderDetail(cell.deal, ci === 0 ? "left" : "right")}
                        </div>
                      ))}
                      {row.length === 1 && <div className="min-w-0 flex-1" aria-hidden="true" />}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  {group.items.map((deal) => renderCard(deal))}
                </div>
              )}
            </div>
          ))}
        </section>
      </main>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-safe-offset-6 z-50 flex justify-center px-4">
          <p key={toast.key} role="status"
            className="toast-in glass rounded-full border border-[var(--border)] px-4 py-2 text-[13px] font-medium shadow-lg">
            {toast.msg}
          </p>
        </div>
      )}
    </div>
  );
}

type TwoColCell = { kind: "face" | "detail"; deal: Deal };
/**
 * 两列行式排版：顺序流式配行。没展开的卡两两一行；展开的卡独占一行，
 * 卡面留在它原本所在列、详情占另一边——它前面若有一张待配对的同行卡
 * （即它原本在右列），详情在左、卡面在右，那张同行卡顺延到下一行配对；
 * 它原本在左列则卡面在左、详情在右。全部展开时每行都是面左详右。
 */
function buildTwoColRows(items: Deal[], expanded: Set<number>): TwoColCell[][] {
  const rows: TwoColCell[][] = [];
  let pending: Deal | null = null;
  for (const deal of items) {
    if (expanded.has(deal.id)) {
      rows.push(pending
        ? [{ kind: "detail", deal }, { kind: "face", deal }]
        : [{ kind: "face", deal }, { kind: "detail", deal }]);
    } else if (pending) {
      rows.push([{ kind: "face", deal: pending }, { kind: "face", deal }]);
      pending = null;
    } else {
      pending = deal;
    }
  }
  if (pending) rows.push([{ kind: "face", deal: pending }]);
  return rows;
}

/** 点赞/点踩线条图标（与现有图标同风格的 inline SVG）：点踩是点赞上下翻转，
 *  选中时填充。只用图标不用文字，说明走 aria-label/title。 */
function ThumbIcon({ down = false, filled = false }: { down?: boolean; filled?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"
      fill={filled ? "currentColor" : "none"}
      style={down ? { transform: "rotate(180deg)" } : undefined}>
      <path d="M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"
        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const DealCard = memo(function DealCard(props: {
  deal: Deal;
  /** stacked：一列，详情在卡面下方展开；face：两列，只渲染卡面，详情同行另一边。 */
  layout: "stacked" | "face";
  open: boolean;
  onToggle: (id: number) => void;
  researchPending: boolean;
  chatPending: boolean;
  researchDone: boolean;
  chatDone: boolean;
  onRequest: (dealId: number, kind: "research" | "chat") => void;
  onSetStatus: (id: number, status: Status) => void;
  onCopy: (url: string) => Promise<boolean>;
  feedback: Feedback | null;
  onFeedback: (dealId: number, direction: Feedback) => void;
}) {
  const { deal, open } = props;
  // 展开内容只在打开/收起动画期间挂载，收起后卸载，列表保持轻。
  const [rendered, setRendered] = useState(open);
  const [animOpen, setAnimOpen] = useState(open);
  useEffect(() => {
    if (open) {
      setRendered(true);
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setAnimOpen(true)));
      return () => cancelAnimationFrame(raf);
    }
    setAnimOpen(false);
    const t = setTimeout(() => setRendered(false), 340);
    return () => clearTimeout(t);
  }, [open]);

  const urgent = isUrgent(deal.deadline)
    && (deal.status === "pending" || deal.status === "claimable");

  // 点卡片空白处展开/收起；点按钮、链接不触发。
  function cardClick(e: ReactMouseEvent) {
    if ((e.target as HTMLElement).closest("button,a,input,select,textarea,label")) return;
    props.onToggle(deal.id);
  }

  return (
    <article onClick={cardClick}
      className={`deal-card min-w-0 cursor-pointer rounded-[24px] border bg-[var(--surface)] px-4 py-3.5 ${
        deal.status === "abandoned" || deal.status === "expired" ? "opacity-60" : ""
      }`}
      style={{
        boxShadow: "var(--card-shadow)",
        borderColor: props.layout === "face" && open
          ? "color-mix(in srgb, var(--accent) 45%, transparent)"
          : "var(--border)",
      }}>
      {/* 卡片头：不可选，连点拖动不出灰块 */}
      <div className="no-select flex items-start gap-2.5">
        <div className="flex w-[48px] shrink-0 flex-col items-stretch gap-1">
          <span aria-label={deal.grade === "none" ? "未评级" : `${deal.grade}级`}
            className={`${cardPillClass} font-bold`}
            style={tagStyle(GRADE_COLOR[deal.grade], deal.grade === "none")}>
            {deal.grade === "none" ? "未评" : `${deal.grade}级`}
          </span>
          <span className={`${cardPillClass} font-medium`}
            style={tagStyle(STATUS_COLOR[deal.status])}>
            {STATUS_LABEL[deal.status]}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "收起" : "展开"}「${deal.title}」`}
            onClick={() => props.onToggle(deal.id)}
            className="block min-h-0 w-full text-left"
          >
            <h3 className="text-[15px] leading-[1.4] font-semibold tracking-[-0.01em] break-words [overflow-wrap:anywhere]">
              {deal.title}
            </h3>
          </button>
          {/* 简介在标题正下方；和标题重复或没简介时不占行。 */}
          {deal.summary && !summaryIsRedundant(deal.title, deal.summary) && (
            <p className="mt-1 text-[12.5px] leading-[18px] break-words [overflow-wrap:anywhere]"
              style={{ color: "var(--summary)" }}>
              {deal.summary}
            </p>
          )}
        </div>

        {/* 右上：截止胶囊，下面是分类胶囊。 */}
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="flex h-[20px] w-[54px] items-center justify-center rounded-full bg-[var(--surface2)] text-[10.5px] leading-none font-medium whitespace-nowrap tabular-nums"
            style={{ color: urgent ? "var(--urgent)" : "var(--dim)" }}>
            {countdown(deal.deadline)}
          </span>
          <span className="flex h-[20px] min-w-[54px] items-center justify-center rounded-full px-1.5 text-[10.5px] leading-none font-medium whitespace-nowrap"
            style={tagStyle(CATEGORY_COLOR[deal.category])}>
            {deal.category}
          </span>
        </div>
      </div>

      {/* 底行：研究胶囊 + 蓝色价值 + 时间 + 箭头。 */}
      <div className="no-select mt-2.5 flex items-center gap-x-1.5 text-[12px] leading-[18px] whitespace-nowrap">
        {(deal.researchStatus !== "none" || props.researchPending) && (
          <span className={`${cardPillClass} font-medium`}
            style={tagStyle(props.researchPending ? "--tag-amber" : RESEARCH_COLOR[deal.researchStatus])}>
            {props.researchPending ? "研究中" : RESEARCH_LABEL[deal.researchStatus]}
          </span>
        )}
        {deal.benefit && (
          <span title={deal.benefit} className="min-w-0 truncate font-semibold"
            style={{ color: "var(--value)" }}>
            {shortBenefit(deal.benefit)}
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center">
          <span className="shrink-0 text-right text-[var(--dim)] tabular-nums">
            {new Date(deal.updatedAt).getTime() - new Date(deal.createdAt).getTime() > 3_600_000
              ? `更新 ${postedAt(deal.updatedAt)}`
              : postedAt(deal.createdAt)}
          </span>
          <button
            type="button" aria-expanded={open}
            aria-label={`${open ? "收起" : "展开"}「${deal.title}」的详情`}
            onClick={() => props.onToggle(deal.id)}
            className="pressable flex h-6 w-6 min-h-0 shrink-0 items-center justify-center rounded-full"
          >
            <Chevron open={open} size={12} faint />
          </button>
        </span>
      </div>

      {props.layout === "stacked" && rendered && (
        <div className="expand-wrap" data-open={animOpen}>
          <div className="expand-inner">
            {/* 展开只放卡面没有的：压缩正文 → 说明 → 门槛 → 备注 → 评论区。
                一列在卡面下方；两列详情同行另一边（DealDetailCell），卡面不带。 */}
            <DealDetail
              deal={deal}
              standalone={false}
              researchPending={props.researchPending}
              chatPending={props.chatPending}
              researchDone={props.researchDone}
              chatDone={props.chatDone}
              onRequest={props.onRequest}
              onSetStatus={props.onSetStatus}
              onCopy={props.onCopy}
              feedback={props.feedback}
              onFeedback={props.onFeedback}
            />
          </div>
        </div>
      )}
    </article>
  );
});

type DetailProps = {
  deal: Deal;
  researchPending: boolean;
  chatPending: boolean;
  researchDone: boolean;
  chatDone: boolean;
  onRequest: (dealId: number, kind: "research" | "chat") => void;
  onSetStatus: (id: number, status: Status) => void;
  onCopy: (url: string) => Promise<boolean>;
  feedback: Feedback | null;
  onFeedback: (dealId: number, direction: Feedback) => void;
};

/**
 * 展开内容本体：一列时在卡面下方（standalone=false，自带分隔线），
 * 两列时独立成半宽面板与卡面同行并排（standalone=true）。
 * 内容顺序定版不变：正文 → 说明 → 门槛 → 备注 → 评论区 → 点赞点踩 → 六胶囊三排两列。
 */
const DealDetail = memo(function DealDetail(props: DetailProps & { standalone: boolean }) {
  const { deal } = props;
  // 复制后按钮短暂变「已复制 ✓」。
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);

  // 研究/聊天防连点：两者共用同一个旁聊，任一在打开中就两个一起锁，
  // 不再研究、聊天各派一单叠出两条同名横幅；完成/失败后解锁，可以再次研究。
  const [justClicked, setJustClicked] = useState(false);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (clickTimer.current) clearTimeout(clickTimer.current); }, []);
  const anyPending = props.researchPending || props.chatPending;
  function requestOnce(kind: "research" | "chat") {
    if (justClicked || anyPending) return;
    setJustClicked(true);
    clickTimer.current = setTimeout(() => setJustClicked(false), 3000);
    props.onRequest(deal.id, kind);
  }
  const researchLocked = anyPending || justClicked;
  const chatLocked = anyPending || justClicked;

  const jumpUrl = deal.link || deal.officialLink;
  const jump = jumpLabel(deal);
  // 本组件只在展开时挂载，文本清洗直接算，收起的卡片不白跑正则。
  const limited = /名额有限|限量|先到先得|额满|抢完/.test(
    `${deal.threshold} ${deal.note} ${deal.summary}`,
  );
  const thresholdItems = deal.threshold.split(/[；;\n]/).map((s) => cleanNote(s)).filter(Boolean);
  const body = cleanNote(deal.body);
  const commentItems = deal.comments.split(/\n+/)
    .map((line) => cleanNote(line.replace(/^[•·\-—]\s*/, ""))).filter(Boolean);
  const note = cleanNote(deal.note);
  const conclusion = cleanNote(deal.researchConclusion);
  const risky = /风险|清算|封号|封禁|注意|坑|不确定|未核|过不了|退款|失效/.test(note);
  const sectionLabel = "text-[11px] font-semibold text-[var(--dim)]";

  return (
    <div className={props.standalone ? "" : "mt-3 border-t border-[var(--border)] pt-3"}>
              {limited && (
                <div className="no-select flex flex-wrap gap-1.5">
                  <Tag color="--tag-orange">名额有限</Tag>
                </div>
              )}

              {(body || conclusion || thresholdItems.length > 0 || note) && (
                <div className={`${limited ? "mt-3 " : ""}space-y-3`}>
                  {body && (
                    <div>
                      <p className={sectionLabel}>正文</p>
                      <p className="pt-1 text-[14px] leading-[1.7] break-words text-[var(--text)] [overflow-wrap:anywhere]">
                        {body}
                      </p>
                    </div>
                  )}

                  {conclusion && (
                    <div>
                      <p className={sectionLabel}>说明</p>
                      <p className="pt-1 text-[14px] leading-[1.65] break-words text-[var(--text)] [overflow-wrap:anywhere]">
                        {conclusion}
                      </p>
                    </div>
                  )}

                  {thresholdItems.length > 0 && (
                    <div>
                      <p className={sectionLabel}>门槛</p>
                      <ul className="space-y-1 pt-1">
                        {thresholdItems.map((item, i) => (
                          <li key={i} className="flex gap-2 text-[13.5px] leading-[1.6] text-[var(--text)]">
                            <span aria-hidden="true" className="shrink-0" style={{ color: "var(--tag-teal)" }}>•</span>
                            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {note && (
                    <div>
                      <p className={sectionLabel}>{risky ? "备注 · 风险" : "备注"}</p>
                      {risky ? (
                        <div className="mt-1.5 rounded-r-xl py-1.5 pr-2 pl-3"
                          style={{
                            borderLeft: "2px solid var(--tag-amber)",
                            backgroundColor: "color-mix(in srgb, var(--tag-amber) 8%, transparent)",
                          }}>
                          <p className="text-[13.5px] leading-[1.65] break-words text-[var(--text)] [overflow-wrap:anywhere]">
                            {note}
                          </p>
                        </div>
                      ) : (
                        <p className="pt-1 text-[13.5px] leading-[1.65] break-words text-[var(--text)] [overflow-wrap:anywhere]">
                          {note}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {commentItems.length > 0 && (
                <section aria-label={`「${deal.title}」的评论区`}
                  className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5">
                  <div className="no-select flex items-center gap-1.5">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"
                      className="shrink-0 text-[var(--dim)]">
                      <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.5 0-3-.4-4.2-1.1L3 20l1.1-5.3A8.5 8.5 0 1 1 21 11.5z"
                        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <h4 className="text-[12px] font-semibold text-[var(--text)]">评论区</h4>
                    <span className="text-[11px] text-[var(--dim)] tabular-nums">{commentItems.length} 条要点</span>
                  </div>
                  <ul className="mt-1 divide-y divide-[var(--border)]">
                    {commentItems.map((item, i) => (
                      <li key={i} className="flex gap-2 py-2 text-[13.5px] leading-[1.6] text-[var(--text)]">
                        <span aria-hidden="true"
                          className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--dim)] opacity-60" />
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <div className="flex items-center gap-3 pt-3 text-[11.5px] text-[var(--dim)]">
                {deal.manualLocked && <span className="min-w-0 truncate">手动锁定</span>}
                {deal.officialLink && deal.officialLink !== jumpUrl && (
                  <a href={deal.officialLink} target="_blank" rel="noreferrer"
                    aria-label={`官网跳转：「${deal.title}」`}
                    className="shrink-0 font-medium" style={{ color: "var(--value)" }}>
                    官网跳转
                  </a>
                )}
                {/* 原编辑/删除槽位换成反馈图标键：点踩=减少推荐（这条从待处理隐藏，
                    巡查少报这类），点赞=多推荐。再点同方向取消，点反方向切换。
                    只用图标不用文字，说明走 aria-label/title。 */}
                <span className="no-select ml-auto flex shrink-0 items-center gap-1">
                  <button type="button"
                    aria-pressed={props.feedback === "less"}
                    aria-label={props.feedback === "less"
                      ? `取消对「${deal.title}」的减少推荐`
                      : `减少推荐「${deal.title}」这类`}
                    title="减少推荐"
                    onClick={() => props.onFeedback(deal.id, "less")}
                    className="pressable flex h-7 w-7 min-h-0 items-center justify-center rounded-full"
                    style={{ color: props.feedback === "less" ? "var(--tag-red)" : "var(--dim)" }}>
                    <ThumbIcon down filled={props.feedback === "less"} />
                  </button>
                  <button type="button"
                    aria-pressed={props.feedback === "more"}
                    aria-label={props.feedback === "more"
                      ? `取消对「${deal.title}」的多推荐`
                      : `多推荐「${deal.title}」这类`}
                    title="多推荐"
                    onClick={() => props.onFeedback(deal.id, "more")}
                    className="pressable flex h-7 w-7 min-h-0 items-center justify-center rounded-full"
                    style={{ color: props.feedback === "more" ? "var(--tag-green)" : "var(--dim)" }}>
                    <ThumbIcon filled={props.feedback === "more"} />
                  </button>
                </span>
              </div>

              {/* 六胶囊三排两列，展开区最底下，上方分隔线：
                  第一排 跳转（左上）/ 复制链接，第二排 深入研究 / 聊天（中间），
                  第三排 已领取 / 已放弃。颜色收敛为黑白灰 + 一点强调色；
                  已领取与已放弃互斥：选了一个，另一个直接灰掉不可点。 */}
              <div className="no-select mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3">
                {jumpUrl ? (
                  <a href={jumpUrl} target="_blank" rel="noreferrer"
                    aria-label={`${jump}：「${deal.title}」`}
                    className={capsule} style={capsuleStyle("accent")}>
                    {jump}
                  </a>
                ) : (
                  <button type="button" disabled aria-label={`${jump}，无链接`}
                    className={capsule} style={capsuleStyle("accent")}>
                    {jump}
                  </button>
                )}
                <button type="button" disabled={!jumpUrl}
                  aria-label={`复制「${deal.title}」的链接`}
                  onClick={async () => {
                    if (!jumpUrl) return;
                    if (await props.onCopy(jumpUrl)) {
                      setCopied(true);
                      if (copyTimer.current) clearTimeout(copyTimer.current);
                      copyTimer.current = setTimeout(() => setCopied(false), 1600);
                    }
                  }}
                  className={capsule} style={capsuleStyle(copied ? "active" : "neutral")}>
                  {copied ? "已复制 ✓" : "复制链接"}
                </button>
                <button type="button" disabled={researchLocked}
                  aria-label={anyPending
                    ? `「${deal.title}」侧聊打开中`
                    : `深入研究「${deal.title}」，打开侧聊研究`}
                  onClick={() => requestOnce("research")}
                  className={capsule} style={capsuleStyle(researchLocked ? "active" : "emphasis")}>
                  {anyPending ? "打开中…" : props.researchDone ? "侧聊已开·再研究" : "深入研究"}
                </button>
                <button type="button" disabled={chatLocked}
                  aria-label={anyPending
                    ? `「${deal.title}」侧聊打开中`
                    : `聊聊「${deal.title}」，打开侧聊`}
                  onClick={() => requestOnce("chat")}
                  className={capsule} style={capsuleStyle(chatLocked ? "active" : "emphasis")}>
                  {anyPending ? "打开中…" : props.chatDone ? "侧聊已开" : "聊天"}
                </button>
                <button type="button" disabled={deal.status === "abandoned"}
                  aria-label={deal.status === "claimed"
                    ? `取消「${deal.title}」的已领取`
                    : deal.status === "abandoned"
                      ? `「${deal.title}」已放弃，已领取不可选`
                      : `把「${deal.title}」标记为已领取`}
                  aria-pressed={deal.status === "claimed"}
                  onClick={() => props.onSetStatus(deal.id, deal.status === "claimed" ? "claimable" : "claimed")}
                  className={capsule}
                  style={capsuleStyle(deal.status === "claimed" ? "selected" : deal.status === "abandoned" ? "greyed" : "neutral")}>
                  {deal.status === "claimed" ? "已领取 ✓" : "已领取"}
                </button>
                <button type="button" disabled={deal.status === "claimed"}
                  aria-label={deal.status === "abandoned"
                    ? `取消「${deal.title}」的已放弃`
                    : deal.status === "claimed"
                      ? `「${deal.title}」已领取，已放弃不可选`
                      : `把「${deal.title}」标记为已放弃`}
                  aria-pressed={deal.status === "abandoned"}
                  onClick={() => props.onSetStatus(deal.id, deal.status === "abandoned" ? "pending" : "abandoned")}
                  className={capsule}
                  style={capsuleStyle(deal.status === "abandoned" ? "selected" : deal.status === "claimed" ? "greyed" : "neutral")}>
                  {deal.status === "abandoned" ? "已放弃 ✓" : "已放弃"}
                </button>
              </div>
    </div>
  );
});

/** 两列同行展开的详情面板：半宽卡片，与卡面同行左右并排，描边同色成对。
 *  点空白处收起（按钮/链接不触发），与点卡面收起一致。 */
const DealDetailCell = memo(function DealDetailCell(
  props: DetailProps & { side: "left" | "right"; onToggle: (id: number) => void },
) {
  const { side, onToggle, ...detail } = props;
  const { deal } = detail;
  function cellClick(e: ReactMouseEvent) {
    if ((e.target as HTMLElement).closest("button,a,input,select,textarea,label")) return;
    onToggle(deal.id);
  }
  return (
    <article onClick={cellClick}
      aria-label={`「${deal.title}」的展开内容`}
      className={`min-w-0 cursor-pointer rounded-[24px] border bg-[var(--surface)] px-4 py-3.5 ${
        side === "right" ? "detail-in-right" : "detail-in-left"
      } ${deal.status === "abandoned" || deal.status === "expired" ? "opacity-60" : ""}`}
      style={{
        boxShadow: "var(--card-shadow)",
        borderColor: "color-mix(in srgb, var(--accent) 45%, transparent)",
      }}>
      <DealDetail {...detail} standalone />
    </article>
  );
});
