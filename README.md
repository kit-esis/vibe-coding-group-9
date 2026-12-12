# Meine StadtApp – Karlsruhe

WI 1, Assignment 2 (KIT, WS 2026/27). Baseline mit den Aufgaben 1–6:

1. **Landkarte** – Leaflet + OpenStreetMap, auf Karlsruhe zentriert, mobil nutzbar
2. **Points of Interest** – „Neuer POI“, Stelle auf der Karte wählen, Adresse wird über Nominatim vorausgefüllt; bearbeiten und löschen (mit Sicherheitsabfrage)
3. **Kategorien & Filter** – Name, Farbe, Icon; Marker in Kategoriefarbe; Filter in der Navigationsleiste
4. **Liste & Suche** – ausklappbare Liste; Suche nach eigenen Orten (live) und Adressen (Enter, Nominatim), getrennt angezeigt
5. **Routenplanung** – „Route hierher“ vom eigenen Standort, zu Fuß / Fahrrad / Auto über OSRM (routing.openstreetmap.de), mit Entfernung und Dauer
6. **Touren** – mindestens zwei POIs, Reihenfolge änderbar, nummerierte Anzeige mit Route, Gesamtentfernung und Dauer; bearbeiten und löschen

## Technik
- Server: Node.js, Express, EJS (`server.js`, `views/index.ejs`)
- Daten: JSON-Datei `data/db.json` (im Container `/app/data`, dort liegt das Docker-Volume aus `docker-compose.yml`, die Daten bleiben bei neuen Versionen erhalten)
- Deployment: unverändert aus dem Starter-Projekt (`Dockerfile`, `docker-compose.yml`, `.github/workflows/deploy.yml`)
- Browser: `public/app.js`, `public/style.css`

## Andere Stadt
In `config.js` Name, Mittelpunkt und Suchbereich ändern.

## Lokal starten
```
npm install
npm start      # http://localhost:3000
```
Hinweis: Die Standortabfrage für Routen funktioniert im Browser nur über HTTPS oder auf localhost.
