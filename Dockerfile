# Eigenstaendiges Produktions-Image fuer eine spaetere Veroeffentlichung (z. B.
# Unraid Community Applications) - siehe docs/UNRAID.md fuer die noch
# ausstehenden Schritte. Wird vom AppFactory-Testbetrieb (docker-compose.yml)
# NICHT verwendet: dort laeuft die App nach AppFactory-Konvention ueber das
# Basis-Image node:26 mit eingebundenem Projektordner und "npm install" beim
# Containerstart - das bleibt bewusst unveraendert, damit der automatische
# Deploy-Ablauf der AppFactory (docker compose up -d) nicht beeintraechtigt wird.
# Stufe 1: Abhaengigkeiten bauen (better-sqlite3 wird fuer Node 26 kompiliert und braucht Python/Compiler, die das Voll-Image mitbringt)
FROM mirror.gcr.io/library/node:26 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Stufe 2: schlankes Laufzeit-Image
FROM mirror.gcr.io/library/node:26-slim
LABEL org.opencontainers.image.source="https://github.com/Homelab-Solutions/zaehlwerk"
RUN apt-get update && apt-get install -y --no-install-recommends gosu && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
COPY --from=deps /app/node_modules ./node_modules

COPY src ./src
COPY public ./public

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod 755 /usr/local/bin/docker-entrypoint.sh
ENV PORT=3008 DATA_DIR=/app/data NODE_ENV=production
EXPOSE 3008

# Persistente Daten (SQLite-Datei, Fotos, Vorlagen, Exporte, secrets.json) -
# bei Unraid als Appdata-Pfad einzubinden (siehe docs/UNRAID.md).
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3008)+'/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "src/server.js"]
