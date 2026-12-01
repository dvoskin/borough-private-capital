/* Borough Property Management: page behavior. No dependencies. */
(function () {
  "use strict";

  // ---- Config: wire these before launch ----
  var CONFIG = {
    leadEndpoint: "",          // POST JSON here (CRM webhook, Formspree, Zapier, etc). Empty = saved locally for testing.
    minFee: 750,               // full management monthly minimum
    tiers: [                   // full management rate by unit count
      { min: 3, max: 20, rate: 0.06 },
      { min: 21, max: 60, rate: 0.05 },
      { min: 61, max: 99999, rate: 0.04 }
    ]
  };
  var OPEN_DATA = "https://data.cityofnewyork.us/resource/";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function track(name, data) {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(Object.assign({ event: name }, data || {}));
  }

  function postLead(payload) {
    payload.page = location.href;
    payload.at = new Date().toISOString();
    track("lead_submit", { lead_type: payload.type });
    if (!CONFIG.leadEndpoint) {
      try {
        var all = JSON.parse(localStorage.getItem("borough_leads") || "[]");
        all.push(payload);
        localStorage.setItem("borough_leads", JSON.stringify(all));
      } catch (e) { /* storage blocked: fine for a test */ }
      return Promise.resolve();
    }
    return fetch(CONFIG.leadEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (r) { if (!r.ok) throw new Error("Lead post failed"); });
  }

  // ---- Draft placeholders toggle (local / ?draft only) ----
  var isDraft = location.protocol === "file:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]draft\b/.test(location.search);
  if (isDraft) document.body.classList.add("is-draft");
  var chip = $("#draftChip");
  if (chip) chip.addEventListener("click", function () {
    var on = document.body.classList.toggle("show-ph");
    chip.setAttribute("aria-pressed", String(on));
    chip.querySelector("span").textContent = on ? "Hide Placeholders" : "Show Placeholders";
  });

  // ---- Header + mobile bar ----
  var header = $(".header"), mbar = $("#mbar"), hero = $(".hero");
  function onScroll() {
    var y = window.scrollY;
    header.classList.toggle("is-scrolled", y > 8);
    if (mbar && hero) {
      var past = y > hero.offsetTop + hero.offsetHeight - 200;
      var atForm = $("#proposal").getBoundingClientRect().top < window.innerHeight * 0.6 && $("#proposal").getBoundingClientRect().bottom > 0;
      mbar.classList.toggle("is-on", past && !atForm);
    }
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
    if (open) $(".drawer__close", drawer).focus();
  }
  menuBtn.addEventListener("click", function () { setDrawer(true); });
  $$("[data-close]", drawer).forEach(function (el) { el.addEventListener("click", function () { setDrawer(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && drawer.classList.contains("is-open")) { setDrawer(false); menuBtn.focus(); } });

  // ---- Reveal below the fold ----
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    $$(".rv").forEach(function (el) { io.observe(el); });
  } else {
    $$(".rv").forEach(function (el) { el.classList.add("is-in"); });
  }

  // ---- CTA tracking ----
  $$("[data-track]").forEach(function (el) { el.addEventListener("click", function () { track("cta_click", { cta: el.getAttribute("data-track") }); }); });

  // =====================================================================
  // Building Violation Check (NYC Open Data, live)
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
  function cleanDesc(d) {
    // Skip the legal citation ("§ 27-2005 ADM CODE ...") and start at the instruction itself
    var s = String(d || "").replace(/\s+/g, " ").trim();
    var m = s.match(/\b(ABATE|REPAIR|REPLACE|PROVIDE|REMOVE|PROPERLY|TRACE|POST|FILE|ARRANGE|INSTALL|CORRECT|DISCONTINUE|MAINTAIN|PAINT|SUPPLY|OBTAIN|RESTORE|REGISTER|SEAL|CLEAN|LEGALIZE|FURNISH|ELIMINATE|INVESTIGATE|MAKE|KEEP)\b/i);
    if (m) s = s.slice(m.index);
    s = s.replace(/\s*,?\s*located at\b.*$/i, function (x) { return x.length > 60 ? "" : x; });
    return s.toLowerCase().replace(/\bapt\b/g, "apt.").replace(/^./, function (c) { return c.toUpperCase(); });
  }

  var checkForm = $("#checkForm"), statusEl = $("#checkStatus"), resultEl = $("#checkResult");
  var lastCheck = null;

  function setStatus(html) { statusEl.innerHTML = html; statusEl.classList.toggle("is-on", !!html); }

  checkForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var hn = $("#hn").value.trim().toUpperCase(), st = $("#st").value.trim(), boro = $("#boro").value;
    $("#hn").setAttribute("aria-invalid", String(!hn));
    $("#st").setAttribute("aria-invalid", String(!st));
    if (!hn || !st) { setStatus("Enter the building number and street."); return; }
    var street = normStreet(st);
    var tokens = street.split(" ").filter(function (t) { return t.length > 0; });
    var like = tokens.map(function (t) { return "upper(streetname) like " + q("%" + t + "%"); }).join(" AND ");
    var btn = checkForm.querySelector("button[type=submit]");
    btn.disabled = true;
    resultEl.classList.remove("is-on");
    setStatus('<span class="spinner" aria-hidden="true"></span>Reading city records for ' + titleCase(hn + " " + street) + "...");
    track("check_start", { boro: boro });

    soql("kj4p-ruqc", {
      "$select": "buildingid,bin,housenumber,streetname,boro,legalclassa,legalclassb,legalstories,dobbuildingclass",
      "$where": "boroid=" + q(boro) + " AND housenumber=" + q(hn) + " AND (upper(streetname)=" + q(street) + " OR (" + like + "))",
      "$limit": "10"
    }).then(function (rows) {
      if (!rows.length) {
        setStatus("We couldn't find that address in the city's building records. Check the spelling, or try the street's full name (for example, Avenue J, East 21 Street). Some one and two family homes aren't listed.");
        return null;
      }
      var b = rows.filter(function (r) { return r.streetname === street; })[0] || rows[0];
      var hpdWhere = "violationstatus='Open' AND buildingid=" + q(b.buildingid);
      return Promise.all([
        soql("wvxf-dwi5", { "$select": "class,count(*) as n", "$where": hpdWhere, "$group": "class" }),
        soql("wvxf-dwi5", { "$select": "class,novdescription,inspectiondate", "$where": hpdWhere + " AND class in('C','B')", "$order": "class DESC, inspectiondate DESC", "$limit": "3" }),
        b.bin ? soql("3h2n-5cm9", { "$select": "count(*) as n", "$where": "bin=" + q(b.bin) + " AND violation_category like '%ACTIVE%'" }) : Promise.resolve([{ n: 0 }]),
        b.bin ? soql("6bgk-3dad", { "$select": "count(*) as n, sum(balance_due) as due", "$where": "bin=" + q(b.bin) + " AND ecb_violation_status='ACTIVE'" }) : Promise.resolve([{ n: 0, due: 0 }])
      ]).then(function (res) { render(b, res); });
    }).catch(function () {
      setStatus('The city\'s data service didn\'t answer just now. Try again in a minute, or <a class="link-arrow" href="#proposal">send us the address</a> and we\'ll pull it for you.');
    }).then(function () { btn.disabled = false; });
  });

  function render(b, res) {
    var byClass = { A: 0, B: 0, C: 0 };
    res[0].forEach(function (r) { if (byClass.hasOwnProperty(r.class)) byClass[r.class] = +r.n; });
    var dob = +(res[2][0] && res[2][0].n || 0);
    var ecb = +(res[3][0] && res[3][0].n || 0);
    var due = +(res[3][0] && res[3][0].due || 0);
    var total = byClass.A + byClass.B + byClass.C + dob + ecb;
    var units = (+b.legalclassa || 0) + (+b.legalclassb || 0);

    var streetNice = titleCase(b.streetname).replace(/\b(\d+)\b(?= (Street|Avenue|Place|Road|Drive|Court|Lane|Terrace))/g, function (n) {
      var t = n % 100, u = n % 10;
      return n + ((t > 10 && t < 14) ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th");
    });
    $("#rAddr").textContent = b.housenumber + " " + streetNice + ", " + titleCase(b.boro);
    var prof = [];
    if (units) prof.push(units + " units");
    if (+b.legalstories) prof.push(b.legalstories + " stories");
    if (b.dobbuildingclass) prof.push(titleCase(b.dobbuildingclass));
    $("#rProfile").textContent = prof.join(" · ");
    $("#rA").textContent = byClass.A; $("#rB").textContent = byClass.B; $("#rC").textContent = byClass.C;
    $("#rDob").textContent = dob; $("#rEcb").textContent = ecb;
    $("#rEcbDue").textContent = "Penalties owed: " + money(due);

    var v;
    if (total === 0) v = "<b>Clean record.</b> No open HPD, DOB or ECB violations right now. The Compliance Plan keeps it that way: we check weekly and file every annual registration before it's due.";
    else if (byClass.C > 0) v = "<b>" + byClass.C + " immediately hazardous violation" + (byClass.C > 1 ? "s" : "") + ".</b> Class C conditions carry the shortest deadlines and daily penalties. Many may already be fixed and only need proof filed. We can start this week.";
    else if (due > 0) v = "<b>" + money(due) + " in ECB penalties owed.</b> Some penalties can be reduced or dismissed once the condition is cured and certified. We'll show you which.";
    else v = "<b>" + total + " open record" + (total > 1 ? "s" : "") + ".</b> Open violations show up in refinancing, insurance and sale due diligence. Most can be closed with a repair and the right filing.";
    $("#rVerdict").innerHTML = v;

    var recent = $("#rRecent");
    recent.innerHTML = "";
    res[1].forEach(function (r) {
      var li = document.createElement("li");
      var tag = document.createElement("b");
      tag.textContent = r.class;
      tag.className = r.class === "C" ? "pill--red" : "pill--amber";
      var span = document.createElement("span");
      var d = cleanDesc(r.novdescription);
      span.textContent = d.length > 140 ? d.slice(0, 137) + "..." : d;
      li.appendChild(tag); li.appendChild(span);
      recent.appendChild(li);
    });

    lastCheck = { address: $("#rAddr").textContent, hpdA: byClass.A, hpdB: byClass.B, hpdC: byClass.C, dob: dob, ecb: ecb, ecbDue: due, units: units };
    setStatus("");
    resultEl.classList.add("is-on");
    track("check_result", { total: total, class_c: byClass.C });
    if (window.innerWidth < 920) resultEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  $("#planForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var em = $("#planEmail");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim())) { em.setAttribute("aria-invalid", "true"); em.focus(); return; }
    em.setAttribute("aria-invalid", "false");
    var form = e.target;
    postLead({ type: "violation_plan", email: em.value.trim(), check: lastCheck }).then(function () {
      form.outerHTML = '<p class="tool__verdict" style="background:var(--green-lt)"><b>Your plan is on its way.</b> A partner will review these records and email you within one business day. <a class="link-arrow" href="#proposal" id="finishReview">Want a call too? Finish the review</a></p>';
      $("#wEmail").value = em.value.trim();
      if (lastCheck) $("#wAddr").value = lastCheck.address;
      checkBox("need", "violations");
    }).catch(function () { em.setAttribute("aria-invalid", "true"); });
  });

  // =====================================================================
  // Compliance calendar
  // =====================================================================
  var city = "nyc", type = "all";
  function filterCal() {
    $$("#calList .cal__item").forEach(function (li) {
      var show = li.getAttribute("data-city") === city && (" " + li.getAttribute("data-types") + " ").indexOf(" " + type + " ") > -1;
      li.hidden = !show;
    });
    $$("#typeChips .chip").forEach(function (c) {
      var f = c.getAttribute("data-for");
      c.hidden = !!f && f !== city;
      c.setAttribute("aria-pressed", String(c.getAttribute("data-type") === type));
    });
  }
  $$("[data-city]").forEach(function (c) {
    if (c.tagName !== "BUTTON") return;
    c.addEventListener("click", function () {
      city = c.getAttribute("data-city"); type = "all";
      $$("button[data-city]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === c)); });
      filterCal();
    });
  });
  $$("#typeChips .chip").forEach(function (c) { c.addEventListener("click", function () { type = c.getAttribute("data-type"); filterCal(); }); });

  // =====================================================================
  // Fee calculator
  // =====================================================================
  var unitsIn = $("#units"), rentIn = $("#rent");
  function parseNum(s) { return +String(s).replace(/[^\d.]/g, "") || 0; }
  function calc() {
    var u = +unitsIn.value, r = parseNum(rentIn.value);
    $("#unitsOut").textContent = u;
    var tier = CONFIG.tiers.filter(function (t) { return u >= t.min && u <= t.max; })[0] || CONFIG.tiers[0];
    var fee = Math.max(u * r * tier.rate, CONFIG.minFee);
    $("#feeOut").textContent = money(fee);
    $("#perOut").textContent = money(fee / u);
    $$("#tiers li").forEach(function (li) { li.classList.toggle("is-on", u >= +li.getAttribute("data-min") && u <= +li.getAttribute("data-max")); });
  }
  unitsIn.addEventListener("input", calc);
  rentIn.addEventListener("input", calc);
  rentIn.addEventListener("blur", function () { var n = parseNum(rentIn.value); rentIn.value = n ? n.toLocaleString("en-US") : ""; calc(); });
  calc();

  // =====================================================================
  // Proposal wizard
  // =====================================================================
  var step = 1, TOTAL = 4;
  var wForm = $("#wForm"), wErr = $("#wErr"), wNext = $("#wNext"), wBack = $("#wBack");
  function checkBox(name, value) { var el = wForm.querySelector('input[name="' + name + '"][value="' + value + '"]'); if (el) el.checked = true; }
  function checked(name) { return $$('input[name="' + name + '"]:checked', wForm).map(function (i) { return i.value; }); }

  function show(n) {
    step = n;
    $$(".wstep", wForm).forEach(function (fs) { fs.classList.toggle("is-on", +fs.getAttribute("data-step") === n); });
    $("#wBar").style.width = (n / TOTAL * 100) + "%";
    $("#wCount").textContent = "Step " + n + " of " + TOTAL;
    wBack.hidden = n === 1;
    wNext.textContent = n === TOTAL ? "Get My Free Review" : "Continue";
    wErr.textContent = "";
  }
  function validate(n) {
    if (n === 1 && !checked("need").length) return "Pick at least one.";
    if (n === 2 && !checked("area").length) return "Pick where the building is.";
    if (n === 3 && !checked("size").length) return "Pick the building size.";
    if (n === 4) {
      var name = $("#wName"), phone = $("#wPhone"), email = $("#wEmail"), bad = null;
      [name, phone, email].forEach(function (i) { i.setAttribute("aria-invalid", "false"); });
      if (!name.value.trim()) bad = bad || [name, "Add your name."];
      if (phone.value.replace(/\D/g, "").length < 10) bad = bad || [phone, "Add a phone number we can call."];
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) bad = bad || [email, "Add a valid email."];
      if (bad) { bad[0].setAttribute("aria-invalid", "true"); bad[0].focus(); return bad[1]; }
    }
    return "";
  }
  wNext.addEventListener("click", function () {
    var err = validate(step);
    if (err) { wErr.textContent = err; return; }
    track("form_step", { step: step });
    if (step < TOTAL) { show(step + 1); var first = $(".wstep.is-on input", wForm); if (first && window.innerWidth > 720) first.focus(); return; }
    if (wForm.company_site.value) return; // honeypot
    wNext.disabled = true;
    postLead({
      type: "building_review",
      needs: checked("need"), area: checked("area")[0], address: $("#wAddr").value.trim(),
      size: checked("size")[0], traits: checked("trait"),
      name: $("#wName").value.trim(), phone: $("#wPhone").value.trim(), email: $("#wEmail").value.trim(),
      note: $("#wNote").value.trim(), check: lastCheck
    }).then(function () {
      wForm.style.display = "none";
      $(".wizard__head").style.display = "none";
      $("#wBar").style.width = "100%";
      $("#wDone").classList.add("is-on");
    }).catch(function () {
      wErr.textContent = "Something went wrong sending this. Please call us instead.";
      wNext.disabled = false;
    });
  });
  wBack.addEventListener("click", function () { if (step > 1) show(step - 1); });
  wForm.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); wNext.click(); } });

  // Prefill from plan buttons and the Jersey City link
  var PLAN_NEED = { project: "violations", compliance: "registrations", full: "full" };
  $$("[data-plan]").forEach(function (a) { a.addEventListener("click", function () { checkBox("need", PLAN_NEED[a.getAttribute("data-plan")]); }); });
  $$('[data-prefill="jc"]').forEach(function (a) { a.addEventListener("click", function () { checkBox("area", "Jersey City"); checkBox("need", "violations"); }); });
})();
