# Data Plan

## Context provenance
- `这是恢复被误删的原空间，必须按原规格重建，不要做通用版。原规格：文章自动化工作室，五页签（写作/选题/任务/平台/设置类），页签可左右滑动切换带轻过渡动画；写作页首屏只有文章，顶部小徽章显示全自动开/关，点击去平台页；全自动开关、排期说明、今日已发、每日上限在平台页顶部设置区；「立即跑一篇」在任务页顶部；选题收件箱（巡查记入的选题，含来源链接与热度理由）；文章列表含标题/正文/封面与正文配图/目标平台7个+本地/各平台发布状态行（已发/审核中/同步中/待开通，固定槽位对齐）；平台页含发布结构四规则与7平台矩阵、状态可更新；排版铁律：同一元素每张卡固定位置不漂移、标题完整不截断、文字不溢出、密度适中、流畅优先。不要预置任何个人信息。` (parent handoff spec; defines the whole structure)
- 本地原源码目录 `~/workspace/spaces/wen-zhang-gong-zuo-shi` 经查为空目录，无原实现可参考，按规格文字重建；历史文章数据已随删除丢失，起始为空，不预置任何个人信息或示例文章。

## Tested sources
### ctx.tool.web_search（选题巡查）
**Used by**: patrolTopics action（巡查热点记入选题收件箱）
**Test command**: `bun /opt/muse/assets/spaces/ts-runtime/dist/probe-ctx.js < /tmp/probe-search.ts`（query: 今日热点新闻）
**Sample output**: results[] 含 title/url/source/snippet/published_at，如 hot.leread.cn 全网热榜，snippet 含各平台热榜条目
**Processing**: 多查询搜索→按 url/title 去重→过滤无 url 条目→ctx.inference 批量生成热度理由与热度分→写入 topics 表（status=inbox），source_url 原样保存搜索返回的 url，不改写。

### ctx.inference.complete（成稿/标题/热度理由）
**Used by**: runOne（立即跑一篇）、patrolTopics、aiPolish
**Test command**: `bun /opt/muse/assets/spaces/ts-runtime/dist/probe-ctx.js < /tmp/probe2.ts`
**Sample output**: `{"text":"收到"}`
**Processing**: zod schema 约束结构化输出（标题/正文/摘要），不解析自由文本。

### ctx.tool.generate_media（封面与正文配图）
**Used by**: runOne 生成封面+正文配图、编辑器手动生成配图
**Test command**: 查 SDK 类型声明 verticals.d.ts GeneratedMedia { blobKey, url, contentType, bytes }
**Sample output**: 类型确认：图片存入本 Space 的 ctx.blobs，返回 own-origin url，持久化 blobKey
**Processing**: 插图为编辑插画风格生成图，blobKey 入库，渲染时用 blobs.getUrl；生成失败则留空占位槽，不造假图。

## Long-term data behavior
- **Refresh policy**: 无外部数据定时刷新；选题巡查由用户在选题页手动触发；全自动开关开启时由每日定时任务调用 runAutoIfEnabled（受每日上限约束，关则空转）。
- **Growth**: 文章/选题/任务日志只增不自动删，用户可删文章、忽略/删除选题、清空已忽略。
- **Ordering**: 文章按更新时间倒序；选题收件箱按热度分与创建时间；任务日志倒序。
- **Time semantics**: created/updated/published 为瞬时时间，客户端按本地时区渲染；今日已发按客户端本地日期统计各平台 published_at。

## Rejected approaches
- **Tried**: 读取 ~/workspace/spaces/wen-zhang-gong-zuo-shi 原源码
  **Why rejected**: 目录为空，原实现已随删除丢失，只能按规格重建。
- **Tried**: 通用文章 CRUD 版
  **Why rejected**: 规格明确要求五页签原结构与固定槽位排版。

## 截图对照修正（2026-12-25）
- 依据用户原版截图逐项改：写作页文字卡（衬线大标题/已发布·相对时间·语气/灰字摘要，选中白边，详情卡在卡下展开：状态·来源通道·质检·更新时间/字数/标题/摘要输入）；发布卡（封面左缩略图、摘要、字数·#标签·来源通道·质检、封面已配/正文图N张（缺）、平台行：头条号/百家号/本地… 状态·相对时间 + 标题/正文/摘要/标签复制 + 打开后台/下载MD + 标记已发/撤销）；配图区（配图 N 张、两列大图、封面/正文·来源 删除、封面/自动下拉+上传图片、画面要求输入+生成配图）。
- 新增字段 articles.tags/channel/qc、article_images.kind/source；生成时产出标签，来源通道记 Muse 生成，不冒充 Gemini。
- 打开后台链接：头条号 https://mp.toutiao.com/ 、百家号 https://baijiahao.baidu.com/ 、公众号 https://mp.weixin.qq.com/ 、知乎 https://www.zhihu.com/creator/create-article （2026-12-25 搜索核实后台域名）；其余平台无核实链接时提示未填。
- 全自动开关/每日上限/立即跑一篇位置按用户截图之后的要求保留（平台页顶部/任务页顶部，写作页只留小徽章），未回退到截图旧版的大栏。

## 差异 4–8 落实（2026-12-25，依据 CHAT-REQUIREMENTS 最终版与更新后 SPEC）
- 真发布闭环：`setPlatformStatus` 标 published 必须带真实链接或 confirmPublished 明确回填，且外部平台账号已开通、登录未失效，否则服务端拒绝；无回填的旧 published 在 UI 显示「待回填」不显示绿色、不计入已发布。新增 `article_platforms.backfilled_at` 与 `pending_publish`（待发布）状态；UI 删除一键「标记已发」，改为回填表单。
- AI 声明：全站文案为「不标 AI 辅助生成；仅平台强制弹声明且图片确为 AI 生成时勾图片 AI 生成」，发布包与平台页均写清，无「如实勾选」。
- 长文富文本：详情与发布页提供 Markdown 复制 + 内联样式富文本 HTML 一键复制（ClipboardItem text/html，章节小标题/金句高亮/插图位）；套图 1 封面+3~8 内页，生成时产出封面+3 内页，`fillImageSet` 补齐，每张图有「单独改」入口（generateImage/uploadImage 带 replaceImageId 只动一张）。
- 每日不写死：默认一天两篇早晚报可弹性增减；每日上限可调且只约束头条首发（按今日头条已回填发布计）。
- 全自动：默认开启（迁移置 auto_enabled=1），不用审核直接发、必须配图；`runAutoIfEnabled` 发布前查头条账号与登录态（platform_accounts.login_state），未开通/未确认/失效停发并记任务提示本人登录，不假发不假标记；备稿后头条槽位只标待发布，真发回填才算已发布。写作页只留小徽章，开关在平台页，「立即跑一篇」在任务页。
- 分工：题材助手提、Gemini 选稿写稿润稿、Muse 不写文案只质检；平台以有收益为准、活动页助手判断；头条首发 72 小时后同步+其他平台另备不同稿。平台矩阵含状态/登录态/实名/收益/下一步。
- 不塞假文章数据、不写个人信息；实名/收益默认「待确认」由用户填。

## 90分优化（2026-12-25）
- 九步流水线：articles.stage + article_events 时间线（收集/选稿/写稿/配图/质检/Gemini复查/人工审核/发布/复盘），每步处理方/时间/结论，点开看证据；写作首屏状态条（待你处理/运行中/今日已发布/登录异常）点直达。
- 人工审核专区（写作页顶部+页签角标）：一屏审核卡（封面内页缩略/内联标题摘要/选稿理由/质检红项/Gemini复查/发布计划/AI披露预览），一键过、打回选原因标签定向返工；红黄绿灯规则服务端 evaluateLight；审核开关 settings.review_enabled 与全自动解耦。
- Gemini 流转：选题勾选3-5交选稿（selection_batches 待回填）→回填选中/落选理由建文章；稿件回填、复查回填（通过/需改+理由+差异）；外部通道未接通诚实标待回填。Muse 质检 runQc 只质检不写文案。
- 选题评分：热度/时效/来源三项（巡查与 rescoreTopics 推理评分、拉开差距），综合分排序，来源名由 URL 域名补齐；post_submit 跑 rescoreTopics 给存量13条重评分。
- 交互：详情吸顶保存条+未保存离开拦截、平台行只留发布页（写作详情只读状态）、生成进度（tasks.progress_stage+轮询+状态条）、提示3.2秒自动消失、角标不截断、删生成方式下拉、无后台链接隐藏按钮、复盘闭环（saveRetro）。
- 保留：五页签顺序、全自动小徽章、立即跑一篇任务页顶、真发布回填、头条登录停发、AI披露、套图、每日上限只约束头条；不塞假文章。

## P0 迭代（2026-12-25 验收 70→90）
- rescoreTopics 重写：分批评分、校验综合分拉开（不同分≥60% 且区间≥15）才写、重试 1 次、失败记任务日志并显式报错不写全同分；先补 source_name，只更新分数不删选题。post_submit 自动跑 rescoreTopics。沙箱实测 13 条综合分 60-90、12 个不同分。
- reviewArticle approve 服务端守卫：非人工审核阶段/红灯/无配图/头条未开通或登录未确认一律拒绝并说明；审核卡同口径禁用并显示被拦原因，一键过前自动保存内联标题/摘要，卡面加正文首段预览并压缩一屏。
- advancePipeline 按缺步停阶段：成稿回填未配图停配图、未 Gemini 复查停复查，复查通过缺图仍停配图，补图/质检后自动推进；Timeline 与进度条按事件结论判定，待回填/需改/红项/缺图黄点不打绿勾。
- 右下 + 悬浮钮在详情展开或审核队列存在时隐藏；页签角标改内联不截断；待你处理含待审核+打回返工+Gemini 成稿/复查/选稿待回填（按篇去重，含停在配图阶段的复查待回填）；今日格面注明「今日头条已发」。

## P0 迭代二（2026-12-25 复验 74→修剩余）
- generateArticle（立即跑一篇/全自动）尾部改走 advancePipeline(force)：Gemini 选稿/复查待回填、缺图、质检未完成/红项一律停对应阶段，禁止直进 human_review、禁止免审直进 publish；全自动未走完流水线不标待发布，任务详情如实报停留阶段与缺项。advancePipeline 新增选稿门槛（其余步齐也停 select），新增 backfillGeminiPick 给已有文章回填选稿理由（详情页入口），回填后按缺步推进。
- ReviewCard 与 reviewArticle blockers 同口径新增：Gemini 选稿待回填、复查待回填/需改、Muse 质检未完成（红项由红灯覆盖）。
- patrol 巡查评分与 rescore 同口径拉开校验（scoresSpreadOk：不同综合分 ≥60% 且区间 ≥15，只校验将入库条目），拉不开重评 1 次、再不行显式失败不写全同分；手动 addTopic 改逐条推理评分（失败 0 分入箱并明说可重评分），不再固定 50/70/60。
- 沙箱实测：手动两条综合 47（64/36/20）与 92（88/96/95）；runOne 备稿停 gemini_review（缺选稿+复查）、reviewArticle 拒绝；复查回填后停 select、选稿回填后进 human_review、一键过只剩头条未开通拦截；巡查新增 7 条。测试数据只在沙箱，不塞假文章进生产。

## P0 迭代三（2026-12-25 终验 68→修）
- runOne/全自动只收集+交 Gemini 选稿停 select，选稿回填前服务端拒绝写稿回填/配图/质检越步（手动新建不受限）；advancePipeline 按最早缺步定阶段。
- 审核卡信息全展开不截断（Gemini/质检/发布/AI披露/被拦原因/内页图全列）；过审与头条开通/登录解耦，红黄绿灯只管稿件，过审头条槽位停待发布，真发布仍查账号登录。
- 首屏待处理按字段列选稿+成稿+复查（不看 stage 猜）；登录异常首屏/平台页共用 loginBadAccounts 同口径。
- dirty 保护覆盖切页、收起详情、切换文章、审核内联与回填输入；吸顶偏移绑定实测页眉高度变量；FAB 改内联新建按钮不遮字。
- 任务进度与文章 stage 同步（getState 以文章 stage 覆盖 progressStage，任务页同口径渲染）；选题来源名按域名映射补齐并落库，无链接显示来源未填。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-p0-20261225-1413.tar.gz；保留真跑文章/选题/事件，不伪造 Gemini 结论不假发。

## P0 残留迭代（2026-12-25，复验 87→90）
- 单图生成/上传与套图同口径：流水线稿正文未回填（或草稿先行）不得配图，服务端 assertBodyDone 拦截，详情按钮禁用并说明。
- updateArticle：流水线稿选稿未回填禁止写正文（标题/摘要可改、清空旧草稿可），草稿先行正文只读、只能 Gemini 成稿回填覆盖。
- 存量越步稿：getState 纠正阶段（选稿未回填停选稿、草稿先行停写稿）并标注「草稿先行例外」；回填选稿不追认旧草稿为 Gemini 写稿，作废其质检/复查结论，卡片与详情明示。
- 审核卡一键过/打回吸底（sticky bottom + 安全区），打回原因面板同吸底可滚动；dirty/未保存提示移入吸顶页眉常驻可见。
- 时间线：人工审核通过停待发布判 done（待发布只指发布步未真发）；全自动徽章圆点开=绿、关=灰，不再红点。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-p0r-20261225-1425.tar.gz；不伪造 Gemini、不假发。

## P0 迭代四（2026-12-25，终验 85→修）
- 发布回填统一门禁 publishArticleBlockers（服务端+发布页共用口径）：过审/绿灯免审、非红灯、套图齐（1封面+3内页）、非草稿先行、正文非空；外部平台账号 open 且 login confirmed，本地单列只免账号登录。已发布/同步中/审核中同门禁，未过审发布页回填按钮禁用并列原因；过审后改内容/换图删图作废过审结论。
- 草稿先行改服务端专用列 articles.draft_first（迁移 0007 从 channel 标记回填），channel/qc 客户端只读、updateArticle 不再接受写入；Gemini 成稿回填覆盖后清零。
- 待处理必列 Gemini 成稿待回填（无正文或草稿先行都列，选稿未回填不遮挡）；草稿先行进度 write/image/qc/gemini_review/human_review 不打绿。
- 回填校验：选稿批次归属+pending+防重复交选/重复回填；选稿/成稿/复查回填阶段与幂等（同内容重复提交不重复处理、已回填不可覆盖）；复盘须有已回填真实发布；单图替换校验图片归属。
- reviewEnabled 绿灯免审落地：审核关+绿灯在 advancePipeline 直达发布停待发布（humanReviewStatus=exempt），关开关时扫待审队列绿灯免审，黄灯仍进队列。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-p0v9-20261225-0644.tar.gz（UTC 时间命名）；沙箱回归绕过路径全拒、正路径免审发布回填通，不伪造不假发，测试数据只在沙箱。

## 打回入口直观化（2026-12-25）
- 根源：打回原只在人工审核卡吸底细描边按钮，且服务端要求稿子已进 human_review 才能打回；停在选稿/写稿/复查待回填的稿子（如 Gemini 学生优惠）根本无打回入口。
- 改：审核卡顶部+吸底双「✕ 打回这篇」实心大按钮，点开就地展开原因标签面板，点标签一键打回；写作页每张未过审文章卡底部同样放醒目打回按钮+标签面板。
- 服务端 reviewArticle：打回取消阶段门槛（未过审任意阶段可打回，已过审/已发布仍拒），返工目标阶段只退不进（不越步），同标签重复打回幂等；一键过门槛不变。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-reject-btn-20261225-071259.tar.gz。

## 打回无理由选项（2026-12-25）
- 用户要求：理由可以留，但要一个没有理由的选项。打回面板顶部整行「✕ 无理由」一键打回，六个原因标签原样保留在下方（文章卡与审核卡共用同一面板）。
- 服务端 reviewArticle reasonTag 新增「无理由」且为不带标签时的默认（不再默认安「换角度」）；无理由打回停在当前阶段、不定向返工，rejectReason 记「无理由」，事件与卡片照常显示；同标签重复打回幂等不变。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-reject-noreason-20261225-073326.tar.gz。

## Gemini P0 审核优化（2026-12-25，用户确认「可以」）
- 一屏一卡：审核队列只显示当前一张（第 x/共 y 篇，上一篇/下一篇跳过不决定，未保存内联改动时禁用切卡）；通过/打回/详情底部固定栏，卡滚出视口自动隐藏不遮文章列表，打回面板从底部升起。
- 8 标签定向返工+无理由：新增「开头弱」（回③只重写开头钩子）、「结构乱」（回③重排小标题结构），连原 6 标签共 8 个，无理由整行保留；服务端 enum 与返工目标同步。
- 首屏快读：封面左 30%+标题/摘要内联、内页缩略一行、质检一行（红项优先）、骨架快读（小标题+每节首句，没小标题取各段首句）；Gemini/质检全文/发布/AI披露收进「展开全部信息」，展开后不截断，被拦原因常显。
- 5 秒撤销：通过/打回（审核卡与文章卡共用）后底部撤销条 5 秒倒计时；服务端迁移 0008 加 review_undo 快照列（审核前 stage/状态/打回原因/头条槽位），undoReview 只认快照、15 秒服务端窗口含延迟、已真发布回填拒绝撤销。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-gemini-p0-20261225-080938.tar.gz；不伪造 Gemini、不假发，测试数据只在沙箱。

## P1+P2 全做（2026-12-25，用户「全做了，不用我来问」）
- P1 卡片降噪：写作/发布卡封面左 30%、标题 2 行（详情/发布标题完整）、摘要 2 行、元信息一行（灯点/状态/时间/阶段/配图）、进度条变细、删重复发布状态行；深蓝黑三阶（底 #060c16/卡 #0d1728/内嵌 #14233c/主槽位 #1a2e4e，边框降噪 border-soft）。
- P1 发布：头条首发主槽位展开（高一阶底色+复制打勾清单在槽位内），其他平台默认折叠一行摘要点开展开；复制清单 6 项点一项复制一项自动打勾、进度条、localStorage 按文章+平台持久、重置、全勾提示回填。
- P1 Diff：Gemini 改后差异渲染红删绿增（认 -旧/+新、原→新、改前/改后），审核卡展开区与详情复查区共用 DiffView，认不出原样灰字不丢字；回填输入提示写法。
- P2 手势：审核卡左右滑切篇（不决定）、文章卡左滑打开打回/右滑展开详情（滑后抑制误触点击）、页签滑动保留。
- P2 快捷键：1-5 切页签、a 一键过、x 打回面板、j/k 切待审、? 帮助面板、Esc 关闭；输入框内与修饰键不触发。
- P2 绿灯快审：待审队列绿灯排最前、绿灯无拦截卡面快审横幅、多篇绿灯「全过」批量（逐篇走服务端守卫、报过/拦数、5 秒撤销保留最后一篇）。
- P2 选题压缩：卡内边距收紧、标题 2 行、热/时/源一行数字无条、热度理由 2 行、间距收紧。
- P2 防连点：复制清单 busy 锁、批量快审锁、审核/打回/发布回填/选题操作/开关/删除等 mutation 进行中禁用。
- P2 空状态：写作/发布/选题（三筛选各文案）/任务空状态带直达按钮；无待审无待回填显示绿色干净提示。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-p1p2-20261225-085412.tar.gz；不伪造 Gemini、不假发，测试数据只在沙箱。

## 手机字号与登录四态（2026-12-25，用户「字体太大一坨审稿不好审」+「头条已登录」）
- Gemini 字号表落地：审稿标题 17px（审核卡标题/详情标题/各页标题）、列表 15px（文章/发布/选题标题、页签、平台名）、正文 15px（正文/摘要/骨架快读，body 基准 15）、标签 11px（字段标签/徽章/角标）、提示 12px 单行（质检一行/登录横幅/手势提示 truncate+title 全文）；全站最大字号 17，无 18+。
- 封面锁 84px：写作列表/发布卡/审稿卡/详情配图区封面一律 w-[84px]，审稿取消全宽大图（原左 30% 与详情全宽封面均收掉）；内页图详情网格保留供查图。
- 登录四态 loginDisplay 共用口径：已登录绿（open+confirmed）、登录待确认黄（open+unknown）、待开通灰（status≠open）、登录失效红（open+expired）；只有真失效标红、计入首屏「登录失效」与红横幅，待确认黄横幅、待开通平台页灰字一行，均不标红。发布行拦截文案同四态配色；真发布门禁不变（待确认回填前须确认，失效停发）。
- 头条已登录落库：迁移 0009 把 platform_accounts 头条置 status=open、login_state=confirmed（无行则插入），依据用户 2026-12-25 明说「头条已登录」；之后失效由用户在平台页改，迁移不重复跑。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-font-login-20261225-092051.tar.gz。

## 待处理处理渠道（2026-12-25，用户「一直显示待处理，你叫我怎么处理啊？你有给我处理的渠道吗」）
- 根源：待处理条目点击只展开详情（已展开时点了没反应），Gemini 回填区埋在详情最底部，且无把任务交给 Gemini 的渠道。
- 改：待处理条目加「去处理 →」按钮，点击展开并滚动直达详情顶部处理区；有待回填步骤时处理区置顶（黄框），列明还差①选稿理由②成稿正文③复查结论（含成稿后才填的③）。
- 渠道：一键「复制给 Gemini 的任务包」（含标题/摘要/语气/标签/草稿参考与①②③分段回复格式）→ 粘贴发 Gemini → 回复贴回对应回填框逐个回填；也可自己直接填。选题页选稿批次同样加复制选稿任务包。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-handle-channel-20261225-100445.tar.gz；不伪造 Gemini、不假发。

## 全自动交互改造（2026-12-25，用户「不是全自动吗，还让我复制」+「选题全是薅羊毛，不想只做薅羊毛账号」）
- 删复制任务包/回填框交互：选稿→写稿→配图→质检→复查服务端一口气跑完（ctx.inference 写稿+质检复查、generate_media 套图），用户只审通过/打回。入口：任务页立即全自动跑一篇、选题点一条全自动写、勾 3-5 条自动选稿并写完、未跑完/打回稿一键全自动跑完/返工（选题弱自动换题、配图差只换图、其余按标签定向改稿）、旧选稿批次一键全自动处理；全自动排期先清存量未跑完稿再开新稿。backfill* 动作保留仅供助手写入，界面无入口。
- 质检/复查有红项自动改稿再查（最多两轮）；失败停该步记任务，点重试，不甩给用户复制。正文服务端剥外链；优惠类只写合规参与与风险，不教违规薅羊毛。
- 选题分类（迁移 0010 topics.category）：实操教程/工具玩法/热点解读/生活消费/科技数码/羊毛优惠/其他。巡查按六分类轮询取材、羊毛全批最多 1 条且纯薅羊毛压分；自动选稿/跑一篇均衡选优先非羊毛（手动点羊毛仍可写）；选题页分类筛选+计数+卡面分类标；存量选题按标题/理由自动分类（免费/额度/试用/折扣/学生/绑卡等判羊毛）。
- 沙箱实测：存量卡选稿的《上海7米C罗雕像》autoRunArticle 一口气跑完进 human_review；patrolTopics 新增 6 条。测试只在沙箱，生产存量稿由用户点全自动跑完或排期自动清。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-fullauto-*.tar.gz。

## 审核通过自动发布（2026-12-25，用户「发布都要我手动发布？改成审核通过自动发布，不用手动」）
- 根源：人工审核通过/绿灯免审只停 pending_publish，发布页靠复制清单+手动回填，流水线发布步处理方写「你/全自动」。
- 改：reviewArticle 通过、advancePipeline 绿灯免审、runAutoIfEnabled 排期、存量补派发（dispatchPendingAutoPublish，post_submit 一次）都走 dispatchAutoPublish：门禁（过审/配图齐/非红灯/头条已开通且登录已确认；绿灯免审另受每日上限，人工过审不受）过了就 ctx.agent.spawnTask 派发后台任务去 mp.toutiao.com 真发（查重、封面+内页图上传、勾头条首发、不标 AI 辅助、强制声明才勾图片 AI 生成），槽位标 syncing=自动发布中；reportAutoPublish 回调带真实链接才标已发布进复盘，平台审核中标 reviewing，失败/登录失效回待自动发布并写明原因（登录失效同步更新登录态），绝不假发。
- 界面：发布步处理方「全自动」，头条槽位显示待自动发布/自动发布中/审核中/已发布，复制包与手动回填降为备用折叠；被拦/失败时发布页「立即自动发布」一键重试（仍系统自动发）；5 秒撤销连槽位还原并取消任务，任务发布前核对审核状态防误发；过审后改内容/换图作废过审并取消自动发布。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-autopublish-20261225-1848.tar.gz；沙箱只测被拦与回调路径，不在沙箱真派发以免误发测试稿。

## 全自动默认开、取消人工审核（2026-12-25，用户「说毛线人工审核…一切都全自动，不要给我审核了」）
- 根源：settings 已 autoEnabled=true/reviewEnabled=false，但绿灯免审要求全绿，复查 pending 的黄灯稿仍停 human_review，publishBlockers 仍报「未过人工审核」黄框拦截。
- 改：默认全自动开、人工审核关（schema 默认 review_enabled=0，迁移 0013 把存量设置拨 auto=1/review=0 并改 rules 文案）；审核关时流水线永不进 human_review——缺步停缺步由系统自动补（resumeFullAuto：提交后 post_submit/排期/关审核时补完选稿→写稿→配图→质检→复查，红项自动改稿再查），各步齐直接 exempt 全自动直发派发头条；发布门禁删人工审核要求，只卡真实缺步（选稿/正文/配图/质检/复查/红灯）+账号登录，审核只有用户自己打开时才拦且才有待审队列。
- 存量：getState 当场把卡 human_review 的稿移出（齐了直发、缺复查停复查步）；有选稿理由的稿（含 origin 手动的 id5）按流水线稿处理，复查 pending 由系统自动补完，不停等人工；打回无理由不自动重跑。
- 每日上限：全自动直发受上限约束，超上限槽位停待自动发布排队，排期下一轮自动发，发布页明示排队；不假标已发布。界面/规则文案删「你只审通过/打回」「未过人工审核」，首屏改「未跑完」。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-no-review-20261225-155118.tar.gz。

## 主任务上传（2026-12-26，用户「改成主任务上传，以后不再弹」）
- 根源：空间发起的 Browser 文件上传每张图弹「允许一次」审批（body1/body2.jpg 上传 mp.toutiao.com 实测），空间作用域无「始终允许」。
- 改：空间删除全部 spawnTask 上传派发（dispatchAutoPublish→enqueueMainPublish），写完/复查通过/过审/排期只把头条槽位置 pending_publish=待主任务发布，界面文案同步（待主任务发布/主任务发布中/入队按钮），不再写系统自动派发中。
- 主任务动作：listMainPublishQueue（ready/queued_limit/blocked/claimed，全部受每日上限（approved 同样占名额）、claimed 占名额、登录失效 blocked 停发）、claimMainPublish（领取标 syncing 防重复，超 2 小时可重领须查重）、getMainPublishPackage（标题/摘要/正文/标签+封面与内页图 filename/order/insertHint/blobKey/url/contentType/sizeBytes/localPath，dataBase64 有字节时带回、为空按 localPath 从空间目录复制落盘）、reportAutoPublish 回填（published 带真实链接/reviewing/failed 回队列重试/loginExpired 停发）。
- 存量：迁移 0014 把头条 syncing 槽位（id4/id5）回 pending_publish 队列、旧自动发布 running 任务收尾 failed、settings rules 文案改主任务发布；不假标已发布（id4 头条仅草稿箱未提交）。
- 沙盒验证：队列含 id4(approved,ready)+id5(exempt,ready)；发布包取到正文+封面+3 内页及 localPath（与 blobs/objects 实际文件对上）；claim id5 成功、重复 claim 被拒、report failed 回队列、再 claim+report published 槽位正确；dispatchPendingAutoPublish 只入队不派发。测试只在沙盒。
- 备份：改前 ~/workspace/backups/wen-zhang-gong-zuo-shi/pre-main-upload-20261225-160836.tar.gz。主任务侧早晚报定时任务文案由主代理另行同步。
