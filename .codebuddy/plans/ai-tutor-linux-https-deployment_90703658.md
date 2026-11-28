---
name: ai-tutor-linux-https-deployment
overview: 将 AI Tutor 完整部署到 Linux 云服务器并通过域名和公网 HTTPS 访问；计划明确拆分为“准备阶段”和“上线阶段”，域名、服务器与 DNS 解析作为上线阶段硬前置门槛。
todos:
  - id: audit-targets
    content: 用 [subagent:code-explorer] 复核部署触点和缺失配置
    status: completed
  - id: container-infra
    content: 新增 Compose、Dockerfile、Nginx 和证书配置
    status: completed
    dependencies:
      - audit-targets
  - id: production-guards
    content: 实现生产校验、功能开关和登录限流
    status: completed
    dependencies:
      - audit-targets
  - id: database-ops
    content: 实现迁移账本、备份恢复和回滚脚本
    status: completed
    dependencies:
      - audit-targets
  - id: frontend-gates
    content: 适配前端公开配置和受限入口显示
    status: completed
    dependencies:
      - production-guards
  - id: deployment-docs
    content: 补齐两阶段部署文档和验收清单
    status: completed
    dependencies:
      - container-infra
      - production-guards
      - database-ops
      - frontend-gates
  - id: go-live
    content: 核验上线门禁，就绪后部署并用 [skill:playwright-cli] 冒烟
    status: completed
    dependencies:
      - deployment-docs
---

## User Requirements

将 AI Tutor 完整部署到 Linux 云服务器，并通过域名和公网 HTTPS 访问。计划需要明确拆分为两个阶段：

- **准备阶段**：不依赖域名和服务器，先完成代码盘点、部署配置、安全开关、数据库运维脚本、前端适配和文档。
- **上线阶段**：只有在用户提供域名、服务器公网 IP、服务器访问方式，且 DNS 解析生效、80/443 端口可访问后才执行。

助手不购买域名，不登录注册商或 DNS 平台，不接触真实密钥；用户提供域名后只生成配置和 DNS 记录清单，实际 DNS 绑定由用户在域名平台完成。若上线门禁未就绪，必须停止，不做证书申请、不启动线上服务、不做线上验证。

## Product Overview

首版采用受限试用范围：统一域名提供前端页面、后端接口、文件上传和流式问答；不开放公开注册，仅允许已有或邀请账号访问；可选 Python 问答编排服务默认关闭；尚未完成质量验收的教学能力由服务端限制。

## Core Features

- 阶段 A：盘点部署触点并生成完整可部署配置。
- 阶段 A：实现生产配置校验、功能开关、限流和数据库运维能力。
- 阶段 A：补齐部署文档、环境样例、域名购买和 DNS 配置说明。
- 阶段 B：核验域名、服务器、DNS 和端口门禁后再上线。
- 阶段 B：申请 HTTPS 证书、启动服务并完成浏览器冒烟验证。

## Tech Stack Selection

- **部署平台**：Linux 云服务器，单机 Docker Compose；当前仓库未发现 `Dockerfile` 或 `docker-compose.yml`， Compose 能统一服务编排、卷、健康检查、重启策略和回滚。
- **反向代理**：Nginx 终结 HTTPS、托管 Vue 构建产物、转发 `/api`、支持 SSE 长连接并做访问限流。
- **证书**：Certbot 通过 HTTP-01 webroot 申请 Let's Encrypt 证书，定时续期并重载 Nginx。
- **数据库**：MySQL 8，继续使用项目现有阶段 SQL 脚本，并新增部署侧迁移账本。
- **后端**：Java 17、Spring Boot 3.3.5、MyBatis-Plus；沿用现有 Maven 构建方式，使用多阶段镜像生成可运行 JAR。
- **前端**：Vue 3、TypeScript、Pinia、Vue Router、Element Plus、Vite；Node 使用 20.19.0 以上或 22.12.0 以上版本。
- **可选服务**：Python Agent 作为 Compose profile 提供，默认关闭；启用前需单独处理累计执行标识容量上限。
- **不采用**：GitHub Pages 静态托管不适合完整网站；Kubernetes 对当前单机规模过重；serverless 不适合现有同步模型调用和 SSE 链路。

## Implementation Approach

采用“单域名、单入口、容器内部私有网络”的方案：浏览器只访问 Nginx 的 443 端口，Nginx 托管前端静态资源并将 `/api` 转发给后端容器；后端不直接暴露公网端口，只访问数据库和上传卷。

计划分为两个硬门槛：

1. **阶段 A：域名无关准备**

- 只读复核现有认证、健康、配置、前端入口和数据库脚本。
- 新增 Compose、Dockerfile、Nginx、Certbot、备份、恢复、回滚和部署脚本。
- 增加生产校验、功能开关和限流。
- 所有域名、密钥、数据库账号只使用占位符，不写真实值。
- 完成后生成上线所需资料清单。

2. **阶段 B：域名相关上线**

- 前置条件：域名已购买、服务器公网 IP 已确定、DNS 记录已生效、80/443 可访问、服务器可操作、生产密钥由用户在安全位置配置。
- 用户负责域名购买、实名、备案如需、DNS 解析记录添加。
- 助手负责把域名写入配置、生成 DNS 记录清单、部署命令和验证步骤。
- 任一前置条件不满足时停止，不继续证书申请和上线。

关键决策：

- 选择 Docker Compose 而非 Kubernetes：当前项目没有容器编排基础，单机部署成本更低。
- 选择同域 `/api` 代理而非独立 API 域名：前端 `VITE_API_BASE_URL=/api`，可减少证书、CORS 和混合内容问题。
- 首版关闭 Python Agent：上线评估显示其累计执行标识存在硬上限。
- 首版关闭公开注册：上线评估明确不建议直接开放公网注册。
- 数据库迁移采用脚本顺序清单和账本：项目没有 Flyway 或 Liquibase，需防止带更新语义脚本重复执行。

性能与可靠性：

- 静态资源由 Nginx 直接返回并启用压缩；Nginx 上传限制建议 8 MB，覆盖后端现有 5 MB 单文件配置。
- SSE 是主要瓶颈，会占用后端请求线程；Nginx 需关闭响应缓冲并设置合理读超时。
- 登录、注册和流式接口需要限流，避免公开试用阶段的滥用和费用放大。
- 数据库迁移为按固定顺序执行脚本，账本查询为常量级，不影响运行热路径。
- 备份覆盖 MySQL 和上传目录，恢复必须在独立环境演练。

## Implementation Notes

- 已确认 `backend/src/main/resources/application.yml` 使用环境变量，默认 CORS 仅允许 localhost，`JWT_SECRET` 有开发默认值，`PYTHON_AGENT_ENABLED` 默认 false。
- 已确认 `frontend/vite.config.ts` 中的 `/api` 代理只用于开发，生产必须依赖 Nginx 转发和 SPA history 回退。
- 已确认 `SecurityConfig.java`、`JwtProperties.java`、`HealthController.java`、`AuthServiceImpl.java`、`TutorAgentServiceImpl.java`、`DocumentServiceImpl.java`、`PersonalGraphServiceImpl.java` 均存在，修改应基于现有实现而不是新建并行体系。
- 已确认前端入口文件包括 `router/index.ts`、`layouts/WorkspaceLayout.vue`、`views/ChatView.vue`、`views/KnowledgeLibraryView.vue`、`views/KnowledgeGraphView.vue`，适配时沿用现有 Pinia 和测试方式。
- 现有 `backend/.env` 含开发用数据库口令和模型密钥配置，不输出、不提交、不写入文档；生产配置必须重新生成或替换。
- 保留本地开发默认行为；仅在 `APP_ENV=production` 时启用 fail-fast 校验。
- 健康检查需区分 liveness 和 readiness：`/api/health` 表示进程存活，`/api/health/db` 在数据库故障时返回非 2xx。
- 功能开关必须在服务端生效；前端隐藏入口只是体验优化，直接调用接口也应被拒绝。
- 不修改 `docs/archive/2026-09-21/` 中的历史方案；新增现行部署文档。

## Architecture Design

```mermaid
flowchart LR
  User[浏览器用户] -->|HTTPS 443| Nginx[Nginx 反向代理]
  Nginx -->|静态资源| Web[Vue 构建产物]
  Nginx -->|/api 和 SSE| Backend[Java 后端]
  Backend --> MySQL[(MySQL 数据库)]
  Backend --> Uploads[(上传文件卷)]
  Backend -.默认关闭.-> Agent[Python Agent]
  Backend --> Model[外部模型服务]
  Certbot[证书服务] -->|webroot 和重载| Nginx
  User -->|DNS 解析| Domain[用户域名]
```

组件关系：

- Nginx 是唯一公网入口，负责 TLS、静态资源、接口代理、SSE 转发、限流和安全响应头。
- Java 后端容器不映射公网端口，只连接数据库、上传卷和可选 Agent。
- 数据库和上传文件分别使用持久卷，备份脚本同时覆盖。
- Certbot 与 Nginx 共享证书卷，续期后重载 Nginx。
- DNS 绑定由用户在注册商或 DNS 平台完成，不属于代码执行动作。

## Directory Structure Summary

本次调整保持业务主流程不变，新增部署基础设施、生产安全门槛、数据库运维脚本、前端开关适配、现行部署文档，并将上线动作放入域名门禁之后。

```text
d:/AI-Tutor/
├── .gitignore                                                    # [MODIFY] 根级忽略生产环境文件、证书、备份、日志和运行时产物；不存在则新建。
├── .env.production.example                                       # [NEW] 生产变量样例，仅含域名、数据库、JWT、模型、CORS、功能开关、证书邮箱和服务令牌占位符。
├── docker-compose.yml                                            # [NEW] 定义 db、backend、web、certbot 和 agent profile，配置卷、健康检查、重启策略、资源限制和内部网络。
├── backend/
│   ├── Dockerfile                                                # [NEW] 多阶段构建 JAR，运行镜像使用精简 JRE 和非 root 用户。
│   ├── .dockerignore                                             # [NEW] 排除 target、.env、日志、上传文件和本地缓存，避免密钥进入镜像上下文。
│   └── src/main/
│       ├── resources/application.yml                              # [MODIFY] 增加 APP_ENV、注册开关、功能开关、连接池和日志相关环境变量入口，保留本地默认值。
│       └── java/com/aitutor/
│           ├── config/ProductionSafetyConfig.java                 # [NEW] 生产模式启动校验，检测缺失或默认密钥、空数据库口令、空模型密钥并快速失败。
│           ├── config/FeatureFlags.java                           # [NEW] 绑定注册、循序学习、个人图谱和 Agent 功能开关，提供只读公开视图。
│           ├── config/AuthRateLimitProperties.java                # [NEW] 登录和注册限流参数配置，定义窗口、最大次数和清理策略。
│           ├── config/PublicConfigController.java                 # [NEW] 提供公开配置接口，只返回前端需要的功能布尔值。
│           ├── config/SecurityConfig.java                         # [MODIFY] 将公开配置接口加入免认证路径，保持其余业务接口受 JWT 保护。
│           ├── security/JwtProperties.java                        # [MODIFY] 标注默认密钥仅用于开发，并提供默认值判断方法。
│           ├── security/AuthRateLimiter.java                      # [NEW] 单机轻量限流器，按来源 IP 限制登录尝试和注册入口调用。
│           ├── controller/HealthController.java                   # [MODIFY] 保留存活检查；数据库检查失败时返回 HTTP 503 和稳定业务码。
│           └── service/impl/
│               ├── AuthServiceImpl.java                          # [MODIFY] 注册前检查公开注册开关，并在登录和注册路径接入限流器。
│               ├── TutorAgentServiceImpl.java                    # [MODIFY] 循序学习动作入口检查服务端功能开关，关闭时返回明确错误。
│               ├── DocumentServiceImpl.java                      # [MODIFY] 上传和重处理时按开关跳过自动图谱提取，降低试用阶段费用风险。
│               └── PersonalGraphServiceImpl.java                  # [MODIFY] 手动图谱提取入口检查功能开关，保持服务端权限与功能边界一致。
├── backend/src/test/java/com/aitutor/
│   ├── config/ProductionSafetyConfigTest.java                    # [NEW] 验证生产缺失或弱密钥时拒绝启动，本地默认值仍可启动。
│   ├── config/FeatureFlagsTest.java                              # [NEW] 验证公开配置不泄露敏感信息，默认值与生产样例一致。
│   ├── security/AuthRateLimiterTest.java                         # [NEW] 验证窗口超限、窗口过期、来源隔离和并发边界。
│   ├── controller/HealthControllerTest.java                      # [NEW] 验证数据库正常和故障时的 HTTP 状态与业务响应。
│   └── service/impl/FeatureGateServiceTest.java                  # [NEW] 验证注册、循序学习和图谱提取关闭时由服务端拒绝。
├── frontend/
│   ├── Dockerfile                                                # [NEW] 使用 Node 20 以上版本安装依赖、类型检查和生产构建，产物复制到轻量 Nginx 镜像。
│   ├── .dockerignore                                             # [NEW] 排除 node_modules、测试输出、环境变量文件和构建缓存。
│   └── src/
│       ├── api/config.ts                                         # [NEW] 获取并缓存公开功能配置，失败时返回安全默认值。
│       ├── stores/appConfig.ts                                   # [NEW] 使用现有 Pinia 模式保存功能开关，提供加载状态和访问器。
│       ├── router/index.ts                                       # [MODIFY] 对直接访问受限页面的路由增加功能开关判断。
│       ├── layouts/WorkspaceLayout.vue                           # [MODIFY] 根据功能开关隐藏或禁用不可用导航入口。
│       └── views/
│           ├── ChatView.vue                                      # [MODIFY] 关闭循序学习和教材学习受控入口，保留允许范围内的问答。
│           ├── KnowledgeLibraryView.vue                          # [MODIFY] 按开关隐藏图谱提取入口，避免上传后跳到不可用功能。
│           └── KnowledgeGraphView.vue                            # [MODIFY] 页面加载时检查功能开关，关闭时展示受限提示且不发无用请求。
├── frontend/tests/public-config.test.cjs                         # [NEW] 验证公开配置加载、失败回退、按钮隐藏和受限路由行为。
├── agent-service/
│   ├── Dockerfile                                                # [NEW] 可选 Python 服务镜像，安装依赖并以非 root 用户运行 Uvicorn。
│   └── .dockerignore                                             # [NEW] 排除虚拟环境、缓存、测试输出和环境变量文件。
├── deploy/
│   ├── nginx/
│   │   ├── nginx.conf                                            # [NEW] 全局 Nginx 配置，定义日志格式、连接限制、限流区和 MIME。
│   │   ├── templates/default.conf.template                       # [NEW] 站点模板，包含 HTTPS 跳转、静态资源、SPA 回退、接口代理和 SSE 无缓冲配置。
│   │   └── entrypoint.sh                                         # [NEW] 启动时渲染站点模板并检查证书是否就绪。
│   ├── certbot/
│   │   ├── obtain-cert.sh                                        # [NEW] 首次申请证书，写入共享证书卷并重载 Nginx。
│   │   └── renew.sh                                              # [NEW] 定时检查并续期证书，续期成功后重载 Nginx。
│   ├── db/
│   │   ├── mysql.cnf                                             # [NEW] MySQL 字符集、时区和慢查询基础配置。
│   │   ├── scripts.order                                         # [NEW] 按 docs/Database.md 固化 stage 脚本执行顺序。
│   │   └── migration-ledger.sql                                  # [NEW] 创建迁移账本表，记录脚本名、校验值、执行时间和结果。
│   └── scripts/
│       ├── init-db.sh                                            # [NEW] 创建业务库和最小权限账号，仅授予现有脚本和运行时所需权限。
│       ├── migrate-db.sh                                         # [NEW] 读取顺序清单和账本，执行未应用脚本并支持重复运行。
│       ├── backup.sh                                             # [NEW] 生成数据库一致性备份和上传目录归档，校验文件并保留指定份数。
│       ├── restore.sh                                            # [NEW] 在独立目标库恢复备份和上传目录并执行数据校验。
│       ├── deploy.sh                                             # [NEW] 检查环境变量、构建版本镜像、执行迁移、启动服务并记录发布版本。
│       ├── rollback.sh                                           # [NEW] 切换上一版本镜像和迁移基线，保留数据卷并执行回滚后健康检查。
│       ├── smoke.sh                                              # [NEW] 检查 HTTPS 跳转、证书、首页、接口代理、健康状态和关键响应头。
│       └── go-live-check.sh                                      # [NEW] 上线门禁检查，核验域名、公网 IP、DNS、80/443 和服务器访问条件。
├── docs/
│   ├── Deployment.md                                             # [NEW] 现行生产部署手册，覆盖准备阶段、上线阶段、DNS、证书、备份、恢复和回滚。
│   ├── Database.md                                               # [MODIFY] 增加生产迁移账本说明，强调先备份、按序执行和重复执行检查。
│   └── Launch-Readiness-Deployment-2026-11-18.md                # [NEW] 记录本次上线范围、已关闭门槛、保留门槛、阶段门禁和受限试用边界。
└── README.md                                                     # [MODIFY] 增加现行部署文档入口，并明确历史归档材料不作为部署规范。
```

## Key Code Structures

公开配置契约只暴露展示决策所需的布尔值，不暴露密钥、模型、数据库或域名以外的敏感配置。

```ts
export interface PublicAppConfig {
  registrationEnabled: boolean
  sequentialLearningEnabled: boolean
  personalGraphEnabled: boolean
  agentEnabled: boolean
}
```

服务端功能开关和限流参数统一使用以下配置前缀：

```text
APP_ENV
APP_AUTH_REGISTRATION_ENABLED
APP_FEATURES_SEQUENTIAL_LEARNING_ENABLED
APP_FEATURES_PERSONAL_GRAPH_ENABLED
PYTHON_AGENT_ENABLED
APP_AUTH_LOGIN_LIMIT_MAX
APP_AUTH_LOGIN_LIMIT_WINDOW_SECONDS
CORS_ALLOWED_ORIGINS
JWT_SECRET
JWT_EXPIRE_MINUTES
```

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 复核部署相关配置和精确改动触点，包括认证、健康、功能开关、前端入口、数据库脚本和 Agent 配置。
- Expected outcome: 输出已验证的文件清单、环境变量清单、缺失配置清单和阶段 A 可执行范围。

### Skill

- **playwright-cli**
- Purpose: 在阶段 B 域名、服务器和 DNS 就绪并完成部署后，通过浏览器验证 HTTPS 首页、登录、页面路由、接口代理、流式问答和受限功能入口。
- Expected outcome: 生成可复核的浏览器检查结果和截图，明确通过项、失败项及对应页面。