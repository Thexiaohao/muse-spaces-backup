# 任务清单备份（2026-12-25 核查，Asia/Shanghai）

## 定时任务（16 个，全部启用）

| 任务 | id | 频率 |
|---|---|---|
| X 与 L站科技薅羊毛巡查 | eight-site-patrol-hourly | 每1小时 |
| 早报文章自动发布 | toutiao-auto-morning | 每日 08:01:40 |
| 晚报文章自动发布 | toutiao-auto-evening | 每日 19:30:18 |
| 每日选题收集 | article-topic-collect-daily | 每日 08:30 |
| 平台审核蹲守 | platform-review-watch-hourly | 每1小时 |
| 小程序备案巡查 | miniprogram-beian-watch-hourly | 每1小时 |
| 额度重置帖蹲守 | reset-post-watch-10m | 每10分钟（至 2026-12-26 14:27 止） |
| 重置卡到期提醒 | reset-card-expiry-reminder | 一次性 2026-12-26 12:00 |
| 域名绑卡验证检查 | domain-card-verify-check | 一次性 2026-12-26 20:56 |
| WorkBuddy每日签到 | workbuddy-daily-checkin | 每日 08:30 |
| GitHub学生包权益提醒 | github-student-pack-reminder | 一次性 2026-12-27 09:16 |
| 羊毛看板双轨复盘提醒 | deals-board-review-reminder | 一次性 2026-12-28 20:27 |
| 自考准考证打印提醒 | exam-ticket-print-reminder | 一次性 2026-12-30 10:33 |
| 自考考前检查提醒 | exam-eve-check-reminder | 一次性 2027-01-08 20:56 |
| 域名免费续费核查提醒 | domain-renewal-check-reminder | 一次性 2027-11-24 09:16 |
| 即梦积分每日提醒 | jimeng-points-daily-reminder | 每日 20:56（只提醒不自动领） |

另有桥接 hook `yangmao-sidechat-bridge`：10 秒轮询看板旁聊队列文件，唤醒主聊天建旁聊。

任务正文要点：巡查只读不互动、权重 X 最重、常规结果动态简报+同步看板、紧急才主聊天、核实发布时间与门槛、旧福利标旧、先到先得超2小时不标紧急、拼运气定向优惠跳过、机房 IP 不报、选题记入文章工作室；早晚报先复盘、Gemini 选稿写稿、Muse 质检、配图经 browser files 授予、头条首发、活动页检查、晚报另稿同步、不标AI辅助、仅平台强制弹声明且图片确为AI生成时勾图片AI生成；全自动不用审核直接发但发布前确认登录态、真发布才标记已发、每日两篇不写死；审核/备案蹲守无变化静默、登录失效只提醒一次；WorkBuddy 签到成功静默。

## 追踪目标（11 个，全部 active）

1. 2027年1月广东自考
2. X 与 L站科技薅羊毛巡查
3. GitHub 学生包申请
4. 够吗之家小程序备案上线
5. Codex重置卡到期提醒
6. 即梦每日积分签到
7. WorkBuddy每日签到积分
8. <domain> 绑卡验证与邮箱开通
9. <domain> 免费续费核查
10. Claude SMB Workshop 报名审核
11. 自媒体平台账号开通收尾

2026-12-25 修复：巡查正文补 Claude 降权/不标封号风险/旧消息不标紧急/链接一致/看板蓝字短语与灰简介格式；早晚报正文补登录态前置、真发布不假标记、AI声明例外、每日不写死。改前正文备份在 `tasks-before-20261225-fix/`。
