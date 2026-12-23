FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY scripts/build-website.mjs scripts/package-extension.mjs scripts/extension-files.txt ./scripts/
COPY outputs/Amsterdam-Housing-Watch ./outputs/Amsterdam-Housing-Watch
RUN WEBSITE_V0_ENDPOINT=/api/v0 node scripts/build-website.mjs

FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/work/website-dist ./work/website-dist
COPY staging/gateway.mjs ./staging/gateway.mjs
ENV HOST=::
USER node
CMD ["node", "staging/gateway.mjs"]
