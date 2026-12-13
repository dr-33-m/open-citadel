FROM node:26-alpine

WORKDIR /app

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV PORT=8787
ENV DATABASE_URL=file:/data/samwell-cloud.sqlite
# The cloud voices' samples live beside the database, on the same volume, so
# a deploy does not throw them away. See server/src/voice-samples.ts.
ENV VOICE_SAMPLES_DIR=/data/voice-samples

# Node 25 and later no longer ship corepack, so npm installs pnpm. This is the
# one place npm is used. pnpm is told to be the version installed here rather
# than fetch the one `packageManager` in package.json names.
ENV npm_config_manage_package_manager_versions=false
RUN npm install -g pnpm@10.34.9
RUN mkdir -p /data
# Encodes a voice that makes only PCM (Gemini) to MP3 as it streams, a tenth of
# the bytes for the phone. See server/src/tts-encode.ts.
RUN apk add --no-cache ffmpeg su-exec

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY patches ./patches
COPY packages/samwell-shared/package.json packages/samwell-shared/package.json
COPY server/package.json server/package.json

RUN pnpm install --frozen-lockfile --filter samwell-cloud-server...

COPY packages ./packages
COPY server ./server

RUN pnpm --filter samwell-cloud-server build

ENV NODE_ENV=production

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/health').then((res) => process.exit(res.ok ? 0 : 1)).catch(() => process.exit(1))"

# Not run as root: the entrypoint hands the data volume to `node` and drops to it.
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["pnpm", "--filter", "samwell-cloud-server", "start"]
