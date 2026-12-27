/* ============================================================
   Company setup (admins): the one profile every module reads.
   1 Company  2 Plants (+ their places)  3 Sales routes & vans
   4 Distributors  5 Products (bulk upload from Excel / CSV)
   Talks to the client core. In demo mode it works on sample
   data in memory, with the same checks, so it can be tried.
   Designed by rawsploit@gmail.com
   ============================================================ */
(function () {
  "use strict";
  var esc = Suite.esc;
  var XLSX_URL = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
  var P = null;            // the profile as last loaded
  var step = "company";

  var STEPS = [
    { id: "company", name: "Company" },
    { id: "plants", name: "Plants" },
    { id: "routes", name: "Sales routes" },
    { id: "distributors", name: "Distributors" },
    { id: "products", name: "Products" },
    { id: "accounts", name: "Accounts" },
    { id: "brand", name: "Brand" },
    { id: "service", name: "Service area" }
  ];
  var AREAS = null;        // delivery circles (customers' sign-up checks their location against these)
  var BRAND = null;        // logo, colour and pattern (admins only)
  var STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
    "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
    "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra",
    "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
    "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
  var TYPES = ["STORE", "PRODUCTION", "PACKING", "HOLD", "OUTLET", "CONSUMPTION", "DISPATCH"];
  var CAT_NAMES = { RM: "Raw material", PM: "Packing material", SFG: "Semi-finished", FG: "Finished goods" };
  var TEMPLATE_COLS = ["sku", "name", "category", "plant", "uom", "pack", "price", "hsn", "gst", "active"];

  /* ---------------- talking to the core ---------------- */
  function call(action, payload) {
    if (Suite.isDemo()) {
      try { return Promise.resolve(Demo.call(action, payload || {})); }
      catch (e) { return Promise.reject(e); }
    }
    var s = Suite.getSession();
    return Suite.api(action, Object.assign({ token: s.token }, payload || {})).then(function (res) {
      if (!res.ok && !res.errors) throw new Error(res.message || "That didn't work. Try again.");
      return res;
    });
  }
  function keep(res) {
    if (res && res.plants) P = { company: res.company, plants: res.plants, locations: res.locations, routes: res.routes,
      distributors: res.distributors, products: res.products };
    return res;
  }

  /* ---------------- page ---------------- */
  function render(root) {
    root.innerHTML = '<div class="view">' + (Suite.isDemo() ? '<p class="demo-hint" style="margin:0 0 18px">Demo company: try every step; nothing is saved.</p>' : "") +
      '<p class="muted" style="margin:0 0 14px">Fill this in once. Every module reads it: plants and their places, routes and vans, distributors and products.</p>' +
      '<div class="wiz-steps" id="wizSteps"></div><div id="wizBody"><p class="muted">Loading…</p></div></div>';
    call("profile").then(keep).then(function () {
      // the service-area tick is known before its step is opened
      if (AREAS === null) call("serviceAreas", {}).then(function (r) { AREAS = r.areas || []; var b = root.querySelector("#wizSteps"); if (b && step !== "service") paint(root); }).catch(function () {});
      paint(root);
    })
      .catch(function (e) { var b = root.querySelector("#wizBody"); if (b) b.innerHTML = '<p class="form-error">' + esc(e.message) + "</p>"; });   // page may have been left already
  }

  function done(id) {
    if (!P) return false;
    if (id === "company") return !!(P.company && P.company.name && P.company.state);
    if (id === "plants") return P.plants.some(function (p) { return p.active; });
    if (id === "routes") return P.routes.some(function (r) { return r.active; });
    if (id === "distributors") return P.distributors.length > 0;
    if (id === "products") return P.products.some(function (p) { return p.active; });
    if (id === "accounts") { var acc = ACC || {}; return acc.source === "books" ? !!ACC : !!(acc.linked && acc.lastSync); }
    if (id === "service") return !!(AREAS && AREAS.length);
    if (id === "brand") { var b = (BRAND && BRAND.brand) || Suite.brandCached(); return !!(b.logo || b.accent || (b.look && b.look.side)); }
    return false;
  }

  function paint(root) {
    var bar = root.querySelector("#wizSteps");
    bar.innerHTML = STEPS.map(function (s, i) {
      return '<button type="button" class="wiz-step' + (s.id === step ? " on" : "") + (done(s.id) ? " done" : "") + '" data-step="' + s.id + '">' +
        '<b>' + (done(s.id) ? "✓" : (i + 1)) + "</b>" + esc(s.name) + "</button>";
    }).join("");
    bar.querySelectorAll("[data-step]").forEach(function (b) { b.onclick = function () { step = b.dataset.step; paint(root); }; });
    var body = root.querySelector("#wizBody");
    ({ company: stepCompany, plants: stepPlants, routes: stepRoutes, distributors: stepDistributors, products: stepProducts, accounts: stepAccounts, brand: stepBrand, service: stepService })[step](body, root);
  }
  function nextStep(root) {
    var i = STEPS.map(function (s) { return s.id; }).indexOf(step);
    if (i < STEPS.length - 1) step = STEPS[i + 1].id;
    paint(root);
    window.scrollTo(0, 0);
    var mainEl = document.querySelector(".main"); if (mainEl) mainEl.scrollTop = 0;
  }
  function flash(el, text) { el.textContent = text; el.classList.add("ok-msg"); }
  function opt(list, sel) { return list.map(function (v) { return '<option' + (v === sel ? " selected" : "") + ">" + esc(v) + "</option>"; }).join(""); }

  /* ---------------- 1. company ---------------- */
  function stepCompany(body, root) {
    var c = P.company || {};
    body.innerHTML = '<form class="panel" novalidate style="max-width:680px"><h3>1. Company details</h3>' +
      '<label class="field"><span>Company name</span><input name="name" value="' + esc(c.name || "") + '" required></label>' +
      '<label class="field"><span>Address</span><input name="address" value="' + esc(c.address || "") + '"></label>' +
      '<div class="form-grid">' +
      '<label class="field"><span>State</span><select name="state"><option value="">Choose…</option>' + opt(STATES, c.state) + "</select></label>" +
      '<label class="field"><span>Pincode</span><input name="pincode" value="' + esc(c.pincode || "") + '" inputmode="numeric"></label>' +
      '<label class="field"><span>GSTIN</span><input name="gstin" value="' + esc(c.gstin || "") + '" maxlength="15"></label>' +
      '<label class="field"><span>Phone</span><input name="phone" value="' + esc(c.phone || "") + '"></label>' +
      '<label class="field"><span>E-mail</span><input name="email" type="email" value="' + esc(c.email || "") + '"></label>' +
      "</div>" +
      '<h3 style="margin:10px 0 4px;font-size:17px">Payment details on invoices (optional)</h3><p class="muted" style="margin:0 0 12px">Printed on tax invoices and bills so shops know where to pay.</p>' +
      '<div class="form-grid">' +
      '<label class="field"><span>UPI ID</span><input name="upi" value="' + esc(c.upi || "") + '" placeholder="name@bank"></label>' +
      '<label class="field"><span>UPI QR on bills</span><select name="upi_qr">' +
        [["off", "Off"], ["amount", "QR with the bill amount (recommended)"], ["fixed", "Fixed QR (customer types the amount)"]].map(function (o) {
          return '<option value="' + o[0] + '"' + ((c.upi_qr || "off") === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label>" +
      '<label class="field"><span>Bank name</span><input name="bank" value="' + esc(c.bank || "") + '"></label>' +
      '<label class="field"><span>Account number</span><input name="account" value="' + esc(c.account || "") + '" inputmode="numeric"></label>' +
      '<label class="field"><span>IFSC</span><input name="ifsc" value="' + esc(c.ifsc || "") + '" maxlength="11"></label>' +
      "</div>" +
      '<p class="form-error" role="alert"></p><div class="row-actions"><button class="btn btn-ink" type="submit">Save and continue</button></div></form>';
    var f = body.querySelector("form");
    f.onsubmit = function (e) {
      e.preventDefault();
      var err = f.querySelector(".form-error");
      if (!f.name.value.trim()) { err.textContent = "Enter your company name."; return; }
      if (!f.state.value) { err.textContent = "Pick your state (it decides CGST + SGST or IGST on bills)."; return; }
      var data = {}; ["name", "address", "state", "pincode", "gstin", "phone", "email", "upi", "upi_qr", "bank", "account", "ifsc"].forEach(function (k) { data[k] = f[k].value.trim(); });
      call("saveCompanyProfile", { company: data }).then(function (r) { P.company = r.company; nextStep(root); })
        .catch(function (e2) { err.textContent = e2.message; });
    };
  }

  /* ---------------- 8. service area: circles on a map ----------------
     A centre (factory, depot, town) and a radius in km each. A customer signing up must mark a location inside one. */
  function stepService(body, root) {
    if (AREAS === null) {
      body.innerHTML = '<p class="muted">Loading…</p>';
      call("serviceAreas", {}).then(function (r) { AREAS = r.areas || []; stepService(body, root); })
        .catch(function (e) { body.innerHTML = '<p class="form-error">' + esc(e.message) + "</p>"; });
      return;
    }
    var list = AREAS.map(function (a) { return { name: a.name, lat: a.lat, lng: a.lng, km: a.km }; });
    var adding = false, map = null, layers = [];
    body.innerHTML = '<div class="panel"><h3>8. Service area</h3>' +
      '<p class="muted" style="margin:0 0 12px">Where you deliver. Add a circle for each place you serve: its centre and how far around it. ' +
      'New customers signing up on your website mark their location on a map and give their PIN code; outside every circle they see <i>"Sorry, we don\'t service this area yet."</i> ' +
      'With no circles, customers anywhere can sign up.</p>' +
      '<div class="geo-search" style="max-width:520px;margin-bottom:6px"><input id="saFind" placeholder="Find a place to centre a circle on"><button class="btn btn-line btn-small" type="button" id="saFindBtn">Find</button></div>' +
      '<div class="geo-results" id="saFindList" hidden style="max-width:520px"></div>' +
      '<div class="row-actions" style="margin:8px 0"><button class="btn btn-ink btn-small" type="button" id="saAdd">+ Add a circle</button><span class="muted" id="saHint"></span></div>' +
      '<div class="geo-map" id="saMap" style="height:380px"></div>' +
      '<table class="tbl" style="margin-top:12px"><thead><tr><th>Name</th><th style="width:150px">Radius (km)</th><th style="width:200px">Centre</th><th style="width:90px"></th></tr></thead><tbody id="saRows"></tbody></table>' +
      '<div class="sa-pins" id="saPins"></div>' +
      '<p class="form-error" role="alert" id="saErr"></p><p class="muted" id="saOk"></p>' +
      '<div class="row-actions"><button class="btn btn-ink" type="button" id="saSave">Save service area</button></div></div>';
    var q = function (id) { return body.querySelector("#" + id); };

    function draw() {
      var L = window.L;
      layers.forEach(function (l) { map.removeLayer(l); }); layers = [];
      list.forEach(function (a, i) {
        var c = L.circle([a.lat, a.lng], { radius: a.km * 1000, color: "#0f6b67", weight: 2, fillOpacity: 0.1 }).addTo(map).bindTooltip(a.name);
        var m = L.marker([a.lat, a.lng], { draggable: true, title: "Drag to move " + a.name }).addTo(map);
        m.on("drag", function () { var p = m.getLatLng(); c.setLatLng(p); });
        m.on("dragend", function () { var p = m.getLatLng(); a.lat = p.lat; a.lng = p.lng; rows(); });
        layers.push(c, m);
      });
    }
    function rows() {
      q("saRows").innerHTML = list.length ? list.map(function (a, i) {
        return '<tr><td><input data-n="' + i + '" value="' + esc(a.name) + '" maxlength="60"></td>' +
          '<td><input data-k="' + i + '" type="number" min="0.2" max="500" step="0.5" value="' + a.km + '"></td>' +
          '<td class="muted">' + a.lat.toFixed(4) + ", " + a.lng.toFixed(4) + '</td><td><button class="btn btn-line btn-small" type="button" data-x="' + i + '">Remove</button></td></tr>';
      }).join("") : '<tr><td colspan="4" class="muted">No circles yet: customers anywhere can sign up. Press <b>+ Add a circle</b>, then tap the map.</td></tr>';
      q("saRows").querySelectorAll("[data-n]").forEach(function (inp) { inp.oninput = function () { list[inp.dataset.n].name = inp.value; }; inp.onchange = draw; });
      q("saRows").querySelectorAll("[data-k]").forEach(function (inp) { inp.oninput = function () { var v = Number(inp.value); if (v > 0) { list[inp.dataset.k].km = v; draw(); pinsSoon(); } }; });
      q("saRows").querySelectorAll("[data-x]").forEach(function (b) { b.onclick = function () { list.splice(Number(b.dataset.x), 1); draw(); rows(); }; });
      q("saOk").textContent = "";
      pinsSoon();
    }

    /* PIN codes each circle covers (from India Post's directory); a PIN on the edge has post offices both in and out */
    var pinTimer = null, pinRun = 0, pinLists = [];
    function pinsSoon() { clearTimeout(pinTimer); pinTimer = setTimeout(countPins, 500); }
    function countPins() {
      var box = q("saPins"); if (!box) return;
      if (!list.length) { box.innerHTML = ""; pinLists = []; return; }
      var run = ++pinRun;
      box.innerHTML = '<p class="muted">Counting the PIN codes in each circle…</p>';
      Promise.all(list.map(function (a) { return CPMap.pinsInCircle(a); })).then(function (all) {
        if (run !== pinRun || !q("saPins")) return;
        pinLists = all;
        var seen = {};
        all.forEach(function (l) { l.forEach(function (x) { seen[x.pin] = 1; }); });
        box.innerHTML = '<h4 style="margin:14px 0 6px">PIN codes covered</h4>' +
          '<p class="muted" style="margin:0 0 8px">' + Object.keys(seen).length + " PIN code" + (Object.keys(seen).length === 1 ? "" : "s") + " in all. " +
          '<i>Edge</i> means the PIN area is only partly inside: some of its post offices are outside the circle. ' +
          '<button class="btn btn-line btn-small" type="button" id="saPinCsv">Download the list (Excel)</button></p>' +
          list.map(function (a, i) {
            var l = all[i], edge = l.filter(function (x) { return x.edge; }).length;
            return '<details class="sa-pin-list"><summary><b>' + esc(a.name) + "</b>: " + l.length + " PIN code" + (l.length === 1 ? "" : "s") +
              (edge ? ' <span class="muted">(' + edge + " on the edge)</span>" : "") + "</summary>" +
              (l.length ? '<p class="sa-pin-chips">' + l.map(function (x) {
                return '<span class="sa-pin' + (x.edge ? " edge" : "") + '" title="' + esc(x.place + (x.edge ? " · partly inside" : "")) + '">' + x.pin + "</span>";
              }).join("") + "</p>" : '<p class="muted">No post offices inside. Make the circle bigger.</p>') + "</details>";
          }).join("");
        q("saPinCsv").onclick = function () {
          var rowsOut = [["Circle", "Radius (km)", "PIN code", "District, State", "Coverage"]];
          list.forEach(function (a, i) { pinLists[i].forEach(function (x) { rowsOut.push([a.name, a.km, x.pin, x.place, x.edge ? "Edge (partly inside)" : "Inside"]); }); });
          var csv = rowsOut.map(function (r) { return r.map(function (v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\r\n");
          var url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
          var link = document.createElement("a"); link.href = url; link.download = "Service area PIN codes.csv";
          document.body.appendChild(link); link.click(); link.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
        };
      }).catch(function () { if (q("saPins")) q("saPins").innerHTML = '<p class="muted">Couldn\'t count the PIN codes right now.</p>'; });
    }
    function addAt(lat, lng, name) {
      list.push({ name: name || "Area " + (list.length + 1), lat: lat, lng: lng, km: 10 });
      adding = false; q("saHint").textContent = "Drag the pin to move it; change the radius below.";
      draw(); rows();
    }
    q("saAdd").onclick = function () { adding = true; q("saHint").textContent = "Tap the map where the circle's centre should be."; };
    function find() {
      var box = q("saFindList");
      box.hidden = false; box.innerHTML = '<p class="muted">Searching…</p>';
      CPMap.search(q("saFind").value).then(function (res) {
        if (!res.length) { box.innerHTML = '<p class="muted">Nothing found. Try a town or PIN code.</p>'; return; }
        box.innerHTML = res.map(function (r, i) { return '<button type="button" data-i="' + i + '">' + esc(r.label) + "</button>"; }).join("");
        box.querySelectorAll("button").forEach(function (b) {
          b.onclick = function () { var r = res[b.dataset.i]; box.hidden = true; map.setView([r.lat, r.lng], 11); addAt(r.lat, r.lng, String(r.label).split(",")[0]); };
        });
      }).catch(function () { box.innerHTML = '<p class="muted">Search isn\'t working right now. Tap the map instead.</p>'; });
    }
    q("saFindBtn").onclick = find;
    q("saFind").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); find(); } });
    q("saSave").onclick = function () {
      var btn = this, err = q("saErr"); err.textContent = ""; btn.disabled = true;
      call("saveServiceAreas", { areas: list }).then(function (r) {
        AREAS = r.areas; list = AREAS.map(function (a) { return { name: a.name, lat: a.lat, lng: a.lng, km: a.km }; });
        btn.disabled = false; draw(); rows(); paint(root);
        var ok = body.querySelector("#saOk");
        if (ok) flash(ok, AREAS.length ? "Saved. New customers must be inside " + (AREAS.length === 1 ? "this circle." : "one of these " + AREAS.length + " circles.") : "Saved. No circles: customers anywhere can sign up.");
      }).catch(function (e) { btn.disabled = false; err.textContent = e.message; });
    };

    rows();
    CPMap.load().then(function (L) {
      var el = q("saMap"); if (!el) return;
      map = CPMap.make(el, { scroll: true });
      if (list.length) map.fitBounds(L.featureGroup(list.map(function (a) { return L.circle([a.lat, a.lng], { radius: a.km * 1000 }); })).getBounds(), { padding: [20, 20] });
      map.on("click", function (e) { if (adding) addAt(e.latlng.lat, e.latlng.lng); });
      draw();
      setTimeout(function () { map.invalidateSize(); }, 50);
    }).catch(function (e) { q("saMap").innerHTML = '<p class="form-error" style="padding:12px">' + esc(e.message) + "</p>"; });
  }

  /* ---------------- 2. plants and their places ---------------- */
  function stepPlants(body, root) {
    var active = P.plants.filter(function (p) { return p.active; });
    body.innerHTML = '<div class="panel" style="max-width:760px"><h3>2. Plants</h3>' +
      '<label class="field" style="max-width:260px"><span>How many plants do you have?</span><input id="plN" type="number" min="1" max="20" value="' + Math.max(active.length, 1) + '"></label>' +
      '<table class="tbl" id="plTbl"><thead><tr><th>Plant name</th><th style="width:150px">Short code</th><th style="width:90px"></th></tr></thead><tbody></tbody></table>' +
      '<p class="muted" style="margin-top:10px">The short code (2–4 letters, e.g. MNP) starts the ID of every place in that plant. Leave it blank and one is made from the name. It can\'t change later.</p>' +
      '<p class="form-error" role="alert"></p><div class="row-actions"><button class="btn btn-ink" type="button" id="plSave">Save plants</button></div></div>' +
      '<div id="plPlaces"></div>';
    var tbody = body.querySelector("#plTbl tbody");
    function rows(n) {
      var cur = Array.prototype.map.call(tbody.querySelectorAll("tr"), function (tr) {
        return { plant_id: tr.dataset.id || "", name: tr.querySelector(".nm").value, code: tr.querySelector(".cd").value };
      });
      if (!cur.length) cur = active.map(function (p) { return { plant_id: p.plant_id, name: p.name, code: p.code }; });
      while (cur.length < n) cur.push({ plant_id: "", name: "", code: "" });
      cur = cur.slice(0, n);
      tbody.innerHTML = cur.map(function (p, i) {
        return '<tr data-id="' + esc(p.plant_id) + '"><td><input class="cell nm" value="' + esc(p.name) + '" placeholder="e.g. ' + (i ? "Plant 2" : "Main Plant") + '"></td>' +
          '<td><input class="cell cd" value="' + esc(p.code) + '" maxlength="4"' + (p.plant_id ? " readonly" : "") + ' placeholder="auto"></td>' +
          '<td><button class="btn btn-line btn-small" type="button" data-rm title="Remove this plant">Remove</button></td></tr>';
      }).join("");
    }
    tbody.addEventListener("click", function (e) {
      var b = e.target.closest("[data-rm]"); if (!b) return;
      if (tbody.querySelectorAll("tr").length <= 1) { body.querySelector(".form-error").textContent = "You need at least one plant."; return; }
      b.closest("tr").remove(); body.querySelector("#plN").value = tbody.querySelectorAll("tr").length;
      body.querySelector(".form-error").textContent = "Removed from the list. Click Save plants to confirm. (Its past stock and records stay.)";
    });
    rows(Math.max(active.length, 1));
    body.querySelector("#plN").oninput = function () { var n = Math.min(Math.max(parseInt(this.value, 10) || 1, 1), 20); rows(n); };
    body.querySelector("#plSave").onclick = function () {
      var err = body.querySelector(".form-error");
      var list = Array.prototype.map.call(tbody.querySelectorAll("tr"), function (tr) {
        return { plant_id: tr.dataset.id || "", name: tr.querySelector(".nm").value.trim(), code: tr.querySelector(".cd").value.trim() };
      });
      if (list.some(function (p) { return !p.name; })) { err.textContent = "Give every plant a name."; return; }
      call("savePlants", { plants: list }).then(keep).then(function () { err.textContent = ""; paint(root); })
        .catch(function (e) { err.textContent = e.message; });
    };
    places(body.querySelector("#plPlaces"), root);
  }

  function places(box, root) {
    var plants = P.plants.filter(function (p) { return p.active; });
    if (!plants.length) { box.innerHTML = ""; return; }
    box.innerHTML = '<div class="panel"><h3>Places in each plant</h3><p class="muted" style="margin-bottom:12px">Every plant starts with the usual places. Rename them, switch off what you don\'t use, or add your own (an outlet, a canteen…). Vans are set up in the next step.</p>' +
      plants.map(function (p) {
        var list = P.locations.filter(function (l) { return l.plant_id === p.plant_id && l.type !== "VEHICLE"; });
        return '<h4 class="wiz-sub">' + esc(p.name) + ' <span class="muted">(' + esc(p.code) + ")</span></h4>" +
          '<table class="tbl wiz-places" data-plant="' + esc(p.plant_id) + '"><thead><tr><th>Place</th><th>Kind</th><th>Stock kept here</th><th style="width:70px">In use</th></tr></thead><tbody>' +
          list.map(placeRow).join("") + '</tbody></table><p style="margin:8px 0 18px"><button type="button" class="btn btn-line btn-small" data-add="' + esc(p.plant_id) + '">Add a place</button></p>';
      }).join("") +
      '<p class="form-error" role="alert"></p><div class="row-actions"><button class="btn btn-ink" type="button" id="lcSave">Save places and continue</button></div></div>';
    box.querySelectorAll("[data-add]").forEach(function (b) {
      b.onclick = function () {
        box.querySelector('table[data-plant="' + b.dataset.add + '"] tbody').insertAdjacentHTML("beforeend",
          placeRow({ location_id: "", name: "", type: "STORE", categories: "FG", active: true }));
      };
    });
    box.querySelector("#lcSave").onclick = function () {
      var err = box.querySelector(".form-error");
      var list = [];
      box.querySelectorAll("table[data-plant]").forEach(function (t) {
        t.querySelectorAll("tbody tr").forEach(function (tr) {
          var name = tr.querySelector(".nm").value.trim();
          if (!name && !tr.dataset.id) return;
          list.push({ location_id: tr.dataset.id || "", plant_id: t.dataset.plant, name: name, type: tr.querySelector(".tp").value,
            categories: tr.querySelector(".ct").value, active: tr.querySelector(".ac").checked });
        });
      });
      call("saveLocations", { locations: list }).then(keep).then(function () { nextStep(root); })
        .catch(function (e) { err.textContent = e.message; });
    };
  }
  function placeRow(l) {
    return '<tr data-id="' + esc(l.location_id) + '"><td><input class="cell nm" value="' + esc(l.name) + '" placeholder="Name of the place">' +
      (l.location_id ? '<small class="muted">' + esc(l.location_id) + "</small>" : "") + "</td>" +
      '<td><select class="cell tp">' + opt(TYPES, l.type) + "</select></td>" +
      '<td><input class="cell ct" value="' + esc(l.categories) + '" title="Any of RM, PM, SFG, FG, separated by commas"></td>' +
      '<td><input type="checkbox" class="ac"' + (l.active ? " checked" : "") + "></td></tr>";
  }

  /* ---------------- 3. sales routes and vans ---------------- */
  function stepRoutes(body, root) {
    var plants = P.plants.filter(function (p) { return p.active; });
    if (!plants.length) { body.innerHTML = '<div class="panel"><p>Add your plants first (step 2): each van loads from a plant.</p></div>'; return; }
    var active = P.routes.filter(function (r) { return r.active; });
    body.innerHTML = '<div class="panel"><h3>3. Sales routes and vans</h3>' +
      '<label class="field" style="max-width:300px"><span>How many sales routes?</span><input id="rtN" type="number" min="0" max="60" value="' + active.length + '"></label>' +
      '<table class="tbl" id="rtTbl"><thead><tr><th style="width:90px">Code</th><th>Route name</th><th>Van number</th><th>Salesperson</th><th>Loads from</th><th style="width:90px"></th></tr></thead><tbody></tbody></table>' +
      '<p class="muted" style="margin-top:10px">Each route gets its own van in stock (VAN-R1, VAN-R2…). Route codes are what Collections and MIS group shops by.</p>' +
      '<p class="form-error" role="alert"></p><div class="row-actions"><button class="btn btn-ink" type="button" id="rtSave">Save routes and continue</button></div></div>';
    var tbody = body.querySelector("#rtTbl tbody");
    function rows(n) {
      var cur = Array.prototype.map.call(tbody.querySelectorAll("tr"), readRoute);
      if (!cur.length) cur = active.slice();
      while (cur.length < n) cur.push({ route_id: "R" + (cur.length + 1), name: "", van: "", salesperson: "", plant_id: plants[0].plant_id });
      cur = cur.slice(0, n);
      tbody.innerHTML = cur.map(function (r) {
        return '<tr><td><input class="cell id" value="' + esc(r.route_id) + '" maxlength="10"></td>' +
          '<td><input class="cell nm" value="' + esc(r.name) + '" placeholder="e.g. North Route"></td>' +
          '<td><input class="cell vn" value="' + esc(r.van) + '" placeholder="Vehicle number"></td>' +
          '<td><input class="cell sp" value="' + esc(r.salesperson) + '"></td>' +
          '<td><select class="cell pl">' + plants.map(function (p) { return '<option value="' + esc(p.plant_id) + '"' + (p.plant_id === r.plant_id ? " selected" : "") + ">" + esc(p.name) + "</option>"; }).join("") + "</select></td>" +
          '<td><button class="btn btn-line btn-small" type="button" data-rm title="Remove this route">Remove</button></td></tr>';
      }).join("");
    }
    tbody.addEventListener("click", function (e) {
      var b = e.target.closest("[data-rm]"); if (!b) return;
      b.closest("tr").remove(); body.querySelector("#rtN").value = tbody.querySelectorAll("tr").length;
      body.querySelector(".form-error").textContent = "Removed from the list. Click Save routes to confirm. (Its past bills and van stock stay.)";
    });
    function readRoute(tr) {
      return { route_id: tr.querySelector(".id").value.trim(), name: tr.querySelector(".nm").value.trim(), van: tr.querySelector(".vn").value.trim(),
        salesperson: tr.querySelector(".sp").value.trim(), plant_id: tr.querySelector(".pl").value };
    }
    rows(active.length);
    body.querySelector("#rtN").oninput = function () { rows(Math.min(Math.max(parseInt(this.value, 10) || 0, 0), 60)); };
    body.querySelector("#rtSave").onclick = function () {
      var err = body.querySelector(".form-error");
      var list = Array.prototype.map.call(tbody.querySelectorAll("tr"), readRoute);
      call("saveRoutes", { routes: list }).then(keep).then(function () { nextStep(root); })
        .catch(function (e) { err.textContent = e.message; });
    };
  }

  /* ---------------- 4. distributors ---------------- */
  function stepDistributors(body, root) {
    body.innerHTML = '<div class="panel"><h3>4. Outside distributors</h3>' +
      '<p class="muted" style="margin-bottom:12px">Firms that buy from you in bulk and resell. Type them in, or upload a sheet with columns <b>name, area, phone, gstin, state</b>. Leave this empty if you don\'t sell through distributors.</p>' +
      '<table class="tbl" id="dsTbl"><thead><tr><th>Name</th><th>Area</th><th>Phone</th><th>GSTIN</th><th>State</th><th style="width:70px">In use</th></tr></thead><tbody></tbody></table>' +
      '<p style="margin:10px 0 16px" class="row-actions"><button type="button" class="btn btn-line btn-small" id="dsAdd">Add a row</button>' +
      '<label class="btn btn-line btn-small" style="cursor:pointer">Upload Excel / CSV<input type="file" id="dsFile" accept=".xlsx,.xls,.csv" hidden></label></p>' +
      '<div id="dsErr"></div><p class="form-error" role="alert"></p><div class="row-actions"><button class="btn btn-ink" type="button" id="dsSave">Save distributors and continue</button></div></div>';
    var tbody = body.querySelector("#dsTbl tbody");
    function addRow(d) {
      tbody.insertAdjacentHTML("beforeend", '<tr data-id="' + esc(d.dist_id || "") + '"><td><input class="cell nm" value="' + esc(d.name || "") + '"></td>' +
        '<td><input class="cell ar" value="' + esc(d.area || "") + '"></td><td><input class="cell ph" value="' + esc(d.phone || "") + '"></td>' +
        '<td><input class="cell gs" value="' + esc(d.gstin || "") + '" maxlength="15"></td>' +
        '<td><select class="cell st"><option value=""></option>' + opt(STATES, d.state) + "</select></td>" +
        '<td><input type="checkbox" class="ac"' + (d.active === false ? "" : " checked") + "></td></tr>");
    }
    P.distributors.forEach(addRow);
    if (!P.distributors.length) addRow({});
    body.querySelector("#dsAdd").onclick = function () { addRow({}); };
    body.querySelector("#dsFile").onchange = function () {
      var file = this.files[0]; if (!file) return;
      readSheet(file).then(function (rows) {
        if (rows.columns.category !== undefined || rows.columns.uom !== undefined || rows.columns.sku !== undefined) {
          throw new Error("This looks like a products file (it has category / unit / SKU columns). Upload it in step 5, Products.");
        }
        if (rows.columns.name === undefined) throw new Error("The file needs a \"name\" column (plus area, phone, gstin, state).");
        rows.forEach(function (r) {
          var st = STATES.filter(function (s) { return s.toLowerCase() === String(r.state || "").trim().toLowerCase(); })[0] || "";
          addRow({ name: r.name, area: r.area, phone: r.phone, gstin: r.gstin, state: st });
        });
        body.querySelector(".form-error").textContent = rows.length + " row(s) added from the file. Check them, then save.";
      }).catch(function (e) { body.querySelector(".form-error").textContent = e.message; });
      this.value = "";
    };
    body.querySelector("#dsSave").onclick = function () {
      var err = body.querySelector(".form-error"), box = body.querySelector("#dsErr");
      var list = [];
      tbody.querySelectorAll("tr").forEach(function (tr) {
        var name = tr.querySelector(".nm").value.trim();
        if (!name && !tr.dataset.id) return;
        list.push({ dist_id: tr.dataset.id || "", name: name, area: tr.querySelector(".ar").value.trim(), phone: tr.querySelector(".ph").value.trim(),
          gstin: tr.querySelector(".gs").value.trim(), state: tr.querySelector(".st").value, active: tr.querySelector(".ac").checked });
      });
      call("saveDistributors", { distributors: list }).then(function (r) {
        if (r.errors) { box.innerHTML = errorList(r.errors, "Row"); err.textContent = "Nothing was saved. Fix the rows listed."; return; }
        keep(r); nextStep(root);
      }).catch(function (e) { err.textContent = e.message; });
    };
  }

  /* ---------------- 5. products (bulk upload) ---------------- */
  function stepProducts(body, root) {
    var plants = P.plants.filter(function (p) { return p.active; });
    body.innerHTML = '<div class="panel"><h3>5. Products</h3>' +
      '<p class="muted" style="margin-bottom:10px">Everything you buy, make or sell: raw materials (RM), packing materials (PM), semi-finished goods (SFG) and finished goods (FG). ' +
      'Download the template, fill one row per item (one row per pack size), and upload it. You can upload again any time to add items or change prices.</p>' +
      '<div class="row-actions" style="margin-bottom:14px"><button type="button" class="btn btn-line btn-small" id="pdTplX">Download Excel template</button>' +
      '<button type="button" class="btn btn-line btn-small" id="pdTplC">Download CSV template</button>' +
      '<label class="btn btn-ink btn-small" style="cursor:pointer">Upload filled file<input type="file" id="pdFile" accept=".xlsx,.xls,.csv" hidden></label></div>' +
      '<details class="wiz-help"><summary>How to fill the columns</summary><table class="tbl" style="margin-top:8px"><tbody>' +
      '<tr><td><b>sku</b></td><td>Your item code. Optional: leave blank and one is made (FG-0001…). Keep it the same when you upload again.</td></tr>' +
      '<tr><td><b>name</b></td><td>Item name, e.g. <i>Product A</i>.</td></tr>' +
      '<tr><td><b>category</b></td><td>RM, PM, SFG or FG (the words "Raw material", "Finished goods"… also work).</td></tr>' +
      '<tr><td><b>plant</b></td><td>Plant name or code: ' + plants.map(function (p) { return "<i>" + esc(p.name) + "</i> (" + esc(p.code) + ")"; }).join(", ") +
      '. Blank = used by every plant (normal for RM and PM).' + (plants.length > 1 ? " SFG and FG need a plant." : "") + "</td></tr>" +
      '<tr><td><b>uom</b></td><td>Unit: Kg, Ltr, Nos, Pkt, Btl…</td></tr>' +
      '<tr><td><b>pack</b></td><td>Pack size, e.g. 75 g, 1 kg. One row per pack size.</td></tr>' +
      '<tr><td><b>price</b></td><td>Selling price (FG) or buying price (RM, PM), in rupees.</td></tr>' +
      '<tr><td><b>hsn</b>, <b>gst</b></td><td>HSN code (4–8 digits) and GST % (e.g. 5 or 18).</td></tr>' +
      '<tr><td><b>active</b></td><td>Blank or yes = in use; no = switched off.</td></tr></tbody></table></details>' +
      '<div id="pdCheck"></div></div>' +
      '<div class="panel"><div class="row-head" style="margin-top:0"><h3 style="margin:0">Your products <span class="muted" id="pdCount"></span></h3>' +
      '<input id="pdFind" class="cell" placeholder="Search…" style="max-width:220px"></div>' +
      '<div class="switch wiz-cats" id="pdCats" style="max-width:520px;grid-template-columns:repeat(5,1fr)">' +
      ["All", "RM", "PM", "SFG", "FG"].map(function (c, i) { return '<button type="button" data-cat="' + c + '" aria-pressed="' + (i ? "false" : "true") + '">' + c + "</button>"; }).join("") +
      '</div><div id="pdList"></div></div>';
    body.querySelector("#pdTplX").onclick = function () { downloadTemplate("xlsx"); };
    body.querySelector("#pdTplC").onclick = function () { downloadTemplate("csv"); };
    body.querySelector("#pdFile").onchange = function () {
      var file = this.files[0]; this.value = ""; if (!file) return;
      var box = body.querySelector("#pdCheck");
      box.innerHTML = '<p class="muted">Reading ' + esc(file.name) + "…</p>";
      readSheet(file).then(function (rows) {
        var c = rows.columns;
        if (c.category === undefined || c.uom === undefined) {
          throw new Error("This doesn't look like a products file: it needs at least the columns name, category and uom. Download the template to see the layout.");
        }
        review(box, rows, root);
      })
        .catch(function (e) { box.innerHTML = '<p class="form-error">' + esc(e.message) + "</p>"; });
    };
    var cat = "All";
    function list() {
      var q = body.querySelector("#pdFind").value.trim().toLowerCase();
      var plantName = {}; P.plants.forEach(function (p) { plantName[p.plant_id] = p.name; });
      var rows = P.products.filter(function (p) { return (cat === "All" || p.category === cat) && (!q || (p.name + " " + p.sku + " " + p.pack).toLowerCase().indexOf(q) >= 0); });
      body.querySelector("#pdCount").textContent = "(" + P.products.filter(function (p) { return p.active; }).length + " in use)";
      body.querySelector("#pdList").innerHTML = rows.length ? '<table class="tbl"><thead><tr><th>SKU</th><th>Name</th><th>Cat.</th><th>Plant</th><th>Unit</th><th>Pack</th><th style="text-align:right">Price</th><th>HSN</th><th style="text-align:right">GST</th><th></th></tr></thead><tbody>' +
        rows.slice(0, 300).map(function (p) {
          return '<tr' + (p.active ? "" : ' class="off"') + "><td>" + esc(p.sku) + "</td><td>" + esc(p.name) + (p.active ? "" : ' <span class="status soon">off</span>') + "</td><td>" + esc(p.category) + "</td><td>" +
            esc(plantName[p.plant_id] || "All plants") + "</td><td>" + esc(p.uom) + "</td><td>" + esc(p.pack) + '</td><td style="text-align:right">' + money(p.price) +
            "</td><td>" + esc(p.hsn) + '</td><td style="text-align:right">' + esc(p.gst) + "%</td>" +
            '<td><button class="btn btn-line btn-small" type="button" data-onoff="' + esc(p.sku) + '" data-to="' + (p.active ? "off" : "on") + '">' + (p.active ? "Switch off" : "Switch on") + "</button></td></tr>";
        }).join("") + "</tbody></table>" + (rows.length > 300 ? '<p class="muted">Showing the first 300. Use search to narrow down.</p>' : "")
        : '<p class="muted">No products yet. Download the template, fill it and upload it.</p>';
    }
    body.querySelector("#pdFind").oninput = list;
    body.querySelector("#pdList").addEventListener("click", function (e) {
      var b = e.target.closest("[data-onoff]"); if (!b) return;
      b.disabled = true; b.textContent = "…";
      call("setProductActive", { sku: b.dataset.onoff, active: b.dataset.to === "on" }).then(keep).then(list)
        .catch(function (e2) { b.disabled = false; b.textContent = b.dataset.to === "on" ? "Switch on" : "Switch off"; alert(e2.message); });
    });
    body.querySelectorAll("#pdCats [data-cat]").forEach(function (b) {
      b.onclick = function () {
        cat = b.dataset.cat;
        body.querySelectorAll("#pdCats [data-cat]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        list();
      };
    });
    list();
  }

  /* Check the file in the browser first, show it, then send it. */
  function review(box, rows, root) {
    var problems = checkProducts(rows, P.plants.filter(function (p) { return p.active; }));
    var counts = {};
    rows.forEach(function (r) { var c = catOf(r.category) || "?"; counts[c] = (counts[c] || 0) + 1; });
    box.innerHTML = '<div class="wiz-review"><p><b>' + rows.length + " row(s) read.</b> " +
      Object.keys(counts).map(function (k) { return (CAT_NAMES[k] || "Unrecognised") + ": " + counts[k]; }).join(" · ") + "</p>" +
      (problems.length ? '<p class="form-error" style="margin:8px 0">' + problems.length + " row(s) need fixing before anything can be saved:</p>" + errorList(problems, "Row") +
        '<p class="muted">Fix these in your file and upload it again.</p>'
        : '<p class="ok-msg" style="margin:6px 0">All rows look right.</p>' +
          '<label class="muted" style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" id="pdOff"> Switch off products that are not in this file</label>' +
          '<div class="row-actions"><button class="btn btn-ink" type="button" id="pdSave">Save ' + rows.length + " product(s)</button></div><p class=\"form-error\" role=\"alert\"></p>") +
      "</div>";
    var btn = box.querySelector("#pdSave");
    if (!btn) return;
    btn.onclick = function () {
      btn.disabled = true; btn.textContent = "Saving…";
      call("saveProducts", { products: rows, deactivateMissing: box.querySelector("#pdOff").checked }).then(function (r) {
        if (r.errors) {
          box.innerHTML = '<p class="form-error">Nothing was saved. ' + (r.errorCount || r.errors.length) + " row(s) need fixing:</p>" + errorList(r.errors, "Row");
          return;
        }
        keep(r);
        paint(root);
        var msg = document.querySelector("#pdCheck");
        if (msg) msg.innerHTML = '<p class="ok-msg">Saved: ' + r.added + " added, " + r.updated + " updated" + (r.deactivated ? ", " + r.deactivated + " switched off" : "") + ".</p>";
      }).catch(function (e) { btn.disabled = false; btn.textContent = "Save products"; box.querySelector(".form-error").textContent = e.message; });
    };
  }

  function errorList(errs, label) {
    return '<ul class="wiz-errs">' + errs.slice(0, 100).map(function (e) { return "<li><b>" + label + " " + e.row + ":</b> " + esc(e.message) + "</li>"; }).join("") +
      (errs.length > 100 ? "<li>…and " + (errs.length - 100) + " more</li>" : "") + "</ul>";
  }
  function money(n) { return "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  /* ---------------- the same product checks as the core ---------------- */
  var CAT_WORDS = { "RM": "RM", "RAW": "RM", "RAW MATERIAL": "RM", "RAW MATERIALS": "RM", "PM": "PM", "PACKING": "PM", "PACKING MATERIAL": "PM",
    "PACKAGING": "PM", "PACKAGING MATERIAL": "PM", "SFG": "SFG", "SEMI": "SFG", "SEMI-FINISHED": "SFG", "SEMI FINISHED": "SFG",
    "SEMI-FINISHED GOODS": "SFG", "SEMI FINISHED GOODS": "SFG", "FG": "FG", "FINISHED": "FG", "FINISHED GOODS": "FG", "FINISHED GOOD": "FG" };
  function key(v) { return String(v === null || v === undefined ? "" : v).trim().toUpperCase().replace(/\s+/g, " "); }
  function catOf(v) { return CAT_WORDS[key(v)] || ""; }
  function num(v) { var s = String(v === null || v === undefined ? "" : v).replace(/[,₹\s]/g, ""); return s === "" ? NaN : Number(s); }
  function checkProducts(rows, plants) {
    var errs = [], seenSku = {}, seenNP = {};
    rows.forEach(function (r, i) {
      var line = i + 2, p = [];
      var name = String(r.name || "").trim();
      if (!name) p.push("name is missing");
      var cat = catOf(r.category);
      if (!cat) p.push("category must be RM, PM, SFG or FG (got \"" + String(r.category || "") + "\")");
      var pk = key(r.plant), plant = !pk || pk === "ALL" ? { plant_id: "" } :
        plants.filter(function (x) { return key(x.name) === pk || key(x.code) === pk || key(x.plant_id) === pk; })[0];
      if (!plant) p.push("plant \"" + String(r.plant) + "\" isn't one of your plants");
      else if ((cat === "FG" || cat === "SFG") && !plant.plant_id && plants.length > 1) p.push("finished and semi-finished goods need a plant");
      if (!String(r.uom || "").trim()) p.push("unit (uom) is missing");
      var price = num(r.price), gst = num(r.gst);
      if (String(r.price || "").trim() !== "" && (isNaN(price) || price < 0)) p.push("price must be a number");
      if (String(r.gst || "").trim() !== "" && (isNaN(gst) || gst < 0 || gst > 100)) p.push("GST must be a percentage like 5 or 18");
      var hsn = String(r.hsn || "").replace(/\s/g, "");
      if (hsn && !/^\d{4,8}$/.test(hsn)) p.push("HSN should be 4 to 8 digits");
      var sku = String(r.sku || "").trim().toUpperCase().replace(/\s+/g, "");
      if (sku && !/^[A-Z0-9._/-]{1,30}$/.test(sku)) p.push("SKU can use letters, numbers, - _ . /");
      var np = key(name) + "|" + key(r.pack);
      if (sku && seenSku[sku]) p.push("SKU " + sku + " also used on row " + seenSku[sku]);
      if (name && seenNP[np]) p.push("same name and pack as row " + seenNP[np]);
      if (p.length) { errs.push({ row: line, message: p.join("; ") }); return; }
      if (sku) seenSku[sku] = line;
      seenNP[np] = line;
    });
    return errs;
  }

  /* ---------------- files ---------------- */
  var ALIASES = {
    sku: ["sku", "code", "item code", "product code"], name: ["name", "item", "item name", "product", "product name", "particulars"],
    category: ["category", "cat", "type"], plant: ["plant", "plant name", "plant code"], uom: ["uom", "unit", "units"],
    pack: ["pack", "pack size", "size"], price: ["price", "rate", "mrp", "cost"], hsn: ["hsn", "hsn code"],
    gst: ["gst", "gst %", "gst%", "gst rate", "tax"], active: ["active", "in use", "status"],
    area: ["area", "city", "place"], phone: ["phone", "mobile", "contact"], gstin: ["gstin", "gst no", "gst number"], state: ["state"]
  };
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = XLSX_URL; s.onload = res;
      s.onerror = function () { rej(new Error("Couldn't load the Excel reader. Check the internet connection, or use a CSV file.")); };
      document.head.appendChild(s);
    });
  }
  /* Reads the first sheet; the first row is the header. Returns rows keyed by our column names. */
  function parseCsv(text) {
    var rows = [], row = [], cur = "", q = false;
    text = text.replace(/^\uFEFF/, "");
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cur); rows.push(row); row = []; cur = "";
      } else cur += ch;
    }
    if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  function readSheet(file) {
    var isCsv = /\.csv$/i.test(file.name) || file.type === "text/csv";
    var getAoa = isCsv
      ? file.text().then(parseCsv)
      : loadXlsx().then(function () { return file.arrayBuffer(); }).then(function (buf) {
          var wb = XLSX.read(buf, { type: "array" });
          return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: "" });
        });
    return getAoa.then(function (aoa) {
      while (aoa.length && aoa[0].every(function (c) { return String(c).trim() === ""; })) aoa.shift();
      if (aoa.length < 2) throw new Error("The file has no rows under the header.");
      var head = aoa[0].map(function (h) { return String(h).trim().toLowerCase(); });
      var map = {};
      Object.keys(ALIASES).forEach(function (k) {
        var at = head.findIndex(function (h) { return ALIASES[k].indexOf(h) >= 0; });
        if (at >= 0) map[k] = at;
      });
      var rows = aoa.slice(1).filter(function (r) { return r.some(function (c) { return String(c).trim() !== ""; }); }).map(function (r) {
        var o = {};
        Object.keys(map).forEach(function (k) { o[k] = String(r[map[k]] === undefined ? "" : r[map[k]]).trim(); });
        return o;
      });
      rows.columns = map;
      return rows;
    });
  }
  function downloadTemplate(kind) {
    var plants = P.plants.filter(function (p) { return p.active; });
    var p1 = plants[0] ? plants[0].name : "Plant 1", p2 = plants[1] ? plants[1].name : p1;
    var rows = [TEMPLATE_COLS,
      ["", "Example raw material", "RM", "", "Kg", "", "50", "", "18", "yes"],
      ["", "Example packing material", "PM", "", "Nos", "", "1.50", "", "18", "yes"],
      ["", "Example semi-finished item", "SFG", p1, "Kg", "", "80", "", "", "yes"],
      ["", "Example product", "FG", p1, "Nos", "100 g", "40", "", "5", "yes"],
      ["", "Example product", "FG", p2, "Nos", "500 g", "150", "", "18", "yes"]];
    if (kind === "csv") {
      var text = rows.map(function (r) { return r.map(function (v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\r\n");
      save(new Blob([text], { type: "text/csv" }), "products-template.csv");
      return;
    }
    loadXlsx().then(function () {
      var wb = XLSX.utils.book_new();
      var ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = [10, 28, 10, 18, 8, 10, 10, 10, 6, 8].map(function (w) { return { wch: w }; });
      XLSX.utils.book_append_sheet(wb, ws, "Products");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Column", "What to put"],
        ["sku", "Your item code (optional; blank = made for you). Keep it the same when you upload again."],
        ["name", "Item name"], ["category", "RM, PM, SFG or FG"],
        ["plant", "One of: " + plants.map(function (p) { return p.name + " (" + p.code + ")"; }).join(", ") + ". Blank = all plants (RM/PM)."],
        ["uom", "Kg, Ltr, Nos, Pkt, Btl…"], ["pack", "Pack size, e.g. 75 g. One row per pack size."],
        ["price", "Rupees"], ["hsn", "4 to 8 digits"], ["gst", "Percent, e.g. 5 or 18"], ["active", "yes / no"],
        ["", "Delete the example rows before uploading."]]), "How to fill");
      XLSX.writeFile(wb, "products-template.xlsx");
    }).catch(function (e) { alert(e.message); });
  }
  function save(blob, name) {
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* ---------------- demo company (in memory, same rules) ---------------- */
  var Demo = (function () {
    var STD = [["RMS", "RM Store", "STORE", "RM"], ["PMS", "PM Store", "STORE", "PM"], ["PRD", "Production", "PRODUCTION", "RM,SFG"],
      ["PAK", "Packing", "PACKING", "SFG,PM,FG"], ["FGS", "FG Store", "STORE", "FG,SFG"], ["RTN", "Returns / Assessment Hold", "HOLD", "FG"],
      ["DMG", "Damaged / Expired Stock", "HOLD", "FG,SFG"]];
    var d = { company: { name: Suite.client().name, state: "Kerala", address: "", pincode: "", gstin: "", phone: "", email: "", logo: "" },
      plants: [], locations: [], routes: [], distributors: [], products: [] };
    function err(m) { throw new Error(m); }
    function out(extra) { return Object.assign({ ok: true }, JSON.parse(JSON.stringify(d)), extra || {}); }
    function call(action, p) {
      if (action === "profile") return out();
      if (action === "serviceAreas") return { ok: true, areas: d.areas || [] };
      if (action === "saveServiceAreas") { d.areas = (p.areas || []).map(function (x) { return { name: x.name || "Area", lat: x.lat, lng: x.lng, km: Number(x.km) || 10 }; }); return { ok: true, areas: d.areas }; }
      if (action === "saveCompanyProfile") { d.company = Object.assign({}, d.company, p.company); return { ok: true, company: d.company }; }
      if (action === "savePlants") {
        var names = {};
        var keepIds = {};
        p.plants.forEach(function (x, i) {
          if (names[key(x.name)]) err("Two plants are called \"" + x.name + "\"."); names[key(x.name)] = 1;
          var row = d.plants.filter(function (y) { return y.plant_id === x.plant_id; })[0];
          if (!row) {
            var code = (x.code || x.name.replace(/[^A-Za-z]/g, "").slice(0, 3) || "PLT").toUpperCase();
            while (d.plants.some(function (y) { return y.code === code; })) code = code.slice(0, 2) + Math.floor(Math.random() * 9 + 1);
            row = { plant_id: "P" + (d.plants.length + 1), code: code, sort: 0 };
            d.plants.push(row);
            STD.forEach(function (s, si) { d.locations.push({ location_id: code + "-" + s[0], name: s[1], plant_id: row.plant_id, type: s[2], categories: s[3], active: true, sort: d.plants.length * 100 + si, standard: s[0] }); });
          }
          row.name = x.name; row.active = true; row.sort = (i + 1) * 10; keepIds[row.plant_id] = 1;
        });
        d.plants.forEach(function (y) { if (!keepIds[y.plant_id]) y.active = false; });
        return out();
      }
      if (action === "saveLocations") {
        p.locations.forEach(function (l) {
          var row = d.locations.filter(function (y) { return y.location_id === l.location_id; })[0];
          if (!l.name) err("Every place needs a name.");
          if (!row) {
            var pl = d.plants.filter(function (y) { return y.plant_id === l.plant_id; })[0];
            row = { location_id: pl.code + "-X" + (d.locations.length + 1), plant_id: pl.plant_id, sort: 800 + d.locations.length, standard: "" };
            d.locations.push(row);
          }
          row.name = l.name; row.type = l.type; row.categories = String(l.categories).toUpperCase(); row.active = l.active !== false;
        });
        return out();
      }
      if (action === "saveRoutes") {
        var seen = {};
        p.routes.forEach(function (r) { var id = String(r.route_id).toUpperCase(); if (!id) err("Every route needs a code like R1."); if (seen[id]) err("Route " + id + " is listed twice."); seen[id] = 1; });
        d.routes.forEach(function (r) { if (!seen[r.route_id]) r.active = false; });
        p.routes.forEach(function (r, i) {
          var id = String(r.route_id).toUpperCase();
          var row = d.routes.filter(function (y) { return y.route_id === id; })[0];
          if (!row) { row = { route_id: id }; d.routes.push(row); }
          Object.assign(row, { name: r.name || "Route " + id, van: String(r.van || "").toUpperCase(), salesperson: r.salesperson, plant_id: r.plant_id, active: true, sort: (i + 1) * 10 });
        });
        d.routes.forEach(function (r, i) {
          var lid = "VAN-" + r.route_id, row = d.locations.filter(function (y) { return y.location_id === lid; })[0];
          if (!row) { row = { location_id: lid, type: "VEHICLE", categories: "FG", sort: 5000 + i, standard: "VAN" }; d.locations.push(row); }
          row.name = r.route_id + " - Delivery Van" + (r.van ? " (" + r.van + ")" : ""); row.plant_id = r.plant_id; row.active = r.active;
        });
        return out();
      }
      if (action === "saveDistributors") {
        var errs = [];
        p.distributors.forEach(function (x, i) { if (!x.name) errs.push({ row: i + 1, message: "Name is missing." }); });
        if (errs.length) return { ok: false, errors: errs };
        d.distributors = p.distributors.map(function (x, i) { return Object.assign({ dist_id: x.dist_id || "D" + ("00" + (i + 1)).slice(-3) }, x); });
        return out();
      }
      if (action === "setProductActive") {
        d.products.forEach(function (y) { if (y.sku === p.sku) y.active = !!p.active; });
        return out();
      }
      if (action === "saveProducts") {
        var pe = checkProducts(p.products, d.plants.filter(function (x) { return x.active; }));
        if (pe.length) return { ok: false, errors: pe, errorCount: pe.length };
        var added = 0, updated = 0, n = {};
        p.products.forEach(function (r) {
          var cat = catOf(r.category), pk = key(r.plant);
          var plant = d.plants.filter(function (x) { return key(x.name) === pk || key(x.code) === pk; })[0];
          var sku = String(r.sku || "").toUpperCase();
          var row = d.products.filter(function (y) { return (sku && y.sku === sku) || (key(y.name) === key(r.name) && key(y.pack) === key(r.pack)); })[0];
          if (!row) {
            n[cat] = (n[cat] || d.products.filter(function (y) { return y.category === cat; }).length) + 1;
            row = { sku: sku || cat + "-" + ("000" + n[cat]).slice(-4) }; d.products.push(row); added++;
          } else updated++;
          Object.assign(row, { name: r.name, category: cat, plant_id: plant ? plant.plant_id : "", uom: r.uom, pack: r.pack || "",
            price: num(r.price) || 0, hsn: r.hsn || "", gst: num(r.gst) || 0, active: key(r.active) !== "NO" });
        });
        return out({ added: added, updated: updated, deactivated: 0 });
      }
      return { ok: true };
    }
    return { call: call };
  })();

  /* ---------------- 6. accounts: CentraPlant books or Tally ---------------- */
  var ACC = null;

  function accCall(action, payload) {
    if (Suite.isDemo()) {
      var d = { ok: true, source: "books", linked: false, company: Suite.client().name, counts: {}, lastSync: "", lastError: "" };
      try { d = Object.assign(d, JSON.parse(sessionStorage.getItem("suite.demoAccounts") || "{}")); } catch (e) {}
      if (action === "saveAccountsSource") d.source = payload.source;
      if (action === "newTallyKey") return Promise.reject(new Error("The demo company can't pair with a real Tally. Try it on your own company."));
      try { sessionStorage.setItem("suite.demoAccounts", JSON.stringify({ source: d.source })); } catch (e) {}
      return Promise.resolve(d);
    }
    return call(action, payload);
  }

  function ago(iso) {
    if (!iso) return "";
    var mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return mins + " min ago";
    if (mins < 1440) return Math.round(mins / 60) + " h ago";
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }

  function stepAccounts(body, root) {
    if (!ACC) {
      body.innerHTML = '<p class="muted">Loading…</p>';
      accCall("accountsSetup", {}).then(function (r) { ACC = r; stepAccounts(body, root); })
        .catch(function (e) { body.innerHTML = '<p class="form-error">' + esc(e.message) + "</p>"; });
      return;
    }
    var a = ACC, tally = a.source === "tally";
    var status = "";
    if (tally) {
      if (!a.linked) status = '<span class="status soon">Not paired yet</span>';
      else if (a.lastError && (!a.lastSync || a.lastError.slice(0, 24) > a.lastSync)) status = '<span class="status soon">Problem</span> <span class="muted">' + esc(a.lastError.split(" · ").slice(1).join(" · ")) + "</span>";
      else if (a.lastSync) status = '<span class="status live">Connected</span> <span class="muted">Last synced ' + esc(ago(a.lastSync)) + " · " +
        (a.counts.ledgers || 0) + " ledgers · " + (a.counts.items || 0) + " stock items · " + (a.counts.vouchers || 0) + " vouchers</span>";
      else status = '<span class="status soon">Paired · waiting for the first sync</span>';
    }
    var nameNote = tally && a.tallyCompany && a.company && a.tallyCompany.trim().toLowerCase() !== a.company.trim().toLowerCase()
      ? '<p class="form-error">Tally sends data from "' + esc(a.tallyCompany) + '", but this company is "' + esc(a.company) + '". Make the names the same in both.</p>' : "";

    body.innerHTML = '<div class="panel"><h3>6. Accounts</h3>' +
      '<p class="muted" style="margin:0 0 16px">Where do you keep your accounts? Trade Recon, Cash Recon, Profit & Loss and the MIS Dashboard read the books from here.</p>' +
      '<div class="bk-modes">' +
        '<label class="bk-mode' + (!tally ? " on" : "") + '"><input type="radio" name="accSrc" value="books"' + (!tally ? " checked" : "") + '><span><b>In CentraPlant (Accounting-Books)</b><small>For companies without Tally. Ledgers, GST bills, receipts and payments, with Tally-style keys.</small></span></label>' +
        '<label class="bk-mode' + (tally ? " on" : "") + '"><input type="radio" name="accSrc" value="tally"' + (tally ? " checked" : "") + '><span><b>In Tally</b><small>You already use Tally. CentraPlant reads your ledgers, stock items and vouchers from it automatically.</small></span></label>' +
      "</div>" +
      (tally ?
        '<div class="acc-tally">' +
          '<div class="acc-status">' + status + "</div>" + nameNote +
          '<ol class="acc-steps">' +
            "<li><b>Switch on Tally's connection.</b> In Tally: <b>F1 (Help) → Settings → Connectivity → Client/Server configuration</b>. Set <i>TallyPrime acts as</i> to <b>Both</b> and <i>Port</i> to <b>9000</b>, then Ctrl + A. Keep Tally open with <b>" + esc(a.company || "your company") + "</b> loaded.</li>" +
            "<li><b>Download CentraPlant Tally Link</b> on the PC where Tally runs. It's a small script, already paired with this company." +
              '<div class="row-actions" style="margin-top:8px"><button class="btn btn-ink btn-small" type="button" id="accKey">' + (a.linked ? "Download again (new code)" : "Pair and download") + "</button>" +
              (a.linked ? '<button class="btn btn-line btn-small btn-danger" type="button" id="accUnlink">Unpair</button>' : "") + "</div>" +
              (a.linked ? '<p class="muted" style="margin:6px 0 0">Paired with code ending …' + esc(a.keyHint) + ". Downloading again makes a new code; the old script stops working.</p>" : "") + "</li>" +
            "<li><b>Start it once.</b> Open <b>PowerShell</b> (Start → type PowerShell) and paste:" +
              '<pre class="acc-cmd" id="accCmd">powershell -ExecutionPolicy Bypass -File "$HOME\\Downloads\\CentraPlantTallyLink.ps1" -Install</pre>' +
              '<button class="btn btn-line btn-small" type="button" id="accCopy">Copy</button>' +
              '<p class="muted" style="margin:6px 0 0">It sends your Tally data now, then every 15 minutes while you are signed in to Windows. To test without sending, put <b>-Check</b> instead of -Install.</p></li>' +
          "</ol>" +
          '<div class="row-actions"><button class="btn btn-line btn-small" type="button" id="accRefresh">Refresh status</button></div>' +
        "</div>" : "") +
      '<p class="muted" id="accMsg" role="status"></p><p class="form-error" id="accErr" role="alert"></p></div>';

    var msg = body.querySelector("#accMsg"), err = body.querySelector("#accErr");
    function after(r, text) { ACC = r; paint(root); var m = document.querySelector("#accMsg"); if (m) m.textContent = text || ""; }
    function fail(e) { msg.textContent = ""; err.textContent = (e && e.message) || "That didn't work. Try again."; }
    body.querySelectorAll("input[name=accSrc]").forEach(function (rd) {
      rd.onchange = function () {
        err.textContent = ""; msg.textContent = "Saving…";
        accCall("saveAccountsSource", { source: rd.value }).then(function (r) {
          var b = Suite.brandCached(); b.accounts = r.source; Suite.brandKeep(b);
          after(r, r.source === "tally" ? "Accounts are kept in Tally. Pair it below. Accounting-Books leaves the menu the next time the portal opens." : "Accounts are kept in CentraPlant (Accounting-Books).");
        }).catch(fail);
      };
    });
    var keyBtn = body.querySelector("#accKey");
    if (keyBtn) keyBtn.onclick = function () {
      err.textContent = ""; msg.textContent = "Pairing…";
      Promise.all([accCall("newTallyKey", {}), fetch("assets/tally-link.ps1", { cache: "no-store" }).then(function (x) {
        if (!x.ok) throw new Error("Couldn't get the script. Check your connection and try again."); return x.text();
      })]).then(function (both) {
        var r = both[0], tpl = both[1];
        var ps = function (v) { return String(v || "").replace(/'/g, "''"); };
        var text = tpl.replace("__CORE_URL__", ps(Suite.client().api)).replace("__LINK_KEY__", ps(r.key)).replace("__COMPANY__", ps(r.company));
        var blob = new Blob(["﻿" + text.replace(/\r?\n/g, "\r\n")], { type: "text/plain;charset=utf-8" });
        var link = document.createElement("a");
        link.href = URL.createObjectURL(blob); link.download = "CentraPlantTallyLink.ps1";
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(function () { URL.revokeObjectURL(link.href); }, 4000);
        delete r.key;
        after(r, "Downloaded CentraPlantTallyLink.ps1. Now do step 3 on the Tally PC.");
      }).catch(fail);
    };
    var un = body.querySelector("#accUnlink");
    if (un) un.onclick = function () {
      if (!un.dataset.sure) { un.dataset.sure = "1"; un.textContent = "Yes, unpair"; msg.textContent = "The script on the Tally PC will stop sending."; return; }
      accCall("unlinkTally", {}).then(function (r) { after(r, "Unpaired."); }).catch(fail);
    };
    var copy = body.querySelector("#accCopy");
    if (copy) copy.onclick = function () {
      var t = body.querySelector("#accCmd").textContent;
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { msg.textContent = "Copied."; })
        .catch(function () { msg.textContent = "Select the line and copy it."; });
    };
    var ref = body.querySelector("#accRefresh");
    if (ref) ref.onclick = function () {
      msg.textContent = "Checking…";
      accCall("accountsSetup", {}).then(function (r) { after(r, r.lastSync ? "Up to date." : "Nothing received yet."); }).catch(fail);
    };
  }

  /* ---------------- 6. brand kit (admins only) ----------------
     Logo, and the theme: one for every module, or each module its own.
     A theme is one colour, two colours (gradient) or the company's own picture, plus an optional pattern. */
  var SWATCHES = ["#0E5E63", "#1F6F43", "#2E7D32", "#1D4FA8", "#2A45A6", "#5B2C83", "#7A1F2E", "#B3261E", "#B86E00", "#D4A017", "#3E4A59", "#111827"];
  var SIDEBAR_TARGETS = ["company", "stockbook", "nexus"];      // these show their theme down a sidebar; the rest across a top band
  var bkTarget = "company";

  function modName(key) {
    if (key === "company") return "Company theme";
    var m = (window.MODULES || []).filter(function (x) { return x.id === key; })[0];
    return m ? m.name : key;
  }
  function blankLook() { return { style: "solid", accent: "", accent2: "", dir: "down", ink: "light", side: "", pattern: "" }; }

  /* demo company: the whole kit lives in this browser tab */
  function demoKit() {
    var k = null;
    try { k = JSON.parse(sessionStorage.getItem("suite.demoBrandKit") || "null"); } catch (e) {}
    k = k || { perModule: false, company: blankLook(), mods: {}, logo: "" };
    k.modules = ["stockbook", "stocktake", "fieldsales", "collections", "nexus", "cashrecon", "books", "pnl", "payroll", "mis"];
    return k;
  }
  function demoView(k) {
    try { sessionStorage.setItem("suite.demoBrandKit", JSON.stringify(k)); } catch (e) {}
    var pub = { logo: k.logo, accent: k.company.accent, pattern: k.company.pattern, look: k.company };
    Suite.brandKeep(pub);
    return { ok: true, brand: pub, perModule: k.perModule, company: k.company, mods: k.mods, modules: k.modules };
  }
  function brandCall(action, p) {
    if (!Suite.isDemo()) return call(action, p);
    var k = demoKit(), t = p.target || "company";
    if (action === "saveBrand") {
      if (p.perModule !== undefined) k.perModule = !!p.perModule;
      if (t !== "company" && p.useCompany) delete k.mods[t];
      else if (p.look) {
        var base = t === "company" ? k.company : (k.mods[t] || {});
        var l = Object.assign(blankLook(), p.look, { side: base.side || "", pattern: base.pattern || "" });
        if (t === "company") k.company = l; else k.mods[t] = l;
      }
    } else if (action === "uploadBrandImage" || action === "removeBrandImage") {
      var url = action === "uploadBrandImage" ? p.dataUrl : "";
      if (p.slot === "logo") k.logo = url;
      else {
        if (t !== "company" && !k.mods[t]) k.mods[t] = Object.assign(blankLook(), k.company, { side: "", pattern: "" });
        var look = t === "company" ? k.company : k.mods[t];
        look[p.slot] = url;
        if (p.slot === "side") look.style = url ? "picture" : (look.accent2 ? "gradient" : "solid");
      }
    }
    return Promise.resolve(demoView(k));
  }

  function previewHtml(target, L, logo) {
    var t = Suite.brandLook({ look: L });
    var bar = t.side || "linear-gradient(180deg,#0B4A4E,#0E5E63 55%,#3A8589)";
    var ink = t.side ? t.ink : "#FFFFFF";
    var acc = t.col ? t.col.acc : "#0E5E63";
    var name = target === "company" ? "Your portal" : modName(target);
    var pat = L.pattern ? ' style="background-image:linear-gradient(rgba(246,243,236,.86),rgba(246,243,236,.86)),url(\'' + esc(L.pattern) + '\');background-size:auto,120px"' : "";
    var logoHtml = logo ? '<img src="' + esc(logo) + '" alt="">' : '<div class="bk-nologo">Your logo</div>';
    var body = '<div class="bk-title" style="color:' + acc + '">' + esc(name) + '</div><div class="bk-cards"><i></i><i></i><i></i></div><div class="bk-table"></div>';
    if (SIDEBAR_TARGETS.indexOf(target) > -1) {
      return '<div class="bk-preview"><div class="bk-side" style="background:' + esc(bar) + ";color:" + ink + '">' + logoHtml +
        "<b>" + esc(name) + '</b><small>Menu</small><span class="on">Dashboard</span><span>Entries</span><span>Reports</span><span>Settings</span></div>' +
        '<div class="bk-main"' + pat + ">" + body + "</div></div>";
    }
    var across = t.side ? t.side.replace("180deg", "90deg") : bar;
    if (L.style !== "picture" && L.style !== "gradient" && t.col) across = "linear-gradient(90deg," + t.col.deep + " 0%," + t.col.acc + " 55%," + t.col.mid + " 100%)";
    return '<div class="bk-preview top"><div class="bk-band" style="background:' + esc(across) + ";color:" + ink + '">' + logoHtml + "<b>" + esc(name) + "</b><span>Sign out</span></div>" +
      '<div class="bk-main"' + pat + ">" + body + "</div></div>";
  }

  function swatchRow(name, current) {
    return '<div class="bk-swatches" data-swrow="' + name + '">' + SWATCHES.map(function (h) {
      return '<button type="button" class="bk-sw' + (current === h ? " on" : "") + '" data-sw="' + h + '" style="background:' + h + '" aria-label="Colour ' + h + '"></button>';
    }).join("") + '<label class="bk-own" title="Pick your own colour"><input type="color" data-own="' + name + '" value="' + esc(current || "#0E5E63") + '"> Own</label></div>';
  }

  function stepBrand(body, root) {
    if (!BRAND) {
      body.innerHTML = '<p class="muted">Loading your brand…</p>';
      brandCall("brandKit", {}).then(function (r) {
        if (Suite.isDemo()) r = demoView(demoKit());
        BRAND = r; stepBrand(body, root);
      }).catch(function (e) { body.innerHTML = '<p class="form-error">' + esc(e.message) + "</p>"; });
      return;
    }
    var K = BRAND;
    var logo = (K.brand && K.brand.logo) || "";
    if (!K.perModule) bkTarget = "company";
    var own = bkTarget !== "company" && !!K.mods[bkTarget];
    var L = Object.assign(blankLook(), bkTarget === "company" ? K.company : (K.mods[bkTarget] || K.company));
    var tall = SIDEBAR_TARGETS.indexOf(bkTarget) > -1;
    var editing = bkTarget === "company" || own;

    var list = K.perModule ? '<div class="bk-list"><button type="button" class="bk-row' + (bkTarget === "company" ? " on" : "") + '" data-target="company">' +
        swatchDot(K.company) + "<span><b>Company theme</b><small>Portal, sign-in, storefront and any module left alone</small></span></button>" +
        K.modules.map(function (key) {
          var m = K.mods[key];
          return '<button type="button" class="bk-row' + (bkTarget === key ? " on" : "") + '" data-target="' + key + '">' + swatchDot(m || K.company) +
            "<span><b>" + esc(modName(key)) + "</b><small>" + (m ? "Own theme" : "Company theme") + "</small></span></button>";
        }).join("") + "</div>" : "";

    var editor = "";
    if (bkTarget !== "company") {
      editor += '<label class="ca-check bk-usecompany"><input type="checkbox" id="bkUseCompany"' + (own ? "" : " checked") + "> Use the company theme for " + esc(modName(bkTarget)) + "</label>";
    }
    if (editing) {
      editor +=
        '<div class="bk-styles" role="radiogroup" aria-label="Theme style">' +
          [["solid", "One colour"], ["gradient", "Two colours"], ["picture", "My own picture"]].map(function (o) {
            return '<button type="button" role="radio" class="bk-style' + (L.style === o[0] ? " on" : "") + '" aria-checked="' + (L.style === o[0]) + '" data-style="' + o[0] + '">' + o[1] + "</button>";
          }).join("") + "</div>" +
        '<div data-for="solid gradient picture"><h4 class="bk-sub" data-label-acc>' + (L.style === "picture" ? "Button and heading colour" : L.style === "gradient" ? "First colour" : "Colour") + "</h4>" + swatchRow("accent", L.accent) + "</div>" +
        '<div data-for="gradient"><h4 class="bk-sub">Second colour</h4>' + swatchRow("accent2", L.accent2) +
          '<label class="field" style="max-width:260px"><span>Direction</span><select id="bkDir">' +
          [["down", "Top to bottom"], ["across", "Left to right"], ["diagonal", "Diagonal"]].map(function (o) {
            return '<option value="' + o[0] + '"' + (L.dir === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
          }).join("") + "</select></label></div>" +
        '<div data-for="picture"><h4 class="bk-sub">Your picture</h4><p class="muted">Anything you like: a photo, graffiti, a gradient made in Canva. ' +
          (tall ? "A <b>tall picture, about 400 × 1200 pixels</b>, for the sidebar." : "A <b>wide picture, about 1600 × 300 pixels</b>, for the top band.") + " Under 2 MB.</p>" +
          '<div class="row-actions"><label class="btn btn-line btn-small">' + (L.side ? "Change picture" : "Upload picture") + '<input type="file" id="bkSide" accept="image/png,image/jpeg,image/webp" hidden></label>' +
          (L.side ? '<button class="btn btn-line btn-small" type="button" data-rm="side">Remove</button>' : "") + "</div>" +
          '<label class="field" style="max-width:260px;margin-top:10px"><span>Words on the picture</span><select id="bkInk">' +
          '<option value="light"' + (L.ink !== "dark" ? " selected" : "") + ">Light words (for darker pictures)</option>" +
          '<option value="dark"' + (L.ink === "dark" ? " selected" : "") + ">Dark words (for lighter pictures)</option></select></label></div>" +
        '<div><h4 class="bk-sub">Background pattern (optional)</h4><p class="muted">A small, light, square tile, about <b>400 × 400 pixels</b>. It repeats faintly behind the pages.</p>' +
          '<div class="row-actions"><label class="btn btn-line btn-small">' + (L.pattern ? "Change pattern" : "Upload pattern") + '<input type="file" id="bkPattern" accept="image/png,image/jpeg,image/webp" hidden></label>' +
          (L.pattern ? '<button class="btn btn-line btn-small" type="button" data-rm="pattern">Remove</button>' : "") + "</div></div>" +
        '<div class="row-actions" style="margin-top:16px"><button class="btn btn-ink" type="button" id="bkSave" disabled>Save theme</button>' +
          (bkTarget === "company" && (L.accent || L.side) ? '<button class="btn btn-line" type="button" id="bkStd">Back to the standard look</button>' : "") + "</div>";
    } else {
      editor += '<p class="muted">' + esc(modName(bkTarget)) + " uses the company theme. Untick the box to give it its own colour, two colours or picture.</p>";
    }

    body.innerHTML = '<div class="panel bk"><h3>7. Brand</h3>' +
      (Suite.isDemo() ? '<p class="demo-hint" style="margin:0 0 16px">Demo company: try a logo and themes. They stay in this browser tab only. <button class="btn btn-line btn-small" type="button" id="bkReset" style="margin-left:8px">Reset demo</button></p>' : "") +
      '<p class="muted" style="margin:0 0 18px">Your logo and theme appear in the portal, on the sign-in page, on your storefront and in the modules. Modules pick up a change the next time each person signs in.</p>' +

      '<div class="bk-item"><h4>Company logo</h4><p class="muted">PNG with a clear (transparent) background works best. About <b>400 × 200 pixels</b>, wider than tall. Under 2 MB.</p>' +
        '<div class="row-actions">' + (logo ? '<img class="bk-logo-thumb" src="' + esc(logo) + '" alt="">' : "") +
        '<label class="btn btn-line btn-small">' + (logo ? "Change logo" : "Upload logo") + '<input type="file" id="bkLogo" accept="image/png,image/jpeg,image/webp" hidden></label>' +
        (logo ? '<button class="btn btn-line btn-small" type="button" data-rm="logo">Remove</button>' : "") + "</div></div>" +

      '<div class="bk-item"><h4>How should the modules look?</h4><div class="bk-modes">' +
        '<label class="bk-mode' + (!K.perModule ? " on" : "") + '"><input type="radio" name="bkMode" value="one"' + (!K.perModule ? " checked" : "") + "><span><b>One theme for all modules</b><small>Every module looks the same.</small></span></label>" +
        '<label class="bk-mode' + (K.perModule ? " on" : "") + '"><input type="radio" name="bkMode" value="each"' + (K.perModule ? " checked" : "") + "><span><b>Customise each module</b><small>Give modules their own colour or picture, so people can tell at a glance which one they are in.</small></span></label>" +
      "</div></div>" +

      '<div class="bk-grid' + (K.perModule ? " with-list" : "") + '">' + list +
        '<div class="bk-edit"><h4 class="bk-edit-title">' + esc(modName(bkTarget)) + (bkTarget === "company" && !K.perModule ? " (all modules)" : "") + "</h4>" + editor + "</div>" +
        '<div class="bk-prev">' + previewHtml(bkTarget, editing ? L : Object.assign(blankLook(), K.company), logo) + '<p class="muted" style="font-size:13.5px;margin:8px 0 0">Preview</p></div>' +
      "</div>" +
      '<p class="muted" id="bkMsg" role="status"></p><p class="form-error" id="bkErr" role="alert"></p></div>';

    wireBrand(body, root, K, L);
  }

  function swatchDot(L) {
    var t = Suite.brandLook({ look: L || {} });
    return '<i class="bk-dot" style="background:' + esc(t.side || "#0E5E63") + '"></i>';
  }

  function wireBrand(body, root, K, L) {
    var msg = body.querySelector("#bkMsg"), err = body.querySelector("#bkErr");
    var draft = Object.assign({}, L);
    function after(r, text) {
      BRAND = r;
      var pub = r.brand || {};
      Suite.brandKeep(pub); Suite.applyBrand(pub);
      paint(root);
      var m = document.querySelector("#bkMsg"); if (m) m.textContent = text || "";
    }
    function fail(e) { msg.textContent = ""; err.textContent = (e && e.message) || "That didn't work. Try again."; }
    function work(text) { err.textContent = ""; msg.textContent = text; }
    function dirty() {
      var save = body.querySelector("#bkSave"); if (save) save.disabled = false;
      var prev = body.querySelector(".bk-prev");
      prev.innerHTML = previewHtml(bkTarget, draft, (K.brand && K.brand.logo) || "") + '<p class="muted" style="font-size:13.5px;margin:8px 0 0">Preview (not saved yet)</p>';
    }
    function showFor() {
      body.querySelectorAll("[data-for]").forEach(function (el) { el.hidden = el.dataset.for.split(" ").indexOf(draft.style) === -1; });
      var lab = body.querySelector("[data-label-acc]");
      if (lab) lab.textContent = draft.style === "picture" ? "Button and heading colour" : draft.style === "gradient" ? "First colour" : "Colour";
    }
    showFor();

    body.querySelectorAll("input[name=bkMode]").forEach(function (r) {
      r.onchange = function () {
        work("Saving…");
        brandCall("saveBrand", { perModule: r.value === "each" }).then(function (res) {
          bkTarget = "company";
          after(res, r.value === "each" ? "Now pick a module on the left to give it its own theme." : "One theme for all modules. Module themes are kept in case you switch back.");
        }).catch(fail);
      };
    });
    body.querySelectorAll("[data-target]").forEach(function (b) { b.onclick = function () { bkTarget = b.dataset.target; paint(root); }; });
    var use = body.querySelector("#bkUseCompany");
    if (use) use.onchange = function () {
      work("Saving…");
      var p = use.checked ? { target: bkTarget, useCompany: true } : { target: bkTarget, look: Object.assign({}, K.company, { side: "", pattern: "" }) };
      brandCall("saveBrand", p).then(function (res) { after(res, use.checked ? modName(bkTarget) + " uses the company theme." : "Now choose " + modName(bkTarget) + "'s own theme."); }).catch(fail);
    };
    body.querySelectorAll("[data-style]").forEach(function (b) {
      b.onclick = function () {
        draft.style = b.dataset.style;
        body.querySelectorAll("[data-style]").forEach(function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", String(x === b)); });
        if (draft.style === "gradient" && !draft.accent2) draft.accent2 = "#D4A017";
        if (!draft.accent && draft.style !== "picture") draft.accent = "#0E5E63";
        showFor(); dirty();
      };
    });
    body.querySelectorAll("[data-swrow]").forEach(function (row) {
      var field = row.dataset.swrow;
      var setC = function (hex) {
        draft[field] = hex.toUpperCase();
        row.querySelectorAll(".bk-sw").forEach(function (x) { x.classList.toggle("on", x.dataset.sw === draft[field]); });
        dirty();
      };
      row.querySelectorAll(".bk-sw").forEach(function (x) { x.onclick = function () { setC(x.dataset.sw); }; });
      row.querySelector("[data-own]").addEventListener("input", function () { setC(this.value); });
    });
    var dir = body.querySelector("#bkDir"); if (dir) dir.onchange = function () { draft.dir = dir.value; dirty(); };
    var ink = body.querySelector("#bkInk"); if (ink) ink.onchange = function () { draft.ink = ink.value; dirty(); };
    var save = body.querySelector("#bkSave");
    if (save) save.onclick = function () {
      if (draft.style === "picture" && !draft.side) { err.textContent = "Upload a picture first, or choose one or two colours."; return; }
      work("Saving…");
      brandCall("saveBrand", { target: bkTarget, look: { style: draft.style, accent: draft.accent, accent2: draft.accent2, dir: draft.dir, ink: draft.ink } })
        .then(function (res) { after(res, "Theme saved."); }).catch(fail);
    };
    var std = body.querySelector("#bkStd");
    if (std) std.onclick = function () {
      work("Saving…");
      brandCall("saveBrand", { target: "company", look: { style: "solid", accent: "" } }).then(function (res) {
        return L.side ? brandCall("removeBrandImage", { slot: "side", target: "company" }) : res;
      }).then(function (res) { after(res, "Back to the standard look."); }).catch(fail);
    };
    [["#bkLogo", "logo", 800], ["#bkSide", "side", 1800], ["#bkPattern", "pattern", 600]].forEach(function (x) {
      var input = body.querySelector(x[0]); if (!input) return;
      input.onchange = function () {
        var f = input.files && input.files[0]; if (!f) return;
        work("Uploading…");
        // keep any colours picked but not saved yet
        var first = x[1] === "side" && body.querySelector("#bkSave") && !body.querySelector("#bkSave").disabled
          ? brandCall("saveBrand", { target: bkTarget, look: { style: "picture", accent: draft.accent, accent2: draft.accent2, dir: draft.dir, ink: draft.ink } })
          : Promise.resolve();
        first.then(function () { return shrinkKeep(f, x[2]); })
          .then(function (dataUrl) { return brandCall("uploadBrandImage", { slot: x[1], target: bkTarget, dataUrl: dataUrl }); })
          .then(function (res) { after(res, x[1] === "logo" ? "Logo saved." : x[1] === "side" ? "Picture saved." : "Pattern saved."); })
          .catch(function (e) { input.value = ""; fail(e); });
      };
    });
    body.querySelectorAll("[data-rm]").forEach(function (btn) {
      btn.onclick = function () {
        work("Removing…");
        brandCall("removeBrandImage", { slot: btn.dataset.rm, target: bkTarget }).then(function (res) { after(res, "Removed."); }).catch(fail);
      };
    });
    var reset = body.querySelector("#bkReset");
    if (reset) reset.onclick = function () {
      if (!reset.dataset.sure) { reset.dataset.sure = "1"; reset.textContent = "Yes, clear everything"; msg.textContent = "This clears the logo, themes and storefront you tried in this tab."; return; }
      Suite.resetDemo(); BRAND = null; bkTarget = "company"; paint(root);
      setTimeout(function () { var m = document.querySelector("#bkMsg"); if (m) m.textContent = "Demo reset: back to blank."; }, 50);
    };
  }

  /* Shrinks a picture in the browser; PNGs stay PNG so a clear background stays clear. */
  function shrinkKeep(file, maxSide) {
    return new Promise(function (resolve, reject) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { reject(new Error("Choose a PNG, JPG or WebP picture.")); return; }
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
        var cv = document.createElement("canvas"); cv.width = w; cv.height = h;
        var ctx = cv.getContext("2d"), png = file.type === "image/png";
        if (!png) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(png ? cv.toDataURL("image/png") : cv.toDataURL("image/jpeg", 0.88));
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("That file couldn't be read as a picture.")); };
      img.src = url;
    });
  }

  window.Company = { render: render };
})();
