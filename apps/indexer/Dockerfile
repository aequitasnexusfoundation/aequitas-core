FROM node:20-alpine AS builder

WORKDIR /app

# Enable corepack and activate pnpm
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate

# Copy root workspace configs and dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/indexer/package.json ./apps/indexer/
COPY packages ./packages

# Install dependencies for indexer
RUN pnpm install --filter @dao4hoa/indexer... --no-frozen-lockfile

# Copy indexer source code
COPY apps/indexer ./apps/indexer

# Build TypeORM models and TypeScript
WORKDIR /app/apps/indexer
RUN pnpm build

# Runtime Stage (Runner)
FROM node:20-alpine AS runner

WORKDIR /app/apps/indexer

RUN corepack enable && corepack prepare pnpm@9.12.0 --activate

COPY --from=builder /app /app

ENV NODE_ENV=production
ENV GQL_PORT=4350

EXPOSE 4350

# Default CMD runs the Subsquid processor
# Can be overridden to ["npx", "squid-graphql-server"] for GraphQL server on Cloud Run
CMD ["node", "lib/main.js"]
