# 数据模型（草案）

存储建议：SQLite（`better-sqlite3`），单文件数据库，整场活动结束后文件可直接归档。

## session（活动场次）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| name | TEXT | 活动名称，如"2026年会" |
| status | TEXT | draft / live / ended |
| allow_join | INTEGER(bool) | 是否允许新观众注册加入 |
| current_stage_id | TEXT | 当前展示的 stage（内容页或题目） |
| created_at | TEXT | 创建时间 |

## participant（观众）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| nickname | TEXT | 昵称 |
| avatar | TEXT | 预设头像编号 |
| token | TEXT | 身份令牌，存于观众端 localStorage |
| total_score | INTEGER | 累计积分 |
| joined_at | TEXT | 加入时间 |
| last_seen_at | TEXT | 最近一次心跳/活跃时间（用于判断在线状态） |

## stage（节目/题目阶段）

统一表示"内容展示"和"答题"两种阶段，用 `type` 区分。

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| order_index | INTEGER | 播放顺序 |
| type | TEXT | content（展示内容）/ question（答题） |
| title | TEXT | 显示名称（主持人端列表用） |
| content_url | TEXT | type=content 时：图片/页面地址 |
| question_type | TEXT | type=question 时：choice（选择题）/ fill_in_blank（填空题） |
| question_text | TEXT | 题干 |
| options_json | TEXT(JSON) | 选择题选项数组，如 `["A. ...","B. ..."]` |
| correct_answer | TEXT | 正确答案（选择题为选项 key，填空题为标准答案，支持多个等价答案用 JSON 数组） |
| points | INTEGER | 本题分值 |
| time_limit_sec | INTEGER | 作答时限（秒），用于大屏倒计时 |
| status | TEXT | idle / ready / open / closed / settled（见架构文档状态机） |
| opened_at | TEXT | 本次"开始作答"的时间戳（用于计算答题用时） |

## answer（作答记录）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| stage_id | TEXT | 外键 → stage |
| participant_id | TEXT | 外键 → participant |
| answer_value | TEXT | 提交内容（选项 key 或填空文本） |
| is_correct | INTEGER(bool) | 结算后回填 |
| score_awarded | INTEGER | 结算后回填的本题得分（可按手速加成，见下） |
| answered_at | TEXT | 提交时间 |
| latency_ms | INTEGER | 相对 stage.opened_at 的答题耗时（可选用于"手速奖励"排序） |

> 唯一约束：`(stage_id, participant_id)` 唯一，防止重复提交（后端以"最后一次有效提交覆盖"或"直接拒绝二次提交"二选一，建议后者更简单清晰）。

## 实时广播事件（Socket.IO，草案命名）

| 事件 | 方向 | 载荷概要 |
|---|---|---|
| `participant:join` | 观众→服务端 | nickname, avatar |
| `participant:joined` | 服务端→全体 | 更新后的参与人数/头像墙数据 |
| `stage:change` | 服务端→全体 | 新的当前 stage 完整数据（screen/audience 据此切换界面） |
| `question:open` | 服务端→全体 | stage_id, time_limit_sec, opened_at |
| `question:answer` | 观众→服务端 | stage_id, answer_value |
| `question:progress` | 服务端→screen/admin | 已作答人数、已作答观众 id 列表（增量） |
| `question:close` | 服务端→全体 | stage_id |
| `question:settled` | 服务端→全体 | correct_answer, per-participant score, leaderboard |
