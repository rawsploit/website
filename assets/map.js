/* ============================================================
   Maps for CentraPlant pages: OpenStreetMap through Leaflet
   (free, no key). Loaded only on pages that show a map.
   - CPMap.load()            Leaflet, once
   - CPMap.make(el, opts)    a map in an element
   - CPMap.km(a, b)          distance in km
   - CPMap.areaFor(areas, p) the delivery circle a point is in
   - CPMap.search(text)      places matching an address (India)
   - CPMap.reverse(lat, lng) the address (and PIN code) at a point
   - CPMap.nearestPin(lat, lng)   the PIN code of the nearest post office
   - CPMap.pinsInCircle(circle)   the PIN codes inside a delivery circle
   PIN codes and post-office positions: India Post's All India Pincode
   Directory (data.gov.in, Government Open Data Licence - India), stored
   in data/pins/ as 1-degree tiles.
   Designed by rawsploit@gmail.com
   ============================================================ */
(function () {
  "use strict";
  var LEAFLET = "https://unpkg.com/leaflet@1.9.4/dist/";
  var GEO = "https://nominatim.openstreetmap.org/";
  var loading = null;

  function load() {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (loading) return loading;
    loading = new Promise(function (ok, bad) {
      var css = document.createElement("link");
      css.rel = "stylesheet"; css.href = LEAFLET + "leaflet.css";
      css.integrity = "sha512-Zcn6bjR/8RZbLEpLIeOwNtzREBAJnUKESxces60Mpoj+2okopSAcSUIUOseddDm0cxnGQzxIR7vJgsLZbdLE3w=="; css.crossOrigin = "";
      document.head.appendChild(css);
      var js = document.createElement("script");
      js.src = LEAFLET + "leaflet.js";
      js.integrity = "sha512-BwHfrr4c9kmRkLw6iXFdzcdWV/PGkVgiIyIWLLlTSXzWQzxuSg4DiQUCpauz/EWjgk5TYQqX/kvn9pG1NpYfqg=="; js.crossOrigin = "";
      js.onload = function () { ok(window.L); };
      js.onerror = function () { loading = null; bad(new Error("The map couldn't load. Check your connection and try again.")); };
      document.head.appendChild(js);
    });
    return loading;
  }

  /* a map with OpenStreetMap tiles; centre on India unless told otherwise */
  function make(el, opts) {
    opts = opts || {};
    var map = window.L.map(el, { scrollWheelZoom: opts.scroll !== false, tap: true })
      .setView(opts.center || [20.6, 78.9], opts.zoom || 5);
    window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    return map;
  }

  function km(a, b) {
    var r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  /* no circles = everywhere is served */
  function areaFor(areas, p) {
    if (!areas || !areas.length) return { name: "", any: true };
    var best = null;
    areas.forEach(function (a) { var d = km(a, p); if (d <= a.km && (!best || d < best.d)) best = { name: a.name, d: d }; });
    return best;
  }

  function search(text) {
    var q = String(text || "").trim();
    if (q.length < 3) return Promise.resolve([]);
    return fetch(GEO + "search?format=json&countrycodes=in&limit=5&q=" + encodeURIComponent(q), { headers: { "Accept-Language": "en" } })
      .then(function (r) { return r.json(); })
      .then(function (list) { return (list || []).map(function (x) { return { lat: Number(x.lat), lng: Number(x.lon), label: x.display_name }; }); });
  }
  /* { label, postcode } — postcode only when the map knows it (often it doesn't in India: see nearestPin) */
  function reverse(lat, lng) {
    return fetch(GEO + "reverse?format=json&zoom=18&addressdetails=1&lat=" + lat + "&lon=" + lng, { headers: { "Accept-Language": "en" } })
      .then(function (r) { return r.json(); })
      .then(function (x) {
        var pc = String((x && x.address && x.address.postcode) || "").replace(/\s/g, "");
        return { label: (x && x.display_name) || "", postcode: /^[1-9][0-9]{5}$/.test(pc) ? pc : "" };
      })
      .catch(function () { return { label: "", postcode: "" }; });
  }

  /* ---------- PIN codes ---------- */
  var tiles = {};
  function siteRoot() {
    var s = document.querySelector('script[src*="assets/map.js"]');
    return s ? s.src.replace(/assets\/map\.js.*$/, "") : "";
  }
  function tile(key) {
    if (!tiles[key]) tiles[key] = fetch(siteRoot() + "data/pins/" + key + ".json")
      .then(function (r) { return r.ok ? r.json() : { p: {}, i: {} }; })
      .catch(function () { delete tiles[key]; return { p: {}, i: {} }; });
    return tiles[key];
  }
  /* every tile touching a box of lat/lng */
  function tilesIn(s, w, n, e) {
    var keys = [];
    for (var a = Math.floor(s); a <= Math.floor(n); a++) for (var b = Math.floor(w); b <= Math.floor(e); b++) keys.push(a + "_" + b);
    return Promise.all(keys.map(tile));
  }
  function merge(list) {
    var p = {}, i = {};
    list.forEach(function (t) {
      Object.keys(t.p).forEach(function (pin) { p[pin] = (p[pin] || []).concat(t.p[pin]); });
      Object.keys(t.i).forEach(function (pin) { i[pin] = t.i[pin]; });
    });
    return { p: p, i: i };
  }
  /* the PIN code of the nearest post office (within 25 km), with its district: { pin, place, km } or null */
  function nearestPin(lat, lng) {
    return tilesIn(lat - 0.25, lng - 0.25, lat + 0.25, lng + 0.25).then(function (list) {
      var d = merge(list), best = null;
      Object.keys(d.p).forEach(function (pin) {
        d.p[pin].forEach(function (q) {
          var k = km({ lat: lat, lng: lng }, { lat: q[0], lng: q[1] });
          if (k <= 25 && (!best || k < best.km)) best = { pin: pin, place: d.i[pin] || "", km: k };
        });
      });
      return best;
    });
  }
  /* PIN codes with a post office inside the circle. "edge": some of that PIN's offices are outside it,
     so the PIN area is only partly covered. Sorted by PIN. */
  function pinsInCircle(c) {
    var dLat = c.km / 111 + 0.4, dLng = c.km / (111 * Math.max(0.2, Math.cos(c.lat * Math.PI / 180))) + 0.4;
    return tilesIn(c.lat - dLat, c.lng - dLng, c.lat + dLat, c.lng + dLng).then(function (list) {
      var d = merge(list), out = [];
      Object.keys(d.p).forEach(function (pin) {
        var inside = 0, total = d.p[pin].length;
        d.p[pin].forEach(function (q) { if (km(c, { lat: q[0], lng: q[1] }) <= c.km) inside++; });
        if (inside) out.push({ pin: pin, place: d.i[pin] || "", edge: inside < total });
      });
      return out.sort(function (a, b) { return a.pin < b.pin ? -1 : 1; });
    });
  }

  window.CPMap = { load: load, make: make, km: km, areaFor: areaFor, search: search, reverse: reverse,
                   nearestPin: nearestPin, pinsInCircle: pinsInCircle };
})();
