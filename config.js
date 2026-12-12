// Stadt-Einstellungen. Für eine andere Stadt nur hier ändern
// (oder per Umgebungsvariablen CITY_NAME, CITY_LAT, CITY_LNG setzen).
module.exports = {
  cityName: process.env.CITY_NAME || 'Karlsruhe',
  center: [
    parseFloat(process.env.CITY_LAT || '49.0094'),
    parseFloat(process.env.CITY_LNG || '8.4037'),
  ],
  zoom: 13,
  // Suchbereich für Adressen (Nominatim): links, oben, rechts, unten
  viewbox: process.env.CITY_VIEWBOX || '8.27,49.09,8.55,48.94',
};
