// Speichert alle Daten der App in einer JSON-Datei.
// DATA_DIR zeigt im Docker-Container auf das Volume (z. B. /app/data).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'db.json');

const DEFAULT_CATEGORIES = [
  { id: 'sehenswuerdigkeit', name: 'Sehenswürdigkeit', color: '#d6336c', icon: '🏛️' },
  { id: 'park', name: 'Park & Natur', color: '#2f9e44', icon: '🌳' },
  { id: 'restaurant', name: 'Restaurant', color: '#e8590c', icon: '🍽️' },
  { id: 'cafe', name: 'Café', color: '#a0522d', icon: '☕' },
  { id: 'kultur', name: 'Kultur', color: '#7048e8', icon: '🎭' },
  { id: 'bildung', name: 'Bildung', color: '#1c7ed6', icon: '🎓' },
  { id: 'sport', name: 'Sport & Freizeit', color: '#0c8599', icon: '⚽' },
  { id: 'sonstiges', name: 'Sonstiges', color: '#495057', icon: '📍' },
];
const DEFAULT_CATEGORY = 'sonstiges';
const MODES = ['foot', 'bike', 'car'];

let db = null;

function load() {
  if (db) return db;
  try {
    db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    db = {};
  }
  db.pois = Array.isArray(db.pois) ? db.pois : [];
  db.tours = Array.isArray(db.tours) ? db.tours : [];
  db.categories = Array.isArray(db.categories) && db.categories.length ? db.categories : DEFAULT_CATEGORIES;
  // Alte POIs ohne (gültige) Kategorie bekommen die Standardkategorie
  const ids = new Set(db.categories.map((c) => c.id));
  db.pois.forEach((p) => { if (!ids.has(p.categoryId)) p.categoryId = DEFAULT_CATEGORY; });
  save();
  return db;
}

function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE); // atomar ersetzen
}

class ValidationError extends Error {}

function str(v, max = 2000) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function cleanPoi(input) {
  const d = load();
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  const title = str(input.title, 120);
  if (!title) throw new ValidationError('Bitte einen Titel angeben.');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new ValidationError('Ungültige Position.');
  }
  const categoryId = d.categories.some((c) => c.id === input.categoryId) ? input.categoryId : DEFAULT_CATEGORY;
  return {
    title,
    description: str(input.description),
    address: str(input.address, 300),
    author: str(input.author, 80),
    categoryId,
    lat,
    lng,
  };
}

function cleanTour(input) {
  const d = load();
  const name = str(input.name, 120);
  if (!name) throw new ValidationError('Bitte einen Namen für die Tour angeben.');
  const mode = MODES.includes(input.mode) ? input.mode : 'foot';
  const known = new Set(d.pois.map((p) => p.id));
  const poiIds = Array.isArray(input.poiIds) ? input.poiIds.filter((id) => known.has(id)) : [];
  if (poiIds.length < 2) throw new ValidationError('Eine Tour braucht mindestens zwei Orte.');
  return { name, mode, poiIds };
}

const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

module.exports = {
  ValidationError,
  categories: () => load().categories,
  listPois: () => load().pois,
  createPoi(input) {
    const poi = { id: id(), ...cleanPoi(input), createdAt: now(), updatedAt: now() };
    load().pois.push(poi);
    save();
    return poi;
  },
  updatePoi(poiId, input) {
    const poi = load().pois.find((p) => p.id === poiId);
    if (!poi) return null;
    Object.assign(poi, cleanPoi(input), { updatedAt: now() });
    save();
    return poi;
  },
  deletePoi(poiId) {
    const d = load();
    const before = d.pois.length;
    d.pois = d.pois.filter((p) => p.id !== poiId);
    if (d.pois.length === before) return false;
    // Gelöschter Ort verschwindet auch aus allen Touren
    d.tours.forEach((t) => { t.poiIds = t.poiIds.filter((x) => x !== poiId); });
    save();
    return true;
  },
  listTours: () => load().tours,
  createTour(input) {
    const tour = { id: id(), ...cleanTour(input), createdAt: now(), updatedAt: now() };
    load().tours.push(tour);
    save();
    return tour;
  },
  updateTour(tourId, input) {
    const tour = load().tours.find((t) => t.id === tourId);
    if (!tour) return null;
    Object.assign(tour, cleanTour(input), { updatedAt: now() });
    save();
    return tour;
  },
  deleteTour(tourId) {
    const d = load();
    const before = d.tours.length;
    d.tours = d.tours.filter((t) => t.id !== tourId);
    if (d.tours.length === before) return false;
    save();
    return true;
  },
};
