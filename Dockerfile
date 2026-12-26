# ---- Stage 1: Build all 5 SPAs & compile native dependencies (better-sqlite3) ----
FROM node:22-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
COPY server/package.json ./server/
COPY client-registration/package.json ./client-registration/
COPY client-admin/package.json ./client-admin/
COPY client-host/package.json ./client-host/
COPY client-screen/package.json ./client-screen/
COPY client-audience/package.json ./client-audience/

RUN npm ci || npm install

COPY . .
RUN npm run build

# ---- Stage 2: Minimal runtime image ----
FROM node:22-bookworm-slim AS runtime

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=33333
ENV STRICT_PORT=1
ENV BASE_PATH=""
ENV REGISTRATION_ONLY=0

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/server/package.json ./server/
COPY --from=builder /app/server/src ./server/src
COPY --from=builder /app/client-shared/assets ./client-shared/assets
COPY --from=builder /app/client-shared/matchGame.js /app/client-shared/lotteryDraw.js ./client-shared/
COPY --from=builder /app/client-registration/dist ./client-registration/dist
COPY --from=builder /app/client-admin/dist ./client-admin/dist
COPY --from=builder /app/client-host/dist ./client-host/dist
COPY --from=builder /app/client-screen/dist ./client-screen/dist
COPY --from=builder /app/client-audience/dist ./client-audience/dist

RUN mkdir -p /app/server/data/uploads

VOLUME ["/app/server/data"]
EXPOSE 33333

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||33333)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/src/index.js"]
