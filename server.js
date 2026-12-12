const express = require('express');
const path = require('path');
const config = require('./config');
const store = require('./store');
const ki = require('./ki');
const tts = require('./tts');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Versionsnummer an CSS/JS hängen, damit Browser nach jedem Deployment die neuen Dateien laden
const ASSET_VERSION = (process.env.BUILD_VERSION && process.env.BUILD_VERSION !== 'unknown'
  ? process.env.BUILD_VERSION : String(Date.now())).slice(0, 12);

app.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.render('index', { config, v: ASSET_VERSION });
});

// Hilfsfunktion: Fehler als verständliche JSON-Antwort zurückgeben
function handle(fn) {
  return (req, res) => {
    try {
      fn(req, res);
    } catch (err) {
      if (err instanceof store.ValidationError) return res.status(400).json({ error: err.message });
      console.error(err);
      res.status(500).json({ error: 'Interner Fehler. Bitte später erneut versuchen.' });
    }
  };
}
const notFound = (res) => res.status(404).json({ error: 'Nicht gefunden.' });

app.get('/api/categories', handle((req, res) => res.json(store.categories())));

app.get('/api/pois', handle((req, res) => res.json(store.listPois())));
app.post('/api/pois', handle((req, res) => res.status(201).json(store.createPoi(req.body || {}))));
app.put('/api/pois/:id', handle((req, res) => {
  const poi = store.updatePoi(req.params.id, req.body || {});
  return poi ? res.json(poi) : notFound(res);
}));
app.delete('/api/pois/:id', handle((req, res) => (
  store.deletePoi(req.params.id) ? res.status(204).end() : notFound(res)
)));

app.get('/api/tours', handle((req, res) => res.json(store.listTours())));
app.post('/api/tours', handle((req, res) => res.status(201).json(store.createTour(req.body || {}))));
app.put('/api/tours/:id', handle((req, res) => {
  const tour = store.updateTour(req.params.id, req.body || {});
  return tour ? res.json(tour) : notFound(res);
}));
app.delete('/api/tours/:id', handle((req, res) => (
  store.deleteTour(req.params.id) ? res.status(204).end() : notFound(res)
)));

// ---------- Aufgabe 7: KI-Reiseführer:in (Streaming) ----------
app.post('/api/pois/:id/story', async (req, res) => {
  const poi = store.listPois().find((p) => p.id === req.params.id);
  if (!poi) return notFound(res);
  const category = store.categories().find((c) => c.id === poi.categoryId);
  const abort = new AbortController();
  res.on('close', () => abort.abort()); // Fenster geschlossen → Anfrage an die KI abbrechen
  let started = false;
  try {
    await ki.streamStory(poi, category, (text) => {
      if (!started) {
        started = true;
        res.status(200);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('X-Accel-Buffering', 'no');
      }
      res.write(text);
    }, abort.signal);
    if (!started) {
      if (res.writableEnded || abort.signal.aborted) return;
      return res.status(502).json({ error: 'Die KI hat keine Geschichte geliefert. Bitte erneut versuchen.' });
    }
    res.end();
  } catch (err) {
    if (started) {
      res.end('\n\n(Die Geschichte wurde leider unterbrochen.)');
    } else {
      if (!(err instanceof ki.KiError)) console.error(err);
      res.status(err.status || 502).json({ error: err instanceof ki.KiError ? err.message : 'Die Geschichte konnte nicht erzeugt werden.' });
    }
  }
});

// ---------- Aufgabe 8: Sprachausgabe ----------
app.post('/api/tts', async (req, res) => {
  try {
    const wav = await tts.speak((req.body || {}).text);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.end(wav);
  } catch (err) {
    if (!(err instanceof tts.TtsError)) console.error(err);
    res.status(err.status || 500).json({ error: err instanceof tts.TtsError ? err.message : 'Die Sprachausgabe ist fehlgeschlagen.' });
  }
});

// Port 3000 wie im Starter-Projekt (docker-compose leitet ihn nach außen weiter)
if (require.main === module) {
  app.listen(3000, '0.0.0.0', () => console.log('Server läuft auf Port 3000'));
}
module.exports = app;
