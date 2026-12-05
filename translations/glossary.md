# Devin Desktop 汉化翻译规范（融合版）

统一两个上游项目（devin-desktop-zh-cn / devin-zh）的术语约定，作为所有翻译批次的强制契约。

## 1. 保持英文不译（品牌/产品/技术名）

| 类别 | 示例 |
|---|---|
| 产品与功能名 | Devin, DeepWiki, Codemap, Lifeguard, Cascade, Windsurf, Devin Local, Devin Review, Outpost/outpost, Autoapprover |
| 模型名 | SWE-2, SWE-1.7, Claude, Claude Sonnet, Claude Fable, GPT, Gemini, Opus, Haiku |
| 平台/服务名 | GitHub, GitLab, Slack, Jira, Linear, Figma, Vercel, AWS, Azure, GCP, Stripe, Datadog, Sentry, PagerDuty, Telegram, Discord, Zoom, Google Chat |
| 协议/技术缩写 | MCP, ACP, API, CLI, IDE, PR, CI, CD, SSH, SSO, SAML, OIDC, OAuth, VPC, TTL, JSON, YAML, HTML, CSS, URL, URI, UUID |
| Agent 体系词 | Agent, Agents, subagent(s), Thinking Effort, Playbook, Wiki |
| 计划/计费档位名 | Pro, Ultra, Lite, Teams, Enterprise, Core, Plus, Max |
| 代码内标识符 | snake_case / camelCase 形式的配置键、命令名、事件名（如 `devin.updatePlanInfo`） |

> 说明：上游 A（devin-desktop-zh-cn）明确要求 `Agent` 保留英文（社区有译作"智能体"的方案，本规范不采用）。

## 2. 统一术语对照表

| English | 中文 | 备注 |
|---|---|---|
| session | 会话 | |
| automation | 自动化 | |
| repository / repo | 仓库 | |
| review (PR 评审) | 评审 | 名词/动词均用"评审" |
| pull request | PR | 统一缩写，不写“拉取请求” |
| reviewer | 评审者 | 自动评审器/评审角色均优先用“评审者” |
| snapshot | 快照 | |
| workspace | 工作区 | |
| organization / org | 组织 | |
| plugin | 插件 | |
| skill | 技能 | |
| hook | 钩子 | 设置/配置语境 |
| rule(s) | 规则 | |
| memory / memories | 记忆 | |
| prompt | 提示词 | |
| context | 上下文 | |
| token | token | 不译 |
| credits / ACU | 额度 | ACU 保留缩写+额度，如 "ACU 额度" |
| quota | 配额 | |
| billing | 计费 | |
| plan (订阅) | 套餐 | |
| usage | 用量 | |
| settings | 设置 | |
| preferences | 偏好设置 | |
| integration(s) | 集成 | |
| webhook | Webhook | 首字母大写不译 |
| pipeline | 流水线 | |
| deployment | 部署 | |
| environment | 环境 | |
| secret(s) | 机密 | 密钥/凭据语境可用"密钥" |
| permission(s) | 权限 | |
| role(s) | 角色 | |
| member(s) | 成员 | |
| invite / invitation | 邀请 | |
| notification(s) | 通知 | |
| digest | 摘要 | PR digest → PR 摘要 |
| inbox | 收件箱 | |
| queue | 队列 | review queue → 评审队列/待评审 |
| stack (PR stack) | 堆叠 | stacked PRs → 堆叠 PR |
| diff | 差异 | diff viewer → 差异查看器 |
| commit | 提交 | |
| branch | 分支 | |
| merge | 合并 | |
| checkout | 检出 | |
| conflict(s) | 冲突 | |
| terminal | 终端 | |
| shell | shell | 不译 |
| editor | Editor | 产品内大写 Editor 保留；普通"编辑器"语境译"编辑器" |
| tab | 标签页 | |
| pane / panel | 面板 | |
| sidebar | 侧栏 | |
| transcript | 对话记录 | |
| step(s) | 步骤 | |
| task | 任务 | |
| run / run(s) | 运行 | automation runs → 运行次数/运行记录 |
| trigger | 触发器 | |
| schedule | 计划/定时 | scheduled automation → 定时自动化；cron 语境用"定时" |
| template | 模板 | |
| blueprint | 蓝图 | |
| insight(s) | 洞察 | |
| analytics | 分析 | |
| dashboard | 仪表板 | |
| overview | 概览 | |
| activity | 活动/动态 | 动态优先于活动（feed 语境） |
| status | 状态 | |
| loading | 加载中 | |
| retry | 重试 | |
| cancel | 取消 | |
| confirm | 确认 | |
| dismiss | 忽略 | 关闭提示语境 |
| save | 保存 | |
| discard | 放弃 | 放弃更改 |
| delete | 删除 | |
| archive | 归档 | |
| restore | 还原/恢复 | |
| refresh | 刷新 | |
| sync | 同步 | |
| connect / disconnect | 连接 / 断开连接 | |
| install / uninstall | 安装 / 卸载 | |
| enable / disable | 启用 / 禁用 | |
| upgrade / downgrade | 升级 / 降级 | |
| sign in / sign out | 登录 / 退出登录 | |
| sign up | 注册 | |
| verify | 验证 | |
| search | 搜索 | |
| filter | 筛选 | |
| sort | 排序 | |
| export / import | 导出 / 导入 | |
| copy | 复制 | |
| paste | 粘贴 | |
| download / upload | 下载 / 上传 | |
| preview | 预览 | |
| details | 详情 | |
| summary | 摘要/总结 | session summary → 会话摘要 |
| edit | 编辑 | |
| create | 创建/新建 | |
| update | 更新 | |
| rename | 重命名 | |
| duplicate | 复制/创建副本 | |
| move | 移动 | |
| close | 关闭 | |
| open | 打开 | |
| back | 返回 | |
| next | 下一步 | |
| previous | 上一步 | |
| continue | 继续 | |
| skip | 跳过 | |
| submit | 提交 | |
| apply | 应用 | |
| approve | 批准 | |
| reject | 拒绝 | |
| request changes | 请求修改 | PR 评审语境 |
| comment | 评论 | |
| conversation | 对话 | |
| message | 消息 | |
| mention | 提及/@ | |
| owner | 所有者 | |
| admin | 管理员 | |
| viewer | 查看者 | |
| guest | 访客 | |
| user | 用户 | |
| account | 账户 | |
| profile | 个人资料 | agent profile → Agent 档案 |
| security profile | 安全配置 | |
| avatar | 头像 | |
| domain | 域名 | |
| host | 主机 | |
| machine | 机器 | |
| local / remote | 本地 / 远程 | |
| cloud | 云端 | cloud session → 云端会话 |
| server | 服务器 | |
| instance | 实例 | |
| version | 版本 | |
| release | 发布 | |
| changelog | 更新日志 | |
| banner | 横幅 | |
| toast |  toast 通知/提示 | 短通知用"提示" |
| modal / dialog | 对话框 | |
| dropdown / menu | 下拉菜单 / 菜单 | |
| tooltip | 工具提示 | |
| badge | 徽章 | |
| icon | 图标 | |
| theme | 主题 | |
| layout | 布局 | |
| width / height | 宽度 / 高度 | |
| default | 默认 | |
| custom | 自定义 | |
| advanced | 高级 | |
| recommended | 推荐 | |
| popular | 热门 | |
| official | 官方 | |
| community | 社区 | |
| marketplace | 市场 | plugin marketplace → 插件市场 |
| catalog | 目录 | MCP catalog → MCP 目录 |
| library | 库 | |
| source | 来源 | |
| target | 目标 | |
| scope | 范围 | |
| limit | 限制/上限 | |
| threshold | 阈值 | |
| interval | 间隔 | |
| timeout | 超时 | |
| error | 错误 | |
| warning | 警告 | |
| success | 成功 | |
| failed / failure | 失败 | |
| pending | 待处理/进行中 | |
| running | 运行中 | |
| queued | 排队中 | |
| completed | 已完成 | |
| cancelled | 已取消 | |
| expired | 已过期 | |
| active | 活跃/启用中 | |
| inactive | 未启用 | |
| archived | 已归档 | |
| draft | 草稿 | |
| published | 已发布 | |
| public / private | 公开 / 私有 | |
| shared | 已共享/共享 | |
| hidden | 隐藏 | |
| visible | 可见 | |
| required / optional | 必填 / 可选 | |
| enabled / disabled | 已启用 / 已禁用 | |
| unavailable | 不可用 | |
| unknown | 未知 | |
| none | 无 | |
| all | 全部 | |
| any | 任意 | |
| other(s) | 其他 | |
| more | 更多 | |
| less | 更少 | |
| show / hide | 显示 / 隐藏 | |
| expand / collapse | 展开 / 折叠 | |
| select / deselect | 选择 / 取消选择 | |
| selected | 已选/已选择 | |
| add / remove | 添加 / 移除 | |
| new | 新建/新 | |
| edit / view | 编辑 / 查看 | |
| learn more | 了解更多 | |
| get started | 开始使用 | |
| sign in with X | 使用 X 登录 | |
| coming soon | 即将推出 | |
| loading… | 加载中… | 用中文省略号 … |
| ago | 前 | "3 days ago" → "3 天前" |
| today / yesterday | 今天 / 昨天 | |
| now | 现在 | |
| never | 从未 | |
| always | 总是 | |
| daily / weekly / monthly | 每日 / 每周 / 每月 | |
| per day / per week | 每天 / 每周 | |
| unlimited | 无限/不限 | |
| free | 免费 | |
| paid | 付费 | |
| trial | 试用 | |
| subscription | 订阅 | |
| invoice | 发票 | |
| payment | 支付/付款 | |
| refund | 退款 | |
| currency | 货币 | |
| price / pricing | 价格 / 定价 | |
| cost | 成本/费用 | |
| budget | 预算 | |
| consumption | 消耗 | |
| balance | 余额 | |
| recharge / top up | 充值 | |
| purchase | 购买 | |
| seat(s) | 席位 | 团队席位 |
| license | 许可证 | |
| compliance | 合规 | |
| security | 安全 | |
| vulnerability | 漏洞 | |
| threat | 威胁 | |
| scan | 扫描 | |
| finding(s) | 发现 | security findings → 安全发现 |
| severity | 严重性 | |
| critical / high / medium / low | 严重 / 高 / 中 / 低 | 严重性等级 |
| policy | 策略 | |
| guardrail(s) | 护栏 | |
| audit | 审计 | |
| log(s) | 日志 | |
| metric(s) | 指标 | |
| chart | 图表 | |
| graph | 图 | |
| table | 表格 | |
| row / column | 行 / 列 | |
| file / folder | 文件 / 文件夹 | |
| path | 路径 | |
| directory | 目录 | |
| link | 链接 | |
| share | 共享/分享 | 共享优先 |
| copy link | 复制链接 | |
| embed | 嵌入 | |
| iframe | iframe | 不译 |
| browser | 浏览器 | |
| window | 窗口 | |
| desktop | 桌面 | Desktop 产品名保留 |
| notification banner | 通知横幅 | |
| keyboard shortcut | 键盘快捷键 | |
| command palette | 命令面板 | |
| quick input | 快速输入 | |
| ask | 提问/询问 | Ask Devin → 询问 Devin |
| fix | 修复 | |
| analyze | 分析 | |
| generate | 生成 | |
| create session | 创建会话 | |
| new session | 新会话 | |
| start | 开始/启动 | |
| stop | 停止 | |
| pause | 暂停 | |
| resume | 恢复/继续 | |
| restart | 重启 | |
| kill / terminate | 终止 | |
| interrupt | 中断 | |
| wait(ing) | 等待中 | |
| thinking | 思考中 | |
| working | 工作中 | |
| sleeping | 休眠中 | |
| blocked | 已阻塞 | |
| handoff | 交接 | |
| takeover | 接管 | |
| follow up | 跟进 | |
| mention(s) | 提及 | |
| reaction(s) | 表情回应 | |
| pin / unpin | 置顶 / 取消置顶 | |
| star / unstar | 收藏 / 取消收藏 | |
| bookmark | 书签 | |
| history | 历史 | |
| recent | 最近 | |
| favorite(s) | 收藏夹/收藏 | |
| tag(s) | 标签 | |
| label(s) | 标签 | label 与 tag 同译"标签" |
| category | 分类 | |
| type | 类型 | |
| format | 格式 | |
| schema | 架构/schema | 技术语境保留 schema |
| field | 字段 | |
| value | 值 | |
| key | 键 | |
| name | 名称 | |
| title | 标题 | |
| description | 描述 | |
| example | 示例 | |
| hint | 提示 | |
| tip | 提示/小技巧 | |
| help | 帮助 | |
| documentation / docs | 文档 | |
| guide | 指南 | |
| tutorial | 教程 | |
| onboarding | 新手引导 | |
| welcome | 欢迎 | |
| congratulations | 恭喜 | |
| thanks | 感谢 | |
| feedback | 反馈 | |
| support | 支持 | |
| contact | 联系 | |
| about | 关于 | |
| legal | 法律 | |
| terms | 条款 | |
| privacy | 隐私 | |
| copyright | 版权 | |
| trademark | 商标 | |
| language | 语言 | |
| locale | 区域设置 | |
| timezone | 时区 | |
| date / time | 日期 / 时间 | |
| duration | 时长 | |
| elapsed | 已用时 | |
| remaining | 剩余 | |
| total | 总计 | |
| average | 平均 | |
| count | 数量/计数 | |
| percentage | 百分比 | |
| rate | 比率/速率 | |

## 3. 占位符与格式规则（i18next）

1. **`{{var}}` 占位符原样保留**，不得翻译变量名、不得增删空格：`{{count}}` → `{{count}}`，正确示例 `共 {{count}} 个文件`。
2. **`$t(key)` 嵌套引用原样保留**。
3. **复数后缀键**：`_zero/_one/_two/_few/_many/_other` 中文一律同文（中文无复数变化），但每个键都必须存在。
4. **`<0>...</0>` `<1/>` 等数字组件占位标签，以及 `<label>...</label>`、`<strong>...</strong>` 等命名组件占位标签原样保留**（Trans 组件插值），标签序号/标签名不得改动；只翻译标签内文本。
5. 数字占位符旁的英文复数 `s` 要按中文习惯消化：`{{count}} files` → `{{count}} 个文件`（不要写成 `个文件(s)`）。
6. 单位与时间格式：数字与中文单位之间不加空格（`5 分钟前`），数字与英文缩写单位间保留空格（`200 MB`）。
7. 中英文之间加空格：`使用 Devin 创建会话`。英文/数字与中文交界处一律一个半角空格。
8. 标点用中文全角：，。；：？！""''（）；路径/代码/URL 内除外。
9. 省略号用 `…`（单个字符），不要用 `...`。
10. 专有名词大小写不动：`GitHub` 不写成 `Github`。

## 4. 语气风格

- 简洁、专业、直译优先于意译，不添加原文没有的语气词。
- 按钮/菜单用动词原形（"保存"、"重试"），不用"请"。
- 错误/提示消息保留原文信息结构，不删减细节。
- 第二人称用"你"，不用"您"。
