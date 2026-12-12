# Debian statt Alpine: sherpa-onnx-node (Sprachausgabe, Aufgabe 8) bringt fertige Programme für glibc mit.
# Es ist eine optionale Abhängigkeit: Klappt die Installation nicht, läuft die App ohne Vorlesen weiter.
FROM node:22-slim

ARG BUILD_VERSION=unknown
ENV BUILD_VERSION=$BUILD_VERSION

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl bzip2 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Stimmmodell „Thorsten“ (Piper) beim Bauen herunterladen, nicht im Repository speichern
# (schlägt der Download fehl, läuft die App trotzdem – nur ohne Vorlesen)
RUN mkdir -p /app/models \
  && ( curl -fsSL -o /tmp/thorsten.tar.bz2 \
         https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-de_DE-thorsten-medium.tar.bz2 \
       && tar -xjf /tmp/thorsten.tar.bz2 -C /app/models \
       && mv /app/models/vits-piper-de_DE-thorsten-medium /app/models/thorsten \
       || echo "WARNUNG: Stimmmodell konnte nicht geladen werden" ) \
  && rm -f /tmp/thorsten.tar.bz2

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

ENV TTS_MODEL_DIR=/app/models/thorsten
# sherpa-onnx findet seine Bibliotheken über diesen Pfad
ENV LD_LIBRARY_PATH=/app/node_modules/sherpa-onnx-linux-x64:/app/node_modules/sherpa-onnx-linux-arm64

EXPOSE 3000

CMD ["npm", "start"]
