# 部署

本文档是 AI Tutor 的现行生产部署手册。部署分为两个硬门槛：**阶段 A 准备**和**阶段 B 上线**。没有域名、服务器公网 IP 和 DNS 解析时，只完成阶段 A，不得申请证书或启动线上服务。

历史方案 `docs/archive/2026-09-21/` 只用于追溯背景，不作为部署依据。

## 阶段 A：域名无关准备

阶段 A 已在代码库中完成以下能力：

- Docker Compose：数据库、后端、前端、Nginx、可选 Agent 与 Certbot profile。
- 生产启动校验：`APP_ENV=production` 时拒绝默认密钥、缺失数据库口令或模型密钥、本地 CORS 与过长 JWT 有效期。
- 功能开关：公开注册、循序学习、个人图谱、Agent 均可在服务端关闭。
- 认证限流：登录和注册按来源 IP 限流；Nginx 另有接口限流。
- 健康检查：`/api/health` 为存活检查，`/api/health/db` 在数据库故障时返回 HTTP 503。
- 数据库运维：顺序清单、迁移账本、初始化、备份、恢复到独立库、版本化部署与回滚。
- 前端适配：公开配置接口、Pinia 状态、受限按钮与路由门禁。

阶段 A 可在没有域名和服务器的机器上验收：

```powershell
cd backend
.\mvnw.cmd -o verify

cd ..\frontend
npm.cmd test
npm.cmd run build
```

Shell 部署脚本还需在 Linux 上做语法检查：

```bash
find deploy -name '*.sh' -print0 | xargs -0 -n1 bash -n
```

## 阶段 B 前置条件

必须全部满足后才进入上线：

1. 域名已购买，且可以添加 DNS 记录。
2. Linux 云服务器已就绪，公网 IP 固定，Docker 与 Docker Compose 已安装。
3. 云服务器安全组允许 TCP 80 和 443。
4. 域名 `@` 与 `www` 的 A 记录指向服务器公网 IP，且解析已生效。
5. 如服务器位于中国大陆且通过 80/443 对外服务，已完成所需备案。
6. 生产密钥、数据库口令和模型密钥由用户在服务器的私有 `.env` 中配置，不进入仓库。
7. 已完成备份与恢复演练，且确认首版采用受限试用范围。

助手不购买域名、不登录注册商或 DNS 平台，也不接触真实密钥。用户提供域名后，助手只生成配置和 DNS 记录清单；实际 DNS 绑定由用户在域名平台完成。

## 域名购买与 DNS

### 购买建议

- 国内服务器：优先选择与服务器厂商一致的注册商，便于解析和备案。
- 海外服务器：可选支持 API 或简单 DNS 管理的注册商。
- 后缀优先选择常见的 `.com`、`.cn`、`.net`、`.com.cn`。
- 注意首年价格与续费价格不同，并开启账号两步验证。
- 域名实名信息、注册商账号密码和 API Token 不得写入项目文件。

### DNS 记录

先确认域名实际由谁解析。阿里云 DNS 控制台若提示“未接入使用云解析 DNS，当前配置的解析记录不会生效”，说明域名的 NS 仍指向其他平台，例如 Cloudflare。此时在阿里云云解析里添加记录不会生效，应选择以下一种方式：

- **保留现有 NS（推荐）**：继续在 Cloudflare 等实际 DNS 平台添加记录，避免影响旧网站。
- **切换到阿里云 NS**：在域名注册商的 DNS 修改处改成 `dns25.hichina.com` 和 `dns26.hichina.com`，然后在阿里云云解析添加记录。切换会影响所有旧解析记录，需先完整备份。

如果根域名还服务旧网站，建议给 AI Tutor 使用子域名，例如 `tutor.example.com`：

| 类型 | 主机记录 | 记录值 | 用途 |
| --- | --- | --- | --- |
| A | `tutor` | 服务器公网 IP | AI Tutor 访问入口 |
| A | `www.tutor` | 服务器公网 IP | 仅在 `.env` 设置 `WWW_DOMAIN=www.tutor.example.com` 时添加 |

如果确认旧网站不再使用根域名，才改根记录：

| 类型 | 主机记录 | 记录值 | 用途 |
| --- | --- | --- | --- |
| A | `@` | 服务器公网 IP | 根域名访问 |
| A | `www` | 服务器公网 IP | `www` 子域名访问 |
| AAAA | `@` / `www` | 服务器 IPv6 地址 | 仅在有 IPv6 时添加 |

使用 Cloudflare 时，证书申请完成前请把代理状态设为 **DNS only（灰云）**，避免 HTTP-01 验证被代理缓存影响。

对应 `.env`：

```text
DOMAIN=tutor.example.com
WWW_DOMAIN=
CORS_ALLOWED_ORIGINS=https://tutor.example.com
```

初期 TTL 建议 600 秒。解析未生效前不要申请证书。

验证解析：

```bash
getent ahostsv4 tutor.example.com
```

## 服务器准备

### 2 GB 内存服务器

本项目已按 2 vCPU / 2 GB 内存的单机规格下调资源限制：MySQL 768 MB、Java 后端 512 MB、Nginx 128 MB、可选 Agent 384 MB。默认 Compose 不启动 Agent。

即使下调后，2 GB 仍属于最低可用配置。阿里云控制台若提示内存优化，建议先启用 2 GB Swap：

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

验证：

```bash
free -h
```

如果后续出现 OOM、接口超时或上传失败，优先升级内存到 4 GB，而不是开放更多并发。

### 仅内网/SSH 隧道测试

在完成合规手续或切换部署区域之前，可以先用 `local` 模式部署到服务器，仅通过 SSH 隧道访问，不绑定公网域名、不申请证书、不开放 80/443：

```text
APP_ENV=local
DEPLOY_MODE=local
DOMAIN=localhost
WWW_DOMAIN=
CORS_ALLOWED_ORIGINS=http://localhost:8080
```

启动后在本机建立隧道：

```bash
ssh -L 8080:127.0.0.1:80 <user>@<server-ip>
```

然后访问 `http://localhost:8080`。此模式下不要运行 `obtain-cert.sh` 或 `smoke.sh`，云服务器安全组只需开放 SSH 端口。

### 安装与配置

安装 Docker 与 Docker Compose 后，在项目根目录执行：

```bash
cp .env.production.example .env
chmod +x deploy/scripts/*.sh deploy/certbot/*.sh deploy/nginx/entrypoint.sh
```

编辑 `.env`，逐项替换所有 `REPLACE_ME` 值。重点：

- `DOMAIN`、`SERVER_PUBLIC_IP`、`CERTBOT_EMAIL`
- `MYSQL_PASSWORD`、`MYSQL_ROOT_PASSWORD`、`SPRING_DATASOURCE_PASSWORD`
- `JWT_SECRET`，至少 32 字符且不能是公开默认值
- `DEEPSEEK_API_KEY`
- `CORS_ALLOWED_ORIGINS`，只写 `https://example.com` 这类生产来源
- `IMAGE_TAG`，使用不可变版本标签，例如 `v0.1.0`

Agent 关闭时保持 `PYTHON_AGENT_ENABLED=false`，并使用 `PYTHON_AGENT_BASE_URL=http://127.0.0.1:8091`；容器间明文 HTTP 地址不符合后端的地址校验。启用 Agent 前需要另外配置和验证受支持的 HTTPS 通信。

首版保持以下开关关闭：

```text
APP_AUTH_REGISTRATION_ENABLED=false
APP_FEATURES_SEQUENTIAL_LEARNING_ENABLED=false
APP_FEATURES_PERSONAL_GRAPH_ENABLED=false
PYTHON_AGENT_ENABLED=false
```

## 上线步骤

以下操作在 Linux 服务器项目根目录执行。

1. 检查上线门禁：

   ```bash
   ./deploy/scripts/go-live-check.sh
   ```

   该脚本核验域名、DNS、必要的环境变量和 Compose；云服务器安全组是否开放 80/443 仍需用户在控制台确认。

2. 部署服务（首次会自动初始化数据库、按序执行迁移、构建并启动容器）：

   ```bash
   ./deploy/scripts/deploy.sh
   ```

   此时 Nginx 使用引导配置，只开放 ACME 验证路径和 `/healthz`。

3. 申请 HTTPS 证书：

   ```bash
   ./deploy/certbot/obtain-cert.sh
   ```

   成功后 Nginx 自动重载为正式 HTTPS 配置。

4. 执行 HTTPS 冒烟检查：

   ```bash
   ./deploy/scripts/smoke.sh
   ```

   检查包含 HTTPS 首页状态、接口和安全响应头；还需用浏览器验证登录及实际问答。

5. 配置定时续期，例如每天检查一次：

   ```cron
   0 3 * * * cd /path/to/AI-Tutor && ./deploy/certbot/renew.sh >> deploy/certbot-renew.log 2>&1
   ```

## 日常运维

### 备份

```bash
./deploy/scripts/backup.sh
```

备份包含 MySQL 一致性导出与上传文件卷归档，默认保留最近 7 份，可通过 `BACKUP_RETENTION` 调整。

### 恢复演练

```bash
RESTORE_DB=ai_tutor_restore ./deploy/scripts/restore.sh backups/YYYYmmdd_HHMMSS
```

恢复目标是独立数据库和独立上传目录，不会覆盖生产数据。演练后不要把生产配置指向恢复目标。

### 回滚

```bash
./deploy/scripts/rollback.sh
```

回滚只切换应用镜像到上一版本，不回滚数据库结构和上传文件。因此 SQL 变更必须保持向后兼容。

### 日志

- 容器日志使用 Docker `json-file` 驱动，单个文件最大 10 MB，最多 5 个。
- 查看后端日志：`docker compose logs -f backend`
- 查看网关日志：`docker compose logs -f web`

日志不得记录令牌、密钥、上传正文或完整模型 payload。

## 验收清单

- [ ] 域名 DNS 生效，`@` 与 `www` 均指向服务器公网 IP。
- [ ] 80 端口重定向到 HTTPS，443 端口证书有效。
- [ ] 首页、登录页和登录后页面可访问。
- [ ] `/api/public/config` 只返回四个布尔开关。
- [ ] `/api/health` 返回 200，`/api/health/db` 在数据库可用时返回 200、不可用时返回 503。
- [ ] 公开注册入口隐藏，直接调用注册接口返回 403。
- [ ] 循序学习、个人图谱与 Agent 入口隐藏，直接调用对应接口返回 403。
- [ ] 流式问答可正常接收 `text/event-stream`，不会被 Nginx 缓冲。
- [ ] 上传文件后数据库记录和文件卷均可备份、恢复。
- [ ] 一次恢复演练和一次版本回滚演练通过。

## 未关闭的产品门槛

部署成功不等于教学质量已验收。以下内容仍按 `docs/Launch-Readiness-2026-11-03.md` 和本次范围记录保留：

- 不开放公开注册，首版只允许已有或邀请账号。
- 循序学习、个人图谱和 Agent 首版关闭。
- 模型费用、并发和存储额度仍需在真实运营中持续监控。
- 教学答案与反馈的内容质量尚未完成独立新题集验收。
- Python Agent 的累计执行标识上限未修复，启用前必须单独处理。
