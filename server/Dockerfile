# Cognify server: Node 22 + the Docker CLI, so the sandbox can start sibling containers
# through the host's Docker socket (mounted by docker-compose.yml).

# the static docker CLI binary, copied into the runtime image below
FROM docker:cli AS docker-cli

FROM node:22-alpine
WORKDIR /app

COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

# env comes from docker compose, not a .env file baked into the image
CMD ["node", "index.js"]
