# Shmuland — production image
#   docker build --pull -t shmuland .
# The app runs as the unprivileged "node" user; the database lives in /data (mount a volume there).

ARG NODE_IMAGE=node:24-alpine

# ---- dependencies ------------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# --ignore-scripts: no package gets to run code during install
# (better-sqlite3 ships ready-made binaries, so nothing needs compiling).
RUN npm ci --omit=dev --ignore-scripts

# ---- runtime -----------------------------------------------------------------
FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/house.db
WORKDIR /app
# su-exec lets the entrypoint fix volume ownership as root, then drop to "node".
# npm, npx, corepack and yarn aren't needed to run the app, so they're removed.
RUN apk add --no-cache su-exec \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg \
 && mkdir -p /data \
 && chown node:node /data
COPY --from=deps /app/node_modules ./node_modules
COPY package.json server.js seed.json ./
COPY src ./src
COPY public ./public
# files copied from a build context can arrive readable by their owner only; the app runs as "node"
RUN chmod -R a+rX /app
COPY docker-entrypoint.sh /usr/local/bin/house-entrypoint
RUN chmod 755 /usr/local/bin/house-entrypoint
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
ENTRYPOINT ["house-entrypoint"]
CMD ["node", "server.js"]
