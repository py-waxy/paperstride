FROM node:22-bookworm-slim AS base

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Next.js resolves the API rewrite when it builds the frontend.
ENV BACKEND_URL=http://api:8000

FROM base AS development
RUN npm run predev
CMD ["node", "node_modules/next/dist/bin/next", "dev", "--hostname", "0.0.0.0"]

FROM base AS production
RUN npm run build

CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"]
