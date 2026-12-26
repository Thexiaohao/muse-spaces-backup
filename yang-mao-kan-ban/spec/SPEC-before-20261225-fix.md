# 羊毛看板（yang-mao-kan-ban）规格

薅羊毛情报台账看板。深色底。

## 页面结构

- 顶部：盾牌图标 +「羊毛看板」大标题；副行「共N条·今日+N·N条可领·核查 MM/DD HH:MM」；右上展开/清理两个圆形图标按钮（清理短按清一次、长按开关自动清理）。
- 搜索框「搜标题、门槛、来源…」。
- 状态/分类两个下拉按钮，展开为整行列表带计数与选中勾：
  - 状态：全部/今日新增/即将过期/可领/待核实/已领取/已过期
  - 分类（十类，各带彩色圆点）：全部分类/GPT/Gemini/Claude/学生福利/开发工具/国内羊毛/住宅IP与VPS/外卡/其他特别福利/科技动态。GPT 与 Gemini 禁合并。
- 「显示N条·已展开N」+ 全部展开/全部收起；清理过期按钮与提示行。
- 卡片：左列上下徽章（等级 A级橙/B级蓝/C级灰 + 状态胶囊 可领绿/待核实黄/已放弃灰 + 研究状态胶囊 未研究/已完成/已中断）；中间标题完整展示不截断；标题下信息行：蓝色价值 · 截止 · 核实状态（待核黄/已核实绿/传闻黄）· 分类，来源（L站/X/官网等）靠右；右上带时钟图标倒计时胶囊（剩6天/无截止/截止未明/剩22时）+ 展开箭头；展开后可标记状态/定级/研究状态/编辑/删除。
- 详情页：返回看板按钮 + 标题；状态/价值/截止/核实/研究结论行；来源与官方链接按钮；讨论区四问题胶囊（我能领吗/值不值得领/下一步怎么做/有什么坑）；底部输入框「问这条羊毛…」，提问结合条目与研究结论回答并留存记录。

## 核心规则

- 纯时间倒序，最新在上；等级只是徽章/筛选，不参与排序。
- 状态五档：待核实/可领/已领取/已放弃/已过期。状态映射：已核实→可领、待核→待核实。
- 未核实不许标 S 级（服务端拒绝）。
- 手动标记带锁，巡查写入不覆盖手动已领取/已放弃。
- 标题一条一事，禁打包汇总。
- 排版铁律：同一元素每张卡固定槽位不漂移（预留空格钉死）、标题完整不截断、文字不溢出、密度适中、流畅优先砍重动画；次要信息收进折叠区，展开/收起单图标切换。

## 数据字段（deals）

title / category / grade / status / verification / summary / usefulness / thresholds / price / deadline / published_at / checked_at / source_label / source_url / official_url / fingerprint；研究字段：side_chat_id / side_chat_status / research_status / research_generation / research_conclusion。另有 deal_messages（讨论记录）、settings 表。

## 动作接口

- `upsert_items`：巡查批量写入/更新（尊重手动锁，返回 skipped_manual_lock）
- `expire_overdue`：过期条目自动清理
- `list_pending_side_chat_requests` / `register_side_chat`：旁聊讨论桥接
- `save_research_result`：回填研究结论（generation 原样带回、conclusion 三选一、points 3–5、sources 真实链接）

## 配套

- 每小时八站只读巡查写入本看板；旁聊桥接 hook 轮询队列文件唤醒主聊天建旁聊。
- 不预置任何个人信息与示例条目，台账从空开始。
