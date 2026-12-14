FROM node:24-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium chromium-driver ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN npm install --global --ignore-scripts --no-audit --no-fund @axe-core/cli@4.14.1 lighthouse@13.8.0
WORKDIR /app
COPY run.mjs verify.mjs resilience.mjs ./
ENV CHROME_PATH=/usr/bin/chromium
USER node
CMD ["node", "run.mjs"]
