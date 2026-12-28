# syntax=docker/dockerfile:1

FROM ghcr.io/pnpm/pnpm:12@sha256:e995993dd0438c025b50b4aa23206755956c391793a3ee3ad84afe34e843a881 AS pnpm

FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME/bin:$PATH"
COPY --from=pnpm /opt/pnpm /opt/pnpm
RUN ln -s /opt/pnpm/pnpm /usr/local/bin/pnpm \
 && ln -s /opt/pnpm/pn /usr/local/bin/pn \
 && ln -s /opt/pnpm/pnpx /usr/local/bin/pnpx \
 && ln -s /opt/pnpm/pnx /usr/local/bin/pnx
WORKDIR /app

FROM base AS build
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY specs ./specs
RUN pnpm run build

FROM base AS prod-deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile --ignore-scripts

FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS runtime
LABEL org.opencontainers.image.title="confluence-codemode-mcp" \
      org.opencontainers.image.description="Unofficial Confluence Cloud OpenAPI 3.0 (REST v2 & v1) MCP server powered by Cloudflare Code Mode" \
      org.opencontainers.image.source="https://github.com/jatkeshave/confluence-codemode-mcp" \
      org.opencontainers.image.licenses="MIT" \
      io.modelcontextprotocol.server.name="io.github.jatkeshave/confluence-codemode-mcp"

WORKDIR /app
ENV NODE_ENV=production

# Remove unused global package managers shipped in node:22-slim to eliminate their bundled CVEs.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json server.json LICENSE README.md ./

USER node

ENTRYPOINT ["node", "dist/cli.js"]
