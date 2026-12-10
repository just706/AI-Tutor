# AI Tutor

面向计算机初学者的个性化 AI 学习助手。当前版本把 Java/Vue 学习系统、对话记录、知识点、练习、学习分析、个人资料库和个人知识图谱放在一个可运行的项目中。

在线访问：[studykg.me](https://studykg.me) · 项目仓库：[github.com/just706/AI-Tutor](https://github.com/just706/AI-Tutor)

## 主要功能

- AI 对话与教材问答：支持流式回答、选择教材、查看引用、恢复会话和失败重试。
- 学习过程：提供循序学习、练习、教学反馈与针对性复习；循序学习内容质量仍在验证中。
- 学习地图与个人知识图谱：查看会话学习内容，普通对话可从已有回答创建分支；上传文档可提取个人图谱候选内容。
- 互动演示：提供数学、物理和计算机基础等课程演示，功能默认关闭，需按部署说明启用。

生产部署方案及限制见 [部署文档](docs/Deployment.md)，功能验收状态见 [开发记录](docs/Development.md)。

## 先看什么

| 想了解 | 文档 |
| --- | --- |
| 产品范围、当前验收口径 | [docs/PRD.md](docs/PRD.md) |
| 当前代码如何协作 | [docs/Architecture.md](docs/Architecture.md) |
| AI、记忆、教学策略和 RAG | [docs/AI-Design.md](docs/AI-Design.md) |
| 现有 HTTP 接口 | [docs/API.md](docs/API.md) |
| 表、索引和脚本顺序 | [docs/Database.md](docs/Database.md) |
| 整体开发路线、当前进度、阶段验收与本地开发 | [docs/Development.md](docs/Development.md) |
| 现行生产部署、域名与 DNS、HTTPS、备份与回滚 | [docs/Deployment.md](docs/Deployment.md) |

整体规划统一维护在 [Development 的总体路线](docs/Development.md#总体路线与当前进度)。阶段 0、阶段 1 已验收：教材问答已统一入口、保存会话教材和回答引用，支持跨学科的简单连续追问、失败恢复与重试。[20 道主测题及 12 道补充题](backend/evaluation/stage1-cases.json) 已完成真实模型逐题审阅；自动检查 31/32，另 1 题确认为措辞误报并保留复核理由，详见 [评测记录](backend/evaluation/stage1-results.json)。阶段 2 进行中，策略前置已验收，后续流程进展见下段。Java 入门教材是教学闭环的首批试点；教材问答不依赖 Java 概念名单，数学、物理、经济学及自定义概念共用检索规则。Python / LangGraph 等架构方案按评测结果决定是否采用。

阶段 2 的选择题式循序学习已实现，通过本地自动验证与固定题集的真实内容审阅；用户已确认答错后出现补讲和新题，刷新后阶段和题目保留，完整页面用例仍待覆盖，范围见 [结果摘要](backend/evaluation/stage2-flow-results.json)。在普通聊天输入一个主题，点击“循序学习”，补充所属领域及一段定义或参考资料，再按提示完成诊断、讲解、检查和练习。答错先补讲，再使用另一道题；模糊回答不能跳过检查。重新打开会话可恢复进度，结束会话不代表掌握。启动新后端前需执行 [stage21 升级](docs/Database.md#已有库升级循序学习)，旧会话保持普通问答。

历史方案和阶段记录放在 `docs/archive/2026-09-21/`，只用于追溯背景，不作为当前实现或验收依据。

教材会话也可以循序学习：在资料库选好教材并进入主聊天，输入具体主题，点击“依据教材学习”。系统从所选教材检索备课资料，直接进入诊断；各步回答下方保存本轮备课引用。学习期间教材固定，结束后可以更换；无依据或教材失效时不继续推进。这部分尚待页面与真实模型内容验收，不沿用上段手动资料题集的质量结论；已执行 stage21 的数据库无需新增迁移。

选项补讲已接入：模型按统一五题列表备课，只选择证据编号，原文由服务端还原；答错时展示所选项的说明及多段依据。新学习优先选择与最近补讲引用相同原文的未作答题，没有匹配时按原序继续，并显示选题原因；旧学习进度保持原顺序。这是资料关联规则，不代表已经识别学生真实错因，也不限于 Java。当前 212 项后端测试、27 项前端测试、两端构建及 46 组本地接口检查通过。旧提示的固定五案例已完成内容审阅；新增题干上下文要求及选题关联质量尚待真实验收，完整教材和页面操作仍待覆盖，详见 [开发记录](docs/Development.md)。

## 当前实现边界

普通对话的学习地图可从已保存回答创建独立分支；分支复制截至该回答的历史，保留来源记录。已有数据库启动本版前必须执行 `stage27-conversation-branches.sql`，详见 [数据库说明](docs/Database.md)。教材对话和进行中的循序学习暂不支持分支。地图目前仍按单个会话展示，不绘制跨会话分支连线。

阶段 4 首轮个人走查已收尾，发现普通聊天反馈误判和未进入教材问答的流程偏差，见 [收尾报告](backend/evaluation/stage4-self-test-results.md)。已补充教师反馈提示约束，真实模型复测仍待完成；本轮两题仅输出正确，缺少完整独立测验与延后数据，阶段四未验收、没有学习效果结论。[两主题首轮材料与执行工具](backend/evaluation/stage4-pilot.md)继续作为后续评测准备。

按用户要求暂缓阶段二，继续 [数学／物理教材流程走查](backend/evaluation/stage4-cross-subject-results.md)：6例真实问答和10项回放页面检查通过，真实调用8/8次；后续已修复移动端导航、按钮裁切及资料页列宽，固定数据浏览器检查41项通过，未增加模型调用，尚无学习效果结论。

2026-10-29继续自动检查：修复兼容复习列表同秒完成时的排序问题，52组隔离接口检查和11项浏览器故障恢复检查通过；后端292项、前端56项、脚本77项测试通过，后端构建成功。新增真实模型调用0次，临时库及服务已清理，截图与原始记录保存在D盘；阶段四教学效果仍未验收。

随后新增8次预算完成 [反馈准确性真实复测](backend/evaluation/stage4-feedback-results.md)：八例接口成功，内容审阅6例通过、2例未通过。已补充一致判定及开放询问方法的提示约束，本地检查通过；预算已用完，修改后真实复测仍待完成，不将提示修改等同于模型问题已解决。

2026-10-30启动阶段五的离线检索评估：[首轮基线](backend/evaluation/stage5-retrieval-results.md)为16/24。随后完成[本地BGE向量及混合检索对照](backend/evaluation/stage5-vector-results.md)：混合检索在原题集可达18/24，但相同配置在新增16题上由词法基线13/16降至11/16，出现无答案题误召回，因此未接入应用。模型仅本地推理，外部模型调用0次；阶段二、四的未验收项继续保留，完整清单见[阶段五](docs/Development.md#阶段-5按结果评估架构升级)。

后续[答案依据规则验证](backend/evaluation/stage5-evidence-results.md)拦住了两处已知误召回，但新增24组对照仅15组判断一致，包含7组误放行与2组误拒，仍未准入。脚本105项测试通过，本轮新增模型计算0次；工具测试通过不代表语义判断已验收。

已接入 [Python 教材问答 Agent](agent-service/README.md)，复用原网页、历史及重试入口。运行 `backend/run-with-agent.cmd` 可启用；普通 `run.cmd` 默认保留Java基线。[首轮真实对照](backend/evaluation/stage5-agent-results.md)为Java 5/8、Python 1/8；修复搜索契约、过早澄清及停止原因后，[6题真实回归](backend/evaluation/stage5-agent-fix-results.md)全部通过，另外2题尚未新版真实复测。最新314项后端、52项Python、111项脚本测试、两端服务构建及15组本地联调通过。本轮授权累计37/40次调用，剩余3次；阶段五整体仍未验收。

阶段 3 已实现持久化练习、教学评价和针对性复习的证据闭环：近期错误会调整工程状态分，相同答案重复提交恢复原结果；学习分析页可生成、完成复习任务并分页查看完整历史。教学评价校验会话的知识点绑定。启动新后端前需执行 [stage22 学习证据迁移](docs/Database.md#已有库升级学习证据)、stage23 复习任务迁移和 stage24 教学绑定迁移；旧教学会话需重新开始才能评分。阶段 2 的备课内容质量问题仍保留，循序学习暂不用于提高掌握状态，详见 [开发进度](docs/Development.md#阶段-3让学习记录有依据)。

互动演示已提供重力势能与一次函数课程、账户进度恢复和固定练习；默认关闭。启用前需先备份并执行 [stage25 迁移](docs/Database.md#已有库升级互动演示)，在启动后端的终端设置 `$env:APP_FEATURES_DEMO_ENABLED = 'true'`。它不会调用模型或改变掌握度；课程与更多学科的扩展计划见 [互动演示方案](docs/Interactive-Demo-Plan.md)。

计算机基础入门目录可通过 [stage26](docs/Database.md#已有库扩展计算机基础目录) 加入数据结构、计算机网络和操作系统；它只增加知识点目录，不包含已审核教材或练习。跨学科教学项目及授权说明见 [参考清单](docs/Open-Education-References.md)。

- 后端：Java 17、Spring Boot 3.3.5、MyBatis-Plus、MySQL。
- 前端：Vue 3、TypeScript、Pinia、Vue Router、Element Plus、Vite。
- 模型：通过 DeepSeek HTTP API 同步生成回答；教材问答可启用Python Agent编排，未使用LangChain/LangGraph、向量数据库或Multi-Agent运行时。
- RAG：支持 TXT/Markdown/PDF/DOC/DOCX 解析、分片和用户文档检索；当前是 MySQL 关键词基线，不是 embedding 向量检索。
- 个人图谱：文档上传后可异步提取候选节点和关系，用户发布后才替换自己的个人图谱。

“已实现”和“质量已验收”分别记录；Python接入方式见[服务说明](agent-service/README.md)，阶段五对照收益仍见[开发记录](docs/Development.md)。

## 配置

首次配置时，将 `backend/.env.example` 复制为 `backend/.env`，填写数据库和模型配置；已有配置时继续使用，不要覆盖。不要把 `.env`、上传文件、日志、构建目录或密钥打进压缩包。`backend/run.cmd` 会读取同目录的 `.env`，但直接执行 `mvnw.cmd` 或 `java -jar` 不会自动读取它，此时请先在当前终端设置环境变量。

主要默认值：后端 `8080`，数据库 `localhost:3306/ai_tutor`，JWT 有效期 120 分钟，文档大小 5 MB，分片 800 字符、重叠 120、检索前 4 个结果。生产部署必须显式设置 `JWT_SECRET`、数据库密码和 `DEEPSEEK_API_KEY`。

## 启动（Windows PowerShell）

准备 Java 17、Node.js（Vite 8 要求 Node `^20.19.0` 或 `>=22.12.0`），并启动 MySQL。首次建库按 [docs/Database.md](docs/Database.md) 执行脚本；已有数据库在启动新后端前，按其中的升级说明依次执行 stage18 至 stage24，均可重复执行。旧教材会话需要重新选择一次教材；旧回答没有保存过引用时，不会自动补出引用；升级前的失败消息没有请求状态，不补造重试入口；缺少知识点绑定的旧教学会话需重新开始教学后评价。

以下命令以项目位于 `D:\AI-Tutor` 为例；项目放在其他位置时，替换对应路径。只复制代码块中的命令，不要复制终端里的 `PS D:\AI-Tutor>` 或 `>>` 提示符。

### 完整启动：Python Agent + Java 后端 + 前端

教材问答使用 Python Agent 时，还需 Python 3.11+，并按 [Agent 依赖安装说明](agent-service/README.md#运行方式) 安装依赖。如果已有 Java 后端或 Agent 服务运行，先在原窗口按 `Ctrl+C` 停止，再按以下步骤启动。

**终端 1：同时启动 Python Agent 和 Java 后端。**

```powershell
cd D:\AI-Tutor\backend
.\run-with-agent.cmd
```

这个命令会在后台启动 Python `agent-service`（`127.0.0.1:8091`），再调用 `run.cmd` 构建并启动 Java 后端（`localhost:8080`）。**不需要另开终端启动 Agent，也不要再同时运行一次 `run.cmd`。** 日志出现 `Started AiTutorApplication` 后，保持这个窗口打开。

若 Python 依赖安装在本项目虚拟环境，用以下命令替代上面的启动命令：

```powershell
.\run-with-agent.cmd -Python D:\AI-Tutor\agent-service\.venv\Scripts\python.exe
```

启动器读取 `backend/.env` 并复用后端模型配置。启动本身不生成回答，之后每次 Agent 尝试最多调用模型 4 次。Agent 只接管普通教材问答；在资料库选择教材后进入主聊天提问即可使用。

**终端 2：启动前端。**

```powershell
cd D:\AI-Tutor\frontend
npm.cmd install
npm.cmd run dev
```

依赖已经安装且没有变化时，可以跳过 `npm.cmd install`。前端默认地址是 `http://localhost:5173`；以终端实际显示的 `Local` 地址为准。`/api` 请求代理到 `http://localhost:8080`。保持两个窗口运行，在浏览器打开前端地址即可使用。

停止时，在两个窗口分别按 `Ctrl+C`；联合启动器退出时会清理它创建的 Python Agent 进程。切换启动方式前先停止原服务，启动器遇到端口占用会报错。

### 仅启动 Java 后端

不使用 Python Agent 时，终端 1 改为以下命令；终端 2 的前端启动步骤相同：

```powershell
cd D:\AI-Tutor\backend
.\run.cmd
```

`run.cmd` 会先构建，再启动 Java 后端，不会启动 Python 服务；默认配置下教材问答使用 Java 实现。如果此前手动设置了 `PYTHON_AGENT_ENABLED=true`，需将其恢复为 `false`。两种后端启动方式选择一种即可。

### 找不到启动命令时

- 如果提示符仍是 `PS D:\AI-Tutor>`，先执行 `cd D:\AI-Tutor\backend`，再执行 `.\run-with-agent.cmd`（包含 Agent）或 `.\run.cmd`（仅 Java）；项目根目录没有这两个启动脚本。
- 单独输入 `D:\AI-Tutor\backend` 不会切换目录，路径前必须加 `cd`。
- `copilot D:\AI-Tutor\backend` 会调用 Copilot 命令，不能切换目录或启动本项目；启动 AI Tutor 不需要安装 Copilot CLI。

## 检查

- 后端：`cd backend; .\mvnw.cmd -o verify`（离线缓存可用时）。
- 前端：在 `frontend` 目录运行 `npm.cmd test` 和 `npm.cmd run build`。
- API 返回统一的 `{code,message,data}`；业务错误通常仍以 HTTP 200 返回，具体以 `code` 和接口文档为准。
- `backend/scripts/test-mvp.ps1` 是旧的 AI 聊天冒烟脚本，不等同于完整学习闭环验收；个人图谱脚本也需要等待异步处理完成。
- `backend/scripts/verify-stage0.mjs` 使用独立临时数据库和本地模型替身验证基本接口流程；运行方法和验收范围见 [Development](docs/Development.md#本地开发与验证)。

## SQL 说明

数据库目前采用按阶段命名的初始化/演进脚本，没有 Flyway 或 Liquibase 版本表。新库按 [docs/Database.md](docs/Database.md) 的顺序执行；已存在的库先检查列、索引和字符集，不要盲目重复执行带有数据更新的脚本。

## 已知限制

关键词 RAG 对中文改写和跨片段推理有限；连续追问采用有限规则，无法确定指代时需要明确对象名称；开放题评分依赖模型；学习掌握度仍是 0–100 的工程指标，不能当作心理测量结果；学习计划和多数 Agent 建议是规则生成；主教师请求是同步链路。失败的教材问题可在原消息旁重试；网络中断先检查已保存结果。阶段 1 验收结论仅适用于本次模型、教材和固定题集，下一步验证教学闭环。
