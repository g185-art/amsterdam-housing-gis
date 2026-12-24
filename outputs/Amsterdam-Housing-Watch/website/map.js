import {t} from './messages.js';

// The bundled map is an EPSG:3857 rendering, not the source of building locations.
// Water, parks and drive network: © OpenStreetMap contributors, ODbL, 2026-08-12.
// github.com/EgehanYaglici/osm-etl-amsterdam/tree/a82e394b999ede402a176566dd8db0386b30f7ac/outputs/exports
const bounds = [[52.261538331275325, 4.71], [52.45, 5.07]];
const credit = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · ' +
  '<a href="https://www.geonames.org/">GeoNames</a> <a href="https://creativecommons.org/licenses/by/4.0/">CC BY</a>';

// GeoNames via cities.json 1.1.67 (CC BY 4.0), with shortened district names.
// These are label anchors only. Building pins always use the catalog coordinates.
const places = [
  ['Amsterdam', 52.37403, 4.88969], ['Noord', 52.39079, 4.90994],
  ['Oost', 52.35206, 4.93353], ['West', 52.37761, 4.86601],
  ['Zuid', 52.34691, 4.87683], ['Nieuw-West', 52.3565, 4.80636],
  ['Zuidoost', 52.3075, 4.97222], ['Diemen', 52.33964, 4.96256],
  ['Amstelveen', 52.30083, 4.86389], ['Badhoevedorp', 52.33723, 4.78523],
  ['Ouderkerk aan de Amstel', 52.29504, 4.90746], ['Jordaan', 52.37439, 4.88059],
  ['Duivendrecht', 52.32941, 4.93964], ['Dapperbuurt', 52.36222, 4.92798],
  ['Kadoelen', 52.4175, 4.90561], ['Abcoude', 52.2725, 4.96944]
];

function mapButton(L, map, position, path, title, action, withText = false) {
  const control = L.control({position});
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'ahi-locator';
  button.title = title;
  button.setAttribute('aria-label', title);
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('width', '18');
  icon.setAttribute('height', '18');
  icon.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS(icon.namespaceURI, 'path');
  shape.setAttribute('d', path);
  shape.setAttribute('stroke', 'currentColor');
  shape.setAttribute('stroke-width', '1.8');
  shape.setAttribute('fill', 'none');
  icon.append(shape);
  button.append(icon);
  if (withText) button.append(title);
  L.DomEvent.disableClickPropagation(button);
  button.addEventListener('click', action);
  control.onAdd = () => button;
  control.addTo(map);
  return button;
}

function overlaps(box, other) {
  return Math.abs(box.x - other.x) < (box.width + other.width) / 2 + 5 &&
    Math.abs(box.y - other.y) < (box.height + other.height) / 2 + 5;
}

export function createAtlasMap(element, onSelect) {
  const L = globalThis.L;
  if (!L || !element) return null;
  const map = L.map(element, {
    zoomControl: false, scrollWheelZoom: false, zoomSnap: 0.125,
    zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false,
    minZoom: 10, maxZoom: 15
  }).setView(places[0].slice(1), 12);
  L.control.scale({imperial: false}).addTo(map);
  L.control.zoom({position: 'bottomright', zoomInTitle: t('mapLarger'), zoomOutTitle: t('mapSmaller')}).addTo(map);
  const warning = element.parentElement.querySelector('#map-warning');
  function warn(key) {
    if (!warning) return;
    warning.hidden = !key;
    warning.textContent = key ? t(key) : '';
  }
  const overview = L.imageOverlay(new URL('./amsterdam-base.png', import.meta.url).href,
    bounds, {attribution: credit}).addTo(map);
  const labels = map.createPane('placeLabels');
  labels.style.pointerEvents = 'none';
  labels.style.zIndex = '410';
  const names = places.map(([name, lat, lng], i) => {
    const label = L.DomUtil.create('div', 'ahi-basename' + (i ? '' : ' city'), labels);
    label.textContent = name;
    label.style.position = 'absolute';
    label.setAttribute('aria-hidden', 'true');
    return {label, point: [lat, lng]};
  });
  const streets = L.tileLayer('https://service.pdok.nl/kadaster/brt-achtergrondkaart/wmts/v2_0/grijs/EPSG:3857/{matrix}/{x}/{y}.png', {
    matrix: data => String(data.z).padStart(2, '0'), minZoom: 9, maxZoom: 19,
    attribution: '© <a href="https://www.kadaster.nl/">Kadaster</a> · <a href="https://www.pdok.nl/">PDOK</a>'
  });
  let localError = false;
  let timeout;
  const layerButton = mapButton(L, map, 'topleft', 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
    t('mapDetailed'), () => switchLayer(!map.hasLayer(streets)), true);
  function switchLayer(useStreets) {
    clearTimeout(timeout);
    const title = t(useStreets ? 'mapOffline' : 'mapDetailed');
    layerButton.lastChild.textContent = title;
    layerButton.title = title;
    layerButton.setAttribute('aria-label', title);
    if (useStreets) {
      warn(null);
      map.setMaxZoom(19);
      streets.addTo(map);
    } else {
      streets.remove();
      map.setMaxZoom(15);
      overview.addTo(map);
      labels.hidden = false;
      layout();
      warn(localError ? 'mapError' : null);
    }
  }
  function tileFailure() {
    if (!map.hasLayer(streets)) return;
    switchLayer(false);
    warn(localError ? 'mapError' : 'mapLocal');
  }
  streets.on('loading', () => {
    clearTimeout(timeout);
    timeout = setTimeout(tileFailure, 9000);
  }).on('tileerror', tileFailure).on('load', () => {
    if (!map.hasLayer(streets)) return;
    clearTimeout(timeout);
    labels.hidden = true;
    overview.remove();
  });
  overview.on('error', () => {
    if (localError) return;
    localError = true;
    warn('mapError');
    if (!map.hasLayer(streets)) switchLayer(true);
  });

  const pins = L.layerGroup().addTo(map);
  const entries = new Map();
  let autoFit = true;
  let pendingPan;
  map.on('dragstart zoomstart', () => { autoFit = false; });
  let selected;
  let viewToRestore;
  function positionLabels(placed) {
    if (labels.hidden) return;
    const size = map.getSize();
    for (const {label, point} of names) {
      const p = map.latLngToLayerPoint(point);
      const box = {x: p.x, y: p.y, width: label.offsetWidth, height: label.offsetHeight};
      const screen = map.layerPointToContainerPoint(p);
      // Small cartographic offsets keep district labels legible beside pins.
      const dy = [0, -17, 17, -30].find(offset => {
        box.y = p.y + offset;
        return screen.y + offset > 14 && screen.y + offset < size.y - 32 &&
          !placed.some(item => overlaps(box, item));
      });
      label.style.visibility = dy === undefined ? 'hidden' : 'visible';
      if (dy !== undefined) {
        placed.push(box);
        L.DomUtil.setPosition(label, p.subtract([box.width / 2, box.height / 2 - dy]));
      }
    }
  }
  function layout() {
    const placed = [];
    // Pixel-only displacement: never modify or round source coordinates, even
    // when two residences share one address. Keep a leader to the true point.
    for (const {marker, tag, line} of entries.values()) {
      const point = map.latLngToLayerPoint(marker.getLatLng());
      const height = tag.offsetHeight;
      const box = {x: point.x, y: point.y - 5 - height / 2, width: tag.offsetWidth, height};
      let lift = 0;
      for (const other of [...placed].sort((a,b) => b.y - a.y)) {
        if (!overlaps(box, other)) continue;
        const shift = Math.ceil(box.y - other.y + (box.height + other.height) / 2 + 6);
        box.y -= shift;
        lift += shift;
      }
      placed.push(box);
      marker.getElement().style.marginTop = (-29 - lift) + 'px';
      // End a shared-address leader at the pin beneath, not across its face.
      const below = placed.find(item => item !== box && Math.abs(point.x - item.x) < item.width / 2 &&
        point.y >= item.y && point.y - item.y <= lift);
      const length = below ? Math.max(0, lift - (point.y - below.y + below.height / 2)) : lift;
      line.style.bottom = -length + 'px';
      line.style.setProperty('--lift', length + 'px');
    }
    positionLabels(placed);
  }
  function visible() {
    return element.clientWidth > 0 && element.clientHeight > 0;
  }
  function fit() {
    autoFit = true;
    pendingPan = null;
    if (!visible()) return;
    const points = Array.from(entries.values(), e => e.marker.getLatLng());
    if (!points.length) {
      map.setView(places[0].slice(1), 12, {animate:false, reset:true});
      autoFit = true;
      return;
    }
    map.fitBounds(points, {
      paddingTopLeft: [50, Math.min(78, element.clientHeight / 3)],
      paddingBottomRight: [50, Math.min(50, element.clientHeight / 5)],
      // This is a city overview. Leave surrounding districts in frame even
      // when a filter selects only a single address.
      maxZoom: map.hasLayer(streets) ? 15 : (element.clientWidth < 520 ? 12.5 : 13),
      animate: false, reset: true
    });
    autoFit = true;
  }
  mapButton(L, map, 'topright', 'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 0-16 0 8 8 0 1 0 16 0M14 12a2 2 0 1 0-4 0 2 2 0 1 0 4 0',
    t('mapFit'), fit);
  function select(id, {pan = true} = {}) {
    selected = id;
    for (const [key, {marker}] of entries) {
      const button = marker.getElement();
      button.classList.toggle('selected', key === id);
      button.setAttribute('aria-pressed', String(key === id));
      marker.setZIndexOffset(key === id ? 1000 : 0);
    }
    if (pan && entries.has(id)) {
      autoFit = false;
      if (visible()) map.panTo(entries.get(id).marker.getLatLng(), {animate: false});
      else pendingPan = id;
    }
  }
  function resize() {
    if (!visible()) return;
    map.invalidateSize({animate: false});
    if (viewToRestore) {
      map.setView(viewToRestore.center, viewToRestore.zoom, {animate: false, reset: true});
      autoFit = Boolean(viewToRestore.autoFit);
      viewToRestore = null;
    } else if (autoFit) fit();
    if (pendingPan) {
      select(pendingPan);
      pendingPan = null;
    }
    layout();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(element);
  map.on('moveend', () => {
    if (!visible()) return;
    map.panInsideBounds(bounds, {animate: false});
    layout();
  });
  return {
    update(buildings, selectedId = selected) {
      const previous = [...entries.keys()].sort().join(',');
      pins.clearLayers();
      entries.clear();
      for (const {building_id:id, latitude:lat, longitude:lng, name, signal, mapPrice} of buildings) {
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
        const label = document.createElement('span');
        const status = signal === 'confirmed' ? t('confirmedListing') : signal === 'hint' ? t('leadCheck') : '';
        label.textContent = status ? name + ' · ' + status : name;
        const tag = document.createElement('b');
        tag.textContent = mapPrice || '';
        tag.style.left = '50%';
        const line = document.createElement('i');
        line.style.left = '11px';
        const icon = L.divIcon({className: 'ahi-pin ' + (signal || ''), html: tag, iconSize: [24,24], iconAnchor: [12,29]});
        const marker = L.marker([lat,lng], {icon, title: label.textContent, alt: label.textContent})
          .bindTooltip(label).addTo(pins);
        const button = marker.getElement();
        button.prepend(line);
        button.dataset.buildingId = id;
        button.setAttribute('aria-label', [label.textContent, mapPrice].filter(Boolean).join(' · '));
        marker.on('click', () => onSelect(id));
        button.addEventListener('keydown', event => {
          if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            marker.fire('click');
          }
        });
        entries.set(id, {marker, tag, line});
      }
      if (previous !== [...entries.keys()].sort().join(',')) fit();
      select(selectedId, {pan: false});
      layout();
    },
    select, fit, resize,
    getView: () => ({center: map.getCenter(), zoom: map.getZoom(), autoFit, streets: map.hasLayer(streets)}),
    restoreView(view) {
      if (!view) return;
      if (Boolean(view.streets) !== map.hasLayer(streets)) switchLayer(Boolean(view.streets));
      viewToRestore = view;
      resize();
    },
    destroy() {
      observer.disconnect();
      clearTimeout(timeout);
      map.stop();
      map.remove();
    }
  };
}
