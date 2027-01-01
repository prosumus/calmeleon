# One image for the website, the worker and the migrations; deploy/helm starts them.
ARG NODE_IMAGE=node:26-slim

# The language model for suggestions. Its checksums are fixed in model-files.ts.
FROM ${NODE_IMAGE} AS model
WORKDIR /src
COPY packages/ml/src/model-files.ts packages/ml/src/
COPY packages/ml/scripts/fetch-model.ts packages/ml/scripts/
COPY packages/ml/NOTICE.md /out/model/
RUN node packages/ml/scripts/fetch-model.ts /out/model

FROM ${NODE_IMAGE} AS build
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
# pnpm switches to the exact version in package.json by itself.
RUN npm install --global pnpm@12
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile
# Browsers that still have the previous version open notice the change by this ID.
ARG VERSION=""
RUN NEXT_DEPLOYMENT_ID="${VERSION}" pnpm build
# onnxruntime-node brings its library for every system, some 300 MB. Only the one of this image stays.
RUN pnpm --filter @calmeleon/worker deploy --prod /out/worker \
  && find /out/worker/node_modules -path "*/onnxruntime-node/bin/napi-v*/*/*" -prune -type d \
    ! -path "*/linux/$(node -p process.arch)" -exec rm -r {} + \
  && mkdir -p /out/app/worker /out/app/db/prisma \
  && cp -a /out/worker/package.json /out/worker/node_modules /out/worker/dist /out/app/worker/ \
  && cp -a apps/web/.next/standalone /out/app/web \
  && cp -a packages/db/migrations /out/app/db/ \
  && cp -a packages/db/prisma/contract.json /out/app/db/prisma/ \
  && cp -a deploy/helm /out/app/chart \
  && echo "sha-${VERSION}" > /out/app/version

FROM ${NODE_IMAGE}
ARG VERSION=""
LABEL org.opencontainers.image.revision="${VERSION}" \
  org.opencontainers.image.source="https://github.com/prosumus/calmeleon" \
  org.opencontainers.image.licenses="MIT"
WORKDIR /app
ENV NODE_ENV=production \
  NEXT_TELEMETRY_DISABLED=1 \
  HOSTNAME=0.0.0.0 \
  PORT=3000
COPY --from=model /out/model ./model/
COPY --from=build /out/app ./
# The user "node", as a number so that Kubernetes can check that it is not root.
USER 1000:1000
EXPOSE 3000
# The website. The worker runs worker/dist/main.js, migrations run worker/dist/schema.js.
CMD ["node", "web/apps/web/server.js"]
