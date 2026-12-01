/* Martingale Property Management: page behavior. No dependencies. */
(function () {
  "use strict";

  // Set before launch: where contact form and lookup leads are sent (CRM webhook). Empty = kept in this browser for testing.
  var LEAD_ENDPOINT = "";
  var OPEN_DATA = "https://data.cityofnewyork.us/resource/";

  var TIPS = {
    classA: ["Class A", "Non hazardous, such as a minor leak. Usually 90 days to correct."],
    classB: ["Class B", "Hazardous, such as a missing smoke detector. Usually 30 days to correct."],
    classC: ["Class C", "Immediately hazardous, such as no heat or hot water. Usually 24 hours to correct."],
    dob: ["DOB", "Department of Buildings violations, usually about building code, permits or equipment."],
    ecb: ["ECB", "Building violations that carry fines, decided at the city's hearings office (formerly the Environmental Control Board)."]
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function sendLead(payload) {
    payload.page = location.href;
    payload.at = new Date().toISOString();
    if (!LEAD_ENDPOINT) {
      try { var all = JSON.parse(localStorage.getItem("martingale_leads") || "[]"); all.push(payload); localStorage.setItem("martingale_leads", JSON.stringify(all)); } catch (e) {}
      return Promise.resolve();
    }
    return fetch(LEAD_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
      .then(function (r) { if (!r.ok) throw new Error("send failed"); });
  }

  // Placeholder highlighting for review (localhost or ?draft)
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.protocol === "file:" || /[?&]draft\b/.test(location.search)) document.body.classList.add("is-draft");
  $("#draftChip").addEventListener("click", function () {
    var on = document.body.classList.toggle("show-ph");
    this.setAttribute("aria-pressed", String(on));
  });

  // Menu drawer
  var drawer = $("#drawer"), menuBtn = $(".menu-btn");
  function setDrawer(open) {
    drawer.classList.toggle("is-open", open);
    drawer.setAttribute("aria-hidden", String(!open));
    menuBtn.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
    if (open) setTimeout(function () { $(".drawer__close").focus(); }, 50);
  }
  menuBtn.addEventListener("click", function () { setDrawer(true); });
  $$("[data-close]", drawer).forEach(function (el) { el.addEventListener("click", function () { setDrawer(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && drawer.classList.contains("is-open")) { setDrawer(false); menuBtn.focus(); } });

  // Definitions: hover or focus on desktop, tap on phones
  var tip = $("#tooltip"), tipFor = null, canHover = window.matchMedia("(hover: hover)").matches;
  function showTip(el) {
    var t = TIPS[el.getAttribute("data-tip")]; if (!t) return;
    tip.innerHTML = "";
    var b = document.createElement("b"); b.textContent = t[0];
    tip.appendChild(b); tip.appendChild(document.createTextNode(t[1]));
    tip.classList.add("is-on"); el.setAttribute("aria-describedby", "tooltip"); tipFor = el;
    var r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, m = 12;
    var x = Math.min(Math.max(m, r.left + r.width / 2 - w / 2), window.innerWidth - w - m);
    var y = r.bottom + 8; if (y + h > window.innerHeight - m) y = r.top - h - 8;
    tip.style.transform = "translate(" + Math.round(x) + "px," + Math.round(Math.max(m, y)) + "px)";
  }
  function hideTip() { if (tipFor) tipFor.removeAttribute("aria-describedby"); tip.classList.remove("is-on"); tipFor = null; }
  $$("[data-tip]").forEach(function (el) {
    if (canHover) { el.addEventListener("mouseenter", function () { showTip(el); }); el.addEventListener("mouseleave", hideTip); }
    el.addEventListener("focus", function () { showTip(el); });
    el.addEventListener("blur", hideTip);
    el.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); if (tipFor === el && !canHover) hideTip(); else showTip(el); });
  });
  document.addEventListener("click", function (e) { if (tipFor && !e.target.closest("[data-tip]")) hideTip(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") hideTip(); });
  window.addEventListener("scroll", hideTip, { passive: true });

  // ---------------- Building Lookup (NYC Open Data) ----------------
  var ABBR = { ST: "STREET", STR: "STREET", AVE: "AVENUE", AV: "AVENUE", PL: "PLACE", RD: "ROAD", BLVD: "BOULEVARD", PKWY: "PARKWAY", PKY: "PARKWAY", DR: "DRIVE", CT: "COURT", LN: "LANE", TER: "TERRACE", TERR: "TERRACE", HWY: "HIGHWAY", SQ: "SQUARE", E: "EAST", W: "WEST", N: "NORTH", S: "SOUTH", FT: "FORT", MT: "MOUNT" };
  function normStreet(s) {
    return s.toUpperCase().replace(/[.,#']/g, " ").split(/\s+/).filter(Boolean).map(function (t) {
      t = t.replace(/^(\d+)(ST|ND|RD|TH)$/, "$1"); return ABBR[t] || t;
    }).join(" ");
  }
  function q(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
  function soql(ds, params) {
    var qs = Object.keys(params).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]); }).join("&");
    var ctrl = "AbortController" in window ? new AbortController() : null;
    var t = ctrl && setTimeout(function () { ctrl.abort(); }, 15000);
    return fetch(OPEN_DATA + ds + ".json?" + qs, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (t) clearTimeout(t); if (!r.ok) throw new Error("open data " + r.status); return r.json(); });
  }
  function title(s) { return String(s || "").toLowerCase().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); }); }
  function street(s) {
    return title(s).replace(/\b(\d+)\b(?= (Street|Avenue|Place|Road|Drive|Court|Lane|Terrace))/g, function (n) {
      var t = n % 100, u = n % 10; return n + ((t > 10 && t < 14) ? "th" : u === 1 ? "st" : u === 2 ? "nd" : u === 3 ? "rd" : "th");
    });
  }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }

  var form = $("#lookupForm"), msg = $("#lookupMsg"), out = $("#lookupResult"), last = null;
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var hn = $("#hn").value.trim().toUpperCase(), st = $("#st").value.trim(), boro = $("#boro").value;
    $("#hn").closest(".field").classList.toggle("is-error", !hn);
    $("#st").closest(".field").classList.toggle("is-error", !st);
    if (!hn || !st) { msg.textContent = "Enter the building number and street."; return; }
    var name = normStreet(st);
    var like = name.split(" ").map(function (t) { return "upper(streetname) like " + q("%" + t + "%"); }).join(" AND ");
    var btn = form.querySelector("button");
    btn.disabled = true; btn.textContent = "Looking Up..."; out.classList.remove("is-on"); msg.textContent = "";

    soql("kj4p-ruqc", {
      "$select": "buildingid,bin,housenumber,streetname,boro,legalclassa,legalclassb,legalstories",
      "$where": "boroid=" + q(boro) + " AND housenumber=" + q(hn) + " AND (upper(streetname)=" + q(name) + " OR (" + like + "))",
      "$limit": "10"
    }).then(function (rows) {
      if (!rows.length) { msg.textContent = "We couldn't find that address in the city's records. Check the spelling or try the full street name, like East 21 Street. Some one and two family houses aren't listed."; return; }
      var b = rows.filter(function (r) { return r.streetname === name; })[0] || rows[0];
      var where = "violationstatus='Open' AND buildingid=" + q(b.buildingid);
      return Promise.all([
        soql("wvxf-dwi5", { "$select": "class,count(*) as n", "$where": where, "$group": "class" }),
        b.bin ? soql("3h2n-5cm9", { "$select": "count(*) as n", "$where": "bin=" + q(b.bin) + " AND violation_category like '%ACTIVE%'" }) : Promise.resolve([{ n: 0 }]),
        b.bin ? soql("6bgk-3dad", { "$select": "count(*) as n, sum(balance_due) as due", "$where": "bin=" + q(b.bin) + " AND ecb_violation_status='ACTIVE'" }) : Promise.resolve([{ n: 0, due: 0 }])
      ]).then(function (res) { show(b, res); });
    }).catch(function () {
      msg.textContent = "The city's data service didn't respond. Please try again in a minute, or send us the address below.";
    }).then(function () { btn.disabled = false; btn.textContent = "Look Up"; });
  });

  function show(b, res) {
    var c = { A: 0, B: 0, C: 0 };
    res[0].forEach(function (r) { if (c.hasOwnProperty(r.class)) c[r.class] = +r.n; });
    var dob = +((res[1][0] || {}).n || 0), ecb = +((res[2][0] || {}).n || 0), due = +((res[2][0] || {}).due || 0);
    var total = c.A + c.B + c.C + dob + ecb, units = (+b.legalclassa || 0) + (+b.legalclassb || 0);
    $("#rAddr").textContent = b.housenumber + " " + street(b.streetname) + ", " + title(b.boro);
    $("#rProfile").textContent = units ? "(" + units + " units" + (+b.legalstories ? ", " + b.legalstories + " stories" : "") + ")" : "";
    $("#rA").textContent = c.A; $("#rB").textContent = c.B; $("#rC").textContent = c.C;
    $("#rDob").textContent = dob; $("#rEcb").textContent = ecb;
    $("#rC").parentNode.classList.toggle("is-hot", c.C > 0);
    $("#rEcbDue").textContent = due > 0 ? "ECB penalties owed: " + money(due) : "";
    $("#rVerdict").textContent =
      total === 0 ? "No open violations on record right now." :
      c.C > 0 ? "There are " + c.C + " Class C violations open. Those have the shortest deadlines, so they are where we would start." :
      "There are " + total + " open violations on record. Many are usually fixed already and just need to be certified with the city.";
    last = { address: $("#rAddr").textContent, a: c.A, b: c.B, c: c.C, dob: dob, ecb: ecb, ecbDue: due };
    out.classList.add("is-on");
  }

  $("#lookupContact").addEventListener("click", function () {
    if (last) $("#cAddr").value = last.address;
    $("#cNeed").value = "Violations";
  });

  // ---------------- Contact form ----------------
  var cf = $("#contactForm"), cErr = $("#cErr"), cDone = $("#cDone");
  cf.addEventListener("submit", function (e) {
    e.preventDefault();
    if (cf.company_site.value) return;
    var name = $("#cName"), phone = $("#cPhone"), email = $("#cEmail"), bad = null;
    [name, phone, email].forEach(function (i) { i.closest(".field").classList.remove("is-error"); });
    if (!name.value.trim()) bad = bad || [name, "Please add your name."];
    if (phone.value.replace(/\D/g, "").length < 10) bad = bad || [phone, "Please add a phone number we can reach you at."];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) bad = bad || [email, "Please check the email address."];
    if (bad) { bad[0].closest(".field").classList.add("is-error"); bad[0].focus(); cErr.textContent = bad[1]; return; }
    cErr.textContent = "";
    var btn = cf.querySelector("button"); btn.disabled = true;
    sendLead({ type: "contact", name: name.value.trim(), phone: phone.value.trim(), email: email.value.trim(), address: $("#cAddr").value.trim(), need: $("#cNeed").value, message: $("#cMsg").value.trim(), lookup: last })
      .then(function () {
        cf.reset();
        cDone.textContent = "Thanks, we got your message. One of the partners will call you within one business day.";
      })
      .catch(function () { cErr.textContent = "Something went wrong sending this. Please call us instead."; })
      .then(function () { btn.disabled = false; });
  });
})();
