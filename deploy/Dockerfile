# Captain's Log server image (T105, ADR 0001 D2: Hetzner VM + Caddy).
# Build from the repository root:  docker compose -f deploy/compose.yaml build
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    DATA_DIR=/data

# Native dependencies such as better-sqlite3 may need to compile during npm ci.
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /srv
# Only the server and shared workspaces; the Android app is built separately.
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
# The lockfile lists the app workspace too; its manifest is needed, its dependencies are not.
COPY app/package.json app/
RUN npm ci --omit=dev --workspace server --workspace shared --include-workspace-root=false \
    && npm cache clean --force

COPY shared/src shared/src
COPY shared/tsconfig.json shared/
COPY server/src server/src
COPY server/tsconfig.json server/
# The public landing page serves these screenshots from the image (spec 010).
COPY docs/screenshots docs/screenshots

RUN mkdir -p /data && chown node:node /data
USER node
WORKDIR /srv/server
EXPOSE 8787
# tsx runs the TypeScript sources directly (no build step); its cache goes to the /tmp tmpfs.
CMD ["node", "--import", "tsx", "src/main.ts"]
