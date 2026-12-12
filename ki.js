// Aufgabe 7: KI-Reiseführer:in
// Holt eine kurze Geschichte über einen Ort von der KIT-KI-Toolbox und reicht sie
// Wort für Wort (Streaming) an den Browser weiter. Der API-Key bleibt auf dem Server.
const config = require('./config');

const KI_URL = (process.env.KI_URL || 'https://ki-toolbox.scc.kit.edu/api').replace(/\/$/, '');
const KI_MODEL = process.env.KI_MODEL || 'kit.glm-5.3';

class KiError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

function buildMessages(poi, category) {
  const facts = [
    `Name: ${poi.title}`,
    `Kategorie: ${category ? category.name : 'Sonstiges'}`,
    poi.description ? `Beschreibung: ${poi.description}` : null,
    poi.address ? `Adresse: ${poi.address}` : null,
    `Stadt: ${config.cityName}`,
  ].filter(Boolean).join('\n');
  return [
    {
      role: 'system',
      content:
        `Du bist eine charmante, humorvolle Stadtführerin in ${config.cityName}. ` +
        'Erzähle auf Deutsch eine kurze, unterhaltsame Geschichte über den genannten Ort (etwa 120 bis 180 Wörter). ' +
        'Sprich die Zuhörer direkt an. Erfinde keine falschen Fakten: Wenn du etwas nicht sicher weißt, ' +
        'erzähle es erkennbar als Legende, Anekdote oder Vorstellung. Keine Überschrift, keine Aufzählung, kein Markdown.',
    },
    { role: 'user', content: `Erzähle eine Geschichte über diesen Ort:\n${facts}` },
  ];
}

// Entfernt <think>…</think>-Abschnitte, falls das Modell seine Überlegungen mitschickt
function thinkFilter() {
  let buf = '';
  let inThink = false;
  return (chunk, flush = false) => {
    buf += chunk;
    let out = '';
    for (;;) {
      if (inThink) {
        const end = buf.indexOf('</think>');
        if (end < 0) { buf = buf.slice(-8); return out; }
        buf = buf.slice(end + 8);
        inThink = false;
      } else {
        const start = buf.indexOf('<think>');
        if (start < 0) {
          // Falls am Ende gerade ein „<think>“ beginnt, dieses Stück zurückhalten
          const lt = buf.lastIndexOf('<');
          const partial = !flush && lt >= 0 && '<think>'.startsWith(buf.slice(lt));
          const safe = partial ? lt : buf.length;
          out += buf.slice(0, safe);
          buf = buf.slice(safe);
          return out;
        }
        out += buf.slice(0, start);
        buf = buf.slice(start + 7);
        inThink = true;
      }
    }
  };
}

/**
 * Streamt die Geschichte. onText wird für jedes neue Textstück aufgerufen.
 * Wirft KiError, wenn die Anfrage gar nicht erst klappt.
 */
async function streamStory(poi, category, onText, signal) {
  const key = process.env.KI_API_KEY;
  if (!key) {
    throw new KiError('Die KI-Reiseführerin ist noch nicht eingerichtet: Der API-Key fehlt auf dem Server.', 503);
  }
  const send = (model) => fetch(`${KI_URL}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: true, messages: buildMessages(poi, category) }),
    signal,
  });

  let upstream;
  try {
    upstream = await send(KI_MODEL);
    // Kennt die Toolbox den Modellnamen nicht, das passende GLM-Modell aus der Modellliste nehmen
    if (upstream.status === 400 || upstream.status === 404) {
      const alt = await findModel(key, signal);
      if (alt && alt !== KI_MODEL) {
        console.warn(`Modell „${KI_MODEL}“ abgelehnt, nutze „${alt}“`);
        upstream = await send(alt);
      }
    }
  } catch (err) {
    if (signal && signal.aborted) return;
    throw new KiError('Die KI-Toolbox ist gerade nicht erreichbar. Bitte später erneut versuchen.');
  }
  if (upstream.status === 401 || upstream.status === 403) {
    throw new KiError('Der API-Key wurde von der KI-Toolbox abgelehnt. Bitte den Key im GitHub-Secret prüfen.');
  }
  if (!upstream.ok || !upstream.body) {
    const detail = (await upstream.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    console.error(`KI-Toolbox ${upstream.status}: ${detail}`);
    throw new KiError(`Die KI-Toolbox hat mit einem Fehler geantwortet (${upstream.status}${detail ? `: ${detail}` : ''}).`);
  }

  const filter = thinkFilter();
  const decoder = new TextDecoder();
  let pending = '';
  const handleLine = (line) => {
    const t = line.trim();
    if (!t.startsWith('data:')) return false;
    const data = t.slice(5).trim();
    if (data === '[DONE]') return true;
    try {
      const json = JSON.parse(data);
      const piece = json.choices && json.choices[0] && json.choices[0].delta && json.choices[0].delta.content;
      if (piece) { const out = filter(piece); if (out) onText(out); }
    } catch (e) { /* unvollständige oder fremde Zeile ignorieren */ }
    return false;
  };
  for await (const chunk of upstream.body) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) if (handleLine(line)) { const rest = filter('', true); if (rest) onText(rest); return; }
  }
  if (pending) handleLine(pending);
  const rest = filter('', true);
  if (rest) onText(rest);
}

// Sucht in der Modellliste der Toolbox ein GLM-Modell (falls der feste Name nicht passt)
let cachedModel = null;
async function findModel(key, signal) {
  if (cachedModel) return cachedModel;
  try {
    const res = await fetch(`${KI_URL}/models`, { headers: { Authorization: `Bearer ${key}` }, signal });
    if (!res.ok) return null;
    const json = await res.json();
    const ids = (Array.isArray(json) ? json : json.data || []).map((m) => m.id || m.name).filter(Boolean);
    console.log('Verfügbare KI-Modelle:', ids.join(', '));
    const want = KI_MODEL.toLowerCase().replace(/^kit\./, '');
    cachedModel = ids.find((id) => id.toLowerCase() === KI_MODEL.toLowerCase())
      || ids.find((id) => id.toLowerCase().includes(want))
      || ids.find((id) => /glm/i.test(id))
      || null;
    return cachedModel;
  } catch (e) {
    return null;
  }
}

module.exports = { streamStory, KiError };
