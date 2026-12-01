/* Martingale Property Management: page behavior. No dependencies. */
(function () {
  "use strict";

  // ---- Configure before launch ----
  var CONFIG = {
    leadEndpoint: "",   // POST JSON here (CRM webhook). Empty = saved in this browser only, for testing.
    minFee: 750,
    tiers: [
      { min: 3, max: 20, rate: 0.06 },
      { min: 21, max: 60, rate: 0.05 },
      { min: 61, max: 99999, rate: 0.04 }
    ]
  };
  var OPEN_DATA = "https://data.cityofnewyork.us/resource/";

  // Plain language definitions shown in tooltips
  var TIPS = {
    hpd: ["HPD", "New York City Department of Housing Preservation and Development. Enforces the Housing Maintenance Code and runs annual property registration."],
    dob: ["DOB", "New York City Department of Buildings. Enforces the building code and issues permits, inspections and sign offs."],
    ecb: ["ECB", "Building violations with civil penalties, heard at the Office of Administrative Trials and Hearings (formerly the Environmental Control Board)."],
    dhcr: ["DHCR", "New York State Division of Housing and Community Renewal. Oversees rent stabilization, including annual rent registration."],
    dobnow: ["DOB NOW", "The Department of Buildings online system for permit applications, filings and inspections."],
    certify: ["Certification of Correction", "A filing that proves a violation was corrected. Most violations remain open until one is filed and accepted."],
    ll84: ["Local Law 84", "Annual energy and water benchmarking for buildings over 25,000 square feet."],
    ll97: ["Local Law 97", "Carbon emissions limits for buildings over 25,000 square feet, with an annual report. Limits tighten in 2030."],
    ll152: ["Local Law 152", "Periodic gas piping inspection by a licensed master plumber, on a four year cycle set by community district."],
    fisp: ["Facade Inspection", "The Facade Inspection and Safety Program (Local Law 11) for buildings over six stories, on a five year cycle."],
    stabilized: ["Rent Stabilized", "Units whose rents and renewals are regulated by New York State law. Leases need specific riders and registration."],
    rentcontrol: ["Jersey City Rent Control", "Covered buildings file an annual registration statement with the Office of Landlord Tenant Relations, including rents and proof of insurance."],
    njreg: ["Landlord Registration", "New Jersey requires a registration statement for rental dwellings, filed with the municipality or, for three or more units, with the state."],
    leadsafe: ["Lead Safe Certification", "New Jersey requires lead paint inspection of most rental units built before 1978, including at tenant turnover."],
    njdca: ["Multiple Dwelling Inspection", "The New Jersey Department of Community Affairs registers and periodically inspects buildings with three or more units."],
    jcheat: ["Heat Season", "Jersey City's property maintenance code sets minimum indoor temperatures during the heating season."],
    classA: ["Class A: Non Hazardous", "Usually 90 days to correct. Examples include minor leaks or missing signage."],
    classB: ["Class B: Hazardous", "Usually 30 days to correct. Examples include missing smoke detectors or defective doors."],
    classC: ["Class C: Immediately Hazardous", "Usually 24 hours to correct. Examples include no heat or hot water, or lead paint hazards. Some items have different windows."],
    collected: ["Collected Rent", "The fee applies only to rent actually received, not rent billed. Vacant units carry no management fee."],
    illustrative: ["Illustrative", "Sample figures that show the kind of work and reporting we provide. They are not results from a specific client building."],
    survey: ["Source", "Buildium 2026 Rental Owners Survey of 300 small portfolio owners. Owners could select more than one reason."]
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function track(name, data) { window.dataLayer = window.dataLayer || []; window.dataLayer.push(Object.assign({ event: name }, data || {})); }

  // ---- Snackbar ----
  var snack = $("#snackbar"), snackT;
  function snackbar(msg) {
    snack.textContent = msg;
    snack.classList.add("is-on");
    clearTimeout(snackT);
    snackT = setTimeout(function () { snack.classList.remove("is-on"); }, 5000);
  }

  function postLead(payload) {
    payload.page = location.href;
    payload.at = new Date().toISOString();
    track("lead_submit", { lead_type: payload.type });
    if (!CONFIG.leadEndpoint) {
      try { var all = JSON.parse(localStorage.getItem("martingale_leads") || "[]"); all.push(payload); localStorage.setItem("martingale_leads", JSON.stringify(all)); } catch (e) {}
      return Promise.resolve();
    }
    return fetch(CONFIG.leadEndpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { if (!r.ok) throw new Error("Lead post failed"); });
  }

  // ---- Placeholder view (local or ?draft) ----
  if (location.protocol === "file:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]draft\b/.test(location.search)) document.body.classList.add("is-draft");
  var chip = $("#draftChip");
  chip.addEventListener("click", function () {
    var on = document.body.classList.toggle("show-ph");
    chip.setAttribute("aria-pressed", String(on));
  });

  // ---- Ripple on pressable surfaces ----
  document.addEventListener("pointerdown", function (e) {
    var el = e.target.closest(".btn, .chip, .seg button, .fab, .icon-btn, .drawer__item, .nav a, .faq summary");
    if (!el || el.disabled) return;
    var r = el.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2;
    var s = document.createElement("span");
    s.className = "ripple";
    s.style.width = s.style.height = d + "px";
    s.style.left = (e.clientX - r.left - d / 2) + "px";
    s.style.top = (e.clientY - r.top - d / 2) + "px";
    el.appendChild(s);
    setTimeout(function () { s.remove(); }, 550);
  });

  // ---- Tooltips: hover or focus on desktop, tap to toggle on touch, Escape to close ----
  var tip = $("#tooltip"), tipFor = null;
  function showTip(el) {
    var t = TIPS[el.getAttribute("data-tip")];
    if (!t) return;
    tip.innerHTML = "";
    var b = document.createElement("b"); b.textContent = t[0];
    tip.appendChild(b); tip.appendChild(document.createTextNode(t[1]));
    tip.classList.add("is-on");
    el.setAttribute("aria-describedby", "tooltip");
    tipFor = el;
    var r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight, m = 12;
    var left = Math.min(Math.max(m, r.left + r.width / 2 - tw / 2), window.innerWidth - tw - m);
    var top = r.bottom + 8;
    if (top + th > window.innerHeight - m) top = r.top - th - 8;
    tip.style.transform = "translate(" + Math.round(left) + "px," + Math.round(Math.max(m, top)) + "px)";
  }
  function hideTip() {
    if (tipFor) tipFor.removeAttribute("aria-describedby");
    tip.classList.remove("is-on"); tipFor = null;
  }
  var hoverCapable = window.matchMedia("(hover: hover)").matches;
  $$("[data-tip]").forEach(function (el) {
    if (hoverCapable) {
      el.addEventListener("mouseenter", function () { showTip(el); });
      el.addEventListener("mouseleave", hideTip);
    }
    el.addEventListener("focus", function () { showTip(el); });
    el.addEventListener("blur", hideTip);
    el.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); if (tipFor === el && !hoverCapable) hideTip(); else showTip(el); });
  });
  document.addEventListener("click", function (e) { if (tipFor && !e.target.closest("[data-tip]")) hideTip(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideTip(); });
  window.addEventListener("scroll", hideTip, { passive: true });

  // ---- App bar elevation, FAB ----
  var appbar = $(".appbar"), fab = $("#fab"), hero = $(".hero"), proposal = $("#proposal");
  function onScroll() {
    appbar.classList.toggle("is-raised", window.scrollY > 4);
    var pr = proposal.getBoundingClientRect();
    var past = hero.getBoundingClientRect().bottom < 0;
    var atForm = pr.top < window.innerHeight * 0.85 && pr.bottom > 0;
    fab.classList.toggle("is-on", past && !atForm);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // ---- Drawer ----
  var drawer = $("#drawer"), menuBtn = $(".menu-btn");
  function setDrawer(open) {
    drawer.classList.toggle("is-open", open);
    drawer.setAttribute("aria-hidden", String(!open));
    menuBtn.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
    if (open) setTimeout(function () { $(".drawer__head .icon-btn", drawer).focus(); }, 50);
  }
  menuBtn.addEventListener("click", function () { setDrawer(true); });
  $$("[data-close]", drawer).forEach(function (el) { el.addEventListener("click", function () { setDrawer(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && drawer.classList.contains("is-open")) { setDrawer(false); menuBtn.focus(); } });

  $$("[data-track]").forEach(function (el) { el.addEventListener("click", function () { track("cta_click", { cta: el.getAttribute("data-track") }); }); });

  // =====================================================================
  // Building Lookup (NYC Open Data, live)
  // =====================================================================
  var ABBR = { ST: "STREET", STR: "STREET", AVE: "AVENUE", AV: "AVENUE", PL: "PLACE", RD: "ROAD", BLVD: "BOULEVARD", PKWY: "PARKWAY", PKY: "PARKWAY", DR: "DRIVE", CT: "COURT", LN: "LANE", TER: "TERRACE", TERR: "TERRACE", HWY: "HIGHWAY", SQ: "SQUARE", E: "EAST", W: "WEST", N: "NORTH", S: "SOUTH", FT: "FORT", MT: "MOUNT" };
  function normStreet(s) {
    return s.toUpperCase().replace(/[.,#']/g, " ").split(/\s+/).filter(Boolean).map(function (t) {
      t = t.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1");
      return ABBR[t] || t;
    }).join(" ");
  }
  function q(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
  function soql(dataset, params) {
    var qs = Object.keys(params).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
    var ctrl = "AbortController" in window ? new AbortController() : null;
    var t = ctrl && setTimeout(function () { ctrl.abort(); }, 15000);
    return fetch(OPEN_DATA + dataset + ".json?" + qs, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (t) clearTimeout(t); if (!r.ok) throw new Error("Open Data " + r.status); return r.json(); });
  }
  function titleCase(s) { return String(s || "").toLowerCase().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); }); }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }
  function ordinalStreet(s) {
    return titleCase(s).replace(/\b(\d+)\b(?= (Street|Avenue|Place|Road|Drive|Court|Lane|Terrace))/g, function (n) {
      var t = n % 100, u = n % 10;
      return n + ((t > 10 && t < 14) ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th");
    });
  }
  function cleanDesc(d) {
    var s = String(d || "").replace(/\s+/g, " ").trim();
    var m = s.match(/\b(ABATE|REPAIR|REPLACE|PROVIDE|REMOVE|PROPERLY|TRACE|POST|FILE|ARRANGE|INSTALL|CORRECT|DISCONTINUE|MAINTAIN|PAINT|SUPPLY|OBTAIN|RESTORE|REGISTER|SEAL|CLEAN|LEGALIZE|FURNISH|ELIMINATE|INVESTIGATE|MAKE|KEEP)\b/i);
    if (m) s = s.slice(m.index);
    s = s.replace(/\s*,?\s*located at\b.*$/i, "");
    s = s.toLowerCase().replace(/^./, function (c) { return c.toUpperCase(); });
    return s.length > 130 ? s.slice(0, 127).replace(/\s+\S*$/, "") + "..." : s;
  }

  var lookupForm = $("#lookupForm"), msg = $("#lookupMsg"), result = $("#lookupResult"), prog = $("#lookupProgress");
  var lastCheck = null;
  function setMsg(html) { msg.innerHTML = html; msg.classList.toggle("is-on", !!html); }
  function fieldError(id, on) { $("#" + id).closest(".tf").classList.toggle("is-error", on); }

  lookupForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var hn = $("#hn").value.trim().toUpperCase(), st = $("#st").value.trim(), boro = $("#boro").value;
    fieldError("hn", !hn); fieldError("st", !st);
    if (!hn || !st) { setMsg("Enter the building number and street."); return; }
    var street = normStreet(st);
    var like = street.split(" ").map(function (t) { return "upper(streetname) like " + q("%" + t + "%"); }).join(" AND ");
    var btn = lookupForm.querySelector("button[type=submit]");
    btn.disabled = true; prog.classList.add("is-on");
    result.classList.remove("is-on"); setMsg("");
    track("lookup_start", { boro: boro });

    soql("kj4p-ruqc", {
      "$select": "buildingid,bin,housenumber,streetname,boro,legalclassa,legalclassb,legalstories,dobbuildingclass",
      "$where": "boroid=" + q(boro) + " AND housenumber=" + q(hn) + " AND (upper(streetname)=" + q(street) + " OR (" + like + "))",
      "$limit": "10"
    }).then(function (rows) {
      if (!rows.length) { setMsg("We could not find that address in city building records. Check the spelling, or use the full street name, such as Avenue J or East 21 Street. Some one and two family homes are not listed."); return null; }
      var b = rows.filter(function (r) { return r.streetname === street; })[0] || rows[0];
      var hpdWhere = "violationstatus='Open' AND buildingid=" + q(b.buildingid);
      return Promise.all([
        soql("wvxf-dwi5", { "$select": "class,count(*) as n", "$where": hpdWhere, "$group": "class" }),
        soql("wvxf-dwi5", { "$select": "class,novdescription,inspectiondate", "$where": hpdWhere + " AND class in('C','B')", "$order": "class DESC, inspectiondate DESC", "$limit": "3" }),
        b.bin ? soql("3h2n-5cm9", { "$select": "count(*) as n", "$where": "bin=" + q(b.bin) + " AND violation_category like '%ACTIVE%'" }) : Promise.resolve([{ n: 0 }]),
        b.bin ? soql("6bgk-3dad", { "$select": "count(*) as n, sum(balance_due) as due", "$where": "bin=" + q(b.bin) + " AND ecb_violation_status='ACTIVE'" }) : Promise.resolve([{ n: 0, due: 0 }])
      ]).then(function (res) { render(b, res); });
    }).catch(function () {
      setMsg('City records did not respond. Please try again shortly, or <a href="#proposal">send us the address</a> and we will review it.');
    }).then(function () { btn.disabled = false; prog.classList.remove("is-on"); });
  });

  function render(b, res) {
    var c = { A: 0, B: 0, C: 0 };
    res[0].forEach(function (r) { if (c.hasOwnProperty(r.class)) c[r.class] = +r.n; });
    var dob = +((res[2][0] || {}).n || 0), ecb = +((res[3][0] || {}).n || 0), due = +((res[3][0] || {}).due || 0);
    var total = c.A + c.B + c.C + dob + ecb;
    var units = (+b.legalclassa || 0) + (+b.legalclassb || 0);
    $("#rAddr").textContent = b.housenumber + " " + ordinalStreet(b.streetname) + ", " + titleCase(b.boro);
    var prof = [];
    if (units) prof.push(units + (units === 1 ? " Unit" : " Units"));
    if (+b.legalstories) prof.push(b.legalstories + " Stories");
    $("#rProfile").textContent = prof.join(", ");
    $("#rA").textContent = c.A; $("#rB").textContent = c.B; $("#rC").textContent = c.C;
    $("#rDob").textContent = dob; $("#rEcb").textContent = ecb;
    $("#rEcbDue").textContent = "Penalties owed: " + money(due);
    var v;
    if (total === 0) v = "<b>No open violations on record.</b> The Compliance Plan keeps it that way with weekly monitoring and every annual filing made early.";
    else if (c.C > 0) v = "<b>" + c.C + " immediately hazardous violation" + (c.C > 1 ? "s" : "") + ".</b> Class C conditions carry the shortest deadlines. Many may already be repaired and only need certification; we can begin this week.";
    else if (due > 0) v = "<b>" + money(due) + " in ECB penalties outstanding.</b> Once a condition is cured and certified, some penalties may be reduced. We can review which apply.";
    else v = "<b>" + total + " open record" + (total > 1 ? "s" : "") + ".</b> Open violations appear in refinancing, insurance and sale reviews. Most can be closed with a repair and the correct filing.";
    $("#rVerdict").innerHTML = v;
    var ul = $("#rRecent"); ul.innerHTML = "";
    res[1].forEach(function (r) {
      var li = document.createElement("li");
      var bd = document.createElement("span");
      bd.className = "badge " + (r.class === "C" ? "badge--err" : "badge--warn");
      bd.textContent = r.class;
      var sp = document.createElement("span"); sp.textContent = cleanDesc(r.novdescription);
      li.appendChild(bd); li.appendChild(sp); ul.appendChild(li);
    });
    lastCheck = { address: $("#rAddr").textContent, hpdA: c.A, hpdB: c.B, hpdC: c.C, dob: dob, ecb: ecb, ecbDue: due, units: units };
    result.classList.add("is-on");
    track("lookup_result", { total: total, class_c: c.C });
    if (window.innerWidth < 960) result.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  $("#planForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var em = $("#planEmail"), ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim());
    fieldError("planEmail", !ok);
    if (!ok) { em.focus(); return; }
    postLead({ type: "violation_plan", email: em.value.trim(), check: lastCheck }).then(function () {
      snackbar("Thank you. A partner will email your written plan within one business day.");
      $("#wEmail").value = em.value.trim();
      if (lastCheck) $("#wAddr").value = lastCheck.address;
      pick("need", "violations", true);
      em.value = "";
    }).catch(function () { snackbar("Something went wrong. Please call us instead."); });
  });

  // =====================================================================
  // Compliance calendar
  // =====================================================================
  var city = "nyc", type = "all";
  function filterCal() {
    $$("#calList .cal__item").forEach(function (li) {
      li.hidden = !(li.getAttribute("data-city") === city && (" " + li.getAttribute("data-types") + " ").indexOf(" " + type + " ") > -1);
    });
    $$("#typeChips .chip").forEach(function (c) {
      var f = c.getAttribute("data-for");
      c.hidden = !!f && f !== city;
      c.setAttribute("aria-pressed", String(c.getAttribute("data-type") === type));
    });
  }
  $$(".seg [data-city]").forEach(function (b) {
    b.addEventListener("click", function () {
      city = b.getAttribute("data-city"); type = "all";
      $$(".seg [data-city]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      filterCal();
    });
  });
  $$("#typeChips .chip").forEach(function (c) { c.addEventListener("click", function () { type = c.getAttribute("data-type"); filterCal(); }); });

  // =====================================================================
  // Estimate
  // =====================================================================
  var unitsIn = $("#units"), rentIn = $("#rent");
  function num(s) { return +String(s).replace(/[^\d.]/g, "") || 0; }
  function calc() {
    var u = +unitsIn.value, r = num(rentIn.value);
    $("#unitsOut").textContent = u;
    unitsIn.style.setProperty("--p", ((u - unitsIn.min) / (unitsIn.max - unitsIn.min) * 100) + "%");
    var tier = CONFIG.tiers.filter(function (t) { return u >= t.min && u <= t.max; })[0] || CONFIG.tiers[0];
    var fee = Math.max(u * r * tier.rate, CONFIG.minFee);
    $("#feeOut").textContent = money(fee);
    $("#perOut").textContent = money(fee / u);
    $$("#tiers .tag").forEach(function (li) { li.classList.toggle("is-on", u >= +li.getAttribute("data-min") && u <= +li.getAttribute("data-max")); });
  }
  unitsIn.addEventListener("input", calc);
  rentIn.addEventListener("input", calc);
  rentIn.addEventListener("blur", function () { var n = num(rentIn.value); rentIn.value = n ? n.toLocaleString("en-US") : ""; calc(); });
  calc();

  // =====================================================================
  // Proposal wizard (chip groups, three steps)
  // =====================================================================
  var wForm = $("#wForm"), wErr = $("#wErr"), wNext = $("#wNext"), wBack = $("#wBack"), step = 1, TOTAL = 3;
  function group(name) { return $('[data-group="' + name + '"]', wForm); }
  function picked(name) { return $$('.chip[aria-pressed="true"]', group(name)).map(function (c) { return c.getAttribute("data-value"); }); }
  function pick(name, value, on) {
    var g = group(name), multi = g.hasAttribute("data-multi");
    $$(".chip", g).forEach(function (c) {
      if (c.getAttribute("data-value") === value) c.setAttribute("aria-pressed", String(on !== undefined ? on : c.getAttribute("aria-pressed") !== "true"));
      else if (!multi) c.setAttribute("aria-pressed", "false");
    });
  }
  $$("[data-group] .chip", wForm).forEach(function (c) {
    c.addEventListener("click", function () { pick(c.closest("[data-group]").getAttribute("data-group"), c.getAttribute("data-value")); wErr.textContent = ""; });
  });

  function show(n) {
    step = n;
    $$(".wstep", wForm).forEach(function (fs) { fs.classList.toggle("is-on", +fs.getAttribute("data-step") === n); });
    $("#wBar").style.width = (n / TOTAL * 100) + "%";
    $("#wCount").textContent = "Step " + n + " of " + TOTAL;
    wBack.hidden = n === 1;
    wNext.textContent = n === TOTAL ? "Submit Request" : "Continue";
    wErr.textContent = "";
  }
  function validate(n) {
    if (n === 1 && !picked("need").length) return "Select at least one service.";
    if (n === 1 && !picked("area").length) return "Select a location.";
    if (n === 2 && !picked("size").length) return "Select the number of units.";
    if (n === 3) {
      var name = $("#wName"), phone = $("#wPhone"), email = $("#wEmail"), bad = null;
      ["wName", "wPhone", "wEmail"].forEach(function (id) { fieldError(id, false); });
      if (!name.value.trim()) bad = bad || ["wName", "Enter your full name."];
      if (phone.value.replace(/\D/g, "").length < 10) bad = bad || ["wPhone", "Enter a phone number we can call."];
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) bad = bad || ["wEmail", "Enter a valid email address."];
      if (bad) { fieldError(bad[0], true); $("#" + bad[0]).focus(); return bad[1]; }
    }
    return "";
  }
  wNext.addEventListener("click", function () {
    var err = validate(step);
    if (err) { wErr.textContent = err; return; }
    track("form_step", { step: step });
    if (step < TOTAL) { show(step + 1); return; }
    if (wForm.company_site.value) return;
    wNext.disabled = true;
    postLead({
      type: "building_review", needs: picked("need"), area: picked("area")[0], size: picked("size")[0], traits: picked("trait"),
      address: $("#wAddr").value.trim(), name: $("#wName").value.trim(), phone: $("#wPhone").value.trim(),
      email: $("#wEmail").value.trim(), note: $("#wNote").value.trim(), check: lastCheck
    }).then(function () {
      wForm.style.display = "none"; $(".wizard__head").style.display = "none";
      $("#wBar").style.width = "100%"; $("#wDone").classList.add("is-on");
      snackbar("Request received. A partner will call within one business day.");
    }).catch(function () { wErr.textContent = "Your request could not be sent. Please call us instead."; wNext.disabled = false; });
  });
  wBack.addEventListener("click", function () { if (step > 1) show(step - 1); });
  wForm.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); wNext.click(); } });

  var PLAN_NEED = { project: "violations", compliance: "registrations", full: "full" };
  $$("[data-plan]").forEach(function (a) { a.addEventListener("click", function () { pick("need", PLAN_NEED[a.getAttribute("data-plan")], true); }); });
  $$('[data-prefill="jc"]').forEach(function (a) { a.addEventListener("click", function () { pick("area", "Jersey City", true); pick("need", "violations", true); }); });
})();
