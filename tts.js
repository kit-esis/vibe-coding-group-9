// Aufgabe 8: KI-Sprachausgabe mit sherpa-onnx-node und der deutschen Piper-Stimme „Thorsten“.
// Das Stimmmodell wird beim Bauen des Docker-Images heruntergeladen (siehe Dockerfile).
// Die erzeugte Sprache wird nur im Arbeitsspeicher als WAV gebaut und nie auf dem Server gespeichert.
const fs = require('fs');
const path = require('path');

const MODEL_DIR = process.env.TTS_MODEL_DIR || path.join(__dirname, 'models', 'thorsten');
const MAX_CHARS = 3000;

class TtsError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.status = status;
  }
}

let tts = null;
let loadError = null;

function load() {
  if (tts) return tts;
  if (loadError) throw loadError;
  try {
    const sherpa = require('sherpa-onnx-node');
    const onnx = fs.readdirSync(MODEL_DIR).find((f) => f.endsWith('.onnx'));
    if (!onnx) throw new Error('Kein .onnx-Modell gefunden');
    tts = new sherpa.OfflineTts({
      model: {
        vits: {
          model: path.join(MODEL_DIR, onnx),
          tokens: path.join(MODEL_DIR, 'tokens.txt'),
          dataDir: path.join(MODEL_DIR, 'espeak-ng-data'),
        },
        debug: false,
        numThreads: 2,
        provider: 'cpu',
      },
      maxNumSentences: 1,
    });
    return tts;
  } catch (err) {
    console.error('Sprachausgabe nicht verfügbar:', err.message);
    loadError = new TtsError('Die Sprachausgabe ist auf dem Server gerade nicht verfügbar.');
    throw loadError;
  }
}

// Float-Samples (−1 … 1) in eine 16-Bit-WAV-Datei im Speicher umwandeln
function toWav(samples, sampleRate) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), i * 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(sampleRate, 24);
  head.writeUInt32LE(sampleRate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

async function speak(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
  if (!clean) throw new TtsError('Es gibt keinen Text zum Vorlesen.', 400);
  const engine = load();
  const args = { text: clean, sid: 0, speed: 1.0 };
  const audio = typeof engine.generateAsync === 'function' ? await engine.generateAsync(args) : engine.generate(args);
  return toWav(audio.samples, audio.sampleRate);
}

module.exports = { speak, TtsError, toWav };
