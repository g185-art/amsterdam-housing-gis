FROM node:22-bookworm-slim
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.17.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile --ignore-scripts
COPY cloud ./cloud
COPY staging ./staging
COPY outputs/Amsterdam-Housing-Watch ./outputs/Amsterdam-Housing-Watch
COPY data/processed/student_housing_buildings.json ./data/processed/student_housing_buildings.json
COPY scripts/build-website.mjs scripts/package-extension.mjs scripts/extension-files.txt ./scripts/
RUN WEBSITE_V0_ENDPOINT=/api/v0 node scripts/build-website.mjs
RUN sed -i 's|<body data-public-site="true">|<body data-public-site="true"><aside role="status">PRIVATE TEST · SYNTHETIC DATA / 私有测试 · 模拟数据</aside>|' work/website-dist/index.html
RUN apt-get update && apt-get install -y --no-install-recommends postgresql && rm -rf /var/lib/apt/lists/*
CMD ["/bin/sh", "staging/soak-single.sh"]
