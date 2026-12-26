// PM2 process configuration for ECS deployment (your-domain.example.com)
// - leparty-party30: Registration-only production service at https://your-domain.example.com/party30/
// - leparty-partytest: Independent full-feature sandbox (start separately with `pm2 start ... --only leparty-partytest`)

const fs = require("node:fs");

// 读取服务器上的密码等私密设置（KEY=VALUE）。文件不在仓库里，格式见 deploy/README-DEPLOY.md
function readEnv(file) {
  if (!fs.existsSync(file)) return {};
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return env;
}

module.exports = {
  apps: [
    {
      name: "leparty-party30",
      cwd: "/opt/leparty/app",
      script: "server/src/index.js",
      exec_mode: "fork",
      instances: 1,
      autorestart: true,
      max_memory_restart: "400M",
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "33330",
        STRICT_PORT: "1",
        BASE_PATH: "/party30",
        REGISTRATION_ONLY: "1",
        PARTYLIVE_DB_PATH: "/opt/leparty/data/party30/partylive.sqlite",
        PARTYLIVE_UPLOADS_DIR: "/opt/leparty/data/party30/uploads",
        ...readEnv("/opt/leparty/data/party30/.env"),
      },
    },
    {
      name: "leparty-partytest",
      cwd: "/opt/leparty/app",
      script: "server/src/index.js",
      instances: 1,
      autorestart: true,
      max_memory_restart: "500M",
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1",
        PORT: "33331",
        STRICT_PORT: "1",
        BASE_PATH: "/partytest",
        REGISTRATION_ONLY: "0",
        PARTYLIVE_DB_PATH: "/opt/leparty/data/partytest/partylive.sqlite",
        PARTYLIVE_UPLOADS_DIR: "/opt/leparty/data/partytest/uploads",
        ...readEnv("/opt/leparty/data/partytest/.env"),
      },
    },
  ],
};
