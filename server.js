const express = require('express');
const path = require('path');
const config = require('./config');
const store = require('./store');

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.render('index', { config });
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

// Port 3000 wie im Starter-Projekt (docker-compose leitet ihn nach außen weiter)
if (require.main === module) {
  app.listen(3000, '0.0.0.0', () => console.log('Server läuft auf Port 3000'));
}
module.exports = app;
