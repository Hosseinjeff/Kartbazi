# Pasur card game — game server only (no LiveKit yet; see DEPLOY.md §4).
# Node 22 slim, no dependencies (Node built-ins only), runs as the
# non-root `node` user that ships in the image. The player store lives
# in /app/data (a named volume in docker-compose.yml) so coins/stats
# survive container restarts.
FROM node:22-slim

WORKDIR /app

COPY package.json ./
# No dependencies today; this stays so `npm ci` works the day one is added.
RUN npm install --omit=dev --ignore-scripts

COPY server.js ./
COPY HANDOFF.md ./
COPY src ./src
COPY public ./public

RUN mkdir -p /app/data && chown -R node:node /app

USER node

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data

EXPOSE 8080

# Same endpoint the monitoring watcher polls (GET /healthz).
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r=>{process.exit(r.ok?0:1)}).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
