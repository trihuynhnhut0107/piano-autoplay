FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# postinstall is `nuxt prepare`, which needs the source; `nuxt build` prepares by itself.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/.output ./
USER node
EXPOSE 3000
CMD ["node", "server/index.mjs"]
