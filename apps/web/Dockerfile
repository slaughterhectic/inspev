# syntax=docker/dockerfile:1
# Web image: build the Vite SPA with Bun, then serve the static output with nginx.
# VITE_API_URL is baked in at build time (Vite inlines it), so it must be the
# public URL the browser will use to reach the API — pass it as a build arg.
FROM oven/bun:1 AS build
WORKDIR /app

COPY package.json bunfig.toml ./
COPY bun.loc[k] ./
COPY packages/schema/package.json packages/schema/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN bun install

COPY tsconfig.base.json ./
COPY packages/schema packages/schema
COPY apps/web apps/web

ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
RUN cd apps/web && bun run build

FROM nginx:1.27-alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
