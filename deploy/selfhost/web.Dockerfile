# The web app for self-hosting: the static build, served by Caddy, which also
# passes /v1 and /health to the API. Built from the repo root (see
# docker-compose.yml). The build talks to the API at its own address
# ("same-origin"), so one image works at any hostname.
FROM node:24-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile --filter "@trevana/web..."
RUN pnpm --filter "@trevana/web^..." run build
ENV EXPO_PUBLIC_API_URL=same-origin
RUN pnpm --filter @trevana/web export:web

FROM caddy:2.10.0-alpine
COPY deploy/selfhost/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
EXPOSE 8080
