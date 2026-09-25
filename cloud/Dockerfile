FROM node:22-bookworm-slim
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.17.1 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN pnpm exec playwright install --with-deps chromium && chmod -R a+rX /ms-playwright
COPY cloud ./cloud
COPY outputs/Amsterdam-Housing-Watch ./outputs/Amsterdam-Housing-Watch
COPY data/processed/student_housing_buildings.json ./data/processed/student_housing_buildings.json
USER node
CMD ["node", "cloud/api.js"]
