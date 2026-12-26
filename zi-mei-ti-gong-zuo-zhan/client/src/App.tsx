import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type Topic = ApiResponse<typeof api, "listTopics">["topics"][number];
type Tone = ApiResponse<typeof api, "listTones">["tones"][number];
type Draft = ApiResponse<typeof api, "listDrafts">["drafts"][number];
type PublishItem = ApiResponse<typeof api, "listPublishItems">["items"][number];
type GenTask = ApiResponse<typeof api, "listGenTasks">["tasks"][number];
type Kind = Draft["kind"];
type Platform = Draft["platforms"][number];
type Tab = "create" | "topics" | "drafts" | "publish" | "jobs";
type ChannelKey = "flow" | "gemini" | "gpt" | "muse" | "byte" | "template";
type ImgMode = "style_transfer" | "consistent_subject" | "edit";

interface RefImage {
  name: string;
  dataUrl: string;
  dataBase64: string;
  mimeType: string;
}

const BOTTOM_TABS: { key: Tab; label: string }[] = [
  { key: "create", label: "创作" },
  { key: "topics", label: "选题" },
  { key: "drafts", label: "草稿" },
  { key: "publish", label: "发布" },
  { key: "jobs", label: "任务" },
];

const MODES: { key: Kind; label: string; sub: string }[] = [
  { key: "graphic", label: "图文", sub: "笔记文案" },
  { key: "video", label: "视频", sub: "口播脚本+分镜" },
  { key: "set", label: "套图", sub: "1封面+3~8内页" },
  { key: "article", label: "文章", sub: "长文" },
  { key: "music", label: "音乐", sub: "歌词+提示词" },
];
const KIND_LABEL: Record<Kind, string> = {
  graphic: "图文/笔记",
  video: "视频分镜",
  set: "套图",
  article: "文章长文",
  music: "音乐",
};
// 中性示例，不带任何个人信息
const EXAMPLES = [
  "城市公园四季变化观察记录",
  "家常菜谱：番茄炒蛋的三种做法",
  "桌面收纳前后对比，治愈风",
  "本地优先笔记软件，离线也能用",
];
const PLATFORMS: { key: Platform; label: string; mark: string; color: string }[] = [
  { key: "local", label: "本地", mark: "本", color: "#0e8a63" },
  { key: "douyin", label: "抖音", mark: "抖", color: "#111318" },
  { key: "bilibili", label: "B站", mark: "B", color: "#00a1d6" },
  { key: "xiaohongshu", label: "小红书", mark: "红", color: "#ff2442" },
  { key: "kuaishou", label: "快手", mark: "快", color: "#ff5000" },
  { key: "weibo", label: "微博", mark: "微", color: "#e6162d" },
  { key: "shipinhao", label: "视频号", mark: "视", color: "#f59e0b" },
  { key: "x", label: "X", mark: "X", color: "#000000" },
  { key: "youtube", label: "YouTube", mark: "▶", color: "#ff0000" },
  { key: "tiktok", label: "TikTok", mark: "♪", color: "#111318" },
];
const PLATFORM_LABEL = Object.fromEntries(PLATFORMS.map((p) => [p.key, p.label])) as Record<
  Platform,
  string
>;
const SOURCE_LABEL: Record<Draft["source"], string> = {
  ai: "AI 生成",
  template: "模板生成",
  manual: "手动新建",
};
// 通道：只有 Muse 与模板真接入，其余诚实标「未接入」，不假装生成成功
const CHANNELS: {
  key: ChannelKey;
  label: string;
  connected: boolean;
  supportsImg2Img: boolean;
  note: string;
}[] = [
  { key: "flow", label: "Flow", connected: false, supportsImg2Img: false, note: "未接入" },
  { key: "gemini", label: "Gemini", connected: false, supportsImg2Img: false, note: "未接入" },
  { key: "gpt", label: "GPT", connected: false, supportsImg2Img: false, note: "未接入" },
  {
    key: "muse",
    label: "Muse",
    connected: true,
    supportsImg2Img: true,
    note: "已接入 · 参考图用于理解构图/风格并注入生成",
  },
  { key: "byte", label: "字节", connected: false, supportsImg2Img: false, note: "未接入" },
  {
    key: "template",
    label: "模板",
    connected: true,
    supportsImg2Img: false,
    note: "已接入 · 离线框架，该通道不支持图生图",
  },
];
const IMG_MODES: { key: ImgMode; label: string }[] = [
  { key: "style_transfer", label: "参考风格" },
  { key: "consistent_subject", label: "参考构图/主体一致" },
  { key: "edit", label: "局部重绘" },
];
const SHOT_STATUS_LABEL: Record<string, string> = {
  pending: "待生成",
  running: "生成中",
  done: "成功",
  failed: "失败可重试",
};

function packText(title: string, body: string, tags: string): string {
  const tagLine = tags
    .split(/[,，\s]+/)
    .filter(Boolean)
    .map((t) => `#${t.replace(/^#/, "")}`)
    .join(" ");
  return [title.trim(), body.trim(), tagLine].filter(Boolean).join("\n\n");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Markdown → 内联样式富文本 HTML，复制到公众号/头条等编辑器不丢格式 */
function markdownToRichHtml(md: string): string {
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[插图位：([^\]]+)\]/g, '<span style="color:#888">［插图位：$1］</span>');
  const out: string[] = [];
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("### ")) {
      out.push(`<h3 style="font-size:17px;margin:18px 0 8px">${inline(line.slice(4))}</h3>`);
    } else if (line.startsWith("## ")) {
      out.push(
        `<h2 style="font-size:19px;margin:22px 0 10px;border-left:4px solid #2f7bff;padding-left:10px">${inline(line.slice(3))}</h2>`,
      );
    } else if (line.startsWith("# ")) {
      out.push(`<h1 style="font-size:24px;margin:0 0 16px;line-height:1.4">${inline(line.slice(2))}</h1>`);
    } else if (line.startsWith("> ")) {
      out.push(
        `<blockquote style="margin:14px 0;padding:10px 14px;background:#f2f6ff;border-left:4px solid #2f7bff;color:#333;font-weight:600">${inline(line.slice(2))}</blockquote>`,
      );
    } else if (/^[-*] /.test(line)) {
      out.push(`<p style="margin:6px 0 6px 18px;line-height:1.8">• ${inline(line.slice(2))}</p>`);
    } else {
      out.push(`<p style="margin:10px 0;line-height:1.9;font-size:16px">${inline(line)}</p>`);
    }
  }
  return `<section style="font-family:-apple-system,'PingFang SC',sans-serif;color:#222">${out.join("")}</section>`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

async function copyRichHtml(html: string, plain: string): Promise<boolean> {
  try {
    const item = new ClipboardItem({
      "text/html": new Blob([html], { type: "text/html" }),
      "text/plain": new Blob([plain], { type: "text/plain" }),
    });
    await navigator.clipboard.write([item]);
    return true;
  } catch {
    return copyText(plain);
  }
}

function downloadText(filename: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* 液态玻璃：半透明 + 背景模糊 + 高光边 */
const glassCls =
  "rounded-[24px] border border-[color-mix(in_srgb,var(--border)_75%,transparent)] bg-[color-mix(in_srgb,var(--surface)_68%,transparent)] shadow-[0_12px_32px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-xl";
const cardCls = `${glassCls} p-4 sm:p-5`;
const inputCls =
  "w-full rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_80%,transparent)] px-4 py-2.5 text-base text-[var(--text)] outline-none placeholder:text-[var(--dim)] focus:border-[var(--accent)] backdrop-blur";
const labelCls = "mb-1.5 block text-sm font-semibold";
const pillCls = (active: boolean) =>
  `rounded-full border px-4 py-2.5 text-base font-semibold backdrop-blur transition-colors ${
    active
      ? "border-transparent bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]"
      : "border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_75%,transparent)] text-[var(--dim)]"
  }`;

function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <h3 className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
      <span className="text-lg font-bold">{title}</span>
      {sub && <span className="text-sm text-[var(--dim)]">{sub}</span>}
    </h3>
  );
}

function PlatformMark({ platform }: { platform: (typeof PLATFORMS)[number] }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white"
      style={{ backgroundColor: platform.color }}
    >
      {platform.mark}
    </span>
  );
}

function PlatformPicker({
  selected,
  onToggle,
}: {
  selected: Platform[];
  onToggle: (p: Platform) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2.5" role="group" aria-label="发布平台多选，含本地，可零选">
      {PLATFORMS.map((p) => {
        const active = selected.includes(p.key);
        return (
          <button
            key={p.key}
            type="button"
            aria-pressed={active}
            aria-label={`${active ? "取消选择" : "选择"}平台${p.label}`}
            onClick={() => onToggle(p.key)}
            className={`flex items-center gap-2 rounded-full border py-2.5 pl-2.5 pr-5 text-base font-semibold backdrop-blur transition-colors ${
              active
                ? "border-transparent bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]"
                : "border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_75%,transparent)] text-[var(--dim)]"
            }`}
          >
            <PlatformMark platform={p} />
            {p.label}
          </button>
        );
      })}
    </div>
  );
}

function ChannelPicker({
  channel,
  setChannel,
}: {
  channel: ChannelKey;
  setChannel: (c: ChannelKey) => void;
}) {
  const current = CHANNELS.find((c) => c.key === channel) ?? CHANNELS[3];
  return (
    <div>
      <div className="flex flex-wrap gap-2.5" role="group" aria-label="生成通道">
        {CHANNELS.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={channel === c.key}
            aria-label={`通道 ${c.label}${c.connected ? "" : "，未接入"}`}
            onClick={() => setChannel(c.key)}
            className={pillCls(channel === c.key)}
          >
            {c.label}
            {!c.connected && (
              <span className="ml-1.5 text-xs font-semibold text-[var(--danger)]">未接入</span>
            )}
          </button>
        ))}
      </div>
      {current && (
        <p className={`mt-2 text-sm ${current.connected ? "text-[var(--dim)]" : "font-semibold text-[var(--danger)]"}`}>
          {current.connected
            ? `${current.label} 通道：${current.note}。全云端，不用配 Key、没有本地模型。`
            : `${current.label} 通道未接入：选中不会假装生成成功，请改选 Muse 或模板。`}
        </p>
      )}
    </div>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>("create");
  const [notice, setNotice] = useState("");
  const [light, setLight] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("workstation-theme") === "light";
    } catch {
      return false;
    }
  });
  // 创作台共享状态
  const [requirement, setRequirement] = useState("");
  const [mode, setMode] = useState<Kind>("graphic");
  const [toneName, setToneName] = useState("干货");
  const [platforms, setPlatforms] = useState<Platform[]>(["local"]);
  const [channel, setChannel] = useState<ChannelKey>("muse");
  const [refImages, setRefImages] = useState<RefImage[]>([]);
  const [imgMode, setImgMode] = useState<ImgMode>("style_transfer");
  const [strength, setStrength] = useState(60);
  const [pageCount, setPageCount] = useState(5);

  useEffect(() => {
    try {
      window.localStorage.setItem("workstation-theme", light ? "light" : "dark");
    } catch {
      /* ignore */
    }
  }, [light]);

  const topicsQ = useQuery({ queryKey: ["topics"], queryFn: () => api.listTopics({}) });
  const tonesQ = useQuery({ queryKey: ["tones"], queryFn: () => api.listTones({}) });
  const draftsQ = useQuery({ queryKey: ["drafts"], queryFn: () => api.listDrafts({}) });
  const publishQ = useQuery({ queryKey: ["publish"], queryFn: () => api.listPublishItems({}) });
  const jobsQ = useQuery({ queryKey: ["genTasks"], queryFn: () => api.listGenTasks({}) });

  const topics = useMemo(() => topicsQ.data?.topics ?? [], [topicsQ.data]);
  const tones = useMemo(() => tonesQ.data?.tones ?? [], [tonesQ.data]);
  const drafts = useMemo(() => draftsQ.data?.drafts ?? [], [draftsQ.data]);
  const publishItems = useMemo(() => publishQ.data?.items ?? [], [publishQ.data]);
  const genTasks = useMemo(() => jobsQ.data?.tasks ?? [], [jobsQ.data]);

  return (
    <div
      data-theme={light ? "light" : "dark"}
      className="min-h-screen bg-[var(--bg)] text-[var(--text)]"
      style={{
        backgroundImage:
          "radial-gradient(560px 300px at 15% -60px, color-mix(in srgb, var(--accent) 16%, transparent), transparent 70%), radial-gradient(480px 280px at 95% 8%, rgba(91,91,214,0.12), transparent 70%), linear-gradient(180deg, var(--bg-top) 0, var(--bg) 360px)",
        backgroundAttachment: "fixed",
      }}
    >
      <SafeAreaTopScrim backgroundColor="var(--bg-top)" />
      <main className="mx-auto w-full max-w-3xl px-3 pb-36 pt-safe sm:px-4">
        <header className={`${glassCls} mt-3 flex items-center gap-3 !rounded-[22px] p-3.5`}>
          <span
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-3xl font-light text-white shadow-[0_6px_18px_rgba(47,123,255,0.45)]"
            style={{ background: "linear-gradient(135deg,#2f7bff,#5b5bd6)" }}
          >
            ✳
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-xl font-bold leading-tight">自媒体工作站</h1>
            <p className="break-words text-sm text-[var(--dim)]">一句话生成·多平台发布包</p>
          </div>
          <button
            type="button"
            aria-label={light ? "切换到深色" : "切换到浅色"}
            aria-pressed={light}
            onClick={() => setLight((v) => !v)}
            className="shrink-0 rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_75%,transparent)] px-4 py-2.5 text-base font-semibold backdrop-blur"
          >
            {light ? "☾ 深色" : "✳ 浅色"}
          </button>
        </header>

        {notice && (
          <p role="status" className="mt-3 break-words px-1 text-sm text-[var(--dim)]">
            {notice}
          </p>
        )}

        {tab === "create" && (
          <CreateTab
            topics={topics}
            tones={tones}
            requirement={requirement}
            setRequirement={setRequirement}
            mode={mode}
            setMode={setMode}
            toneName={toneName}
            setToneName={setToneName}
            platforms={platforms}
            setPlatforms={setPlatforms}
            channel={channel}
            setChannel={setChannel}
            refImages={refImages}
            setRefImages={setRefImages}
            imgMode={imgMode}
            setImgMode={setImgMode}
            strength={strength}
            setStrength={setStrength}
            pageCount={pageCount}
            setPageCount={setPageCount}
            onGo={setTab}
            setNotice={setNotice}
          />
        )}
        {tab === "topics" && (
          <TopicsTab
            topics={topics}
            loading={topicsQ.isPending}
            setNotice={setNotice}
            onUse={(title) => {
              setRequirement(title);
              setTab("create");
            }}
          />
        )}
        {tab === "drafts" && (
          <DraftsTab drafts={drafts} loading={draftsQ.isPending} setNotice={setNotice} onGo={setTab} />
        )}
        {tab === "publish" && (
          <PublishTab items={publishItems} loading={publishQ.isPending} setNotice={setNotice} />
        )}
        {tab === "jobs" && (
          <JobsTab tasks={genTasks} loading={jobsQ.isPending} setNotice={setNotice} onGo={setTab} />
        )}
      </main>

      {/* 底部只有一套悬浮导航，固定槽位 */}
      <nav
        aria-label="工作站栏目"
        className="fixed inset-x-3 bottom-safe-offset-3 z-10 mx-auto max-w-3xl rounded-full border border-[color-mix(in_srgb,var(--border)_75%,transparent)] bg-[color-mix(in_srgb,var(--surface)_62%,transparent)] p-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl"
      >
        <div className="grid grid-cols-5">
          {BOTTOM_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`relative rounded-full py-2.5 text-base font-semibold transition-colors ${
                tab === t.key
                  ? "bg-[var(--pill-active-bg)] text-[var(--pill-active-text)] shadow"
                  : "text-[var(--dim)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

/* ---------- 创作：挑一挑 → 做内容 → 预览审核（页面本身即流程，无步骤条） ---------- */

function CreateTab(props: {
  topics: Topic[];
  tones: Tone[];
  requirement: string;
  setRequirement: (s: string) => void;
  mode: Kind;
  setMode: (k: Kind) => void;
  toneName: string;
  setToneName: (s: string) => void;
  platforms: Platform[];
  setPlatforms: (p: Platform[] | ((prev: Platform[]) => Platform[])) => void;
  channel: ChannelKey;
  setChannel: (c: ChannelKey) => void;
  refImages: RefImage[];
  setRefImages: (r: RefImage[] | ((prev: RefImage[]) => RefImage[])) => void;
  imgMode: ImgMode;
  setImgMode: (m: ImgMode) => void;
  strength: number;
  setStrength: (n: number) => void;
  pageCount: number;
  setPageCount: (n: number) => void;
  onGo: (t: Tab) => void;
  setNotice: (s: string) => void;
}) {
  const {
    topics, tones, requirement, setRequirement, mode, setMode, toneName, setToneName,
    platforms, setPlatforms, channel, setChannel, refImages, setRefImages,
    imgMode, setImgMode, strength, setStrength, pageCount, setPageCount, onGo, setNotice,
  } = props;
  const queryClient = useQueryClient();
  const [reqError, setReqError] = useState("");
  const [newTopic, setNewTopic] = useState("");
  const [topicError, setTopicError] = useState("");
  const [result, setResult] = useState<{ draft: Draft; note: string } | null>(null);
  const [toneManageOpen, setToneManageOpen] = useState(false);
  const makeRef = useRef<HTMLElement | null>(null);
  const previewRef = useRef<HTMLElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const togglePlatform = (p: Platform) =>
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  const selectedTone = tones.find((t) => t.name === toneName) ?? tones[0];
  const channelMeta = CHANNELS.find((c) => c.key === channel) ?? CHANNELS[3];
  const targetCount = platforms.filter((p) => p !== "local").length;
  const generateBlocked =
    !channelMeta?.connected || (refImages.length > 0 && !channelMeta?.supportsImg2Img);

  const addTopic = useMutation({
    mutationFn: () => api.createTopic({ title: newTopic.trim(), note: "" }),
    onSuccess: () => {
      setNewTopic("");
      setTopicError("");
      queryClient.invalidateQueries({ queryKey: ["topics"] });
    },
    onError: (e) => setTopicError(`加入失败：${e instanceof Error ? e.message : "请重试"}`),
  });

  const generate = useMutation({
    mutationFn: () =>
      api.generateDraft({
        requirement: requirement.trim(),
        kind: mode,
        toneName: selectedTone?.name ?? toneName,
        tonePrompt: selectedTone?.prompt ?? "",
        platforms,
        channel,
        pageCount,
        refImages: refImages.map((r) => ({
          dataBase64: r.dataBase64,
          mimeType: r.mimeType,
          name: r.name,
        })),
        imgMode,
        strength,
      }),
    onSuccess: (data) => {
      setResult(data);
      setReqError("");
      queryClient.invalidateQueries({ queryKey: ["drafts"] });
      requestAnimationFrame(() =>
        previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    },
    onError: (e) => setReqError(`生成失败：${e instanceof Error ? e.message : "请重试"}`),
  });

  const onGenerate = () => {
    if (!requirement.trim()) {
      setReqError("先写一句话要求，再点生成");
      return;
    }
    if (generateBlocked) {
      setReqError(
        !channelMeta?.connected
          ? `「${channelMeta?.label}」通道未接入，不能生成。请改选 Muse 或模板。`
          : `「${channelMeta?.label}」通道不支持图生图，参考图不会被使用。请改选 Muse，或移除参考图。`,
      );
      return;
    }
    generate.mutate();
  };

  const onPickFiles = async (files: FileList | null) => {
    if (!files) return;
    const picked = Array.from(files).slice(0, 3 - refImages.length);
    for (const file of picked) {
      if (file.type !== "image/jpeg" && file.type !== "image/png") {
        setReqError(`「${file.name}」不是 JPG/PNG，参考图只支持这两种格式。`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const dataBase64 = dataUrl.split(",")[1] ?? "";
      setRefImages((prev) =>
        prev.length >= 3 ? prev : [...prev, { name: file.name, dataUrl, dataBase64, mimeType: file.type }],
      );
    }
    if (files.length + refImages.length > 3) setReqError("参考图最多 3 张（refImages ≤ 3）。");
  };

  return (
    <div className="mt-3 space-y-3">
      <section className={cardCls} aria-label="总工作站">
        <h2 className="text-2xl font-bold">总工作站</h2>
        <p className="mt-1.5 leading-relaxed text-[var(--dim)]">
          挑选题、语气、平台 · 一句话做内容 · 预览审核后入发布队列
        </p>
        <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_75%,transparent)] px-3.5 py-1.5 text-sm font-medium backdrop-blur">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" />
          创作台就绪
        </p>

        {/* 挑一挑内卡 */}
        <div
          className="mt-4 rounded-[20px] border border-[var(--accent)]/60 bg-[color-mix(in_srgb,var(--input)_35%,transparent)] p-4 backdrop-blur"
          aria-label="挑一挑"
        >
          <SectionTitle title="挑一挑" sub="选题 / 语气 / 平台" />

          <div className="mt-4">
            <SectionTitle title="选题库" sub="点一条填进要求" />
            <div className="mt-2.5 flex gap-2.5">
              <input
                aria-label="新选题"
                {...FIELDS.createTopic.title}
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value)}
                placeholder="新选题，写一句"
                className={inputCls}
              />
              <button
                type="button"
                disabled={addTopic.isPending || !newTopic.trim()}
                onClick={() => addTopic.mutate()}
                className="shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--surface-alt)] px-5 font-semibold disabled:opacity-50"
              >
                {addTopic.isPending ? "加入中…" : "加入"}
              </button>
            </div>
            {topicError && (
              <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{topicError}</p>
            )}
            {topics.length === 0 ? (
              <p className="mt-3 leading-relaxed text-[var(--dim)]">
                选题库还空着。上面写一句加入，或直接在下面写要求生成。
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {topics.slice(0, 12).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-label={`把选题「${t.title}」填进要求`}
                    onClick={() => {
                      setRequirement(t.title);
                      setReqError("");
                      makeRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className="max-w-full break-words rounded-full border border-dashed border-[var(--accent)]/70 bg-[color-mix(in_srgb,var(--input)_75%,transparent)] px-3.5 py-2 text-left text-sm font-medium backdrop-blur"
                  >
                    {t.title}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-3">
              <SectionTitle title="语气" sub="单选" />
              <button
                type="button"
                aria-expanded={toneManageOpen}
                onClick={() => setToneManageOpen((v) => !v)}
                className="shrink-0 px-2 py-1 text-sm font-semibold text-[var(--accent)]"
              >
                {toneManageOpen ? "收起管理" : "查看/编辑提示词"}
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2.5" role="group" aria-label="语气单选">
              {tones.map((t) => (
                <button
                  key={`${t.presetKey}-${t.id ?? "preset"}-${t.name}`}
                  type="button"
                  aria-pressed={toneName === t.name}
                  onClick={() => setToneName(t.name)}
                  className={pillCls(toneName === t.name)}
                >
                  {t.name}
                </button>
              ))}
            </div>
            {selectedTone && (
              <div className="mt-3 rounded-2xl bg-[color-mix(in_srgb,var(--input)_80%,transparent)] p-3.5 backdrop-blur">
                <p className="text-xs font-semibold text-[var(--dim)]">
                  「{selectedTone.name}」真实提示词（生成时实际注入）
                  {selectedTone.isOverridden ? " · 已自定义" : ""}
                </p>
                <p className="mt-1 break-words text-sm leading-relaxed">{selectedTone.prompt}</p>
              </div>
            )}
            {toneManageOpen && selectedTone && (
              <ToneManager tone={selectedTone} setToneName={setToneName} setNotice={setNotice} />
            )}
          </div>

          <div className="mt-5">
            <SectionTitle title="发布平台" sub={`可多选 · 已选 ${platforms.length}/10`} />
            <div className="mt-2.5">
              <PlatformPicker selected={platforms} onToggle={togglePlatform} />
            </div>
            <p className="mt-3 leading-relaxed text-[var(--dim)]">
              不强制选目标平台：零选或只选「本地」时生成本地草稿，不入任何平台发布队列。国内平台无个人官方发布
              API，走辅助发布包，生成标题/文案/标签复制后到创作者后台手动发布（半自动，不自动登录发帖）。
            </p>
          </div>
        </div>
      </section>

      {/* 做内容 */}
      <section ref={makeRef} className={`${cardCls} scroll-mt-4`} aria-label="做内容">
        <SectionTitle title="做内容" sub="选模式，说一句话" />
        <div
          className="mt-3 grid grid-cols-5 gap-1.5 rounded-[22px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_75%,transparent)] p-1.5 backdrop-blur"
          role="group"
          aria-label="内容模式"
        >
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={mode === m.key}
              aria-label={`${m.label}模式，${m.sub}`}
              onClick={() => setMode(m.key)}
              className={`rounded-2xl px-1 py-2.5 text-center ${mode === m.key ? "bg-[var(--surface-alt)] shadow" : ""}`}
            >
              <span className="block text-lg font-bold leading-tight">{m.label}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-[var(--dim)]">
          {MODES.find((m) => m.key === mode)?.label} · {MODES.find((m) => m.key === mode)?.sub}
          {mode === "music" ? "（音频合成通道未接入，生成歌词与音乐提示词）" : ""}
        </p>
        {mode === "set" && (
          <div className="mt-3 flex items-center gap-3">
            <label htmlFor="page-count" className="text-sm font-semibold">内页张数</label>
            <select
              id="page-count"
              value={pageCount}
              onChange={(e) => setPageCount(Number(e.target.value))}
              className="rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_80%,transparent)] px-3 py-2"
            >
              {[3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>{n} 张内页（+1 封面）</option>
              ))}
            </select>
          </div>
        )}

        <div className="mt-5">
          <label htmlFor="requirement" className="flex flex-wrap items-baseline gap-x-2.5">
            <span className="text-lg font-bold">一句话要求</span>
            <span className="text-sm text-[var(--dim)]">主题、风格、时长都写这里</span>
          </label>
          <textarea
            id="requirement"
            {...FIELDS.generateDraft.requirement}
            value={requirement}
            rows={4}
            onChange={(e) => {
              setRequirement(e.target.value);
              if (e.target.value.trim()) setReqError("");
            }}
            placeholder="如：城市公园四季变化，治愈风，60 秒"
            className={`${inputCls} mt-2.5 resize-y leading-relaxed`}
          />
          {reqError && (
            <p role="alert" className="mt-2 font-semibold text-[var(--danger)]">{reqError}</p>
          )}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                aria-label={`示例选题：${ex}`}
                onClick={() => {
                  setRequirement(ex);
                  setReqError("");
                }}
                className="max-w-full break-words rounded-full border border-dashed border-[var(--accent)]/70 bg-[color-mix(in_srgb,var(--input)_75%,transparent)] px-3 py-2 text-left text-sm font-medium text-[var(--dim)] backdrop-blur"
              >
                {ex}
              </button>
            ))}
            <span className="ml-auto shrink-0 text-sm text-[var(--dim)]">{requirement.length} 字</span>
          </div>
        </div>

        {/* 传图与图生图 */}
        <div className="mt-5">
          <SectionTitle title="参考图" sub={`图生图 · 已传 ${refImages.length}/3`} />
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png"
            multiple
            aria-label="上传参考图，最多 3 张 JPG 或 PNG"
            className="hidden"
            onChange={(e) => {
              void onPickFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div
            role="button"
            tabIndex={0}
            aria-label="点击上传参考图，或把图片拖到这里"
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") fileRef.current?.click();
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void onPickFiles(e.dataTransfer.files);
            }}
            className="mt-2.5 cursor-pointer rounded-2xl border border-dashed border-[var(--accent)]/70 bg-[color-mix(in_srgb,var(--input)_60%,transparent)] p-4 text-center backdrop-blur"
          >
            {refImages.length === 0 ? (
              <p className="text-sm leading-relaxed text-[var(--dim)]">
                点击上传或拖入参考图（JPG/PNG，最多 3 张）<br />
                套图、分镜重绘时也会用这组参考图
              </p>
            ) : (
              <div className="flex flex-wrap justify-center gap-3">
                {refImages.map((r, i) => (
                  <span key={`${r.name}-${i}`} className="relative">
                    <img src={r.dataUrl} alt={`参考图 ${i + 1}：${r.name}`} className="h-20 w-20 rounded-2xl object-cover" />
                    <button
                      type="button"
                      aria-label={`移除参考图 ${r.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRefImages((prev) => prev.filter((_, j) => j !== i));
                      }}
                      className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-sm text-white"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2.5" role="group" aria-label="图生图模式">
            {IMG_MODES.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={imgMode === m.key}
                onClick={() => setImgMode(m.key)}
                className={pillCls(imgMode === m.key)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <label htmlFor="strength" className="shrink-0 text-sm font-semibold">
              重绘强度 {strength}
            </label>
            <input
              id="strength"
              type="range"
              min={0}
              max={100}
              step={5}
              value={strength}
              onChange={(e) => setStrength(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </div>
          {refImages.length > 0 && !channelMeta?.supportsImg2Img && (
            <p className="mt-2 text-sm font-semibold text-[var(--danger)]">
              「{channelMeta?.label}」通道不支持图生图，参考图不会被使用。请改选 Muse 通道，或移除参考图。
            </p>
          )}
        </div>

        <div className="mt-5">
          <SectionTitle title="生成通道" sub="全云端" />
          <div className="mt-2.5">
            <ChannelPicker channel={channel} setChannel={setChannel} />
          </div>
        </div>

        <div className="mt-5">
          <SectionTitle title="目标平台" sub={`已选 ${platforms.length}/10${targetCount === 0 ? " · 本地草稿" : ""}`} />
          <div className="mt-2.5">
            <PlatformPicker selected={platforms} onToggle={togglePlatform} />
          </div>
        </div>

        <button
          type="button"
          disabled={generate.isPending}
          onClick={onGenerate}
          className="mt-5 w-full rounded-full py-3.5 text-lg font-bold text-white shadow-[0_10px_24px_rgba(47,123,255,0.4)] disabled:opacity-60"
          style={{ background: "linear-gradient(135deg,#2f7bff,#5b5bd6)" }}
        >
          {generate.isPending
            ? "生成中，稍等…"
            : generateBlocked
              ? `${channelMeta?.label} 通道未接入，改选后生成`
              : `一句话生成${KIND_LABEL[mode]}草稿`}
        </button>
        <p className="mt-2.5 text-center text-sm text-[var(--dim)]">
          生成先落草稿预览，人工审核确认后才放行入发布队列。
        </p>
      </section>

      {/* 预览审核 */}
      <section ref={previewRef} className={`${cardCls} scroll-mt-4`} aria-label="预览审核">
        <SectionTitle title="预览审核" sub="Draft-First · 审核后才入队" />
        {!result ? (
          <p className="mt-3 leading-relaxed text-[var(--dim)]">
            还没有生成结果。上面写一句话要求生成，这里逐项预览、微调分镜/套图，审核确认后按平台加入发布队列。
          </p>
        ) : (
          <DraftPreview
            draft={result.draft}
            note={result.note}
            platforms={platforms}
            channel={channel}
            setNotice={setNotice}
            onGo={onGo}
            onDraftChange={(d) => setResult({ draft: d, note: result.note })}
          />
        )}
      </section>
    </div>
  );
}

/* ---------- 草稿预览审核：硬卡点 + 分镜/套图/长文/音乐产物 ---------- */

function DraftPreview({
  draft,
  note,
  platforms,
  channel,
  setNotice,
  onGo,
  onDraftChange,
}: {
  draft: Draft;
  note: string;
  platforms: Platform[];
  channel: ChannelKey;
  setNotice: (s: string) => void;
  onGo: (t: Tab) => void;
  onDraftChange: (d: Draft) => void;
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const targetCount = platforms.filter((p) => p !== "local").length;
  const approved = draft.reviewStatus === "approved";

  const approve = useMutation({
    mutationFn: (ok: boolean) => api.approveDraft({ id: draft.id, approved: ok }),
    onSuccess: (data) => {
      onDraftChange(data.draft);
      setError("");
      setNotice(data.draft.reviewStatus === "approved" ? "已审核放行，可入发布队列" : "已撤回审核");
      queryClient.invalidateQueries({ queryKey: ["drafts"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "操作失败，请重试"),
  });
  const enqueue = useMutation({
    mutationFn: () => api.enqueuePublish({ draftId: draft.id, platforms }),
    onSuccess: (data) => {
      setNotice(data.note);
      queryClient.invalidateQueries({ queryKey: ["publish"] });
      if (data.added > 0) onGo("publish");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "加入队列失败，请重试"),
  });

  return (
    <div className="mt-3 space-y-4">
      <div className="flex flex-wrap gap-2">
        <span className="rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm font-semibold text-[var(--teal)]">
          {note}
        </span>
        <span
          className={`rounded-full px-3 py-1 text-sm font-semibold ${
            approved ? "bg-[var(--surface-alt)] text-[var(--teal)]" : "bg-[var(--surface-alt)] text-[var(--danger)]"
          }`}
        >
          {approved ? "已审核放行" : "待审核 · 未审核不得入队"}
        </span>
        <span className="rounded-full bg-[var(--surface-alt)] px-3 py-1 text-sm font-semibold text-[var(--dim)]">
          {KIND_LABEL[draft.kind]} · 通道 {draft.channel}
        </span>
      </div>
      <h4 className="break-words text-xl font-bold leading-snug">{draft.title}</h4>
      {draft.refUrls.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {draft.refUrls.map((url, i) => (
            <img key={url} src={url} alt={`草稿参考图 ${i + 1}`} className="h-16 w-16 rounded-xl object-cover" />
          ))}
          <span className="self-center text-sm text-[var(--dim)]">
            参考图 {draft.refUrls.length} 张 · 强度 {draft.strength}
          </span>
        </div>
      )}
      <div className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl bg-[color-mix(in_srgb,var(--input)_80%,transparent)] p-3.5 leading-relaxed backdrop-blur">
        {draft.body}
      </div>
      {draft.tags && (
        <p className="break-words text-sm text-[var(--teal)]">
          {draft.tags.split(/[,，\s]+/).filter(Boolean).map((t) => `#${t.replace(/^#/, "")}`).join(" ")}
        </p>
      )}

      <ExtraView draft={draft} channel={channel} setNotice={setNotice} onGo={onGo} onDraftChange={onDraftChange} />

      {error && (
        <p role="alert" className="font-semibold text-[var(--danger)]">{error}</p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={approve.isPending}
          onClick={() => approve.mutate(!approved)}
          className={`flex-1 rounded-full px-4 py-3 text-base font-bold disabled:opacity-50 ${
            approved
              ? "border border-[var(--border)]"
              : "bg-[var(--teal)] text-white"
          }`}
        >
          {approve.isPending ? "处理中…" : approved ? "撤回审核" : "审核确认，放行入队"}
        </button>
        <button
          type="button"
          disabled={enqueue.isPending || !approved}
          aria-label={approved ? "加入发布队列" : "未审核，不能加入发布队列"}
          onClick={() => enqueue.mutate()}
          className="flex-1 rounded-full bg-[var(--pill-active-bg)] px-4 py-3 text-base font-bold text-[var(--pill-active-text)] disabled:opacity-50"
        >
          {enqueue.isPending
            ? "加入中…"
            : !approved
              ? "先审核，再入队"
              : targetCount === 0
                ? "本地草稿，不入队列"
                : `加入发布队列（${targetCount} 个平台）`}
        </button>
        <button
          type="button"
          onClick={() => onGo("drafts")}
          className="rounded-full border border-[var(--border)] px-5 py-3 text-base font-semibold"
        >
          去草稿编辑
        </button>
      </div>
    </div>
  );
}

function ExtraView({
  draft,
  channel,
  setNotice,
  onGo,
  onDraftChange,
}: {
  draft: Draft;
  channel: ChannelKey;
  setNotice: (s: string) => void;
  onGo: (t: Tab) => void;
  onDraftChange: (d: Draft) => void;
}) {
  const queryClient = useQueryClient();
  const [extra, setExtra] = useState(draft.extra);
  const [msg, setMsg] = useState("");
  useEffect(() => setExtra(draft.extra), [draft.id, draft.extra]);
  const channelMeta = CHANNELS.find((c) => c.key === channel) ?? CHANNELS[3];

  const saveExtra = useMutation({
    mutationFn: () => api.updateDraftExtra({ id: draft.id, extra }),
    onSuccess: (data) => {
      onDraftChange(data.draft);
      setMsg("已保存，回到待审核，请重新审核放行。");
      queryClient.invalidateQueries({ queryKey: ["drafts"] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "保存失败，请重试"),
  });
  const retryShot = useMutation({
    mutationFn: (shotId: string) => api.retryShot({ draftId: draft.id, shotId, channel }),
    onSuccess: (data) => {
      onDraftChange(data.draft);
      setMsg(data.note);
      queryClient.invalidateQueries({ queryKey: ["drafts"] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "单镜重试失败，请重试"),
  });
  const redraw = useMutation({
    mutationFn: (prompt: string) =>
      api.createGenTask({ prompt, channel: "image", provider: channel }),
    onSuccess: () => {
      setNotice(
        channelMeta?.supportsImg2Img
          ? "重绘任务已入队（配图通道），去「任务」执行"
          : `「${channelMeta?.label}」通道不支持图生图：已按提示词入队文生图任务，参考图不会被使用，去「任务」执行`,
      );
      queryClient.invalidateQueries({ queryKey: ["genTasks"] });
      onGo("jobs");
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "入队失败，请重试"),
  });

  const promptPack = () =>
    JSON.stringify(
      {
        title: draft.title,
        kind: draft.kind,
        channel: draft.channel,
        imgMode: draft.imgMode,
        strength: draft.strength,
        refImages: draft.refUrls.length,
        shots: extra.shots.map((s, i) => ({
          shot: i + 1,
          duration: s.duration,
          visual: s.visual,
          voice: s.voice,
          prompt: s.prompt,
          status: s.status,
          bind: `把生成的第 ${i + 1} 镜素材拖回/绑定到分镜卡 ${i + 1}`,
        })),
        pages: extra.pages.map((p, i) => ({
          page: i,
          role: p.role,
          title: p.title,
          text: p.text,
          prompt: p.prompt,
        })),
        music: extra.music,
      },
      null,
      2,
    );

  return (
    <div className="space-y-4">
      {/* 视频分镜 */}
      {extra.shots.length > 0 && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle title="分镜" sub={`${extra.shots.length} 镜 · 单镜可重试`} />
            <span className="flex gap-2">
              <button
                type="button"
                onClick={async () => setMsg((await copyText(promptPack())) ? "Prompt Pack 已复制" : "复制失败")}
                className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold"
              >
                复制 Prompt Pack
              </button>
              <button
                type="button"
                onClick={() => downloadText(`prompt-pack-${draft.id}.json`, promptPack())}
                className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold"
              >
                下载 Prompt Pack
              </button>
            </span>
          </div>
          <div className="mt-3 space-y-3">
            {extra.shots.map((s, i) => (
              <article key={s.id} className="rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_55%,transparent)] p-3.5 backdrop-blur">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">镜 {i + 1}</span>
                  <span className="text-sm text-[var(--dim)]">{s.duration}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.status === "done" ? "bg-[var(--surface-alt)] text-[var(--teal)]" : s.status === "failed" ? "bg-[var(--surface-alt)] text-[var(--danger)]" : "bg-[var(--surface-alt)] text-[var(--dim)]"}`}>
                    {SHOT_STATUS_LABEL[s.status] ?? s.status}
                    {s.retries > 0 ? ` · 已重试 ${s.retries} 次` : ""}
                  </span>
                </div>
                <label className="mt-2.5 block text-xs font-semibold text-[var(--dim)]" htmlFor={`${s.id}-visual`}>画面描述</label>
                <textarea
                  id={`${s.id}-visual`}
                  value={s.visual}
                  rows={2}
                  onChange={(e) =>
                    setExtra((prev) => ({
                      ...prev,
                      shots: prev.shots.map((x) => (x.id === s.id ? { ...x, visual: e.target.value } : x)),
                    }))
                  }
                  className={`${inputCls} mt-1 text-sm leading-relaxed`}
                />
                <label className="mt-2 block text-xs font-semibold text-[var(--dim)]" htmlFor={`${s.id}-voice`}>口播</label>
                <textarea
                  id={`${s.id}-voice`}
                  value={s.voice}
                  rows={2}
                  onChange={(e) =>
                    setExtra((prev) => ({
                      ...prev,
                      shots: prev.shots.map((x) => (x.id === s.id ? { ...x, voice: e.target.value } : x)),
                    }))
                  }
                  className={`${inputCls} mt-1 text-sm leading-relaxed`}
                />
                <p className="mt-2 break-words text-xs leading-relaxed text-[var(--dim)]">Prompt：{s.prompt}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={retryShot.isPending}
                    aria-label={`重试第 ${i + 1} 镜`}
                    onClick={() => retryShot.mutate(s.id)}
                    className="rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {retryShot.isPending ? "重试中…" : "单镜重试"}
                  </button>
                  <button
                    type="button"
                    disabled={redraw.isPending}
                    aria-label={`用参考图重绘第 ${i + 1} 镜画面`}
                    onClick={() => redraw.mutate(s.prompt)}
                    className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold disabled:opacity-50"
                  >
                    参考图重绘这一镜
                  </button>
                </div>
              </article>
            ))}
          </div>
          <button
            type="button"
            disabled={saveExtra.isPending}
            onClick={() => saveExtra.mutate()}
            className="mt-3 rounded-full border border-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent)] disabled:opacity-50"
          >
            {saveExtra.isPending ? "保存中…" : "保存分镜修改"}
          </button>
        </div>
      )}

      {/* 套图 */}
      {extra.pages.length > 0 && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionTitle title="套图" sub={`1 封面 + ${extra.pages.length - 1} 内页 · 风格统一`} />
            <button
              type="button"
              onClick={async () => setMsg((await copyText(promptPack())) ? "套图 Prompt Pack 已复制" : "复制失败")}
              className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold"
            >
              复制 Prompt Pack
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {extra.pages.map((p, i) => (
              <article key={p.id} className="rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_55%,transparent)] p-3.5 backdrop-blur">
                <p className="text-xs font-semibold text-[var(--accent)]">
                  {p.role === "cover" ? "封面" : `内页 ${i}`} · {SHOT_STATUS_LABEL[p.status] ?? p.status}
                </p>
                <label className="sr-only" htmlFor={`${p.id}-title`}>{p.role === "cover" ? "封面" : `内页 ${i}`}标题</label>
                <input
                  id={`${p.id}-title`}
                  value={p.title}
                  onChange={(e) =>
                    setExtra((prev) => ({
                      ...prev,
                      pages: prev.pages.map((x) => (x.id === p.id ? { ...x, title: e.target.value } : x)),
                    }))
                  }
                  className={`${inputCls} mt-2 font-bold`}
                />
                <label className="sr-only" htmlFor={`${p.id}-text`}>{p.role === "cover" ? "封面" : `内页 ${i}`}文案</label>
                <textarea
                  id={`${p.id}-text`}
                  value={p.text}
                  rows={3}
                  onChange={(e) =>
                    setExtra((prev) => ({
                      ...prev,
                      pages: prev.pages.map((x) => (x.id === p.id ? { ...x, text: e.target.value } : x)),
                    }))
                  }
                  className={`${inputCls} mt-2 text-sm leading-relaxed`}
                />
                <p className="mt-2 break-words text-xs leading-relaxed text-[var(--dim)]">Prompt：{p.prompt}</p>
                <button
                  type="button"
                  disabled={redraw.isPending}
                  aria-label={`单独重绘${p.role === "cover" ? "封面" : `内页 ${i}`}`}
                  onClick={() => redraw.mutate(p.prompt)}
                  className="mt-2.5 rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold disabled:opacity-50"
                >
                  单独重绘这张
                </button>
              </article>
            ))}
          </div>
          <button
            type="button"
            disabled={saveExtra.isPending}
            onClick={() => saveExtra.mutate()}
            className="mt-3 rounded-full border border-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent)] disabled:opacity-50"
          >
            {saveExtra.isPending ? "保存中…" : "保存套图修改"}
          </button>
        </div>
      )}

      {/* 音乐 */}
      {extra.music && (
        <div className="rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_55%,transparent)] p-3.5 backdrop-blur">
          <SectionTitle title="音乐" sub={extra.music.style} />
          <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{extra.music.lyrics}</p>
          <p className="mt-3 break-words text-sm text-[var(--dim)]">音乐提示词：{extra.music.prompt}</p>
          <p className="mt-2 text-sm font-semibold text-[var(--danger)]">
            {extra.music.note || "音频合成通道未接入，可复制提示词到音乐工具生成。"}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => setMsg((await copyText(extra.music?.prompt ?? "")) ? "音乐提示词已复制" : "复制失败")}
              className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold"
            >
              复制音乐提示词
            </button>
            <button
              type="button"
              onClick={async () => setMsg((await copyText(extra.music?.lyrics ?? "")) ? "歌词已复制" : "复制失败")}
              className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold"
            >
              复制歌词
            </button>
          </div>
        </div>
      )}

      {/* 文章长文复制 */}
      {draft.kind === "article" && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => setMsg((await copyText(draft.body)) ? "Markdown 已复制" : "复制失败")}
            className="rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-semibold"
          >
            复制 Markdown
          </button>
          <button
            type="button"
            onClick={async () =>
              setMsg(
                (await copyRichHtml(markdownToRichHtml(draft.body), draft.body))
                  ? "富文本 HTML 已复制，粘贴到编辑器不丢格式"
                  : "复制失败",
              )
            }
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
          >
            复制富文本 HTML
          </button>
        </div>
      )}
      {draft.kind === "graphic" && (
        <button
          type="button"
          onClick={async () =>
            setMsg((await copyText(packText(draft.title, draft.body, draft.tags))) ? "发布包已复制" : "复制失败")
          }
          className="rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-semibold"
        >
          复制标题+正文+标签
        </button>
      )}
      {msg && (
        <p role="status" className="text-sm text-[var(--dim)]">{msg}</p>
      )}
    </div>
  );
}

/* 语气管理：查看/编辑真实提示词、恢复默认、删除/新增自定义 */
function ToneManager({
  tone,
  setToneName,
  setNotice,
}: {
  tone: Tone;
  setToneName: (s: string) => void;
  setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(tone.name);
  const [prompt, setPrompt] = useState(tone.prompt);
  const [newName, setNewName] = useState("");
  const [newPrompt, setNewPrompt] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setName(tone.name);
    setPrompt(tone.prompt);
  }, [tone.name, tone.prompt]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["tones"] });
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "操作失败，请重试");

  const update = useMutation({
    mutationFn: () =>
      api.updateTone({ id: tone.id, presetKey: tone.presetKey, name: name.trim(), prompt: prompt.trim() }),
    onSuccess: () => {
      setError("");
      setToneName(name.trim());
      setNotice(`语气「${name.trim()}」提示词已保存，生成时按新提示词注入`);
      invalidate();
    },
    onError: fail,
  });
  const reset = useMutation({
    mutationFn: () => api.resetTone({ presetKey: tone.presetKey }),
    onSuccess: () => {
      setError("");
      setNotice(`语气「${tone.presetKey}」已恢复默认提示词`);
      invalidate();
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => {
      if (tone.id == null) throw new Error("预设语气不能删");
      return api.deleteTone({ id: tone.id });
    },
    onSuccess: () => {
      setError("");
      setToneName("干货");
      setNotice("自定义语气已删除");
      invalidate();
    },
    onError: fail,
  });
  const create = useMutation({
    mutationFn: () => api.createTone({ name: newName.trim(), prompt: newPrompt.trim() }),
    onSuccess: () => {
      setError("");
      setToneName(newName.trim());
      setNewName("");
      setNewPrompt("");
      setNotice("自定义语气已加入");
      invalidate();
    },
    onError: fail,
  });

  return (
    <div className="mt-3 space-y-4 rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--input)_60%,transparent)] p-3.5 backdrop-blur">
      <div>
        <p className="text-sm font-semibold">
          当前语气：{tone.name}
          {tone.isPreset ? "（预设）" : "（自定义）"}
          {tone.isOverridden ? " · 已改过提示词" : ""}
        </p>
        <label htmlFor="tone-name" className={`${labelCls} mt-3`}>语气名</label>
        <input
          id="tone-name"
          {...FIELDS.createTone.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputCls}
        />
        <label htmlFor="tone-prompt" className={`${labelCls} mt-3`}>真实提示词（生成时注入）</label>
        <textarea
          id="tone-prompt"
          {...FIELDS.createTone.prompt}
          value={prompt}
          rows={4}
          onChange={(e) => setPrompt(e.target.value)}
          className={`${inputCls} leading-relaxed`}
        />
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={update.isPending || !name.trim() || !prompt.trim()}
            onClick={() => update.mutate()}
            className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            保存提示词
          </button>
          {tone.isPreset && tone.isOverridden && (
            <button
              type="button"
              disabled={reset.isPending}
              onClick={() => reset.mutate()}
              className="rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              恢复默认
            </button>
          )}
          {!tone.isPreset && (
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
              className="rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-semibold text-[var(--danger)] disabled:opacity-50"
            >
              删除这种语气
            </button>
          )}
        </div>
      </div>
      <div className="border-t border-[var(--border)] pt-3.5">
        <p className="text-sm font-semibold">新增自定义语气</p>
        <label htmlFor="tone-new-name" className={`${labelCls} mt-2`}>新语气名</label>
        <input
          id="tone-new-name"
          {...FIELDS.createTone.name}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="如：毒舌"
          className={inputCls}
        />
        <label htmlFor="tone-new-prompt" className={`${labelCls} mt-3`}>新语气提示词</label>
        <textarea
          id="tone-new-prompt"
          {...FIELDS.createTone.prompt}
          value={newPrompt}
          rows={3}
          onChange={(e) => setNewPrompt(e.target.value)}
          placeholder="写清这种语气怎么写，生成时会原样注入"
          className={`${inputCls} leading-relaxed`}
        />
        <button
          type="button"
          disabled={create.isPending || !newName.trim() || !newPrompt.trim()}
          onClick={() => create.mutate()}
          className="mt-2.5 rounded-full border border-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent)] disabled:opacity-50"
        >
          加入语气
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>
      )}
    </div>
  );
}

/* ---------- 选题库页 ---------- */

function TopicsTab({
  topics,
  loading,
  setNotice,
  onUse,
}: {
  topics: Topic[];
  loading: boolean;
  setNotice: (s: string) => void;
  onUse: (title: string) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["topics"] });

  const add = useMutation({
    mutationFn: () => api.createTopic({ title: title.trim(), note: "" }),
    onSuccess: () => {
      setTitle("");
      setError("");
      invalidate();
    },
    onError: (e) => setError(`加入失败：${e instanceof Error ? e.message : "请重试"}`),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteTopic({ id }),
    onSuccess: invalidate,
    onError: (e) => setNotice(`删除失败：${e instanceof Error ? e.message : "请重试"}`),
  });

  return (
    <div className="mt-3">
      <div className="px-1">
        <h2 className="text-2xl font-bold">选题</h2>
        <p className="mt-0.5 text-sm text-[var(--dim)]">选题库 · 点一条填进一句话要求</p>
      </div>
      <div className={`${cardCls} mt-4`}>
        <label htmlFor="topic-new" className={labelCls}>新选题</label>
        <div className="flex gap-2.5">
          <input
            id="topic-new"
            {...FIELDS.createTopic.title}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="新选题，写一句"
            className={inputCls}
          />
          <button
            type="button"
            disabled={add.isPending || !title.trim()}
            onClick={() => add.mutate()}
            className="shrink-0 rounded-2xl bg-[var(--accent)] px-5 font-semibold text-white disabled:opacity-50"
          >
            加入
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{error}</p>
        )}
      </div>
      {loading ? (
        <p className="py-16 text-center text-[var(--dim)]">加载中…</p>
      ) : topics.length === 0 ? (
        <p className="py-16 text-center leading-relaxed text-[var(--dim)]">
          选题库还空着。上面写一句加入，或直接在「创作」写要求生成。
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {topics.map((t) => (
            <article key={t.id} className={cardCls}>
              <h3 className="break-words text-lg font-bold leading-snug">{t.title}</h3>
              <p className="mt-1 min-h-5 break-words text-sm text-[var(--dim)]">{t.note || " "}</p>
              <div className="mt-2 flex min-h-9 flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label={`用选题「${t.title}」创作`}
                  onClick={() => onUse(t.title)}
                  className="rounded-full bg-[var(--pill-active-bg)] px-3.5 py-1.5 text-sm font-semibold text-[var(--pill-active-text)]"
                >
                  用这个创作 →
                </button>
                <button
                  type="button"
                  aria-label={`删除选题「${t.title}」`}
                  onClick={() => remove.mutate(t.id)}
                  className="px-2 py-1.5 text-sm text-[var(--dim)]"
                >
                  删除
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- 草稿箱 ---------- */

interface DraftEdit {
  id: number | null;
  title: string;
  kind: Kind;
  tone: string;
  platforms: Platform[];
  body: string;
  tags: string;
}

function DraftsTab({
  drafts,
  loading,
  setNotice,
  onGo,
}: {
  drafts: Draft[];
  loading: boolean;
  setNotice: (s: string) => void;
  onGo: (t: Tab) => void;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<{ edit: DraftEdit; full: Draft | null } | null>(null);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["drafts"] });

  const save = useMutation({
    mutationFn: async (d: DraftEdit) => {
      const payload = {
        title: d.title.trim(),
        kind: d.kind,
        tone: d.tone,
        platforms: d.platforms,
        body: d.body,
        tags: d.tags,
      };
      return d.id == null
        ? await api.createDraft(payload)
        : await api.updateDraft({ id: d.id, ...payload });
    },
    onSuccess: () => {
      setEditing(null);
      setNotice("草稿已保存（待审核，审核后可入发布队列）");
      invalidate();
    },
    onError: (e) => setNotice(`保存失败：${e instanceof Error ? e.message : "请重试"}`),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteDraft({ id }),
    onSuccess: () => {
      setEditing(null);
      setNotice("草稿已删除");
      invalidate();
    },
    onError: (e) => setNotice(`删除失败：${e instanceof Error ? e.message : "请重试"}`),
  });
  const approve = useMutation({
    mutationFn: (d: Draft) =>
      api.approveDraft({ id: d.id, approved: d.reviewStatus !== "approved" }),
    onSuccess: (data) => {
      setNotice(data.draft.reviewStatus === "approved" ? "已审核放行" : "已撤回审核");
      invalidate();
    },
    onError: (e) => setNotice(`操作失败：${e instanceof Error ? e.message : "请重试"}`),
  });
  const enqueue = useMutation({
    mutationFn: (d: Draft) => api.enqueuePublish({ draftId: d.id, platforms: d.platforms }),
    onSuccess: (data) => {
      setNotice(data.note);
      queryClient.invalidateQueries({ queryKey: ["publish"] });
      if (data.added > 0) onGo("publish");
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "加入队列失败，请重试"),
  });

  return (
    <div className="mt-3">
      <div className="flex items-end justify-between gap-3 px-1">
        <div>
          <h2 className="text-2xl font-bold">草稿</h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">Draft-First：先预览审核，放行后才入发布队列</p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({
              edit: { id: null, title: "", kind: "graphic", tone: "", platforms: ["local"], body: "", tags: "" },
              full: null,
            })
          }
          className="shrink-0 rounded-full bg-[var(--pill-active-bg)] px-4 py-2 font-semibold text-[var(--pill-active-text)]"
        >
          ＋ 新建草稿
        </button>
      </div>

      {loading ? (
        <p className="py-16 text-center text-[var(--dim)]">加载中…</p>
      ) : drafts.length === 0 ? (
        <p className="py-16 text-center leading-relaxed text-[var(--dim)]">
          草稿箱是空的。去「创作」写一句话，生成第一条。
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {drafts.map((d) => {
            const targetCount = d.platforms.filter((p) => p !== "local").length;
            const approved = d.reviewStatus === "approved";
            return (
              <article key={d.id} className={cardCls}>
                <button
                  type="button"
                  aria-label={`打开草稿「${d.title}」`}
                  onClick={() =>
                    setEditing({
                      edit: {
                        id: d.id,
                        title: d.title,
                        kind: d.kind,
                        tone: d.tone,
                        platforms: [...d.platforms],
                        body: d.body,
                        tags: d.tags,
                      },
                      full: d,
                    })
                  }
                  className="block w-full text-left"
                >
                  <h3 className="break-words text-lg font-bold leading-snug">{d.title}</h3>
                  <p className="mt-1 min-h-5 break-words text-xs text-[var(--dim)]">
                    {[
                      KIND_LABEL[d.kind],
                      d.tone ? `语气 · ${d.tone}` : "",
                      SOURCE_LABEL[d.source],
                      `通道 ${d.channel}`,
                      d.platforms.length === 0
                        ? "本地草稿"
                        : d.platforms.map((p) => PLATFORM_LABEL[p]).join("/"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="mt-2 line-clamp-2 min-h-10 break-words text-sm leading-relaxed text-[var(--dim)]">
                    {d.body.trim() || "（正文为空，点开编辑）"}
                  </p>
                </button>
                <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                      approved ? "bg-[var(--surface-alt)] text-[var(--teal)]" : "bg-[var(--surface-alt)] text-[var(--danger)]"
                    }`}
                  >
                    {approved ? "已审核放行" : "待审核"}
                  </span>
                  <button
                    type="button"
                    disabled={approve.isPending}
                    aria-label={`${approved ? "撤回审核" : "审核放行"}草稿「${d.title}」`}
                    onClick={() => approve.mutate(d)}
                    className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold disabled:opacity-50"
                  >
                    {approved ? "撤回审核" : "审核放行"}
                  </button>
                  <button
                    type="button"
                    disabled={enqueue.isPending || !approved}
                    aria-label={
                      approved
                        ? `把草稿「${d.title}」加入发布队列`
                        : `草稿「${d.title}」未审核，不能加入发布队列`
                    }
                    onClick={() => enqueue.mutate(d)}
                    className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold disabled:opacity-50"
                  >
                    {!approved
                      ? "先审核再入队"
                      : targetCount === 0
                        ? "本地草稿不入队"
                        : `加入发布队列（${targetCount} 平台）`}
                  </button>
                  {d.source === "template" && (
                    <span className="text-xs font-semibold text-[var(--danger)]">模板生成</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <DraftSheet
          draft={editing.edit}
          full={editing.full}
          saving={save.isPending}
          deleting={remove.isPending}
          setNotice={setNotice}
          onGo={onGo}
          onClose={() => setEditing(null)}
          onSave={(d) => save.mutate(d)}
          onDelete={(id) => remove.mutate(id)}
        />
      )}
    </div>
  );
}

function DraftSheet({
  draft: initial,
  full,
  saving,
  deleting,
  setNotice,
  onGo,
  onClose,
  onSave,
  onDelete,
}: {
  draft: DraftEdit;
  full: Draft | null;
  saving: boolean;
  deleting: boolean;
  setNotice: (s: string) => void;
  onGo: (t: Tab) => void;
  onClose: () => void;
  onSave: (d: DraftEdit) => void;
  onDelete: (id: number) => void;
}) {
  const [d, setD] = useState<DraftEdit>(initial);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!d.title.trim()) {
      setError("标题不能为空");
      return;
    }
    onSave(d);
  };
  const togglePlatform = (p: Platform) =>
    setD((prev) => ({
      ...prev,
      platforms: prev.platforms.includes(p)
        ? prev.platforms.filter((x) => x !== p)
        : [...prev.platforms, p],
    }));

  return (
    <Sheet title={d.id == null ? "新建草稿" : "编辑草稿"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <label htmlFor="d-title" className={labelCls}>标题</label>
          <input
            id="d-title"
            {...FIELDS.createDraft.title}
            value={d.title}
            onChange={(e) => setD({ ...d, title: e.target.value })}
            placeholder="一句话说清这条讲什么"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="d-kind" className={labelCls}>模式</label>
            <select
              id="d-kind"
              value={d.kind}
              onChange={(e) => setD({ ...d, kind: e.target.value as Kind })}
              className={inputCls}
            >
              {MODES.map((m) => (
                <option key={m.key} value={m.key}>{KIND_LABEL[m.key]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="d-tone" className={labelCls}>语气</label>
            <input
              id="d-tone"
              {...FIELDS.createDraft.tone}
              value={d.tone}
              onChange={(e) => setD({ ...d, tone: e.target.value })}
              placeholder="如：干货"
              className={inputCls}
            />
          </div>
        </div>
        <fieldset>
          <legend className={labelCls}>
            目标平台（可多选可零选 · 已选 {d.platforms.length}/10）
          </legend>
          <PlatformPicker selected={d.platforms} onToggle={togglePlatform} />
        </fieldset>
        <div>
          <label htmlFor="d-body" className={labelCls}>正文 / 脚本</label>
          <textarea
            id="d-body"
            {...FIELDS.createDraft.body}
            value={d.body}
            rows={8}
            onChange={(e) => setD({ ...d, body: e.target.value })}
            placeholder="文案、口播脚本、长文 Markdown…"
            className={`${inputCls} leading-relaxed`}
          />
          <p className="mt-1 text-right text-xs text-[var(--dim)]">{d.body.length} 字</p>
        </div>
        <div>
          <label htmlFor="d-tags" className={labelCls}>标签（逗号分隔）</label>
          <input
            id="d-tags"
            {...FIELDS.createDraft.tags}
            value={d.tags}
            onChange={(e) => setD({ ...d, tags: e.target.value })}
            placeholder="如：探店, 平价, 新手友好"
            className={inputCls}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>
        )}
        <div className="flex gap-3 pt-1">
          <button
            type="button"
            onClick={async () => {
              setCopied(await copyText(packText(d.title, d.body, d.tags)));
              if (!copied) setError("");
            }}
            className="rounded-full border border-[var(--border)] px-4 py-2.5 font-semibold"
          >
            {copied ? "已复制" : "复制发布包"}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 rounded-full bg-[var(--accent)] px-4 py-2.5 font-semibold text-white disabled:opacity-50"
          >
            {saving ? "保存中…" : "保存（回待审核）"}
          </button>
        </div>
        {d.id != null && (
          <div className="pt-2 text-center">
            {confirmDelete ? (
              <span className="inline-flex items-center gap-3 text-sm">
                确定删除？删了找不回来。
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => d.id != null && onDelete(d.id)}
                  className="font-semibold text-[var(--danger)]"
                >
                  确定删
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)}>算了</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="text-sm text-[var(--dim)]">
                删除这条
              </button>
            )}
          </div>
        )}
      </form>
      {full && (
        <div className="mt-5 border-t border-[var(--border)] pt-4">
          <ExtraView
            draft={full}
            channel="muse"
            setNotice={setNotice}
            onGo={onGo}
            onDraftChange={() => undefined}
          />
        </div>
      )}
    </Sheet>
  );
}

/* ---------- 发布：辅助发布包队列 + 数据复盘 ---------- */

const PUBLISH_STATUS_LABEL: Record<PublishItem["status"], string> = {
  pending: "待复制",
  copied: "已复制",
  published: "已发布",
};

function PublishTab({
  items,
  loading,
  setNotice,
}: {
  items: PublishItem[];
  loading: boolean;
  setNotice: (s: string) => void;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<PublishItem | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [publishUrl, setPublishUrl] = useState("");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["publish"] });

  const update = useMutation({
    mutationFn: (args: {
      id: number;
      status: PublishItem["status"];
      publishedUrl?: string;
      confirmed?: boolean;
    }) =>
      api.updatePublishItem({
        id: args.id,
        status: args.status,
        publishedUrl: args.publishedUrl ?? "",
        confirmed: args.confirmed ?? false,
      }),
    onSuccess: () => {
      setConfirming(null);
      setPublishUrl("");
      invalidate();
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "操作失败，请重试"),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deletePublishItem({ id }),
    onSuccess: invalidate,
    onError: (e) => setNotice(`删除失败：${e instanceof Error ? e.message : "请重试"}`),
  });
  const edit = useMutation({
    mutationFn: (item: PublishItem) =>
      api.editPublishItem({ id: item.id, title: item.title, body: item.body, tags: item.tags }),
    onSuccess: () => {
      setEditing(null);
      setNotice("发布包已微调保存");
      invalidate();
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "保存失败，请重试"),
  });

  const copyPack = async (item: PublishItem) => {
    if (await copyText(packText(item.title, item.body, item.tags))) {
      if (item.status === "pending") {
        update.mutate({ id: item.id, status: "copied", publishedUrl: item.publishedUrl });
      }
      setNotice(`已复制${PLATFORM_LABEL[item.platform]}发布包，去创作者后台粘贴手动发布`);
    } else {
      setNotice("复制失败，长按文字手动复制");
    }
  };

  const pending = items.filter((i) => i.status !== "published");
  const published = items.filter((i) => i.status === "published");
  const successRate = items.length > 0 ? Math.round((published.length / items.length) * 100) : null;

  const renderGroup = (title: string, rows: PublishItem[]) =>
    rows.length === 0 ? null : (
      <section aria-label={title} className="mt-6">
        <h3 className="flex items-baseline gap-2 px-1 text-lg font-bold">
          {title}
          <span className="text-sm font-normal text-[var(--dim)]">{rows.length} 条</span>
        </h3>
        <div className="mt-3 space-y-3">
          {rows.map((item) => {
            const platform = PLATFORMS.find((p) => p.key === item.platform) ?? PLATFORMS[0];
            return (
              <article key={item.id} className={cardCls}>
                <div className="flex min-h-7 flex-wrap items-center gap-2">
                  {platform && <PlatformMark platform={platform} />}
                  <span className="font-semibold">{PLATFORM_LABEL[item.platform]}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      item.status === "published"
                        ? "bg-[var(--surface-alt)] text-[var(--teal)]"
                        : "bg-[var(--surface-alt)] text-[var(--dim)]"
                    }`}
                  >
                    {PUBLISH_STATUS_LABEL[item.status]}
                  </span>
                  {item.coverRatio && (
                    <span className="text-xs text-[var(--dim)]">封面 {item.coverRatio}</span>
                  )}
                </div>
                <h4 className="mt-2 break-words text-lg font-bold leading-snug">{item.title}</h4>
                {item.variantNote && (
                  <p className="mt-1 break-words text-xs text-[var(--accent)]">{item.variantNote}</p>
                )}
                <p className="mt-1 line-clamp-2 min-h-10 break-words text-sm leading-relaxed text-[var(--dim)]">
                  {item.body.trim() || "（正文为空）"}
                </p>
                <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-label={`复制${PLATFORM_LABEL[item.platform]}发布包「${item.title}」`}
                    onClick={() => copyPack(item)}
                    className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold"
                  >
                    复制发布包
                  </button>
                  <button
                    type="button"
                    aria-label={`微调${PLATFORM_LABEL[item.platform]}发布包「${item.title}」`}
                    onClick={() => setEditing({ ...item })}
                    className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold"
                  >
                    微调
                  </button>
                  {item.status !== "published" && confirming !== item.id && (
                    <button
                      type="button"
                      aria-label={`确认已在${PLATFORM_LABEL[item.platform]}手动发布「${item.title}」`}
                      onClick={() => {
                        setConfirming(item.id);
                        setPublishUrl(item.publishedUrl);
                      }}
                      className="rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-white"
                    >
                      我已手动发布 →
                    </button>
                  )}
                  {item.status === "published" && item.publishedUrl && (
                    <a
                      href={item.publishedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1.5 text-sm font-semibold text-[var(--teal)]"
                    >
                      查看发布 ↗
                    </a>
                  )}
                  <button
                    type="button"
                    aria-label={`删除${PLATFORM_LABEL[item.platform]}发布包「${item.title}」`}
                    onClick={() => remove.mutate(item.id)}
                    className="px-2 py-1.5 text-sm text-[var(--dim)]"
                  >
                    删除
                  </button>
                </div>
                {confirming === item.id && (
                  <div className="mt-3 rounded-2xl border border-[var(--accent)]/60 bg-[color-mix(in_srgb,var(--input)_55%,transparent)] p-3.5 backdrop-blur">
                    <p className="text-sm leading-relaxed">
                      没真发不得标已发布。请确认你已经把发布包复制到{PLATFORM_LABEL[item.platform]}
                      创作者后台并手动发布完成，再点确认。
                    </p>
                    <label htmlFor={`pub-url-${item.id}`} className={`${labelCls} mt-3`}>
                      发布链接（可选）
                    </label>
                    <input
                      id={`pub-url-${item.id}`}
                      {...FIELDS.updatePublishItem.publishedUrl}
                      type="url"
                      value={publishUrl}
                      onChange={(e) => setPublishUrl(e.target.value)}
                      placeholder="https://…"
                      className={inputCls}
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={update.isPending}
                        onClick={() =>
                          update.mutate({
                            id: item.id,
                            status: "published",
                            publishedUrl: publishUrl.trim(),
                            confirmed: true,
                          })
                        }
                        className="rounded-full bg-[var(--teal)] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                      >
                        确认已真发，标已发布
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(null)}
                        className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-semibold"
                      >
                        还没发，取消
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    );

  return (
    <div className="mt-3">
      <div className="px-1">
        <h2 className="text-2xl font-bold">发布</h2>
        <p className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">
          本地 + 9 平台辅助发布包：逐平台差异化改写、非原样群发。复制到创作者后台手动发，再回来确认已发布。本地草稿不入队列。
        </p>
      </div>
      {loading ? (
        <p className="py-16 text-center text-[var(--dim)]">加载中…</p>
      ) : items.length === 0 ? (
        <p className="py-16 text-center leading-relaxed text-[var(--dim)]">
          发布队列是空的。在「创作」生成并审核放行后加入队列，或在「草稿」里审核后入队。
        </p>
      ) : (
        <>
          {renderGroup("待发布", pending)}
          {renderGroup("已发布", published)}
        </>
      )}

      {/* 数据复盘：只用真实队列数据，回流数据诚实空态 */}
      <section className={`${cardCls} mt-6`} aria-label="数据复盘">
        <SectionTitle title="数据复盘" sub="曝光 / 点赞 / 评论 / 发布成功率" />
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["发布包总数", items.length > 0 ? String(items.length) : "—"],
            ["已发布", items.length > 0 ? String(published.length) : "—"],
            ["待发布", items.length > 0 ? String(pending.length) : "—"],
            ["发布成功率", successRate == null ? "—" : `${successRate}%`],
          ].map(([label, value]) => (
            <div
              key={label}
              className="rounded-2xl bg-[color-mix(in_srgb,var(--input)_80%,transparent)] p-3.5 text-center backdrop-blur"
            >
              <p className="text-2xl font-bold">{value}</p>
              <p className="mt-0.5 text-xs text-[var(--dim)]">{label}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 leading-relaxed text-[var(--dim)]">
          曝光、点赞、评论尚无回流数据：各平台未接入数据回流，这里不塞假数、不画假曲线。等发布包真发并接入回流后，这里汇总各平台表现。
        </p>
      </section>

      {editing && (
        <Sheet title={`微调${PLATFORM_LABEL[editing.platform]}发布包`} onClose={() => setEditing(null)}>
          <div className="space-y-4">
            <div>
              <label htmlFor="p-title" className={labelCls}>标题</label>
              <input
                id="p-title"
                {...FIELDS.editPublishItem.title}
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="p-body" className={labelCls}>正文</label>
              <textarea
                id="p-body"
                {...FIELDS.editPublishItem.body}
                value={editing.body}
                rows={8}
                onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                className={`${inputCls} leading-relaxed`}
              />
            </div>
            <div>
              <label htmlFor="p-tags" className={labelCls}>标签（逗号分隔）</label>
              <input
                id="p-tags"
                {...FIELDS.editPublishItem.tags}
                value={editing.tags}
                onChange={(e) => setEditing({ ...editing, tags: e.target.value })}
                className={inputCls}
              />
            </div>
            <button
              type="button"
              disabled={edit.isPending || !editing.title.trim()}
              onClick={() => edit.mutate(editing)}
              className="w-full rounded-full bg-[var(--accent)] px-4 py-3 font-semibold text-white disabled:opacity-50"
            >
              {edit.isPending ? "保存中…" : "保存微调"}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/* ---------- 任务：生成任务队列 Fallback / 断点重试 ---------- */

const GEN_STATUS_LABEL: Record<GenTask["status"], string> = {
  pending: "待处理",
  running: "生成中",
  done: "已完成",
  failed: "失败可断点重试",
};
const TASK_CHANNEL_LABEL: Record<GenTask["channel"], string> = {
  text: "文案",
  image: "配图",
  music: "音乐",
};

function JobsTab({
  tasks,
  loading,
  setNotice,
  onGo,
}: {
  tasks: GenTask[];
  loading: boolean;
  setNotice: (s: string) => void;
  onGo: (t: Tab) => void;
}) {
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const [channel, setChannel] = useState<GenTask["channel"]>("text");
  const [provider, setProvider] = useState<ChannelKey>("muse");
  const [error, setError] = useState("");
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["genTasks"] });

  const create = useMutation({
    mutationFn: () => api.createGenTask({ prompt: prompt.trim(), channel, provider }),
    onSuccess: (data) => {
      setPrompt("");
      setError("");
      setNotice(`任务已入队：${data.task.checkpoint}`);
      invalidate();
    },
    onError: (e) => setError(`提交失败：${e instanceof Error ? e.message : "请重试"}`),
  });
  const run = useMutation({
    mutationFn: (id: number) => api.runGenTask({ id }),
    onSuccess: (data) => {
      setNotice(
        data.task.status === "done"
          ? `生成完成${data.task.fallbackNote ? `（${data.task.fallbackNote}）` : ""}，结果已回填队列`
          : `生成失败：${data.task.error}，可断点重试`,
      );
      invalidate();
    },
    onError: (e) => setNotice(`执行失败：${e instanceof Error ? e.message : "请重试"}`),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteGenTask({ id }),
    onSuccess: invalidate,
    onError: (e) => setNotice(`删除失败：${e instanceof Error ? e.message : "请重试"}`),
  });
  const saveAsDraft = useMutation({
    mutationFn: (task: GenTask) =>
      api.createDraft({
        title: task.prompt.slice(0, 60),
        kind: task.channel === "music" ? "music" : "graphic",
        tone: "",
        platforms: ["local"],
        body: task.resultText,
        tags: "",
      }),
    onSuccess: () => {
      setNotice("已存为本地草稿（待审核），去「草稿」里编辑");
      queryClient.invalidateQueries({ queryKey: ["drafts"] });
      onGo("drafts");
    },
    onError: (e) => setNotice(`保存失败：${e instanceof Error ? e.message : "请重试"}`),
  });

  return (
    <div className="mt-3">
      <div className="px-1">
        <h2 className="text-2xl font-bold">任务</h2>
        <p className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">
          生成任务队列 · 主备 Fallback、断点重试，状态与通道来源如实标注；也可等 agent 拉取回填
        </p>
      </div>

      <div className={`${cardCls} mt-4`}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="任务类型">
          {(["text", "image", "music"] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={channel === c}
              onClick={() => setChannel(c)}
              className={pillCls(channel === c)}
            >
              {TASK_CHANNEL_LABEL[c]}通道
            </button>
          ))}
        </div>
        <div className="mt-4">
          <SectionTitle title="生成通道" sub="未接入会 Fallback 并标注" />
          <div className="mt-2.5">
            <ChannelPicker channel={provider} setChannel={setProvider} />
          </div>
        </div>
        <label htmlFor="job-prompt" className={`${labelCls} mt-4`}>生成要求</label>
        <textarea
          id="job-prompt"
          {...FIELDS.createGenTask.prompt}
          value={prompt}
          rows={3}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={
            channel === "text"
              ? "如：给夜市探店写一段 30 秒口播脚本"
              : channel === "image"
                ? "如：夜市摊位前热气腾腾的炒粉，暖色灯光，竖版构图"
                : "如：治愈系钢琴 BGM，适合城市夜景短视频，副歌记忆点强"
          }
          className={`${inputCls} leading-relaxed`}
        />
        {channel === "music" && (
          <p className="mt-2 text-sm font-semibold text-[var(--danger)]">
            音频合成通道未接入：音乐任务生成歌词与音乐提示词，不假装出音频。
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{error}</p>
        )}
        <button
          type="button"
          disabled={create.isPending || !prompt.trim()}
          onClick={() => create.mutate()}
          className="mt-3 w-full rounded-full bg-[var(--accent)] px-4 py-3 font-semibold text-white disabled:opacity-50"
        >
          {create.isPending ? "入队中…" : "加入生成队列"}
        </button>
      </div>

      {loading ? (
        <p className="py-16 text-center text-[var(--dim)]">加载中…</p>
      ) : tasks.length === 0 ? (
        <p className="py-16 text-center text-[var(--dim)]">队列是空的，提交第一个任务试试。</p>
      ) : (
        <div className="mt-4 space-y-3">
          {tasks.map((task) => (
            <article key={task.id} className={cardCls}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 break-words text-base font-bold leading-snug">{task.prompt}</h3>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    task.status === "done"
                      ? "bg-[var(--surface-alt)] text-[var(--teal)]"
                      : task.status === "failed"
                        ? "bg-[var(--surface-alt)] text-[var(--danger)]"
                        : "bg-[var(--surface-alt)] text-[var(--dim)]"
                  }`}
                >
                  {TASK_CHANNEL_LABEL[task.channel]} · {GEN_STATUS_LABEL[task.status]}
                </span>
              </div>
              <p className="mt-1.5 break-words text-xs leading-relaxed text-[var(--dim)]">
                通道 {CHANNELS.find((c) => c.key === task.provider)?.label ?? task.provider}
                {task.attempt > 0 ? ` · 已执行 ${task.attempt} 次` : ""}
                {task.checkpoint ? ` · ${task.checkpoint}` : ""}
              </p>
              {task.fallbackNote && (
                <p className="mt-1 break-words text-xs font-semibold text-[var(--danger)]">
                  Fallback：{task.fallbackNote}
                </p>
              )}
              {task.status === "failed" && task.error && (
                <p className="mt-2 break-words text-sm text-[var(--danger)]">{task.error}</p>
              )}
              {task.resultText && (
                <div className="mt-3 max-h-56 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl bg-[color-mix(in_srgb,var(--input)_80%,transparent)] p-3 text-sm leading-relaxed backdrop-blur">
                  {task.resultText}
                </div>
              )}
              {task.resultUrl && (
                <img src={task.resultUrl} alt={`生成配图：${task.prompt}`} className="mt-3 w-full rounded-2xl" />
              )}
              <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2">
                {(task.status === "pending" || task.status === "failed") && (
                  <button
                    type="button"
                    disabled={run.isPending}
                    aria-label={`${task.status === "failed" ? "断点重试" : "立即执行"}任务「${task.prompt}」`}
                    onClick={() => run.mutate(task.id)}
                    className="rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {run.isPending ? "生成中…" : task.status === "failed" ? "断点重试" : "立即执行"}
                  </button>
                )}
                {task.status === "done" && (
                  <button
                    type="button"
                    disabled={run.isPending}
                    aria-label={`重新生成任务「${task.prompt}」`}
                    onClick={() => run.mutate(task.id)}
                    className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold disabled:opacity-50"
                  >
                    重新生成
                  </button>
                )}
                {task.resultText && (
                  <>
                    <button
                      type="button"
                      disabled={saveAsDraft.isPending}
                      onClick={() => saveAsDraft.mutate(task)}
                      className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold disabled:opacity-50"
                    >
                      存为草稿
                    </button>
                    <button
                      type="button"
                      onClick={async () =>
                        setNotice((await copyText(task.resultText)) ? "结果已复制" : "复制失败")
                      }
                      className="rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-semibold"
                    >
                      复制结果
                    </button>
                  </>
                )}
                <button
                  type="button"
                  aria-label={`删除生成任务「${task.prompt}」`}
                  onClick={() => remove.mutate(task.id)}
                  className="px-2 py-1.5 text-sm text-[var(--dim)]"
                >
                  删除
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- 通用弹层 ---------- */

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/55 backdrop-blur-sm sm:items-center sm:justify-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] p-5 pb-safe text-[var(--text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-2xl sm:max-w-xl sm:rounded-[28px]"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="break-words text-xl font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="shrink-0 rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-sm font-medium"
          >
            关闭
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
