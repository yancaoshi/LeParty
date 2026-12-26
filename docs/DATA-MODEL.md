# 数据模型

> 以 `server/src/schema.sql` 和 `server/src/db.js`（增量迁移）为准。

存储建议：SQLite（`better-sqlite3`，WAL 模式），单文件数据库，整场活动结束后文件可直接归档。

## registrant（注册资料，长期身份，可跨多届活动复用）

来自「注册端」，与某一场具体活动（session）解耦。账号体系细节见 `REGISTRATION-AUTH.md`。

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| external_reg_id | TEXT | 注册端自身的记录 id（导入去重/追溯），本地现场直接注册时可为空 |
| username | TEXT | 登录用户名，唯一 |
| password_hash | TEXT | 密码哈希（bcrypt） |
| security_question | TEXT | 找回密码用的安全问题 |
| security_answer_hash | TEXT | 安全问题答案的哈希 |
| phone | TEXT | 联系方式，仅存档，不用于验证身份 |
| name | TEXT | 姓名/昵称（用户自填，提示需填真实姓名） |
| admin_approval_status | TEXT | pending / approved / rejected，管理端人工审核真实姓名后设置 |
| rejection_reason | TEXT | 审核拒绝原因（可选，给组织者自己看） |
| photo_old_path | TEXT | "当年"照片的本地文件路径（导入时下载到本地，确保离线可用） |
| photo_now_path | TEXT | "现在"照片的本地文件路径 |
| source | TEXT | online_pre_reg（提前公网注册导入）/ onsite（现场本地注册） |
| created_at | TEXT | 创建时间 |

## registration_import（导入日志）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| imported_at | TEXT | 导入时间 |
| total_count | INTEGER | 本次导入记录总数 |
| success_count | INTEGER | 成功条数 |
| failed_count | INTEGER | 失败条数 |
| error_detail | TEXT(JSON) | 失败明细，便于排查 |

## session（活动场次）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| name | TEXT | 活动名称 |
| status | TEXT | draft / live / ended |
| allow_join | INTEGER(bool) | 是否允许新观众加入 |
| allow_guest_join | INTEGER(bool) | 是否允许免注册昵称加入 |
| require_registration_approval | INTEGER(bool) | 是否要求报名审核通过 |
| current_lottery_round_id | TEXT | 当前抽奖轮次 |
| screen_view_override | TEXT | 主持人强制大屏视图（待机/扫码/榜单等） |
| danmaku_min_concurrency / danmaku_max_concurrency / danmaku_cooldown_sec | INTEGER | 弹幕密度与节流 |
| spotlight_reward_points | INTEGER | 随机点名奖励分 |
| event_logo_json | TEXT(JSON) | 活动标志各尺寸地址 |
| ambient_json | TEXT(JSON) | 待机氛围画面的模式、年份和文案 |
| current_stage_id | TEXT | 当前展示的 stage |
| leaderboard_mode | TEXT | individual（纯个人）/ grouped（分组对抗），主持人现场可切换 |
| danmaku_display_mode | TEXT | half_screen（半屏）/ full_screen（全屏），主持人现场可切换 |
| created_at | TEXT | 创建时间 |

## party_group（分组，用于分组对抗榜）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| name | TEXT | 组名 |
| aggregate_method | TEXT | sum（总分）/ average（平均分）/ max（组内最高分） |

## participant（某场活动内的参与记录）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| registrant_id | TEXT | 外键 → registrant（可为空：允许无预注册的纯现场临时加入） |
| group_id | TEXT | 外键 → group，可为空 |
| nickname | TEXT | 展示昵称（默认取自 registrant.name） |
| seq_no / employee_no | INTEGER / TEXT | 场内序号、工号（用于快速定位和区分重名） |
| status | TEXT | active / inactive / banned；非 active 不能参与 |
| photo_old_path / photo_now_path | TEXT | 照片路径 |
| is_virtual | INTEGER(bool) | 是否测试数据 |
| avatar | TEXT | 预设头像编号（无 registrant 照片时占位展示） |
| token | TEXT | 身份令牌，存于观众端 localStorage |
| total_score | INTEGER | 累计积分 |
| spotlight_pick_count | INTEGER | 被"随机点名"抽中的次数（用于第 9 节公平轮转） |
| joined_at | TEXT | 加入时间 |
| last_seen_at | TEXT | 最近一次心跳/活跃时间 |

## stage（节目/题目/游戏/抽奖阶段，统一状态机）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| order_index | INTEGER | 播放顺序 |
| type | TEXT | content / question / game / lottery |
| title | TEXT | 显示名称（主持人端列表用） |
| status | TEXT | idle / ready / open / closed / settled（settled 非终锁，见架构文档 8.3） |
| finalized | INTEGER(bool) | 是否已"最终锁定"，锁定后拒绝任何补传/改分 |
| opened_at | TEXT | 本次"开始"的时间戳（计时基准） |
| settled_at | TEXT | 最近一次"结算"广播的时间戳（可被多次更新，直到 finalized） |

### type=content 专有字段

| 字段 | 说明 |
|---|---|
| content_mode | photo_carousel（照片轮播，素材取自 registrant 新旧照片）/ html5_game（iframe 嵌入页面） |
| content_url | html5_game 时的页面地址 |

### type=question 专有字段

| 字段 | 说明 |
|---|---|
| question_type | choice / fill_in_blank / subjective / majority_choice（多数派）/ mutual_pick（心有灵犀） |
| question_text | 题干 |
| photo_url | 可选：题目配图，比如"看照片猜人"场景里某位同学的老照片 |
| options_json | 选择题选项数组（choice 时使用；"看照片猜人"也可以用这个字段放候选名字） |
| correct_answer | 正确答案（choice/fill_in_blank 时使用，填空题支持多个等价答案的 JSON 数组） |
| time_limit_sec | 作答时限（秒，choice/fill_in_blank 时使用） |
| points | 本题分值（choice/fill_in_blank 时使用，结算后自动判分加分） |

#### question_type=subjective 专有字段（快问快答/节目/才艺，见 `ARCHITECTURE.md` 第 6 节）

| 字段 | 说明 |
|---|---|
| scoring_mode | host_award（主持人现场手动加分）/ audience_vote（观众投票打分） |
| target_participant_ids_json | audience_vote 时：被打分的目标参与者 id 列表（群体节目可多人） |
| target_display_name | audience_vote 时：展示用的表演者/节目名称（目标不在系统里时只展示名字） |
| vote_min | audience_vote 时：打分范围下限 |
| vote_max | audience_vote 时：打分范围上限（如 1～5 或 1～10） |
| aggregate_method | audience_vote 时：average（直接平均）/ trimmed_mean（掐头去尾再平均） |
| score_multiplier | audience_vote 时：平均分 → 实际加分的换算倍数，默认 1 |

### type=game 专有字段

| 字段 | 说明 |
|---|---|
| game_subtype | match_classic（限时配对）/ match_photo_duel（照片抢答） |
| group_count | match_classic：配对数量，归到预设 12 / 18 / 24 / 32 |
| time_limit_sec | match_classic：游戏时长 |
| points | match_classic：每对分值，默认 2 |
| score_cap | match_classic：单局得分上限，默认 100（迁移新增字段） |
| ranking_rule | 历史字段；配对得分只看自己，抢答按认领数量排序 |
| rank_rewards_json | **名次→分数表**，仅 match_photo_duel 使用；表外名次得 0 分 |
| pairing_mode | match_photo_duel：same_person（老/今照片同人配对）/ custom（自定义配对表） |
| pairing_config_json | match_photo_duel：自定义配对时的配对表（`[[registrantIdA, registrantIdB], ...]`） |

> 抢答失败（match_photo_duel）**不扣分**，纯粹没有奖励，因此不需要惩罚相关字段。

### type=lottery 专有字段

| 字段 | 说明 |
|---|---|
| lottery_round_id | 外键 → lottery_round |

### 关卡通用控制字段

| 字段 | 说明 |
|---|---|
| hide_options_until_open | 开始前不显示选项 |
| repeatable / round_no | 是否可"再来一局"、当前局次（限时配对结束后点开始总是开新局） |
| closed_at / score_applied_json | 结束时间、本局已入账分数（重复结算时只补差额） |

## game_result（限时配对：每人一局的最终结果，幂等落库）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| stage_id | TEXT | 外键 → stage |
| participant_id | TEXT | 外键 → participant |
| submission_id | TEXT (uuid) | 客户端生成，用于幂等识别同一次提交的重试 |
| elapsed_ms | INTEGER | 完成用时 |
| correct_count | INTEGER | 正确组数 |
| rank | INTEGER | 结算时的展示顺序（不影响得分） |
| score_awarded | INTEGER | `min(score_cap, correct_count × points)`（结算后回填） |
| is_conflict | INTEGER(bool) | 手动同步时与已存记录不一致，需人工复核 |
| conflicting_payload_json | TEXT(JSON) | 冲突时保留的"另一份"数据，供复核 |
| synced_via | TEXT | auto（自动同步成功）/ manual（手动点击补传） |
| client_submitted_at | TEXT | 客户端记录的完成时间 |
| server_received_at | TEXT | 服务端实际收到并落库的时间 |

> 唯一约束：`(stage_id, participant_id)` 唯一。写入采用"存在则不覆盖，只比对标记冲突"的原子事务。
> **只有服务端为该 stage 维护的排行榜 Top 10 会推送到主持人手机端**；大屏不受此限制。

## game_claim（照片抢答：每一对配对的认领记录）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| stage_id | TEXT | 外键 → stage |
| pair_id | TEXT | 本局内配对编号（由配对规则生成） |
| participant_id | TEXT | 认领成功的参与者 |
| claimed_at | TEXT | 认领时间（服务端落库时间为准，用于判定先后） |

> 唯一约束：`(stage_id, pair_id)` 只允许一条"认领成功"的记录。失败的抢答尝试可选记录到轻量日志表
> `game_claim_attempt`（stage_id, pair_id, participant_id, attempted_at），用于赛后回看，非必须。
> 结算时按参与者维度统计 `game_claim` 条数得到 `correct_count`，用于 `ranking_rule=correct_count_desc` 排名。

## answer（答题作答记录，仅用于 type=question）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| stage_id | TEXT | 外键 → stage |
| participant_id | TEXT | 外键 → participant |
| answer_value | TEXT | 提交内容（选项 key 或填空文本） |
| is_correct | INTEGER(bool) | 结算后回填 |
| score_awarded | INTEGER | 结算后回填的本题得分 |
| answered_at | TEXT | 提交时间 |
| latency_ms | INTEGER | 相对 stage.opened_at 的答题耗时 |

> 唯一约束：`(stage_id, participant_id)` 唯一，与 `game_result` 同样的"一人每轮一次"原则。

## subjective_vote（主观评分题·观众投票：每人对一场表演/节目的打分）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| stage_id | TEXT | 外键 → stage（type=question, question_type=subjective, scoring_mode=audience_vote） |
| participant_id | TEXT | 打分的观众 |
| score | INTEGER | 打分值（须落在该 stage 的 `vote_min`～`vote_max` 范围内） |
| voted_at | TEXT | 打分时间 |

> 唯一约束：`(stage_id, participant_id)` 唯一，一人对同一场表演只能打一次分，复用与 `answer`/`game_result`
> 相同的幂等/手动同步机制（见 `ARCHITECTURE.md` 第 8 节）。结算时按 `aggregate_method` 算出平均分，
> 乘以 `score_multiplier` 后加到 `target_participant_ids_json` 里每一位目标参与者的 `total_score`。

## host_award_log（主观评分题·主持人手动加分：每次加分动作的记录）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| stage_id | TEXT | 外键 → stage（type=question, question_type=subjective, scoring_mode=host_award） |
| participant_id | TEXT | 被加分的参与者 |
| points | INTEGER | 本次加分数值（主持人现场输入/点选） |
| awarded_at | TEXT | 加分时间 |

> 不加唯一约束：同一个 stage 内主持人可以对同一个人多次加分（比如一轮快问快答里连续答对好几题），
> 每次都是独立一条记录，直接累加到对应参与者的 `total_score`。

## prize（奖品，管理端活动前预制）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| name | TEXT | 奖品名称 |
| type | TEXT | physical（实物）/ points（积分奖励） |
| points_value | INTEGER | type=points 时的奖励分值 |
| quantity | INTEGER | 数量/中奖名额数 |
| image_url | TEXT | 展示图（可选） |
| created_at | TEXT | 创建时间 |

## lottery_round（抽奖轮次）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| title | TEXT | 轮次名称，如"幸运大奖" |
| prize_ids_json | TEXT(JSON) | 本轮绑定的奖品 id 列表 |
| spin_target | TEXT | people（抽"人"）/ prizes（抽"奖品"） |
| spin_style | TEXT | wheel（转盘）/ ball_machine（摇奖机），见 `LOTTERY.md` 第 4 节 |
| quota_per_draw | INTEGER | 每次"抽取动作"产生的中奖名额数：spin_style=wheel 时固定为 1（靠连续抽取凑够名额）；其它形式可配置 >1（见 `LOTTERY.md` 第 5 节） |
| target_winner_count | INTEGER | 本轮总共需要抽出的名额数（通常等于绑定奖品的数量总和） |
| stake_unit_points | INTEGER | 多少分换 1 票；0 为免费抽奖 |
| max_tickets_per_person | INTEGER | 每人票数上限，0 为不限 |
| min_stake_points | INTEGER | 本轮押分的最小单位，管理端预设（见 `LOTTERY.md` 第 3 节） |
| status | TEXT | idle / open（接受押分）/ drawing（抽取中，可能横跨多次抽取动作）/ settled（名额抽满） |

> **同一轮不能连中**：结算候选池时要排除本轮 `lottery_draw` 里已经中过奖的 `participant_id`。
> 每一次具体的"抽取动作"（可能点了好几次"继续抽奖"）记录为一条独立的 `lottery_draw`，见下表。

## lottery_draw（一次具体的"抽取动作"，一轮可以有多次）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| lottery_round_id | TEXT | 外键 → lottery_round |
| draw_index | INTEGER | 本轮内第几次抽取（从 1 开始） |
| winner_participant_ids_json | TEXT(JSON) | 本次抽取产生的中奖者（长度 ≤ `quota_per_draw`，候选池不足时可能更少） |
| random_seed | TEXT | 本次抽取用的随机数种子，存档可复核 |
| triggered_by | TEXT | host（主持人手机触发）/ screen（大屏直接点击触发） |
| drawn_at | TEXT | 抽取时间 |
| random_seed / commit_hash | TEXT | 本次种子与其指纹（可验算） |
| pool_json | TEXT(JSON) | 开抽时的票号名单 |
| revealed | INTEGER | 是否已向全场公布 |

## lottery_entry（每人每轮的押分记录）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| lottery_round_id | TEXT | 外键 → lottery_round |
| participant_id | TEXT | 外键 → participant |
| staked_points | INTEGER | 本轮押出的分数（1 ≤ staked_points ≤ 当时 `total_score`，不能押 0） |
| tickets | INTEGER | 据 `stake_unit_points` 换算出的票数（结算前计算好） |
| created_at | TEXT | 提交时间 |

> 唯一约束：`(lottery_round_id, participant_id)`，一人一条（一个参与名额）。
> **写入即扣分**：插入这条记录与"从 `participant.total_score` 扣除 `staked_points`"必须在同一个数据库事务内原子完成
> （先校验余额充足，再扣分+插入），不管这一轮是否中奖，这笔分数都不退回。只有 `total_score > 0` 的人才允许发起本操作。

## screen_theme（大屏视觉主题与待机页配置）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| preset_key | TEXT | 预设主题的标识（如 `gold_festive`/`neon_party`），自定义时可为空 |
| primary_color | TEXT | 主题主色（十六进制色值） |
| accent_color | TEXT | 主题辅助色 |
| background_mode | TEXT | preset（用预设背景素材）/ custom（管理端自己上传） |
| background_asset_url | TEXT | 背景图/素材地址（preset 时指向内置素材，custom 时指向上传文件） |
| idle_title_text | TEXT | 待机页大标题文字，管理端自定义输入 |
| idle_title_style | TEXT | 花字风格 key（见 `SCREEN-THEME.md` 第 3 节，如 `gold_emboss`/`neon_glow`/`ink_brush`/`balloon`/`minimal`） |
| effects_json | TEXT(JSON) | 待机页/背景叠加的特效开关列表（如 `["particles","parallax_zoom"]`） |
| updated_at | TEXT | 最近一次修改时间 |

## spotlight_pick_log（随机点名记录）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| participant_id | TEXT | 被抽中的参与者 |
| picked_at | TEXT | 抽中时间 |

> 用于第 9 节"避免同一个人反复被点到"的权重计算（优先抽 `spotlight_pick_count` 较低的人）。

## danmaku_preset（管理端配置的预设短语/表情）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| kind | TEXT | text（预设短语）/ emoji（表情/贴纸） |
| label | TEXT | 展示文字（短语内容，或表情的描述） |
| asset_url | TEXT | emoji/贴纸的图片地址（kind=emoji 时使用） |
| sound_url | TEXT | 可选：触发的音效文件地址 |
| visual_effect | TEXT | 可选：触发的视觉特效类型（如 confetti/flash/shake），无则为空 |

## danmaku（弹幕，不做审核，落库即可展示）

| 字段 | 类型 | 说明 |
|---|---|---|
| id | TEXT (uuid) | 主键 |
| session_id | TEXT | 外键 → session |
| participant_id | TEXT | 发送者 |
| preset_id | TEXT | 外键 → danmaku_preset，自由输入文字时为空 |
| content | TEXT | 弹幕文字内容（自由输入文字，或预设短语/表情的 label 冗余一份，方便展示不用再 join） |
| created_at | TEXT | 发送时间 |

## admin_user（管理员 / 主持人账号）

| 字段 | 说明 |
|---|---|
| username / password_hash / display_name | 账号信息 |
| role | admin / host / admin_host |
| linked_registrant_id | 可选：关联的报名账号 |
| status / token | 启停状态、登录令牌 |

## score_ledger（积分流水）

| 字段 | 说明 |
|---|---|
| session_id / participant_id / stage_id / round_no | 归属 |
| source_type | 来源（关卡、抽奖、点名等） |
| delta / balance_after / reason | 变动值、变动后余额、说明 |
| created_at | 时间 |

## 实时事件（Socket.IO）

| 事件 | 方向 | 载荷概要 |
|---|---|---|
| `participant:join` | 观众→服务端 | token（登录后获得） |
| `participant:joined` | 服务端→全体 | 更新后的参与人数/头像墙数据 |
| `stage:change` | 服务端→全体 | 当前 stage 数据（含 `server_now` 用于校时）与进度 |
| `stage:open` / `close` / `settle` / `select` / `reset` / `replay` / `finalize` | 主持人→服务端 | 播控 |
| `question:open` / `game:open` | 服务端→全体 | stage_id, time_limit_sec(可选), opened_at |
| `question:answer` | 观众→服务端 | stage_id, answer_value |
| `question:progress` | 服务端→screen/host | 已作答人数、已作答观众 id 列表（增量） |
| `game:config` | 主持人→服务端 | stage_id, pairs, timeLimitSec（限时配对开始前设置） |
| `game:result:submit` | 观众→服务端 | stage_id, submission_id, elapsed_ms, correct_count（match_classic） |
| `game:result:ack` | 服务端→观众 | 落库结果：synced / already_synced / conflict |
| `game:progress` / `answer:progress` | 服务端→screen/host | 已完成人数/名单 |
| `game:claim` | 观众→服务端 | stage_id, pair_id, choice（match_photo_duel 抢答提交） |
| `game:claim:result` | 服务端→全体 | pair_id, winner_participant_id（或失败原因），当前比分 |
| `question:close` / `game:close` | 服务端→全体 | stage_id |
| `question:settled` / `game:settled` | 服务端→全体（Top10 发往 host） | 排行榜变化（非终锁，可能再次广播） |
| `subjective:vote:open` | 服务端→全体 | stage_id, vote_min, vote_max（scoring_mode=audience_vote） |
| `subjective:vote:submit` | 观众→服务端 | stage_id, score |
| `subjective:vote:progress` | 服务端→screen/host | 已打分人数 |
| `subjective:vote:settled` | 服务端→全体 | 平均分、换算后加分、目标参与者信息 |
| `subjective:host_award` | 主持人→服务端→全体 | stage_id, participant_id, points（scoring_mode=host_award，每次加分即时广播） |
| `stage:finalized` | 服务端→全体 | stage_id，表示已最终锁定，不再接受补传 |
| `leaderboard:mode_changed` | 主持人→服务端→全体 | individual / grouped |
| `spotlight:pick` | 主持人→服务端→全体 | 抽中的 participant_id |
| `lottery:stake` | 观众→服务端 | lottery_round_id, staked_points（触发原子扣分，见 LOTTERY.md 第 3 节） |
| `lottery:draw` | 主持人或大屏→服务端 | lottery_round_id（发起下一次开奖，结果由大屏上报） |
| `lottery:open_gate` | 主持人→服务端→screen | 摇奖机手动开闸 |
| `lottery:select_round` / `lottery:withdraw` | 主持人 / 观众→服务端 | 切换轮次 / 撤回押分 |
| `lottery:screen_ready` | 大屏→服务端 | 员工令牌，登记为可开奖大屏 |
| `lottery:draw:start` | 服务端→全体 | drawId、轮次、候选池、指纹；中奖名单仅执行大屏收到 |
| `lottery:draw:played` | 执行大屏→服务端 | 演出结束，请求公布 |
| `lottery:draw:result` | 服务端→全体 | 中奖者与奖品、种子与指纹、更新后的轮次 |
| `lottery:round:settled` | 服务端→全体 | lottery_round_id，名额已抽满 |
| `danmaku:submit` | 观众→服务端 | content 或 preset_id |
| `danmaku:new` | 服务端→大屏 | 当前应展示的弹幕，含 sound_url/visual_effect（若命中预设特效） |
| `danmaku:display_mode_changed` | 主持人→服务端→大屏 | half_screen / full_screen |
