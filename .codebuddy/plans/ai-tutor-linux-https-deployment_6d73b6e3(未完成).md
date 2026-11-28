---
name: ai-tutor-linux-https-deployment
overview: 将 AI Tutor 完整网站部署到 Linux 云主机并通过 Nginx 提供公网 HTTPS 访问；同时处理现有配置盘点、生产安全门槛、数据库迁移、备份恢复、发布流水线与验收。
todos:
  - id: audit-targets
    content: 用 [subagent:code-explorer] 复核部署触点和缺失配置
    status: pending
  - id: container-infra
    content: 新增 Compose、Dockerfile、Nginx 和证书配置
    status: pending
    dependencies:
      - audit-targets
  - id: production-guards
    content: 实现生产校验、功能开关和登录限流
    status: pending
    dependencies:
      - audit-targets
  - id: database-ops
    content: 实现迁移账本、备份恢复和回滚脚本
    status: pending
    dependencies:
      - audit-targets
  - id: frontend-gates
    content: 适配前端公开配置和受限入口显示
    status: pending
    dependencies:
      - production-guards
  - id: deployment-docs
    content: 补齐部署文档、环境样例和验收清单
    status: pending
    dependencies:
      - container-infra
      - production-guards
      - database-ops
      - frontend-gates
  - id: https-smoke
    content: 部署后用 [skill:playwright-cli] 验证 HTTPS 冒烟流程
    status: pending
    dependencies:
      - deployment-docs
---

## 用户要求

将当前网站完整部署到 Linux 云服务器，并通过域名和公网 HTTPS 访问。部署前先盘点现有环境配置，明确已经具备和缺少的配置，回复与文档中不得包含真实密钥或数据库密码。

## 产品概述

用户通过统一域名打开网站，页面、业务接口、文件上传和流式问答均可正常使用。首版采用受限试用范围：不开放公开注册，仅允许已有或邀请账号访问；可选问答编排服务默认关闭；尚未完成质量验收的教学能力由服务端限制，避免误表述为已验收功能。

## 核心功能

- 一键式重复部署、版本固定、回滚、健康检查与日志轮转。
- 公网 HTTPS、HTTP 自动跳转、证书申请与自动续期。
- 数据库初始化、按序升级、备份、恢复演练和上传文件持久化。
- 生产配置校验、功能开关、注册与登录滥用控制。
- 部署后浏览器冒烟验证，覆盖登录、页面路由、接口代理、流式响应和受限入口。

## Tech Stack Selection

- 部署平台：Linux 云服务器，使用 Docker Compose 管理单机多服务；相比 systemd 手工部署，环境一致性、重复部署和回滚更可控。
- 反向代理：Nginx 负责 HTTPS 终结、静态页面托管、接口转发、SSE 流式转发和访问限流。
- 证书：Certbot 配合 Nginx webroot 申请 Let's Encrypt 证书，并定时续期和重载 Nginx。
- 数据库：MySQL 8，初始化与升级继续使用项目现有阶段脚本，并新增部署侧执行账本。
- 后端：沿用现有 Java 17 和 Spring Boot 构建方式，使用多阶段镜像构建可运行 JAR。
- 前端：沿用现有 Vue 3 和 Vite 生产构建，Node 使用 20.19.0 以上或 22.12.0 以上版本，构建产物由 Nginx 托管。
- 可选服务：Python 问答编排服务作为 Compose profile 提供，默认不启用；启用前需单独处理执行标识容量上限。

## Implementation Approach

采用“单域名、单入口、容器内部私有网络”的方法：浏览器只访问 Nginx 的 443 端口，Nginx 托管前端静态资源并把 `/api` 转发给后端容器；后端只访问数据库和上传卷，不直接暴露公网端口。这样无需依赖开发环境中的 Vite 代理，也减少 CORS 和端口暴露风险。

关键决策：

- 选择 Docker Compose 而不是 Kubernetes：当前仓库没有容器编排基础，项目规模适合单机部署，运维成本更低。
- 选择同域代理而不是独立 API 域名：前端默认使用 `/api`，同域部署可减少证书、浏览器混合内容和跨域配置问题。
- 首版保持 Python 编排服务关闭：现有工程在 Java 基线下可完成核心问答；启用 Python 会引入累计执行标识容量硬上限。
- 首版不开放公开注册：现有上线评估明确公开注册、费用控制、内容质量仍有阻塞，因此生产配置默认关闭注册并限制未验收能力。
- 数据库迁移采用“脚本顺序清单加执行账本”：项目没有 Flyway 或 Liquibase，需要避免重复执行带更新语义的脚本。
- 发布范围版本化：镜像、迁移脚本、部署脚本和环境样例同属一个发布版本，回滚时一起回退。

性能与可靠性：

- 静态资源由 Nginx 直接返回并启用压缩；上传限制需覆盖现有 5 MB 单文件配置，建议 Nginx 设置为 8 MB。
- SSE 长连接是主要瓶颈：会占用后端请求线程，并可能间接占用数据库连接。Nginx 需关闭响应缓冲，设置合理读取超时，并限制认证接口和流式接口并发。
- 数据库迁移复杂度为按序执行固定数量脚本；账本查询为常量级，不引入运行时热路径开销。
- 备份窗口取决于数据库体积和上传目录大小；采用数据库一致性快照加文件目录打包，恢复演练必须在独立环境完成。

## Implementation Notes

- 现有配置盘点结论：已经存在数据库口令和模型密钥配置，但必须视为开发值并在服务器重新生成或替换；缺少生产 `JWT_SECRET`；JWT 有效期当前设置为约 7 天，生产应缩短；缺少生产 CORS、功能开关、Python 服务令牌和证书相关配置。任何真实值不得进入仓库、文档、日志或回复。
- 保留本地开发默认行为，通过生产校验器在 `APP_ENV=production` 时 fail-fast：缺少强随机 JWT 密钥、数据库口令、模型密钥或仍使用已知默认值时拒绝启动。
- `frontend/vite.config.ts` 中的代理仅用于开发；生产必须依赖 Nginx 的 `/api` 转发和 SPA history 回退。
- 两个流式聊天接口需要 `proxy_buffering off`、`proxy_cache off`、`X-Accel-Buffering: no`，并对 `text/event-stream` 禁用不必要的压缩。
- 健康检查需区分 liveness 和 readiness：`/api/health` 仅表示进程存活，`/api/health/db` 在数据库不可用时返回非 2xx，供 Compose 和部署脚本判断。
- 功能开关必须在服务端生效，前端隐藏入口只是体验优化；直接调用接口也应被拒绝。
- 日志输出到容器标准输出并启用 Docker json-file 轮转；Spring 日志只记录错误类型、请求标识和耗时，不记录令牌、密钥、上传正文或模型原文大 payload。
- 不修改 `docs/archive/2026-09-21/` 中的历史方案；新增现行部署文档并同步 README 入口。

## Architecture Design

```mermaid
flowchart LR
  User[浏览器用户] -->|HTTPS 443| Nginx[Nginx 反向代理]
  Nginx -->|静态资源| Web[前端构建产物]
  Nginx -->|/api 和 SSE| Backend[后端服务]
  Backend --> MySQL[(数据库)]
  Backend --> Uploads[(上传文件卷)]
  Backend -.可选关闭.-> Agent[Python 问答服务]
  Backend --> Model[外部模型服务]
  Certbot[证书服务] -->|webroot 与重载| Nginx
```

组件关系：

- Nginx 是唯一公网入口，负责 TLS、静态资源、接口代理、SSE 转发、限流和安全响应头。
- 后端容器连接数据库和上传卷，不映射公网端口。
- 数据库和上传文件分别使用持久卷，备份脚本同时覆盖两者。
- Certbot 与 Nginx 共享证书卷，续期后通知 Nginx 重载。
- Python 问答服务在默认 Compose 配置中不启动；即使存在，也只由后端在内部网络访问。

## Directory Structure Summary

本次方案新增部署配置、生产安全开关、数据库运维脚本、前端配置适配和现行部署文档；不重写业务主流程。

```text
d:/AI-Tutor/
├── .gitignore                                                    # [NEW] 忽略生产环境文件、证书、备份、日志和运行时产物，防止密钥或用户数据入库。
├── .env.production.example                                       # [NEW] 生产环境变量样例。仅包含变量名和占位说明，覆盖域名、数据库、JWT、模型、CORS、功能开关、证书邮箱和服务令牌。
├── docker-compose.yml                                            # [NEW] 定义 db、backend、web、certbot 服务和 agent profile；配置卷、健康检查、重启策略、资源限制和内部网络。
├── backend/
│   ├── Dockerfile                                                # [NEW] 多阶段构建。先构建可运行 JAR，再在精简 JRE 镜像中以非 root 用户运行，并安装健康检查所需工具。
│   ├── .dockerignore                                             # [NEW] 排除 target、.env、日志、上传文件和本地缓存，避免密钥与构建产物进入镜像上下文。
│   └── src/main/
│       ├── resources/application.yml                              # [MODIFY] 增加生产开关、功能开关、连接池和日志相关环境变量入口，保留本地默认值。
│       └── java/com/aitutor/
│           ├── config/ProductionSafetyConfig.java                 # [NEW] 生产模式启动校验。检测缺失或默认密钥、空数据库口令、空模型密钥并快速失败。
│           ├── config/FeatureFlags.java                           # [NEW] 绑定注册、循序学习、个人图谱和 Agent 功能开关，提供只读公开视图。
│           ├── config/AuthRateLimitProperties.java                # [NEW] 登录和注册限流参数配置。定义窗口时长、最大次数和清理策略。
│           ├── config/PublicConfigController.java                 # [NEW] 提供公开配置接口，只返回前端需要的安全功能标志，不暴露敏感配置。
│           ├── config/SecurityConfig.java                         # [MODIFY] 将公开配置接口加入免认证路径，保持其余业务接口由现有 JWT 拦截器保护。
│           ├── security/JwtProperties.java                        # [MODIFY] 标注默认密钥仅用于开发，并提供生产校验器可识别的默认密钥判断方法。
│           ├── security/AuthRateLimiter.java                      # [NEW] 基于现有单机部署形态的轻量内存限流器。按来源 IP 限制登录尝试和注册入口调用。
│           ├── controller/HealthController.java                   # [MODIFY] 保留存活检查；数据库检查失败时返回 HTTP 503 和稳定业务码，供容器编排判断。
│           └── service/impl/
│               ├── AuthServiceImpl.java                          # [MODIFY] 注册前检查公开注册开关，并在登录和注册路径接入限流器。
│               ├── TutorAgentServiceImpl.java                    # [MODIFY] 在循序学习动作入口检查服务端功能开关，关闭时对已有接口调用返回明确错误。
│               ├── DocumentServiceImpl.java                      # [MODIFY] 上传和重处理时按开关跳过自动图谱提取，避免受限试用阶段产生额外模型费用。
│               └── PersonalGraphServiceImpl.java                  # [MODIFY] 手动图谱提取入口检查功能开关，保持服务端权限与功能边界一致。
├── backend/src/test/java/com/aitutor/
│   ├── config/ProductionSafetyConfigTest.java                    # [NEW] 验证生产模式缺失密钥、弱密钥、空口令时拒绝启动；验证本地默认值仍可启动。
│   ├── config/FeatureFlagsTest.java                              # [NEW] 验证公开配置接口不泄露敏感信息，功能开关默认值与生产样例一致。
│   ├── security/AuthRateLimiterTest.java                         # [NEW] 验证窗口内超限、窗口过期、不同来源隔离和并发边界行为。
│   ├── controller/HealthControllerTest.java                      # [NEW] 验证数据库正常与故障时的 HTTP 状态和业务响应。
│   └── service/impl/FeatureGateServiceTest.java                  # [NEW] 验证注册、循序学习、图谱提取在关闭时通过服务端拒绝。
├── frontend/
│   ├── Dockerfile                                                # [NEW] 使用 Node 20 以上版本执行依赖安装、类型检查和生产构建，将产物复制到轻量 Nginx 镜像。
│   ├── .dockerignore                                             # [NEW] 排除 node_modules、测试输出、环境变量文件和构建缓存。
│   └── src/
│       ├── api/config.ts                                         # [NEW] 获取并缓存公开功能配置，统一处理请求失败时的安全默认值。
│       ├── stores/appConfig.ts                                   # [NEW] 使用现有 Pinia 模式保存功能开关，提供加载状态和布尔访问器。
│       ├── router/index.ts                                       # [MODIFY] 对直接访问受限页面的路由增加功能开关判断，关闭时跳转到可用页面。
│       └── layouts/WorkspaceLayout.vue                           # [MODIFY] 根据功能开关隐藏或禁用不可用导航入口，并显示一致的受限提示。
│       └── views/
│           ├── ChatView.vue                                      # [MODIFY] 关闭循序学习和教材学习入口的触发按钮，保留普通问答与教材问答。
│           ├── KnowledgeLibraryView.vue                          # [MODIFY] 按开关隐藏图谱提取入口，并避免上传后立即跳转不可用功能。
│           └── KnowledgeGraphView.vue                            # [MODIFY] 页面加载时检查功能开关，关闭时展示受限提示且不发起无用请求。
├── frontend/tests/public-config.test.cjs                         # [NEW] 验证公开配置加载、失败回退、按钮隐藏和受限路由行为。
├── agent-service/
│   ├── Dockerfile                                                # [NEW] 可选 Python 服务镜像。安装项目依赖，以非 root 用户运行 Uvicorn，仅供 Compose profile 使用。
│   └── .dockerignore                                             # [NEW] 排除虚拟环境、缓存、测试输出和环境变量文件。
├── deploy/
│   ├── nginx/
│   │   ├── nginx.conf                                            # [NEW] 全局 Nginx 配置。定义日志格式、连接限制、认证接口限流区和 MIME 设置。
│   │   ├── templates/default.conf.template                       # [NEW] 站点模板。包含 HTTP 验证路径、HTTPS 跳转、静态资源、SPA 回退、接口代理和 SSE 无缓冲配置。
│   │   └── entrypoint.sh                                         # [NEW] 启动时用环境变量渲染站点模板，验证证书是否已就绪。
│   ├── certbot/
│   │   ├── obtain-cert.sh                                        # [NEW] 首次申请证书，写入共享证书卷，并触发 Nginx 重载。
│   │   └── renew.sh                                              # [NEW] 定时检查并续期证书，续期成功后重载 Nginx，记录简化日志。
│   ├── db/
│   │   ├── mysql.cnf                                             # [NEW] MySQL 字符集、时区和慢查询基础配置。
│   │   ├── scripts.order                                         # [NEW] 按 docs/Database.md 固化 stage1 至 stage24 的执行顺序，避免字典序误执行。
│   │   └── migration-ledger.sql                                  # [NEW] 创建部署迁移账本表，记录脚本名、校验值、执行时间和结果。
│   └── scripts/
│       ├── init-db.sh                                            # [NEW] 创建数据库和最小权限业务账号，仅授予现有脚本和运行时需要的权限。
│       ├── migrate-db.sh                                         # [NEW] 读取顺序清单和账本，执行未应用脚本，校验结果并支持幂等重复运行。
│       ├── backup.sh                                             # [NEW] 生成数据库一致性备份和上传目录归档，校验文件并保留指定份数。
│       ├── restore.sh                                            # [NEW] 在独立目标库恢复备份和上传目录，执行后运行数据校验。
│       ├── deploy.sh                                             # [NEW] 检查环境变量、构建版本镜像、执行迁移、启动服务并记录当前发布版本。
│       ├── rollback.sh                                           # [NEW] 切换到上一版本镜像和迁移基线，保留数据卷并执行回滚后健康检查。
│       └── smoke.sh                                              # [NEW] 检查 HTTPS 跳转、证书、首页、接口代理、健康状态和关键响应头。
├── docs/
│   ├── Deployment.md                                             # [NEW] 现行生产部署手册。覆盖服务器准备、DNS、证书、环境变量、初始化、发布、监控、备份、恢复和回滚。
│   ├── Database.md                                               # [MODIFY] 增加生产迁移账本说明，强调先备份、按序执行和重复执行检查。
│   └── Launch-Readiness-Deployment-2026-11-18.md                # [NEW] 记录本次上线范围、已关闭门槛、保留门槛和受限试用边界。
└── README.md                                                     # [MODIFY] 增加现行部署文档入口，并明确历史归档材料不作为部署规范。
```

## Key Code Structures

功能开关的公开契约需保持最小，前端只接收可用于展示决策的布尔值：

```ts
export interface PublicAppConfig {
  registrationEnabled: boolean
  sequentialLearningEnabled: boolean
  personalGraphEnabled: boolean
  agentEnabled: boolean
}
```

服务端功能开关和限流参数统一使用以下配置前缀，便于环境样例、生产校验和测试保持一致：

```text
APP_ENV
APP_AUTH_REGISTRATION_ENABLED
APP_FEATURES_SEQUENTIAL_LEARNING_ENABLED
APP_FEATURES_PERSONAL_GRAPH_ENABLED
PYTHON_AGENT_ENABLED
APP_AUTH_LOGIN_LIMIT_MAX
APP_AUTH_LOGIN_LIMIT_WINDOW_SECONDS
```

## Agent Extensions

### SubAgent

- **code-explorer**
- Purpose: 复核部署相关配置和精确改动触点，包括认证、健康、功能开关、前端入口、数据库脚本和 Agent 配置。
- Expected outcome: 输出已验证的文件清单、环境变量清单和缺失配置清单，避免实现时发现遗漏或误改历史文档。

### Skill

- **playwright-cli**
- Purpose: 在部署完成后通过浏览器验证 HTTPS 首页、登录、页面路由、接口代理、流式问答和受限功能入口。
- Expected outcome: 生成可复核的浏览器检查结果和截图，明确通过项、失败项和对应页面。