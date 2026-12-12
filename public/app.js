/* Meine StadtApp – Logik im Browser
 * Aufgaben 1–6: Karte, POIs, Kategorien & Filter, Liste & Suche, Routenplanung, Touren
 */
(() => {
  'use strict';

  const CFG = window.APP_CONFIG;
  const NOMINATIM = 'https://nominatim.openstreetmap.org';
  const OSRM = {
    foot: 'https://routing.openstreetmap.de/routed-foot/route/v1/driving/',
    bike: 'https://routing.openstreetmap.de/routed-bike/route/v1/driving/',
    car: 'https://routing.openstreetmap.de/routed-car/route/v1/driving/',
  };
  const MODE_LABEL = { foot: 'zu Fuß', bike: 'mit dem Fahrrad', car: 'mit dem Auto' };
  const MODE_SHORT = { foot: 'Zu Fuß', bike: 'Fahrrad', car: 'Auto' };
  const catIcon = (c, size = 18) => ICON(CAT_ICON[c.id] || 'pin', size);

  // ---------- Zustand ----------
  const state = {
    categories: [],
    pois: [],
    tours: [],
    hiddenCats: new Set(),
    picking: false,          // wartet auf Klick für neuen POI
    editingPoi: null,        // POI, der gerade bearbeitet wird (oder neuer Entwurf)
    tourEdit: null,          // { tour|null, stops: [poiId] }
    active: null,            // { type: 'poi', target } | { type: 'tour', tour }
    mode: 'foot',
    position: null,
    sheetPoi: null,          // Ort, dessen Detailkarte offen ist
  };

  // ---------- Hilfsfunktionen ----------
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const show = (id) => $('#' + id).classList.remove('hidden');
  const hide = (id) => $('#' + id).classList.add('hidden');
  const catById = (id) => state.categories.find((c) => c.id === id) || state.categories[state.categories.length - 1];
  const poiById = (id) => state.pois.find((p) => p.id === id);

  function fmtDist(m) { return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`; }
  function fmtDur(s) {
    const min = Math.max(1, Math.round(s / 60));
    if (min < 60) return `${min} Min.`;
    return `${Math.floor(min / 60)} Std. ${min % 60} Min.`;
  }

  let hintTimer;
  function hint(text, ms = 3500) {
    const h = $('#hint');
    h.textContent = text;
    h.classList.remove('hidden');
    clearTimeout(hintTimer);
    if (ms) hintTimer = setTimeout(() => h.classList.add('hidden'), ms);
  }

  async function api(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Fehler ${res.status}`);
    return data;
  }

  async function loadData() {
    const [categories, pois, tours] = await Promise.all([
      api('GET', '/api/categories'), api('GET', '/api/pois'), api('GET', '/api/tours'),
    ]);
    Object.assign(state, { categories, pois, tours });
  }

  // Sicherheitsabfrage
  function confirmDialog(text) {
    return new Promise((resolve) => {
      $('#confirm-text').textContent = text;
      show('confirm-modal');
      const done = (ok) => { hide('confirm-modal'); $('#confirm-yes').onclick = $('#confirm-no').onclick = null; resolve(ok); };
      $('#confirm-yes').onclick = () => done(true);
      $('#confirm-no').onclick = () => done(false);
    });
  }

  // ---------- Aufgabe 1: Karte ----------
  const map = L.map('map', { zoomControl: true }).setView(CFG.center, CFG.zoom);
  // OpenStreetMap-Standardkarte (frei nutzbar, ohne API-Key)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende',
  }).addTo(map);
  map.zoomControl.setPosition('bottomright');

  const poiLayer = L.layerGroup().addTo(map);
  const routeLayer = L.layerGroup().addTo(map);
  const searchLayer = L.layerGroup().addTo(map);

  // ---------- Aufgabe 2 & 3: POIs mit Kategorien ----------
  function poiIcon(poi) {
    const c = catById(poi.categoryId);
    const selected = (state.tourEdit && state.tourEdit.stops.includes(poi.id)) || state.sheetPoi === poi.id ? ' selected' : '';
    return L.divIcon({
      className: '',
      html: `<div class="poi-marker${selected}" style="--c:${esc(c.color)};background:${esc(c.color)}">${catIcon(c, 16)}</div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 41],
      popupAnchor: [0, -36],
    });
  }

  const visiblePois = () => state.pois.filter((p) => !state.hiddenCats.has(p.categoryId));

  // Detailkarte: am Handy als Bottom-Sheet, am Laptop als Karte links oben
  function openSheet(node) {
    const body = $('#sheet-body');
    body.innerHTML = '';
    body.appendChild(node);
    const sh = $('#sheet');
    sh.classList.remove('hidden');
    sh.scrollTop = 0;
  }
  // keepPin = true: Suchergebnis-Pin bleibt (z. B. während einer Route dorthin)
  function closeSheet(keepPin) {
    hide('sheet');
    state.sheetPoi = null;
    if (state.sheetAddress && keepPin !== true) searchLayer.clearLayers();
    state.sheetAddress = false;
  }
  $('#sheet-close').onclick = closeSheet;

  function popupContent(poi) {
    const c = catById(poi.categoryId);
    const node = el(`
      <article class="detail">
        <div class="detail-head" style="--c:${esc(c.color)}">
          <span class="detail-icon">${catIcon(c, 26)}</span>
          <div>
            <div class="cat">${esc(c.name)}</div>
            <h3>${esc(poi.title)}</h3>
          </div>
        </div>
        ${poi.description ? `<p class="desc">${esc(poi.description).replace(/\n/g, '<br>')}</p>` : ''}
        <dl class="facts">
          ${poi.address ? `<div><dt>Adresse</dt><dd>${esc(poi.address)}</dd></div>` : ''}
          ${poi.author ? `<div><dt>Eingetragen von</dt><dd>${esc(poi.author)}</dd></div>` : ''}
        </dl>
        <div class="detail-actions">
          <button class="btn primary" data-act="route">${ICON('navigate', 18)}Route hierher</button>
          <button class="btn story-btn" data-act="story">${ICON('sparkles', 18)}Geschichte erzählen</button>
          <button class="btn" data-act="edit">${ICON('edit', 17)}Bearbeiten</button>
          <button class="btn ghost-danger" data-act="delete">${ICON('trash', 17)}Löschen</button>
        </div>
      </article>`);
    node.querySelector('[data-act=route]').onclick = () => routeTo({ lat: poi.lat, lng: poi.lng, name: poi.title });
    node.querySelector('[data-act=edit]').onclick = () => { closeSheet(); openPoiForm(poi); };
    node.querySelector('[data-act=delete]').onclick = () => deletePoi(poi);
    node.querySelector('[data-act=story]').onclick = () => tellStory(poi);
    return node;
  }

  function openPoiPopup(poi, pan = true) {
    if (state.sheetAddress) { searchLayer.clearLayers(); state.sheetAddress = false; }
    state.sheetPoi = poi.id;
    openSheet(popupContent(poi));
    if (pan) map.panTo([poi.lat, poi.lng]);
    renderMarkers();
  }

  function renderMarkers() {
    poiLayer.clearLayers();
    visiblePois().forEach((poi) => {
      const m = L.marker([poi.lat, poi.lng], { icon: poiIcon(poi), title: poi.title, riseOnHover: true });
      m.on('click', () => {
        if (state.tourEdit) return addTourStop(poi.id);
        openPoiPopup(poi);
      });
      m.addTo(poiLayer);
    });
  }

  function renderAll() {
    renderMarkers();
    renderList();
    renderFilter();
  }

  // Neuen POI anlegen: Button → Stelle auf der Karte wählen → Formular
  function startPicking() {
    if (state.tourEdit) return hint('Bitte zuerst die Tour speichern oder abbrechen.');
    state.picking = true;
    document.body.classList.add('map-picking');
    $('#btn-new-poi').classList.add('active');
    hint('Tippe auf die Stelle auf der Karte, an der der neue Ort liegt. (Esc = abbrechen)', 0);
  }
  function stopPicking() {
    state.picking = false;
    document.body.classList.remove('map-picking');
    $('#btn-new-poi').classList.remove('active');
    hide('hint');
  }

  map.on('click', (e) => {
    if (!state.picking) {
      if (!$('#sheet').classList.contains('hidden')) { closeSheet(); renderMarkers(); }
      return;
    }
    stopPicking();
    openPoiForm({ lat: e.latlng.lat, lng: e.latlng.lng });
  });

  async function reverseGeocode(lat, lng) {
    const url = `${NOMINATIM}/reverse?format=jsonv2&accept-language=de&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Adresse nicht gefunden');
    const d = await res.json();
    const a = d.address || {};
    const street = [a.road || a.pedestrian || a.footway || a.path, a.house_number].filter(Boolean).join(' ');
    const town = [a.postcode, a.city || a.town || a.village].filter(Boolean).join(' ');
    return [street, town].filter(Boolean).join(', ') || d.display_name || '';
  }

  function fillCategorySelect(selected) {
    $('#poi-category').innerHTML = state.categories
      .map((c) => `<option value="${esc(c.id)}"${c.id === selected ? ' selected' : ''}>${esc(c.name)}</option>`)
      .join('');
  }

  function openPoiForm(poi) {
    const isNew = !poi.id;
    state.editingPoi = poi;
    const f = $('#poi-form');
    f.reset();
    $('#poi-form-title').textContent = isNew ? 'Neuer POI' : 'POI bearbeiten';
    $('#poi-form-error').textContent = '';
    fillCategorySelect(poi.categoryId || state.categories[0].id);
    f.elements.title.value = poi.title || '';
    f.elements.description.value = poi.description || '';
    f.elements.address.value = poi.address || '';
    f.elements.author.value = poi.author || localStorageGet('author') || '';
    show('poi-modal');
    f.elements.title.focus();
    if (isNew) {
      f.elements.address.placeholder = 'Adresse wird ermittelt …';
      reverseGeocode(poi.lat, poi.lng)
        .then((addr) => { if (state.editingPoi === poi && !f.elements.address.value) f.elements.address.value = addr; })
        .catch(() => { f.elements.address.placeholder = 'Adresse konnte nicht ermittelt werden'; });
    }
  }

  $('#poi-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const poi = state.editingPoi;
    const body = {
      title: f.elements.title.value,
      categoryId: f.elements.categoryId.value,
      description: f.elements.description.value,
      address: f.elements.address.value,
      author: f.elements.author.value,
      lat: poi.lat,
      lng: poi.lng,
    };
    try {
      const saved = poi.id ? await api('PUT', `/api/pois/${poi.id}`, body) : await api('POST', '/api/pois', body);
      localStorageSet('author', body.author);
      hide('poi-modal');
      state.editingPoi = null;
      await loadData();
      state.hiddenCats.delete(saved.categoryId); // neuen Ort sichtbar machen
      renderAll();
      refreshActive();
      openPoiPopup(saved);
      hint(poi.id ? 'Ort gespeichert.' : 'Neuer Ort angelegt.');
    } catch (err) {
      $('#poi-form-error').textContent = err.message;
    }
  });

  async function deletePoi(poi) {
    const ok = await confirmDialog(`„${poi.title}“ wirklich löschen? Der Ort wird auch aus allen Touren entfernt.`);
    if (!ok) return;
    try {
      await api('DELETE', `/api/pois/${poi.id}`);
      closeSheet();
      await loadData();
      renderAll();
      renderTourList();
      refreshActive();
      hint('Ort gelöscht.');
    } catch (err) {
      hint(err.message);
    }
  }

  // ---------- Aufgabe 3: Filter ----------
  function renderFilter() {
    $('#filter-list').innerHTML = state.categories.map((c) => {
      const n = state.pois.filter((p) => p.categoryId === c.id).length;
      return `<label><input type="checkbox" value="${esc(c.id)}" ${state.hiddenCats.has(c.id) ? '' : 'checked'}>
        <span class="fic" style="--c:${esc(c.color)}">${catIcon(c, 15)}</span>${esc(c.name)} <span class="muted">(${n})</span></label>`;
    }).join('');
  }
  $('#filter-list').addEventListener('change', (e) => {
    if (e.target.checked) state.hiddenCats.delete(e.target.value);
    else state.hiddenCats.add(e.target.value);
    renderMarkers();
    renderList();
    updateFilterButton();
  });
  $('#filter-all').onclick = () => { state.hiddenCats.clear(); renderAll(); updateFilterButton(); };
  $('#filter-none').onclick = () => { state.categories.forEach((c) => state.hiddenCats.add(c.id)); renderAll(); updateFilterButton(); };
  function updateFilterButton() {
    $('#btn-filter').classList.toggle('active', state.hiddenCats.size > 0);
  }

  // ---------- Aufgabe 4: Liste ----------
  function renderList() {
    const list = visiblePois().slice().sort((a, b) => a.title.localeCompare(b.title, 'de'));
    $('#poi-count').textContent = `(${list.length})`;
    $('#poi-list').innerHTML = list.length
      ? list.map((p) => {
        const c = catById(p.categoryId);
        return `<li><button data-id="${esc(p.id)}"><span class="ic" style="--c:${esc(c.color)}">${catIcon(c, 18)}</span><span>
          <div class="t">${esc(p.title)}</div>
          <div class="s" style="color:${esc(c.color)}">${esc(c.name)}</div>
          ${p.address ? `<div class="s">${esc(p.address)}</div>` : ''}</span></button></li>`;
      }).join('')
      : '<li class="muted" style="padding:.5rem 0">Noch keine Orte. Lege mit „Neuer POI“ den ersten an.</li>';
  }
  $('#poi-list').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]');
    if (!b) return;
    focusPoi(poiById(b.dataset.id));
    if (window.innerWidth < 760) hide('sidebar');
  });

  function focusPoi(poi) {
    if (!poi) return;
    map.flyTo([poi.lat, poi.lng], Math.max(map.getZoom(), 16), { duration: 0.6 });
    openPoiPopup(poi, false);
  }

  // ---------- Aufgabe 4: Suche ----------
  let lastAddressResults = null;
  let lastAddressQuery = '';

  function matchPois(q) {
    const s = q.toLowerCase();
    return state.pois.filter((p) => [p.title, p.description, p.address].some((v) => (v || '').toLowerCase().includes(s))).slice(0, 8);
  }

  function renderSearch(q) {
    const box = $('#search-results');
    if (!q) { box.classList.add('hidden'); return; }
    const pois = matchPois(q);
    let html = '<h3>Meine Orte</h3>';
    html += pois.length
      ? pois.map((p) => `<button type="button" data-poi="${esc(p.id)}"><span class="fic" style="--c:${esc(catById(p.categoryId).color)}">${catIcon(catById(p.categoryId), 14)}</span>${esc(p.title)}</button>`).join('')
      : '<div class="empty">Keine passenden Orte.</div>';
    html += '<h3>Adressen</h3>';
    if (lastAddressResults && lastAddressQuery === q) {
      html += lastAddressResults.length
        ? lastAddressResults.map((r, i) => `<button type="button" data-addr="${i}"><span class="fic" style="--c:#475569">${ICON('pin', 14)}</span>${esc(r.label)}</button>`).join('')
        : '<div class="empty">Keine Adressen gefunden.</div>';
    } else {
      html += '<div class="empty">Enter drücken oder 🔍 tippen, um Adressen zu suchen.</div>';
    }
    box.innerHTML = html;
    box.classList.remove('hidden');
  }

  async function searchAddresses(q) {
    // Nominatim nur beim Absenden abfragen (Nutzungsrichtlinie: keine Live-Autovervollständigung)
    const url = `${NOMINATIM}/search?format=jsonv2&accept-language=de&limit=6&bounded=1&viewbox=${CFG.viewbox}&q=${encodeURIComponent(q)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Adresssuche fehlgeschlagen');
    const data = await res.json();
    return data.map((r) => ({
      lat: parseFloat(r.lat),
      lng: parseFloat(r.lon),
      label: r.display_name.split(', ').slice(0, 3).join(', '),
      name: r.name || r.display_name.split(',')[0],
    }));
  }

  $('#search-input').addEventListener('input', (e) => renderSearch(e.target.value.trim()));
  $('#search-input').addEventListener('focus', (e) => renderSearch(e.target.value.trim()));
  $('#search-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('#search-input').value.trim();
    if (!q) return;
    try {
      lastAddressResults = await searchAddresses(q);
      lastAddressQuery = q;
    } catch (err) {
      lastAddressResults = [];
      lastAddressQuery = q;
      hint(err.message);
    }
    renderSearch(q);
  });
  $('#search-results').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $('#search-results').classList.add('hidden');
    if (b.dataset.poi) {
      const poi = poiById(b.dataset.poi);
      if (state.hiddenCats.has(poi.categoryId)) { state.hiddenCats.delete(poi.categoryId); renderAll(); updateFilterButton(); }
      focusPoi(poi);
    } else {
      showAddress(lastAddressResults[Number(b.dataset.addr)]);
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#search-form')) $('#search-results').classList.add('hidden');
  });

  function showAddress(r) {
    searchLayer.clearLayers();
    const content = () => {
      const node = el(`<article class="detail">
        <div class="detail-head" style="--c:#475569"><span class="detail-icon">${ICON('pin', 26)}</span>
          <div><div class="cat">Adresse</div><h3>${esc(r.name)}</h3></div></div>
        <p class="desc">${esc(r.label)}</p>
        <div class="detail-actions"><button class="btn primary">${ICON('navigate', 18)}Route hierher</button></div></article>`);
      node.querySelector('button').onclick = () => routeTo({ lat: r.lat, lng: r.lng, name: r.name });
      return node;
    };
    L.marker([r.lat, r.lng], {
      icon: L.divIcon({ className: '', html: `<div class="poi-marker address" style="background:#334155">${ICON('pin', 16)}</div>`, iconSize: [34, 34], iconAnchor: [17, 41] }),
    }).on('click', () => { openSheet(content()); state.sheetAddress = true; }).addTo(searchLayer);
    map.flyTo([r.lat, r.lng], 17, { duration: 0.6 });
    state.sheetPoi = null;
    openSheet(content());
    state.sheetAddress = true;
  }

  // ---------- Aufgabe 5: Routenplanung ----------
  function getPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('Dein Browser unterstützt keine Standortabfrage.'));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve([p.coords.latitude, p.coords.longitude]),
        (err) => reject(new Error(err.code === 1
          ? 'Standortzugriff wurde verweigert. Erlaube ihn in den Browser- bzw. Systemeinstellungen, um eine Route zu berechnen.'
          : 'Dein Standort konnte nicht ermittelt werden. Bitte später erneut versuchen.')),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
      );
    });
  }

  async function osrmRoute(points, mode) {
    const coords = points.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(';');
    const res = await fetch(`${OSRM[mode]}${coords}?overview=full&geometries=geojson`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.code !== 'Ok' || !data.routes || !data.routes.length) {
      throw new Error('Es konnte keine Route berechnet werden.');
    }
    const r = data.routes[0];
    return { distance: r.distance, duration: r.duration, line: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]) };
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('#route-modes button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  }
  $('#route-modes').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b || b.dataset.mode === state.mode) return;
    setMode(b.dataset.mode);
    refreshActive();
  });

  function routeTo(target) {
    closeSheet(true);
    renderMarkers();
    state.active = { type: 'poi', target };
    refreshActive();
  }

  function clearActive() {
    state.active = null;
    routeLayer.clearLayers();
    searchLayer.clearLayers(); // Pin aus der Adresssuche verschwindet mit der Route
    hide('route-panel');
  }
  $('#route-close').onclick = clearActive;

  let routeRequest = 0;
  async function refreshActive() {
    const a = state.active;
    if (!a) return;
    const req = ++routeRequest;
    routeLayer.clearLayers();
    show('route-panel');
    const info = $('#route-info');
    info.textContent = 'Route wird berechnet …';

    try {
      let points;
      if (a.type === 'poi') {
        $('#route-title').textContent = `Route zu ${a.target.name}`;
        state.position = await getPosition();
        points = [state.position, [a.target.lat, a.target.lng]];
        L.circleMarker(state.position, { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 })
          .bindTooltip('Dein Standort').addTo(routeLayer);
      } else {
        const tour = state.tours.find((t) => t.id === a.tour.id);
        if (!tour) return clearActive();
        a.tour = tour;
        $('#route-title').textContent = `Tour: ${tour.name}`;
        const stops = tour.poiIds.map(poiById).filter(Boolean);
        stops.forEach((p, i) => {
          L.marker([p.lat, p.lng], {
            icon: L.divIcon({ className: '', html: `<div class="tour-num">${i + 1}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
            zIndexOffset: 1000,
          }).on('click', () => openPoiPopup(p)).bindTooltip(`${i + 1}. ${p.title}`).addTo(routeLayer);
        });
        if (stops.length < 2) {
          info.innerHTML = 'Diese Tour hat weniger als zwei Orte. Bitte bearbeite sie unter „Touren“.';
          return;
        }
        points = stops.map((p) => [p.lat, p.lng]);
      }

      const r = await osrmRoute(points, state.mode);
      if (req !== routeRequest) return; // veraltete Anfrage
      const line = L.polyline(r.line, { color: '#2563eb', weight: 6, opacity: 0.8 }).addTo(routeLayer);
      line.bringToBack();
      map.fitBounds(line.getBounds(), { padding: [40, 40] });
      const extra = a.type === 'tour'
        ? `<div class="muted">${a.tour.poiIds.length} Stationen · empfohlen: ${MODE_SHORT[a.tour.mode]}</div>`
        : '';
      info.innerHTML = `<strong>${fmtDist(r.distance)}</strong> · ca. <strong>${fmtDur(r.duration)}</strong> ${MODE_LABEL[state.mode]}${extra}`;
    } catch (err) {
      if (req === routeRequest) info.textContent = err.message;
    }
  }

  // ---------- Aufgabe 6: Touren ----------
  function renderTourList() {
    $('#tour-list').innerHTML = state.tours.length
      ? state.tours.map((t) => `
        <li data-id="${esc(t.id)}">
          <div class="info" data-act="show">
            <div class="t">${esc(t.name)}</div>
            <div class="s">${MODE_SHORT[t.mode]} · ${t.poiIds.length} Orte</div>
          </div>
          <button class="icon-btn" data-act="edit" title="Bearbeiten">✏️</button>
          <button class="icon-btn" data-act="delete" title="Löschen">🗑️</button>
        </li>`).join('')
      : '<li class="empty">Noch keine Touren vorhanden.</li>';
  }

  $('#tour-list').addEventListener('click', async (e) => {
    const li = e.target.closest('li[data-id]');
    const act = e.target.closest('[data-act]');
    if (!li || !act) return;
    const tour = state.tours.find((t) => t.id === li.dataset.id);
    if (act.dataset.act === 'show') {
      hide('tours-modal');
      closeSheet();
      setMode(tour.mode);
      state.active = { type: 'tour', tour };
      refreshActive();
    } else if (act.dataset.act === 'edit') {
      hide('tours-modal');
      openTourEditor(tour);
    } else if (act.dataset.act === 'delete') {
      if (!(await confirmDialog(`Tour „${tour.name}“ wirklich löschen?`))) return;
      try {
        await api('DELETE', `/api/tours/${tour.id}`);
        if (state.active && state.active.type === 'tour' && state.active.tour.id === tour.id) clearActive();
        await loadData();
        renderTourList();
      } catch (err) { hint(err.message); }
    }
  });

  function openTourEditor(tour) {
    if (state.picking) stopPicking();
    clearActive();
    closeSheet();
    state.tourEdit = { tour, stops: tour ? tour.poiIds.filter((id) => poiById(id)) : [] };
    const f = $('#tour-form');
    f.reset();
    $('#tour-form-title').textContent = tour ? 'Tour bearbeiten' : 'Neue Tour';
    f.elements.name.value = tour ? tour.name : '';
    f.elements.mode.value = tour ? tour.mode : 'foot';
    $('#tour-form-error').textContent = '';
    show('tour-editor');
    renderStops();
    renderMarkers();
    hint('Tippe nacheinander auf die Orte, die zur Tour gehören.');
  }

  function closeTourEditor() {
    state.tourEdit = null;
    hide('tour-editor');
    renderMarkers();
  }
  $('#tour-cancel').onclick = closeTourEditor;

  function addTourStop(poiId) {
    const stops = state.tourEdit.stops;
    if (stops.includes(poiId)) return hint('Dieser Ort ist schon in der Tour.');
    stops.push(poiId);
    renderStops();
    renderMarkers();
  }

  function renderStops() {
    const stops = state.tourEdit.stops;
    $('#tour-stops').innerHTML = stops.length
      ? stops.map((id, i) => `
        <li data-i="${i}">
          <span class="num">${i + 1}</span>
          <span class="name">${esc(poiById(id).title)}</span>
          <button type="button" class="icon-btn" data-move="-1" title="Nach oben" ${i === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" class="icon-btn" data-move="1" title="Nach unten" ${i === stops.length - 1 ? 'disabled' : ''}>▼</button>
          <button type="button" class="icon-btn" data-remove title="Entfernen">✕</button>
        </li>`).join('')
      : '<li class="muted">Noch keine Orte ausgewählt.</li>';
  }

  $('#tour-stops').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-i]');
    const b = e.target.closest('button');
    if (!li || !b) return;
    const i = Number(li.dataset.i);
    const stops = state.tourEdit.stops;
    if (b.hasAttribute('data-remove')) stops.splice(i, 1);
    else {
      const j = i + Number(b.dataset.move);
      [stops[i], stops[j]] = [stops[j], stops[i]];
    }
    renderStops();
    renderMarkers();
  });

  $('#tour-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const { tour, stops } = state.tourEdit;
    if (stops.length < 2) { $('#tour-form-error').textContent = 'Bitte mindestens zwei Orte auswählen.'; return; }
    const body = { name: f.elements.name.value, mode: f.elements.mode.value, poiIds: stops };
    try {
      const saved = tour ? await api('PUT', `/api/tours/${tour.id}`, body) : await api('POST', '/api/tours', body);
      closeTourEditor();
      await loadData();
      renderTourList();
      setMode(saved.mode);
      state.active = { type: 'tour', tour: saved };
      refreshActive();
      hint('Tour gespeichert.');
    } catch (err) {
      $('#tour-form-error').textContent = err.message;
    }
  });

  // ---------- Aufgabe 7: KI-Reiseführer:in ----------
  const story = { controller: null, text: '', audio: null, audioUrl: null, loadingAudio: false };

  function setStoryButtons() {
    const ready = story.text.trim().length > 0 && !story.controller;
    const a = story.audio;
    $('#tts-play').disabled = !ready || story.loadingAudio || (a && !a.paused);
    $('#tts-play').innerHTML = story.loadingAudio
      ? `${ICON('loader', 18)}Stimme lädt …`
      : (a && a.currentTime > 0 && a.paused ? `${ICON('play', 18)}Weiter` : `${ICON('speaker', 18)}Vorlesen`);
    $('#tts-pause').disabled = !a || a.paused;
    $('#tts-stop').disabled = !a || (a.paused && a.currentTime === 0);
  }

  function resetAudio() {
    if (story.audio) { story.audio.pause(); story.audio = null; }
    if (story.audioUrl) { URL.revokeObjectURL(story.audioUrl); story.audioUrl = null; }
    story.loadingAudio = false;
  }

  function closeStory() {
    if (story.controller) story.controller.abort();
    story.controller = null;
    resetAudio();
    hide('story-panel');
  }
  $('#story-close').onclick = closeStory;

  async function tellStory(poi) {
    closeStory();
    closeSheet();
    renderMarkers();
    story.text = '';
    $('#story-title').textContent = poi.title;
    $('#story-error').textContent = '';
    const box = $('#story-text');
    box.textContent = '';
    box.classList.add('typing');
    show('story-panel');
    setStoryButtons();
    const controller = new AbortController();
    story.controller = controller;
    try {
      const res = await fetch(`/api/pois/${encodeURIComponent(poi.id)}/story`, { method: 'POST', signal: controller.signal });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Fehler ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        story.text += decoder.decode(value, { stream: true });
        box.textContent = story.text.replace(/^\s+/, '');
        box.scrollTop = box.scrollHeight;
      }
      story.text += decoder.decode();
      box.textContent = story.text.trim();
    } catch (err) {
      if (controller.signal.aborted) return;
      $('#story-error').textContent = err.message === 'Failed to fetch'
        ? 'Keine Verbindung zum Server. Bitte später erneut versuchen.'
        : err.message;
    } finally {
      if (story.controller === controller) {
        story.controller = null;
        box.classList.remove('typing');
        setStoryButtons();
      }
    }
  }

  // ---------- Aufgabe 8: Sprachausgabe ----------
  $('#tts-play').onclick = async () => {
    if (story.audio) { story.audio.play().catch(() => {}); return; }
    story.loadingAudio = true;
    $('#story-error').textContent = '';
    setStoryButtons();
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: story.text }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Fehler ${res.status}`);
      }
      if ($('#story-panel').classList.contains('hidden')) return; // inzwischen geschlossen
      story.audioUrl = URL.createObjectURL(await res.blob());
      const audio = new Audio(story.audioUrl);
      story.audio = audio;
      ['play', 'pause', 'ended', 'timeupdate'].forEach((ev) => audio.addEventListener(ev, setStoryButtons));
      audio.addEventListener('ended', () => { audio.currentTime = 0; setStoryButtons(); });
      story.loadingAudio = false;
      await audio.play();
    } catch (err) {
      $('#story-error').textContent = err.message.includes('play')
        ? 'Der Browser hat die Wiedergabe blockiert. Bitte noch einmal auf „Vorlesen“ tippen.'
        : err.message;
    } finally {
      story.loadingAudio = false;
      setStoryButtons();
    }
  };
  $('#tts-pause').onclick = () => { if (story.audio) story.audio.pause(); };
  $('#tts-stop').onclick = () => {
    if (!story.audio) return;
    story.audio.pause();
    story.audio.currentTime = 0;
    setStoryButtons();
  };

  // ---------- Navigationsleiste & Allgemeines ----------
  $('#btn-new-poi').onclick = () => (state.picking ? stopPicking() : startPicking());
  $('#btn-list').onclick = () => { $('#sidebar').classList.toggle('hidden'); setTimeout(() => map.invalidateSize(), 50); };
  $('#btn-filter').onclick = () => $('#filter-panel').classList.toggle('hidden');
  $('#btn-tours').onclick = () => {
    if (state.tourEdit) return hint('Bitte zuerst die Tour speichern oder abbrechen.');
    renderTourList();
    show('tours-modal');
  };
  $('#btn-new-tour').onclick = () => {
    if (state.pois.length < 2) return hint('Lege zuerst mindestens zwei Orte an.');
    hide('tours-modal');
    openTourEditor(null);
  };

  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]');
    if (!c) return;
    hide(c.dataset.close);
    if (c.dataset.close === 'sidebar') setTimeout(() => map.invalidateSize(), 50);
    if (c.dataset.close === 'poi-modal') state.editingPoi = null;
  });
  document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => {
    if (e.target === m && m.id !== 'confirm-modal') { m.classList.add('hidden'); if (m.id === 'poi-modal') state.editingPoi = null; }
  }));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (state.picking) stopPicking();
    if (!$('#sheet').classList.contains('hidden')) { closeSheet(); renderMarkers(); }
    ['poi-modal', 'tours-modal', 'filter-panel'].forEach(hide);
    $('#search-results').classList.add('hidden');
    if (!$('#confirm-modal').classList.contains('hidden')) $('#confirm-no').click();
  });

  function localStorageGet(k) { try { return localStorage.getItem('stadtapp.' + k); } catch (e) { return null; } }
  function localStorageSet(k, v) { try { localStorage.setItem('stadtapp.' + k, v); } catch (e) { /* egal */ } }

  // ---------- Start ----------
  loadData()
    .then(() => { renderAll(); renderTourList(); })
    .catch((err) => hint(`Daten konnten nicht geladen werden: ${err.message}`, 0));
})();
