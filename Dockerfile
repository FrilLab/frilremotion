FROM node:22-bookworm-slim

# Install FFmpeg and headless Chromium runtime libraries + Korean/CJK Noto fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    ffmpeg \
    fonts-noto-cjk \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libgbm1 \
    libnspr4 \
    libnss3 \
    libx11-6 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx remotion browser ensure

COPY . .

ENV FRILREMOTION_HEADLESS=true
ENV FRILREMOTION_LOG_FORMAT=json
ENV FRILREMOTION_OUTPUT_DIR=/data/out
ENV FRILREMOTION_TEMP_DIR=/tmp/frilremotion
ENV FRILREMOTION_CACHE_DIR=/data/cache

RUN mkdir -p /data/out /data/cache /tmp/frilremotion

ENTRYPOINT ["npx", "tsx", "scripts/video.ts"]
CMD ["--help"]
