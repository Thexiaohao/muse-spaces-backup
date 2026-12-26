# 羊毛看板 · 卡片与页面 CSS/布局规格

适用视口：手机端深色看板，约 **390px** 宽（页面左右各 12px 内边距 → 内容宽 **366px**，卡片含 1px 描边与 12px 内边距 → 卡片内净宽 **340px**）。

本文件定义「羊毛看板」卡片与顶部控件的**精确视觉与槽位规格**，作为 `SPEC.md` 卡片段的布局细化；卡片视觉以本文件为准（不设标题下截止/核实/来源信息行，倒计时胶囊不带时钟图标，研究状态胶囊移入卡片底部行）。

---

## 1. 字号 / 字重 / 行高 / 颜色（深色底，hex）

### 1.1 基础色板

| 用途 | hex |
|---|---|
| 页面底色 | `#0F1117` |
| 卡片 / 输入框 / 下拉底色 | `#1A1D26` |
| 描边 / 分隔线 | `#2A2F3D` |
| 主文字（标题） | `#F2F4F8` |
| 次要文字（副行、计数行、分类） | `#8B93A7` |
| 弱文字（占位符、箭头） | `#6E768A` |
| 蓝色小字价值 / 文字操作 | `#6EA8FF` |
| 倒计时胶囊底 / 边 / 字 | `#262B36` / `#353B49` / `#C8D0E0` |

### 1.2 文字元素

| 元素 | 字号 | 字重 | 行高 | 颜色 | 说明 |
|---|---|---|---|---|---|
| 顶部大标题「羊毛看板」 | 20px | 700 | 26px | `#F2F4F8` | 配 20×20 盾牌图标，图标+文字间距 6px |
| 顶部副行「共N条·今日+N·N条可领·核查 MM/DD HH:MM」 | 11px | 400 | 16px | `#8B93A7` | 单行 nowrap，溢出省略 |
| 搜索框输入文字 | 13px | 400 | 18px | `#F2F4F8` | 占位符 `#6E768A` |
| 下拉按钮文字 | 12px | 500 | 16px | `#C8D0E0` | 选中态 `#5AA9FF` |
| 下拉列表行文字 | 12px | 400 | 36px | `#C8D0E0` | 选中勾 `#5AA9FF` |
| 显示计数行文字 | 11px | 400 | 16px | `#8B93A7` | 右侧操作 `#6EA8FF` |
| **卡片标题** | **17px** | **600** | **24px** | `#F2F4F8` | 完整展示不截断，非大标题；允许折行到 3 行 |
| 等级徽章（A级/B级/C级/S级） | 10px | 600 | 1（单行居中） | 见 1.3 | 小圆角矩形 |
| 状态胶囊（可领/待核实/已放弃） | 10px | 600 | 1（单行居中） | 见 1.3 | 全圆角胶囊 |
| 倒计时胶囊（剩6天/无截止/剩22时） | 10px | 500 | 1（单行居中） | `#C8D0E0` | 无图标，定宽不漂移 |
| 研究状态胶囊（未研究/已完成/已中断） | 10px | 500 | 1（单行居中） | 见 1.4 | 全圆角胶囊 |
| **蓝色小字价值** | **11px** | **500** | **16px** | `#6EA8FF` | 单行短文案，禁整段大字 |
| 「· 分类」 | 11px | 400 | 16px | `#8B93A7` | 紧跟价值之后 |

### 1.3 等级徽章 / 状态胶囊配色（底色 / 字色 / 描边）

| 等级徽章 | 底色 | 字色 | 描边 |
|---|---|---|---|
| S级（红，须已核实） | `#3A1E24` | `#FF6B6B` | `#6B2B33` |
| A级（橙） | `#3A2A18` | `#FFA94D` | `#6B4A22` |
| B级（蓝） | `#172A3A` | `#5AA9FF` | `#234766` |
| C级（灰） | `#262A33` | `#A6AEBC` | `#3A404D` |

| 状态胶囊 | 底色 | 字色 | 描边 |
|---|---|---|---|
| 可领（绿） | `#163026` | `#4ADE80` | `#24523B` |
| 待核实（黄） | `#352B16` | `#FACC15` | `#5B4A20` |
| 已放弃（灰） | `#262A33` | `#98A0B0` | `#3A404D` |
| 已领取（补充，蓝灰） | `#172A3A` | `#7FB8FF` | `#234766` |
| 已过期（补充，深灰） | `#222630` | `#7C8496` | `#333946` |

### 1.4 研究状态胶囊配色（底色 / 字色）

| 研究状态 | 底色 | 字色 |
|---|---|---|
| 未研究 | `#262A33` | `#9AA3B5` |
| 已完成 | `#163026` | `#4ADE80` |
| 已中断 | `#352B16` | `#F0B429` |

---

## 2. 几何尺寸

### 2.1 页面与控件

| 项目 | 规格 |
|---|---|
| 页面左右内边距 | 12px |
| 顶部标题区 | 上下内边距 `14px 12px 10px`，标题行高 26px + 6px 间距 + 副行 16px ≈ 72px |
| 右上圆形图标按钮 | 32×32px，圆角 16px，底色 `#1A1D26`，描边 1px `#2A2F3D`，图标 16px `#C8D0E0`，两按钮间距 8px |
| 搜索框 | 高 38px，圆角 10px，左右内边距 12px，下间距 10px，聚焦描边 `#5AA9FF` |
| 状态/分类双下拉 | 一行两枚等宽按钮，间距 10px，各高 34px、圆角 8px、内边距 0 10px，下间距 10px；下拉面板圆角 10px、行高 36px、最大高 280px 可滚；分类行带 8px 彩色圆点 + 右侧选中勾 |
| 显示计数行 | 高 20px，下间距 8px；左侧「显示N条·已展开N」，右侧「全部展开 / 全部收起」间距 12px；下方清理过期按钮与提示行高 18px、11px 字 |
| 卡片列表间距 | 卡片之间 **10px**，列表底部内边距 16px |

### 2.2 卡片内部（固定槽位）

| 项目 | 规格 |
|---|---|
| 卡片 | 圆角 **12px**，描边 1px `#2A2F3D`，内边距 **12px**（四边一致） |
| 卡片总高 | **130px**（1/2/3 行标题恒定）：1(top) + 12 + 72(标题槽) + 10 + 22(底部行) + 12 + 1(bottom) |
| 主行三列网格 | `56px  minmax(0,1fr)  82px`，列间距 **10px**，垂直对齐 `start` |
| 左列（徽章列）宽 | **56px**，上下徽章间距 **6px**，单徽章高 **20px** |
| 等级徽章 | 高 20px，最大宽 56px，内边距 `0 6px`，圆角 **5px** |
| 状态胶囊 | 高 20px，最大宽 56px，内边距 `0 6px`，圆角 **10px** |
| 中间列（标题）宽 | 182px（= 340 − 56 − 82 − 20），**标题槽预留高度 72px = 3 × 24px** |
| 右上列宽 | **82px** = 倒计时胶囊 62px + 间距 4px + 展开箭头 16px |
| 倒计时胶囊 | 定宽 **62px** × 高 **22px**，圆角 11px，内边距 0，文字居中 |
| 展开箭头 | 16×22px 透明按钮，12px 字符/图标 `#8B93A7` |
| 底部行 | 高 **22px**，与主行间距 **10px**，内元素间距 **6px**，单行不换行 |
| 研究状态胶囊 | 高 **18px**，内边距 `0 6px`，圆角 9px，`flex: 0 0 auto` |
| 蓝色价值 | 11px，`flex: 0 1 auto; min-width: 0`，仅溢出时省略号兜底 |
| 「· 分类」 | 11px，`flex: 0 0 auto`，不压缩 |

> 390px 视口下所有数值按内容宽 366px 计算；更窄屏只收缩中间标题列，左右列宽与预留高度不变，保证槽位不漂移。

---

## 3. 可直接套用的 CSS

类名对应：`.ym-page` 页面 / `.ym-header` 顶部标题区 / `.ym-header-row` 标题与圆形按钮行 / `.ym-brand` 图标+大标题 / `.ym-icon-btn` 圆形图标按钮 / `.ym-subline` 副行 / `.ym-search` 搜索框 / `.ym-filters` 双下拉行 / `.ym-select` 下拉按钮 / `.ym-dropdown` 下拉面板 / `.ym-drop-row` 下拉行 / `.ym-dot` 分类彩点 / `.ym-count-row` 显示计数行 / `.ym-clean-row` 清理提示行 / `.ym-list` 卡片列表 / `.ym-card` 卡片 / `.ym-card-main` 卡片主行 / `.ym-badge-col` 左列徽章 / `.ym-grade` 等级徽章 / `.ym-status` 状态胶囊 / `.ym-title` 标题 / `.ym-topright` 右上区 / `.ym-countdown` 倒计时胶囊 / `.ym-expand` 展开箭头 / `.ym-card-foot` 底部固定行 / `.ym-research` 研究状态胶囊 / `.ym-value` 蓝色小字价值 / `.ym-cat` 分类。

```css
/* ===== 基础与页面 ===== */
.ym-page {
  --ym-bg: #0F1117;
  --ym-card: #1A1D26;
  --ym-line: #2A2F3D;
  --ym-text: #F2F4F8;
  --ym-sub: #8B93A7;
  --ym-weak: #6E768A;
  --ym-blue: #6EA8FF;
  --ym-accent: #5AA9FF;
  min-height: 100vh;
  padding: 0 12px 16px;
  box-sizing: border-box;
  background: var(--ym-bg);
  color: var(--ym-text);
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;
}
.ym-page *, .ym-page *::before, .ym-page *::after { box-sizing: border-box; }

/* ===== 顶部标题区 ===== */
.ym-header { padding: 14px 0 10px; }
.ym-header-row { display: flex; align-items: center; justify-content: space-between; }
.ym-brand {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 20px; font-weight: 700; line-height: 26px; color: var(--ym-text);
}
.ym-brand-icon { width: 20px; height: 20px; flex: 0 0 20px; }
.ym-header-actions { display: flex; align-items: center; gap: 8px; }
.ym-icon-btn {
  width: 32px; height: 32px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--ym-line); border-radius: 16px;
  background: var(--ym-card); color: #C8D0E0; cursor: pointer;
}
.ym-icon-btn svg { width: 16px; height: 16px; }
.ym-subline {
  margin-top: 6px;
  font-size: 11px; font-weight: 400; line-height: 16px; color: var(--ym-sub);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}

/* ===== 搜索框 ===== */
.ym-search {
  width: 100%; height: 38px; margin-bottom: 10px; padding: 0 12px;
  border: 1px solid var(--ym-line); border-radius: 10px;
  background: var(--ym-card); color: var(--ym-text);
  font-size: 13px; font-weight: 400; line-height: 18px; outline: none;
}
.ym-search::placeholder { color: var(--ym-weak); }
.ym-search:focus { border-color: var(--ym-accent); }

/* ===== 状态 / 分类双下拉 ===== */
.ym-filters { display: flex; gap: 10px; margin-bottom: 10px; }
.ym-select {
  flex: 1 1 0; min-width: 0; height: 34px; padding: 0 10px;
  display: inline-flex; align-items: center; justify-content: space-between; gap: 6px;
  border: 1px solid var(--ym-line); border-radius: 8px;
  background: var(--ym-card); color: #C8D0E0;
  font-size: 12px; font-weight: 500; line-height: 16px; cursor: pointer;
}
.ym-select-label { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ym-select.is-active { border-color: var(--ym-accent); color: var(--ym-accent); background: #172A3A; }
.ym-dropdown {
  margin-top: 4px; padding: 4px;
  border: 1px solid var(--ym-line); border-radius: 10px;
  background: var(--ym-card); max-height: 280px; overflow-y: auto;
}
.ym-drop-row {
  display: flex; align-items: center; gap: 8px;
  height: 36px; padding: 0 8px; border-radius: 6px;
  font-size: 12px; font-weight: 400; line-height: 36px; color: #C8D0E0; cursor: pointer;
}
.ym-drop-row.is-selected { color: var(--ym-accent); }
.ym-drop-count { margin-left: auto; color: var(--ym-sub); font-size: 11px; }
.ym-dot { width: 8px; height: 8px; flex: 0 0 8px; border-radius: 50%; }

/* ===== 显示计数行 & 清理提示行 ===== */
.ym-count-row {
  display: flex; align-items: center; justify-content: space-between;
  height: 20px; margin-bottom: 8px;
  font-size: 11px; font-weight: 400; line-height: 16px; color: var(--ym-sub);
}
.ym-count-actions { display: flex; align-items: center; gap: 12px; }
.ym-link { border: 0; padding: 0; background: transparent; color: var(--ym-blue); font-size: 11px; cursor: pointer; }
.ym-clean-row {
  display: flex; align-items: center; gap: 8px; height: 18px; margin-bottom: 8px;
  font-size: 11px; line-height: 16px; color: var(--ym-sub);
}

/* ===== 卡片列表与卡片 ===== */
.ym-list { display: flex; flex-direction: column; gap: 10px; }
.ym-card {
  padding: 12px;
  border: 1px solid var(--ym-line); border-radius: 12px;
  background: var(--ym-card);
}
.ym-card-main {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr) 82px;
  column-gap: 10px;
  align-items: start;
}

/* 左列：等级徽章 + 状态胶囊，上下堆叠 */
.ym-badge-col {
  grid-column: 1; grid-row: 1;
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  width: 56px;
}
.ym-grade, .ym-status {
  display: inline-flex; align-items: center; justify-content: center;
  height: 20px; max-width: 56px; padding: 0 6px;
  font-size: 10px; font-weight: 600; line-height: 1; white-space: nowrap;
}
.ym-grade { border-radius: 5px; border: 1px solid transparent; }
.ym-status { border-radius: 10px; border: 1px solid transparent; }
.ym-grade--S { background: #3A1E24; color: #FF6B6B; border-color: #6B2B33; }
.ym-grade--A { background: #3A2A18; color: #FFA94D; border-color: #6B4A22; }
.ym-grade--B { background: #172A3A; color: #5AA9FF; border-color: #234766; }
.ym-grade--C { background: #262A33; color: #A6AEBC; border-color: #3A404D; }
.ym-status--claimable { background: #163026; color: #4ADE80; border-color: #24523B; }
.ym-status--pending   { background: #352B16; color: #FACC15; border-color: #5B4A20; }
.ym-status--dropped   { background: #262A33; color: #98A0B0; border-color: #3A404D; }

/* 中列：标题完整展示，槽位钉死 3 行 = 72px，不截断 */
.ym-title {
  grid-column: 2; grid-row: 1;
  margin: 0; min-height: 72px;
  font-size: 17px; font-weight: 600; line-height: 24px; color: var(--ym-text);
  overflow-wrap: anywhere; word-break: break-word;
}

/* 右上：倒计时胶囊（无图标）+ 展开箭头，定宽 82px */
.ym-topright {
  grid-column: 3; grid-row: 1;
  display: flex; align-items: center; justify-content: flex-end; gap: 4px;
  width: 82px;
}
.ym-countdown {
  width: 62px; height: 22px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid #353B49; border-radius: 11px;
  background: #262B36; color: #C8D0E0;
  font-size: 10px; font-weight: 500; line-height: 1; white-space: nowrap;
}
.ym-expand {
  width: 16px; height: 22px; padding: 0;
  border: 0; background: transparent; color: var(--ym-weak);
  font-size: 12px; line-height: 22px; text-align: center; cursor: pointer;
}

/* 底部固定行：研究状态胶囊 + 蓝色小字价值 + · 分类 */
.ym-card-foot {
  display: flex; align-items: center; gap: 6px;
  height: 22px; margin-top: 10px; min-width: 0;
}
.ym-research {
  flex: 0 0 auto;
  display: inline-flex; align-items: center;
  height: 18px; padding: 0 6px; border-radius: 9px;
  font-size: 10px; font-weight: 500; line-height: 1; white-space: nowrap;
}
.ym-research--none   { background: #262A33; color: #9AA3B5; }
.ym-research--done   { background: #163026; color: #4ADE80; }
.ym-research--paused { background: #352B16; color: #F0B429; }
.ym-value {
  flex: 0 1 auto; min-width: 0;
  color: var(--ym-blue); font-size: 11px; font-weight: 500; line-height: 16px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; /* 仅溢出兜底 */
}
.ym-cat {
  flex: 0 0 auto;
  color: var(--ym-sub); font-size: 11px; font-weight: 400; line-height: 16px;
  white-space: nowrap;
}
```

配套 DOM 结构（与上面类名一一对应）：

```html
<article class="ym-card">
  <div class="ym-card-main">
    <div class="ym-badge-col">
      <span class="ym-grade ym-grade--A">A级</span>
      <span class="ym-status ym-status--claimable">可领</span>
    </div>
    <h3 class="ym-title">完整标题不截断</h3>
    <div class="ym-topright">
      <span class="ym-countdown">剩6天</span>
      <button class="ym-expand" aria-label="展开">▾</button>
    </div>
  </div>
  <div class="ym-card-foot">
    <span class="ym-research ym-research--none">未研究</span>
    <span class="ym-value">价值 ¥200</span>
    <span class="ym-cat">· 分类</span>
  </div>
</article>
```

---

## 4. 标题 1 行 / 2 行 / 3 行时底部行如何保持对齐

核心是**标题槽预留高度钉死**，而不是靠内容撑开：

1. `.ym-title` 的行高固定 24px，`min-height: 72px`（= 3 × 24px），且**不做** `-webkit-line-clamp`、不单行省略，标题完整展示。
2. 主行 `.ym-card-main` 用 `align-items: start`，高度由三列中的最高者决定；左列两枚徽章共 20 + 6 + 20 = 46px、右上列 22px，均小于 72px，因此主行高度恒为 **72px**，由标题槽独占决定。
3. `.ym-card-foot` 排在 `.ym-card-main` 之后，`margin-top: 10px`、自身 `height: 22px`，因此底部行相对卡片顶部的偏移恒为 `1(描边) + 12(内边距) + 72(标题槽) + 10 = 95px` 起（底部行顶边，底边 117px），与标题实际占 1 行、2 行还是 3 行**完全无关**。
   - 1 行：文字占 24px，标题槽内留 48px 空白；
   - 2 行：文字占 48px，标题槽内留 24px 空白；
   - 3 行：文字占 72px，恰好填满标题槽；
   - 三种情况下卡片总高均为 **130px**，列表相邻卡片的底部行在同一水平线上。
4. 横向槽位同样固定：左列 56px、右上列 82px、倒计时胶囊定宽 62px，所以「A级/待核实」「剩6天/截止未明」等长短不一的文案不会推动标题列或箭头位置。
5. 例外处理：仅当标题超过 3 行（约 >32 个汉字，正常「一条一事」不会出现）时，`.ym-title` 自然增高、不裁剪，底部行随该卡整体下移，此时该卡保持自身完整展示而不再与邻卡等高。

> 禁止项复核：不设「+ 加一条」大按钮；不出现整段蓝色大字价值（价值仅底部行 11px 蓝字）；不设标题下的截止/核实/来源信息行；次要操作与标记收进展开区，展开/收起单图标切换。
