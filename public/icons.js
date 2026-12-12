/* Einheitliche Linien-Icons (24×24, Strichstärke 2) statt Emojis.
   ICON(name, größe) liefert ein SVG als Text; data-icon="name" in HTML wird beim Laden ersetzt. */
(() => {
  const P = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    filter: '<path d="M4 5h16l-6 7.5V19l-4 2v-8.5z"/>',
    route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H16"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    landmark: '<path d="M3 21h18M5 18V11M9.5 18V11M14.5 18V11M19 18V11M3 8.5 12 3l9 5.5z"/><path d="M4 18h16"/>',
    tree: '<path d="M12 22v-5"/><path d="M12 2 6.5 9H9l-4 6h14l-4-6h2.5z"/>',
    utensils: '<path d="M6 2v7a2 2 0 0 0 4 0V2M8 11v11"/><path d="M18 22V2c-2.2 1.5-3 4.5-3 8v3h3"/>',
    coffee: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 2.5v3M12 2.5v3"/>',
    music: '<circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/><path d="M9 18V5l11-2v13"/>',
    cap: '<path d="M2 9.5 12 5l10 4.5L12 14z"/><path d="M6 11.5V16c3 2.3 9 2.3 12 0v-4.5M22 9.5V15"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6c3.4 3.4 3.4 9.4 0 12.8M18.4 5.6c-3.4 3.4-3.4 9.4 0 12.8"/>',
    pin: '<path d="M12 21.5s-7-6.3-7-12a7 7 0 0 1 14 0c0 5.7-7 12-7 12z"/><circle cx="12" cy="9.5" r="2.5"/>',
    sparkles: '<path d="m11 3 1.8 4.9L17.5 9.8l-4.7 1.9L11 16.5l-1.8-4.8L4.5 9.8l4.7-1.9z"/><path d="m18.5 14 .8 2.1 2.2.9-2.2.9-.8 2.1-.8-2.1-2.2-.9 2.2-.9z"/>',
    speaker: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    trash: '<path d="M4 7h16M9.5 7V4h5v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    navigate: '<path d="M3 11 21 3l-8 18-2-8z"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    loader: '<path d="M12 3a9 9 0 1 0 9 9"/>',
  };
  window.ICON = (name, size = 20) =>
    `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.pin}</svg>`;
  // Icons für die Kategorien (Kategorie-ID → Icon)
  window.CAT_ICON = {
    sehenswuerdigkeit: 'landmark', park: 'tree', restaurant: 'utensils', cafe: 'coffee',
    kultur: 'music', bildung: 'cap', sport: 'ball', sonstiges: 'pin',
  };
  const fill = () => document.querySelectorAll('[data-icon]').forEach((el) => {
    el.insertAdjacentHTML('afterbegin', window.ICON(el.dataset.icon, Number(el.dataset.size) || 20));
    el.removeAttribute('data-icon');
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill();
})();
