# 上线准备度补充记录 · 2026-11-18

本记录对应“Linux 云服务器 + Docker Compose + Nginx + 公网 HTTPS”的两阶段部署计划。它只记录本次工程准备范围，不把阶段 A 完成等同于教学产品已验收或公网开放注册已放行。

## 本次范围

- 阶段 A：不依赖域名和服务器，完成部署配置、生产安全开关、健康检查、数据库账本、备份恢复脚本、前端公开配置适配和现行文档。
- 阶段 B：用户提供域名、服务器公网 IP、DNS 解析和服务器访问条件后，才执行门禁检查、证书申请、部署和浏览器冒烟。

## 阶段 A 已关闭的工程项

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| 单机编排 | 已提供 `docker-compose.yml` 与后端、前端、Agent 镜像定义 | 仓库根目录与各子项目 Dockerfile |
| HTTPS 网关 | 已提供 Nginx 正式模板、ACME 引导模板、限流和 SSE 无缓冲配置 | `deploy/nginx/` |
| 证书流程 | 已提供首次申请与续期脚本 | `deploy/certbot/` |
| 生产配置校验 | `APP_ENV=production` 时拒绝默认密钥、空口令、空模型密钥、本地 CORS 和过长 JWT 有效期 | `ProductionSafetyConfig.java` 及测试 |
| 功能开关 | 注册、循序学习、个人图谱、Agent 均有服务端门禁；公开接口只返回布尔值 | `FeatureFlags.java`、`PublicConfigController.java` 及测试 |
| 认证滥用控制 | 登录和注册按 IP 限流，Nginx 再增加接口级限流 | `AuthRateLimiter.java` 与 Nginx 配置 |
| 健康检查 | `/api/health` 为 liveness，`/api/health/db` 数据库故障时返回 HTTP 503 | `HealthController.java` 及测试 |
| 数据库运维 | 顺序清单、迁移账本、初始化、备份、恢复、版本化部署与回滚 | `deploy/db/`、`deploy/scripts/` |
| 前端受限入口 | 注册、循序学习、图谱和 Agent 入口按服务端公开配置显示；路由层有兜底 | `frontend/src/api/config.ts`、`stores/appConfig.ts` 等 |

## 阶段 B 前置条件

以下任一条件不满足时，停止上线，不申请证书、不启动服务、不做线上验证：

- 域名已购买且可管理 DNS。
- 服务器公网 IP 已确定，DNS 记录已生效。
- 云服务器安全组允许 TCP 80/443。
- `.env` 中的真实密钥和数据库口令已由用户配置，且未进入仓库。
- 已完成备份与恢复演练。
- 明确首版不开放公开注册。

## 保留门槛

- 公开注册仍不开放；注册接口在服务端拒绝。
- Python Agent 默认关闭；其累计执行标识上限未修复，启用前需单独处理。
- 循序学习、个人图谱和 Agent 的需求虽已实现，但内容质量与新题集验收未完全通过，首版由服务端开关关闭。
- 用户与全站费用额度、并发容量和上传累计配额仍需在真实运营中验证。
- 真实教学答案、反馈、证据引用和完整学习闭环仍按既有评估结论保留未验收项。
- 本记录不替代 `docs/Launch-Readiness-2026-11-03.md`，两者共同约束发布范围。
