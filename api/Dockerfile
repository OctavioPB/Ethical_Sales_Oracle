# Production image for the ESO API (infra/k8s/api). For local development use Dockerfile.dev.
# Build from the repo root: docker build -f api/Dockerfile -t eso-api .

FROM node:22-alpine AS build
# Same pnpm major version as CI
RUN npm install -g pnpm@9
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY api/package.json ./api/
RUN pnpm install --filter @eso/api --frozen-lockfile
COPY api/tsconfig.json ./api/
COPY api/src ./api/src
RUN pnpm --filter @eso/api build

FROM node:22-alpine AS prod-deps
RUN npm install -g pnpm@9
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY api/package.json ./api/
RUN pnpm install --filter @eso/api --prod --frozen-lockfile --ignore-scripts

FROM node:22-alpine
# Take OS security fixes newer than the base image, and drop the package
# managers: the server never uses them and they carry their own CVEs.
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/api/node_modules ./api/node_modules
COPY --from=build /app/api/dist ./api/dist
COPY api/package.json ./api/
WORKDIR /app/api
USER node
EXPOSE 3001
CMD ["node", "dist/server.js"]
