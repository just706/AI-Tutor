# HTTP API

## 通用约定

接口前缀为 `/api`，普通接口成功响应为 `{code:200,message,data}`；聊天流式接口使用下文的 SSE 事件。认证接口为注册和登录；健康检查公开；其余接口需要 JWT。控制器通常返回 HTTP 200，业务结果由 `code` 表示，常见值为 400、401、403、404、409、500、600。

请求字段和返回字段以 `backend/src/main/java/com/aitutor/dto`、`vo` 及控制器源码为准；本文只保留路由索引和关键行为，避免复制一份会漂移的 Java 类型定义。

## 路由索引

| 模块 | 方法与路径 |
| --- | --- |
| 健康 | `GET /api/health`；`GET /api/health/db` |
| 互动演示 | `GET /api/demos`；`GET /api/demos/{slug}`；`GET/PUT /api/demos/{slug}/progress`；`POST /api/demos/{slug}/attempts` |
| 认证 | `POST /api/auth/register`；`POST /api/auth/login` |
| 用户/档案 | `GET /api/users/me`；`GET /api/profile`；`PUT /api/profile` |
| 会话 | `POST /api/conversations`；`GET /api/conversations`；`GET /api/conversations/{conversationId}`；`PUT /api/conversations/{conversationId}/documents`；`GET /api/conversations/{conversationId}/messages` |
| 对话分支 | `POST /api/conversations/{conversationId}/messages/{answerId}/branch`；当前仅支持普通对话的已保存回答，返回新会话 ID |
| AI 聊天 | `POST /api/ai/chat`；`POST /api/ai/orchestrator/chat`；`POST /api/tutor-agent/chat`；`POST /api/ai/rag/chat` |
| 流式聊天 | `POST /api/tutor-agent/chat/stream`；`POST /api/ai/rag/chat/stream` |
| 学习会话 | `GET /api/learning-sessions/active`；`POST /api/learning-sessions/{learningSessionId}/close` |
| 记忆 | `GET /api/learner-memories`；`PATCH /api/learner-memories/{memoryId}/suppress`；`DELETE /api/learner-memories/{memoryId}` |
| 知识点/地图 | `GET /api/knowledge-points/tree`；`GET /api/knowledge-map/graph` |
| 管理知识点 | `POST /api/admin/knowledge-points`；`PUT /api/admin/knowledge-points/{id}`；`DELETE /api/admin/knowledge-points/{id}` |
| 教学 | `POST /api/teaching/start`；`POST /api/teaching/evaluate`；`GET /api/teaching/records` |
| 题目 | `POST /api/questions/generate`；`GET /api/questions`；`GET /api/questions/{questionId}`；`POST /api/questions/{questionId}/answer` |
| AI 路径/练习 | `POST /api/ai/path/generate`；`POST /api/ai/practice/generate` |
| 学习分析/计划 | `GET /api/analysis/overview`；`GET /api/analysis/knowledge-points`；`GET /api/analysis/recent-answers`；`GET /api/analysis/evidence`；`POST /api/study-plans/generate` |
| 复习 | `GET /api/reviews`；`GET /api/reviews/page`；`POST /api/reviews/generate`；`POST /api/reviews/{id}/answer` |
| 文档 | `POST /api/documents/upload`；`GET /api/documents`；`GET /api/documents/{documentId}`；`GET /api/documents/{documentId}/chunks`；`POST /api/documents/{documentId}/reprocess`；`DELETE /api/documents/{documentId}` |
| Agent 建议 | `POST /api/agents/suggestions/generate`；`GET /api/agents/suggestions`；`GET /api/agents/suggestions/{suggestionId}/events`；`POST /api/agents/suggestions/{suggestionId}/confirm`；`POST /api/agents/suggestions/{suggestionId}/complete`；`POST /api/agents/suggestions/{suggestionId}/dismiss` |
| 个人图谱 | `POST /api/personal-graph/extractions`；`GET /api/personal-graph/extractions/{extractionId}`；`GET /api/personal-graph/extractions?documentId=`；`POST /api/personal-graph/extractions/{extractionId}/publish`；`GET /api/personal-graph?documentId=` |
| 评估 | `GET /api/evaluation/overview` |

上表共 64 个当前映射端点。路径中 `{id}` 为路径参数，问号后的 `documentId`、`conversationId` 等为查询参数。

## 流式聊天

两个 `/chat/stream` 接口与对应 `/chat` 接口共用请求字段、JWT、权限检查和持久化流程。旧 JSON 接口保留。前端通过带 Authorization 的 POST fetch 读取 `text/event-stream; charset=UTF-8`，每个事件以空行结束，`data` 是 JSON：

| event | data | 含义 |
| --- | --- | --- |
| `status` | `{"message":"正在组织讲解…"}` | 已接收或正在执行的处理阶段 |
| `delta` | `{"text":"一段正文"}` | 追加正文；换行由 JSON 转义 |
| `done` | 原 JSON 接口的 `data` 对象 | 事务提交后的完整回答、引用、学习会话及操作等 |
| `error` | `{"code":600,"message":"…"}` | 本轮失败；后续没有 done |

普通教师问答与 Java RAG 在模型生成期间转发正文。循序学习的结构化备课、Python 教材 Agent 的结果需要完整校验，因此先发送状态，校验和保存完成后通过 done 返回答案，不提前公开原始 JSON、答案键或未核验引用。流式传输缩短可见正文的等待时间，不承诺模型首字延迟或总耗时。

鉴权或参数校验失败发生在建立流之前，仍返回原 JSON 错误信封；建立流后的业务错误使用 error 事件。仅收到 EOF 或部分 delta 不等于成功。前端只在 done 时完成消息并添加引用、操作；RAG 断线沿用原 requestId/attempt 的查询与显式重试协议，不自动重发。普通教师沿用原事务回滚行为，未实现请求去重。客户端总接收时间上限为 120 秒。

“停止接收”、切换会话或退出登录会中止浏览器读取，页面将保留的部分回答标记为未完成。服务端在后续写入失败时停止消费模型；校验型任务或已完成提交的任务仍可能在服务器完成，可重新打开会话检查。停止接收不保证撤销上游调用或已提交结果。响应携带 `X-Accel-Buffering: no` 和 `Cache-Control: no-cache, no-transform`；部署代理也应允许流式转发，避免缓冲整段答案。

## 关键请求

- `GET /api/knowledge-points/tree`：省略或留空 `subject` 时返回全部学科的知识树；指定时只返回该学科，未知学科返回空数组。学习路径和练习页面据此显示可选学科。
- `GET /api/knowledge-map/graph`：必须提供非空 `subject`，缺失或只有空白返回业务码 `400`；未知学科返回该学科的空图谱，不回退到 Java。
- `POST /api/tutor-agent/chat`：`conversationId` 必填，`message` 必填且不超过 4000；可选 `learningSessionId`。返回回答、意图、学习会话、策略、知识图谱上下文、记忆更新和导航动作。
- `POST /api/conversations`：创建 `mode=rag` 的会话时可传 `documentIds`；省略或空数组表示尚未选择教材。普通会话不接受非 `null` 的 `documentIds` 字段。返回 `conversationId`。
- `GET /api/conversations` 和 `GET /api/conversations/{conversationId}`：返回会话及其 `documentIds` 数组。读取会话前校验用户归属；旧会话尚未绑定时返回空数组。教材已删除时保留原 ID，供页面提示重新选择。
- `PUT /api/conversations/{conversationId}/documents`：请求为 `{"documentIds":[1,2]}`，仅允许更新本人的 RAG 会话，返回更新后的会话。数组必填、最多 20 项，ID 为正整数，去重后保存；传 `[]` 清空教材选择。
- `POST /api/ai/rag/chat`：`conversationId` 和 `question` 必填。新请求省略 `documentIds`（或传 `null`）使用会话已保存的教材；显式传非空列表则校验并保存为新的会话选择。显式空数组或会话没有教材返回业务码 `400`，不会自动检索全部文档。成功返回回答、引用片段、`requestId` 和 `attempt`，并将引用快照与对应助手消息一起保存；失败重试协议见下文。
- `GET /api/conversations/{conversationId}/messages`：每条已保存消息包含稳定的 `id`，只在校验会话归属后返回。`sources` 数组的顺序与该次模型请求的“片段1、片段2……”一致。每项含 `documentId`、`fileName`、从 0 开始的 `chunkIndex`、完整片段原文 `snippet` 和 `available`。界面将原始索引加 1 显示为教材位置；该位置与本次回答的引用序号不同。
- 创建分支会锁定并验证源会话，复制截至目标回答的消息到新会话，并保存父会话和父消息 ID；新会话独立继续，教材会话和活动循序学习不支持。每次提交创建一个新分支，网络结果不明时应先检查会话列表。
- 普通教师对话成功响应的 `answerId` 是已保存回答的消息 ID；流式接口仅在事务提交后的 `done` 事件返回。循序学习不保证返回此字段。
- `POST /api/questions/generate`：`knowledgePointId` 必填；题型支持 `single_choice`、`true_false`、`short_answer`，数量限制 1–5。
- `POST /api/documents/upload`：表单字段名为 `file`，支持 TXT/Markdown/PDF/DOC/DOCX，默认最大 5 MB。解析完成且分片不超过 100 段时自动创建异步个人图谱提取，需轮询提取端点。超过 100 段仍可上传和教材问答，但 `personalGraphExtractionId` 为 `null`；重处理遵循相同规则。手动提取图谱超过此限制时返回业务码 `400`，需拆分资料。
- `POST /api/personal-graph/extractions/{id}/publish`：只有完成提取且属于当前用户时可发布；发布不是自动发生的。

教师接口在模型调用前检查当前用户的会话归属；指定的 `learningSessionId` 必须属于当前用户和当前会话，否则拒绝请求。自由问答的意图、主题、知识地图和教学策略由服务端预先确定并进入一次模型请求，客户端不能指定策略。返回策略与保存步骤复用该次决策，重新读取当前学习会话可恢复策略与依据。普通教师失败时相关事务仍会回滚，尚不支持 RAG 的请求标识和失败问题恢复协议。循序学习的扩展字段、版本校验及 stage21 迁移要求见下文。

教材绑定和每次新生成回答均重新检查所有选中文档的归属及处理状态。任何一份已删除、不存在或属于他人，整个请求返回 `404`；尚未处理完成返回 `409`。无效选择不会写入用户消息或替换已有绑定，不会静默缩小或扩大检索范围。校验通过但没有合格片段时，返回证据不足和空引用，不调用模型。

教材问答遇到“它”“那两种”“前者”“后者”等指代时，只从本人当前会话最近 10 条消息中的用户问题重建对象；助手回答不参与。能够明确时，使用补全对象的问题检索当前教材并发送给模型，`answer` 开头显示 `本次按“明确后的问题”理解你的追问。`。用户消息仍保存原问题。对象缺失、单复数不匹配或规则无法消除歧义时，返回业务码 `200`、澄清文字及 `sources:[]`，保存该轮用户问题与澄清，不调用模型。指代解析本身不调用额外模型；支持范围见 [AI-Design](AI-Design.md#rag-当前基线)。

历史引用读取再次检查教材归属及处理状态。教材已删除、不属于当前用户或未完成处理时，保留引用数组的位置和文档 ID/索引，返回 `available=false`，`fileName`、`snippet` 为 `null`。切换教材不会改变旧回答的引用；仍有权访问的教材重处理后，旧回答返回回答时保存的原文。用户消息、普通回答、拒答及升级前未保存引用的消息返回 `sources:[]`，不从答案文本推断引用。

## 学习评价与依据

`GET /api/analysis/evidence` 仅返回当前用户的证据，支持可选 `knowledgePointId` 和 `limit`（默认20，限制1–100），按证据 ID 倒序。每项包括评分时的 JSON 字符串 `snapshot`、作答、反馈、判分类型、可空分数、状态前后值、可空前次有效评分 ID、规则及时间；内部哈希和原响应不公开。分析页提供查看和知识点筛选；旧记录不补造证据。

`POST /api/questions/{questionId}/answer` 请求仍为 `{"answer":"..."}`。同用户同题等价客观答案／相同文本答案恢复原结果；`POST /api/teaching/evaluate` 按同用户、教学会话、知识点及相同回答恢复原结果。不重复写答题、证据和估算时长，也不再次调用模型。重放中的 `masteryLevel` 为当时值，当前值读取学习分析。模型无有效分数或明确表示证据不足时，答题结果的 `score`、`correct` 可为 `null`；近期答题接口保留空值，统计正确率和平均分时排除未评分记录。失败模型调用不写成功证据，客户端可手动重试。

需先执行 stage22 和 stage24，状态规则及限制见 [AI-Design](AI-Design.md#学习会话与掌握度)。教学开始时持久保存知识点绑定；评价的知识点必须与该会话一致，否则返回400，且不调用模型或写消息、证据、状态。旧会话缺少绑定时返回409，需重新开始教学，不根据标题回填。这两类旧评价入口的事务会在同步模型调用期间持有用户锁；它们不等同于普通主教师或 RAG 的恢复协议，不承诺上游调用恰好一次。

### 针对性复习

需执行 stage23；以下端点均需登录，仅访问当前用户数据。

| 端点 | 行为 |
| --- | --- |
| `GET /api/reviews` | 兼容列表，最多100项，待完成优先；待完成按到期时间升序，完成按完成时间降序 |
| `GET /api/reviews/page` | 完整分页；`status=pending/completed`（默认pending），`page`默认1且须为正整数，`pageSize`默认20且限制1–100；非法参数返回400 |
| `POST /api/reviews/generate` | 无请求字段；按各知识点最新有效评分生成弱项任务，返回同一任务列表；重复／并发生成不重复建任务 |
| `POST /api/reviews/{id}/answer` | `{"answer":"A"}`，非空且最多5000字符；返回评分和证据 |

分页返回 `{items,total,page,pageSize}`；越界页收敛到最后一页，空列表返回第1页。待完成按到期时间及ID升序，已完成按完成时间及ID降序；同一时间使用ID稳定排序。分析页通过分页读取全部历史，完成后切到已完成第1页并展开结果；刷新页面后可重新切换到已完成查看。

任务字段为 `id,knowledgePointId,knowledgePointName,sourceEvidenceId,resultEvidenceId,assessmentType,questionType,question,options,status,dueTime,completedTime,result`。`status` 为 pending/completed，`assessmentType` 为 objective/model；不返回内部上下文或原响应。未完成时 result 为 null，隐藏答案键；完成后 result 返回持久化评分、反馈与状态变化，反馈可能含参考答案。

作答结果字段为 `taskId,evidenceId,score,masteryBefore,masteryAfter,feedback,completed`。未评分时 score 为 null、completed 为 false、状态不变，任务保持待完成；同一任务同一规范化答案重放原结果。有效评分原子完成任务并关联结果证据；完成后改答或尚未到期返回409，他人任务返回404，模型失败返回600并保持任务及状态。首次复习立即可做，复习证据生成的后续任务至少间隔一天；规则及教学回述题的内容边界见 [AI-Design](AI-Design.md#学习会话与掌握度)。同步模型调用期间持有用户锁，不保证上游恰好一次。

## 循序学习

复用 `POST /api/tutor-agent/chat`，支持普通会话与 `rag` 教材会话。原有普通会话请求不带下列字段且无活动流程时仍按普通教师处理；教材会话仅在显式开始或已有活动流程时使用此接口，其余问题使用 RAG 接口：

| 字段 | 规则 |
| --- | --- |
| `flowAction` | `start` 开始，`clarify` 提交领域与资料，`answer` 作答，`continue` 从讲解进入检查 |
| `flowVersion` | 除首次开始外必传，必须等于当前会话返回的流程版本 |
| `message` | 开始时为短主题；澄清时为至少 15 字的领域、定义或参考片段；作答时仅选项字母；继续时可传“开始理解检查” |

普通会话开始只保存澄清步骤，不调用模型。补充资料后调用一次 JSON 备课，包含一题诊断、两题检查和两题练习；格式、答案键或重复题干非法时拒绝整份内容，保留原进度。资料不足也不跳步。后续选择题按服务端答案核对，不调用模型；题目与答案的事实正确性仍依赖备课质量。

新备课的选项顺序由服务端校验后一次性安排，参考答案和错误反馈同步映射并保存。客户端必须按当前 `flow.options` 的顺序显示 A、B、C、D，并提交对应字母，不能依赖模型最初的答案位置；刷新或重新读取同一题时顺序不变。旧进度不重排，公开字段、动作和版本冲突规则保持不变。存在可识别位置引用的题目保留原序，分组均衡规则和边界见 [AI-Design](AI-Design.md)。

新备课检测到题干、选项、解析或补讲的常见跨题引用，或题干以缺少本题前提的“上述序列”等回指开头时，返回600及“题目依赖其他题目或缺少上下文，请重新备课；原学习进度已保留”。手动资料会话保留原澄清步骤和历史；教材开始失败不创建新进度、步骤或消息。服务端不自动重试模型，修正后的备课可由用户重新发起；旧题库继续按原快照读取和作答。该校验不改变请求字段与响应结构，具体检测范围见 [AI-Design](AI-Design.md)。

教材会话的 `start` 使用当前保存的 `documentIds` 和完整短主题检索，复用 RAG 的范围、排序及片段选择；一次备课成功后直接进入 DIAGNOSING（版本 1），无需手动粘贴资料。无教材、无合格片段、上下文超过 4000 字符或模型认为资料不足时返回 400；文档无权访问返回 404，尚未处理完成返回 409，模型故障或非法内容返回 600。失败时不创建学习进度或历史，不回退到普通生成。

`learningSession.flow` 及当前学习会话读取接口返回 `version,stage,topic,prompt,options,canContinue,passed,feedback,textbookBased,selectionReason`。`textbookBased` 表示本轮从教材备课。`selectionReason` 是可空的当前选题说明；题干 `prompt` 保持原文。新学习优先从未作答题中选择与最近错误选项补讲引用重合最多的题，同分或无匹配按原序；无历史错误时按原序。页面与历史显示同一说明，不返回内部选题记录或证据编号。旧进度没有选题策略时保持固定顺序，读取不会重选。

阶段为 `CLARIFYING/DIAGNOSING/TEACHING/CHECKING/RETEACHING/PRACTICE/FEEDBACK/REVIEW`。答错先补讲再换检查题；备用题用完停在 REVIEW；检查及应用题均通过才进入 FEEDBACK。`passed` 只表示本轮题目通过，不更新掌握度。不返回备课答案键、后续题库和内部证据快照。引用重合仅是选题线索，不代表系统已经确定学生错因。

教材流程每步响应的 `sources` 及助手历史消息均返回本轮保存的有序备课引用，结构及失效隐藏规则与教材问答一致。它们表示整轮备课上下文，尚未逐题、逐句标注或独立核验。每次推进重新检查全部所选教材的归属、处理状态和绑定一致性；失效时保持原版本与历史，用户仍能结束会话。活动流程期间修改教材的接口及普通 RAG 请求（包括重试）返回 409，须先结束本轮学习。重新处理完成的文档仍可使用原备课快照；不会将新片段替换进本轮题目。

新备课包含每个错误选项的专属说明及服务端还原的原文，只保存在内部题库。模型选取 schema 4 的区分标签 ID 和证据编号，不能提供引文文本；提交错误选项后，`feedback` 显示本次选择及该题参考选项，`prompt` 与 `answer` 展示对应补讲和最多四段原文。诊断后仍继续核心讲解，题目用完时仍解释本次错误并保留 REVIEW。其他选项的反馈、内部证据编号和未来题库不返回客户端。RETEACHING 的策略为 `debug_misconception`（纠偏讲解）。证据编号或标签无效、标签未使用或阶段覆盖不足、缺失反馈、选项重复／不匹配、模型附加引文、非法 JSON 或字段时整份备课返回 600，事务回滚。旧版题库缺少反馈时保留通用补讲；已有单引文反馈继续显示旧区分点和引文。公开响应结构及动作、版本规则不变，schema 4 仅是内部模型格式，不能代替任意教材的内容质量核验。

已有流程时，省略 action 的消息在澄清阶段视为补资料，其余阶段视为作答，不能绕过状态检查。模糊回答或不允许的动作返回 400；过期或缺失版本、已结束的学习会话返回 409；越权返回 404。成功后版本加一，并原子保存聊天与步骤；并发相同版本只有一次可推进。网络结果不明先读历史与当前会话，不自动重发；与 RAG 请求标识协议不同，不承诺跨进程的模型调用恰好一次。

切换学习主题需结束当前流程或新建会话，再开始；结束仅表示结束会话，不代表学习通过。该版本需先执行 stage21，见 [Database](Database.md#已有库升级循序学习)；教材元数据沿用该 JSON 字段，无额外 SQL 迁移。

## 教材问答重试协议

新客户端在每次新问题中发送小写 UUID 格式的 `requestId` 和 `attempt:1`；question 最长 5000 字符。attempt 为 1–1000000 的整数，省略或 null 按 1 处理。旧客户端省略 requestId 时由服务端生成，返回值和历史中均可获取；不保留该标识的旧客户端重复发送仍被视为新问题。

- 相同用户、会话和标识对应同一个问题。question 去除首尾空白后必须相同，显式 documentIds 必须与首次请求列表相同，否则返回 409。重试通常省略 documentIds。
- processing 状态仍有效时返回 409，不启动第二次模型调用。读取历史可查看处理状态；客户端的网络超时不等于服务端失败。
- failed 状态重复同一 attempt 返回 600，不重新调用模型；用户明确重试时发送当前 attempt + 1。过期 processing 也须使用下一次 attempt 才能恢复；跳号或旧尝试返回 409。
- completed 状态再次提交返回已保存回答，不重新调用模型，引用仍重新检查权限和可用性。请求字段冲突仍先返回 409。
- 重试沿用首次保存的教材 ID 和明确后的追问对象，不修改当前会话教材绑定；重新校验教材并重新检索当前片段。教材已删除或不可用时拒绝重试，须重新选择教材并发起新问题。教材重处理后内容可能变化，重试不承诺复用原片段。

历史用户消息带 `ragRequestId`、`ragAttempt`、`ragStatus`；状态为 processing、failed、completed 或由过期 processing 派生的 interrupted。助手消息带相同 ragRequestId，状态和次数为 null；旧消息这些字段均为 null。晚完成的回答排在原问题之后。请求上下文和过期时间不返回客户端。前端自身可能临时显示 uncertain，表示网络结果未确认，不是数据库状态。

此协议仅用于教材问答；不自动回退普通模型、不自动增加尝试次数。持久化与并发边界见 [Architecture](Architecture.md#一致性与故障边界)，迁移见 [Database](Database.md#已有库升级失败重试)。

默认Java基线的引用数组是本次检索提供给模型的证据列表，不代表已经逐句核验模型回答。提示词要求模型在各结论旁使用该数组顺序对应的片段序号；接口不把这一要求当成自动核验结果。一般比较可组合已选教材中双方的描述片段；问号或分号分隔的最多4个问题分别检索，任一部分没有候选、超过4部分或必要片段超过检索上限时返回证据不足及空引用，不调用模型。可选Python分支的证据检查和调用次数另见下文。SSE 已通过独立流式端点提供；任意工具调用尚未实现，Python 内部服务接口不直接向浏览器开放。

教材问答没有 Java 学科参数或概念白名单。对象由受支持的问句结构确定，例如先问“什么是导数”，再问“它有什么用途”；同一接口也支持物理、经济学或用户教材中的自定义名称。对象明确后仍须在当前选定教材中检索到所问内容；切换教材不等于自动改写历史对象，应明确提出新主题。复杂句式与语义改写仍可能需要澄清或出现词法漏检。

## Python Agent 接入（可配置启用）

启用 `PYTHON_AGENT_ENABLED=true` 后，新普通教材问题由 Java 桥接 Python；原 `POST /api/ai/rag/chat` 保留 JSON 响应，网页使用 `/api/ai/rag/chat/stream` 接收状态与完成结果。新Agent问题上限2000字符，Java保存首次执行方式、最近用户问题和教材范围，显式重试沿用；旧请求继续原Java路径。每次预占4次模型调用，同问题最多两次执行，第三次返回400；超时／非法输出等通常返回600，教材变化返回409。无证据和澄清仍是正常完成的空引用回答。

Python在环回地址8091提供 `GET /health` 和 `POST /v1/runs`；前者无需认证，后者要求独立服务Bearer令牌。内部请求由Java构造，不能由浏览器直传用户ID或范围凭据。Python返回直接JSON，Java进行结构和证据复验后转换为原公开响应；不会把内部审计或凭据返回前端。Java拒绝接入 `demo` 模式，避免固定教材夹具用于用户问题。

`POST /internal/agent/v1/search`、`POST /internal/agent/v1/read` 已实现，属于内部服务接口。通过 `Authorization: Bearer <AGENT_JAVA_SERVICE_TOKEN>` 和 `X-Tutor-Scope` 验证服务及范围；不使用用户JWT。Java锁定会话并核对启用的用户、归属、教材SHA-256快照、当前尝试、有效期及工具额度。异常仍返回Java `{code,message,data}`，Python同时检查HTTP与业务code；网关关闭时拒绝调用。

`search.query`支持完整问题、空格关键词和问号／分号分隔的多问；返回最多4个相关候选，候选不保证含答案。Python内部结果增加可空`stop_reason`：`repeated_query`、`search_limit`、`read_limit`、`review_reserved`；Java映射为明确的600错误提示，公开成功响应字段不变。旧结果没有该字段时仍使用通用处理额度提示。

完整请求示例、状态码、认证方式、回调信封和启动命令统一见 [Python Agent README](../agent-service/README.md)。网页接入已通过本地模型替身验收，真实模型内容及对照收益尚未验收。

## 互动演示接口补充

互动演示默认关闭，`APP_FEATURES_DEMO_ENABLED=true` 后启用，`GET /api/public/config` 返回 `demoEnabled`。以下接口均要求登录，并使用现有 `{code,message,data}` 响应；服务端开关关闭时返回业务码 403。当前提供 `gravity-energy` 和 `linear-function`，版本均为 `1.0.0`，内容与作答结果不改变知识点掌握度。

| 方法与路径 | 行为 |
| --- | --- |
| `GET /api/demos?subject=physics` | 查询课程；学科筛选可省略 |
| `GET /api/demos/{slug}` | 获取课程元数据和公开题目选项，不返回答案键 |
| `GET /api/demos/{slug}/progress` | 读取当前用户的进度和已关联作答；首次读取 revision 为 0、state 为 null |
| `PUT /api/demos/{slug}/progress` | 保存版本、revision 和受限状态；旧版本或并发更新返回业务码 409 |
| `POST /api/demos/{slug}/attempts` | 提交固定题作答；相同用户与 requestId 的相同请求重放原结果，不同内容返回 409 |

进度的 `state` 共用 `prediction`、`predictionConfirmed` 和 `activeAttemptRequestId`；重力课程另含 `heightM`（0–5），一次函数课程另含 `k` 和 `b`（均为 −3 至 3）。服务端仅接受对应课程的约定字段及范围；客户端不传用户 ID。作答提交包含 `contentVersion`、`questionId`、`answer` 和 UUID `requestId`；服务端验证所有权并保存结果。旧课程版本的状态保留且返回 409，不自动覆盖。
