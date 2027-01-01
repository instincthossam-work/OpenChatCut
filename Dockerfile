# OpenChatCut server image (Coolify / any Docker host).
# Build:  docker build -t openchatcut .
# Run:    see docker-compose.yml and DEPLOY_AR.md — a password is REQUIRED
#         for any non-loopback bind; the server refuses to start without it.
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
    npm_config_audit=false \
    npm_config_fund=false
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runtime
# ffmpeg (with libass for burned Arabic captions), Arabic fonts, and the
# shared libraries Remotion's headless Chrome needs on first export.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg fonts-noto-core ca-certificates \
      libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
      libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 \
      libpango-1.0-0 libcairo2 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
    npm_config_audit=false \
    npm_config_fund=false \
    HOME=/data/home \
    OPENCHATCUT_HOST=0.0.0.0 \
    OPENCHATCUT_PORT=5199 \
    OPENCHATCUT_DATA_DIR=/data \
    OPENCHATCUT_KEYSTORE_PATH=/data/settings.env \
    OPENCHATCUT_FFMPEG=/usr/bin/ffmpeg \
    OPENCHATCUT_FFPROBE=/usr/bin/ffprobe \
    OPENCHATCUT_RENDER_CONCURRENCY=2 \
    OPENCHATCUT_MAX_ACTIVE_EXPORTS=1
COPY package.json package-lock.json ./
# Production deps + tsx (the production server runs the TypeScript sources).
RUN npm ci --omit=dev && npm install --no-save tsx@4.23.15 && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/desktop ./desktop
COPY --from=build /app/shared ./shared
COPY --from=build /app/src ./src
COPY --from=build /app/remotion ./remotion
COPY --from=build /app/assets ./assets
COPY --from=build /app/skills ./skills
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/public ./public
COPY --from=build /app/index.html ./index.html
RUN mkdir -p /data/home && chown -R node:node /app /data
USER node
VOLUME ["/data"]
EXPOSE 5199
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.OPENCHATCUT_PORT||5199)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node_modules/.bin/tsx", "scripts/serve-production.mts"]
