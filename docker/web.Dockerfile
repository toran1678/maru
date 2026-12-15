FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate
WORKDIR /app

FROM base AS build
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile || pnpm install
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @maru/shared build && pnpm --filter @maru/web build

FROM caddy:2-alpine AS runtime
COPY --from=build /app/apps/web/dist /srv/web
COPY docker/caddy/Caddyfile /etc/caddy/Caddyfile
EXPOSE 80

