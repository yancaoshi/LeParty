# 乐聚互动（LeParty）ECS 部署与运维文档

> **乐聚多屏互动平台** · *LeParty Multi-Screen Live Interactive Platform*

前端采用零重建子路径自适应设计（`base: "./"` + 运行时 `APP_BASE` 自动识别），**同一份构建产物可直接运行在 `/`、`/party30`、`/partytest` 等任意子路径下**，无需按路径重新编译。

---

## 一、ECS 部署拓扑示例（以下域名与主机均为占位符，请替换为自己的）

| 实例 | 公网入口 | 模式 | 本机监听 | PM2 进程名 | 独立数据目录（SQLite + 照片） |
| --- | --- | --- | --- | --- | --- |
| **正式报名 `/party30`** | `https://your-domain.example.com/party30` | `REGISTRATION_ONLY=1`（仅开放报名 + 审核导出） | `127.0.0.1:33330` | `leparty-party30` | `/opt/leparty/data/party30/` |
| **在线测试 `/partytest`** *(预留隔离)* | `https://your-domain.example.com/partytest` | `REGISTRATION_ONLY=0`（全功能大屏/主持/观众/管理） | `127.0.0.1:33331` | `leparty-partytest` | `/opt/leparty/data/partytest/` |

- **程序代码目录**：`/opt/leparty/app`
- **PM2 配置文件**：`/opt/leparty/app/deploy/ecosystem.config.cjs`（对应仓库 `deploy/ecosystem.config.cjs`）
- **Nginx 配置文件**：`/etc/nginx/sites-enabled/your-site`（每次修改前自动备份到 `/etc/nginx/backup/`）

---

## 二、`/party30` 常用运维命令

### 1. 日常访问入口
- **用户报名与自助修改资料**：`https://your-domain.example.com/party30`（自动跳转到 `/party30/registration/`）
- **管理员审核与数据导出**：`https://your-domain.example.com/party30/admin/`（账号 `admin`，密码设置见下方「设置或重设线上密码」；仅展示「注册审核与导出」与「管理员账号」，其余大屏/观众/主持人路由与互动 API 均已屏蔽）

### 2. 本地更新代码后同步发布到 ECS
在本地仓库根目录先构建前端，再增量同步并重启 PM2（**不会触碰 `/opt/leparty/data/` 里的正式报名数据**）：

```bash
# 1. 本地构建前端
npm run build

# 2. 增量同步代码与前端构建产物到 ECS
rsync -az --delete --exclude='.DS_Store' server/src server/package.json user@your-server:/opt/leparty/app/server/
rsync -az --delete --exclude='.DS_Store' --exclude='candidates' client-shared/assets user@your-server:/opt/leparty/app/client-shared/
# 服务端代码引用了这两个共用文件，缺少它们进程会启动失败
rsync -az client-shared/matchGame.js client-shared/lotteryDraw.js user@your-server:/opt/leparty/app/client-shared/
for app in client-registration client-admin client-host client-screen client-audience; do
  rsync -az --delete "$app/dist" "user@your-server:/opt/leparty/app/$app/"
done
rsync -az deploy/ecosystem.config.cjs user@your-server:/opt/leparty/app/deploy/

# 3. 重启 /party30 进程
ssh user@your-server "pm2 restart leparty-party30"
```

### 3. 查看日志、重启与备份数据
```bash
# 查看状态与日志
ssh user@your-server "pm2 status && pm2 logs leparty-party30 --lines 50 --nostream"

# 打包备份 /party30 全部报名数据库与照片到本地
ssh user@your-server "tar czf - -C /opt/leparty/data party30" > party30-backup-$(date +%Y%m%d).tar.gz
```
也可直接登录 `https://your-domain.example.com/party30/admin/` →「注册审核与导出」→ 点击「导出注册包（含照片）」下载便携 JSON 文件，导入现场本地服务器。

### 4. 设置或重设线上密码

代码里没有默认密码。线上密码写在服务器的 `/opt/leparty/data/party30/.env`，PM2 配置会读取它；这个文件在数据目录里，更新代码时不会被覆盖。

1. 登录服务器，创建文件并限制为仅自己可读：
   ```bash
   touch /opt/leparty/data/party30/.env && chmod 600 /opt/leparty/data/party30/.env
   nano /opt/leparty/data/party30/.env
   ```
2. 填入内容（换成自己的密码，建议 12 位以上）：
   ```bash
   ADMIN_DEFAULT_PASSWORD="换成管理员密码"
   HOST_DEFAULT_PASSWORD="换成主持人密码"
   SYNC_STAFF_PASSWORDS=1
   ```
3. 让 PM2 重新读取配置（只用 `pm2 restart 进程名` 不会读取新密码）：
   ```bash
   pm2 startOrRestart /opt/leparty/app/deploy/ecosystem.config.cjs --only leparty-party30 --update-env
   ```
4. 确认能用新密码登录后，把 `SYNC_STAFF_PASSWORDS` 改为 `0`，再执行一次第 3 步。否则在管理端改过的密码会在下次重启时被覆盖。

全新部署时没有账号，首次启动会直接使用这里的密码；没有设置则随机生成，用 `pm2 logs leparty-party30` 查看，只显示一次。`/partytest` 同理，文件是 `/opt/leparty/data/partytest/.env`。

---

## 三、后续一键上线独立测试环境 `/partytest`

`ecosystem.config.cjs` 已预置 `leparty-partytest`（独立端口 `33331`、独立目录 `/opt/leparty/data/partytest`，与 `/party30` 完全隔离）：

1. 在 ECS 上启动测试实例：
   ```bash
   ssh user@your-server "pm2 start /opt/leparty/app/deploy/ecosystem.config.cjs --only leparty-partytest && pm2 save"
   ```
2. 在 `/etc/nginx/sites-enabled/your-site` 的 `your-domain.example.com` HTTPS `server {}` 块中添加 `/partytest` 反代段（见 [nginx-party30.conf.example](./nginx-party30.conf.example)）：
   ```nginx
   location = /partytest {
       return 301 https://$host/partytest/;
   }

   location ^~ /partytest/ {
       proxy_pass http://127.0.0.1:33331;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $http_host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Host $http_host;
       proxy_set_header X-Forwarded-Proto $scheme;
       client_max_body_size 30m;
       proxy_read_timeout 120s;
   }
   ```
3. 校验并重载 Nginx：
   ```bash
   ssh user@your-server "nginx -t && systemctl reload nginx"
   ```
完成后即可访问 `https://your-domain.example.com/partytest/`（大屏/观众/主持/管理/报名全功能开放）。

---

## 四、未来多实例 Docker 容器化部署（可选）

当未来需要面向多租户/多场活动独立交付时，可直接使用仓库根目录的 [Dockerfile](../Dockerfile) 与 [docker-compose.yml](../docker-compose.yml)：

```bash
PARTY30_ADMIN_PASSWORD='你的密码' docker compose up -d --build
```

- 同一镜像通过 `BASE_PATH` 环境变量适配任意子路径；
- 每个容器挂载独立宿主卷（`./data/party30:/app/server/data`、`./data/partytest:/app/server/data`），容器重建不丢数据。
