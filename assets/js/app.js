/*
 * Citizenship Test — citizenshiptest.labs.trlibrary.com
 *
 * Twenty questions drawn from the official USCIS list (data/questions.json), a short lesson after
 * each one, and a state-by-state tracker of average scores.
 *
 * One official try per browser: a cookie plus localStorage remember that the test was taken, and a
 * reload in the middle of a test resumes the same questions. Practice rounds after that are never
 * saved. The result is saved to Firestore with an anonymous sign-in (see firebase/firestore.rules).
 *
 * URL options:  ?embed=1  inside the embed iframe      ?state=ND  preselect a state
 *               ?view=results  tracker only            ?preview=1  staff preview: nothing saved, no lock
 */
(function () {
  "use strict";

  var CFG = window.CIVICS_CONFIG || {};
  var FB = CFG.firebase || {};
  var Q = new URLSearchParams(location.search);
  var EMBED = Q.get("embed") === "1";
  var PREVIEW = Q.get("preview") === "1";
  var VIEW = Q.get("view") || "";
  var HOST_URL = Q.get("host") || CFG.siteUrl || location.href.split("?")[0];
  var DEMO = !FB.projectId || !FB.apiKey;
  var TOTAL = CFG.questionsPerTest || 20;
  var PASS = CFG.passMark || 12;
  var MIN = CFG.minTakers || 5;
  var LS_KEY = "trpl.civics.v1";
  var COOKIE = "trpl_civics";
  var BUILD = "__BUILD__";

  var root = document.getElementById("civics");
  var bank = null, officials = null, usmap = null, tally = null, tallyIsSample = false;
  var S = load();   // saved state for this browser

  // Map labels. Small states get a chip in the Atlantic instead of a label on the shape;
  // a few awkward shapes get their label nudged off the true center.
  var CHIPS = ["VT", "NH", "MA", "RI", "CT", "NJ", "DE", "MD", "DC"];
  var NUDGE = { FL: [790, 528], MI: [690, 205], LA: [563, 472], ID: [203, 190], HI: [352, 578], CA: [72, 330], KY: [712, 318], WV: [762, 292], OK: [478, 392], MN: [522, 150], VA: [812, 300], NY: [833, 170], TN: [680, 362] };
  // Score bands for the map. One hue, light to dark as the average rises.
  var BANDS = [
    { min: 80, label: "80% and up", cls: "b4" },
    { min: 70, label: "70–79%", cls: "b3" },
    { min: 60, label: "60–69%", cls: "b2" },
    { min: 0, label: "Under 60%", cls: "b1" }
  ];

  // ---------- small helpers ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(sel, el) { return (el || root).querySelector(sel); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function sample(a, n) { return shuffle(a).slice(0, n); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function longDate(iso) { var p = iso.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }); }
  function pct(c, n) { return n ? Math.round((c / (n * TOTAL)) * 100) : 0; }
  function joinNames(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function stateName(code) { return officials.states[code] ? officials.states[code].name : code; }

  function load() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; } }
  function save() { if (PREVIEW) return; try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } }

  // The cookie is the lock the Library asked for; localStorage backs it up and holds the detail.
  // SameSite=None + Partitioned lets it work inside the embed iframe on other sites too.
  function readCookie() {
    var m = document.cookie.match(new RegExp("(?:^|; )" + COOKIE + "=([^;]*)"));
    if (!m) return null;
    var p = decodeURIComponent(m[1]).split(".");
    return p.length >= 3 && /^[A-Z]{2}$/.test(p[0]) ? { state: p[0], correct: Math.max(0, Math.min(TOTAL, +p[1] || 0)), date: p[2] } : null;
  }
  function writeCookie(r) {
    if (PREVIEW) return;
    var v = encodeURIComponent([r.state, r.correct, r.date].join("."));
    var base = COOKIE + "=" + v + "; Max-Age=" + (CFG.lockDays || 365) * 86400 + "; Path=/";
    try {
      document.cookie = base + (location.protocol === "https:" ? "; SameSite=None; Secure; Partitioned" : "; SameSite=Lax");
      if (!readCookie() && location.protocol === "https:") document.cookie = base + "; SameSite=None; Secure";
    } catch (e) { /* cookies blocked */ }
  }
  function officialResult() {
    if (PREVIEW) return null;
    if (S.official && S.official.done) return S.official;
    var c = readCookie();
    if (c) { S.official = { done: true, state: c.state, correct: c.correct, date: c.date, saved: true, answers: [] }; save(); return S.official; }
    return null;
  }

  function post(type, extra) {
    if (!EMBED || window.parent === window) return;
    var m = extra || {}; m.type = "civicstest:" + type;
    window.parent.postMessage(m, "*");
  }
  function reportHeight() { post("height", { height: Math.ceil(root.getBoundingClientRect().height) + 2 }); }
  function show(html, opts) {
    root.innerHTML = html;
    var h = $("[data-focus]");
    if (h && !(opts && opts.keepFocus)) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
    if (EMBED) { reportHeight(); if (!(opts && opts.noScroll)) post("scroll", { top: 0 }); }
    else if (!(opts && opts.noScroll)) window.scrollTo({ top: 0 });
  }

  // ---------- who holds each office today ----------
  function governorOf(code) {
    var st = officials.states[code];
    if (!st || !st.governor) return null;
    var nx = st.governorNext;
    if (nx && today() >= nx.from) return { name: nx.name, former: st.governor, since: nx.from };
    return { name: st.governor, next: nx || null };
  }

  // ---------- turn a bank entry into one multiple-choice question ----------
  function build(q, code) {
    var right, wrong, answerText, also = [], why = q.why, nat;
    if (q.dyn === "senator") {
      var sens = officials.senators[code] || [];
      right = sample(sens, 1)[0];
      var others = [];
      Object.keys(officials.senators).forEach(function (s) { if (s !== code) others = others.concat(officials.senators[s]); });
      wrong = sample(others.filter(function (n) { return sens.indexOf(n) < 0; }), 3);
      answerText = joinNames(sens);
      why = stateName(code) + "’s U.S. senators are " + joinNames(sens) + ". " + q.why;
    } else if (q.dyn === "governor") {
      var g = governorOf(code);
      right = g.name;
      var st = officials.states[code], avoid = [st.governor, st.governorNext ? st.governorNext.name : ""];
      var pool = Object.keys(officials.states).filter(function (s) { return s !== code && officials.states[s].governor; })
        .map(function (s) { return governorOf(s).name; }).filter(function (n) { return avoid.indexOf(n) < 0; });
      wrong = sample(Array.from(new Set(pool)), 3);
      answerText = g.name;
      why = g.name + " is the governor of " + stateName(code) + (g.since ? ", in office since " + longDate(g.since) : "") + ". " +
        (g.next ? g.next.name + " was elected in November and is due to take office on " + longDate(g.next.from) + ". " : "") + q.why;
    } else if (q.dyn === "capital") {
      var s2 = officials.states[code];
      right = s2.capital; wrong = s2.notCapital.slice(0, 3); answerText = right;
      why = s2.capital + " is the capital of " + s2.name + ". " + q.why;
    } else if (q.dyn) {
      nat = officials.national[q.dyn];
      right = nat.name; wrong = nat.wrong.slice(0, 3); answerText = right;
      why = q.why;
    } else {
      right = sample(q.a, 1)[0];
      wrong = sample(q.x, 3);
      answerText = right;
      also = (q.combo ? q.list : q.a).filter(function (a) { return a !== right; });
    }
    var options = shuffle([right].concat(wrong));
    return { n: q.n, q: q.q, cat: q.cat, options: options, right: options.indexOf(right), answer: answerText,
             also: also, combo: !!q.combo, why: why, tr: q.tr || "" };
  }

  function drawTest(code) {
    var pool = bank.questions.filter(function (q) {
      if (q.skip) return false;
      if (q.dyn === "senator" || q.dyn === "governor" || q.dyn === "capital") return code !== "DC" && !!officials.states[code];
      return true;
    });
    return sample(pool, TOTAL).map(function (q) { return build(q, code); });
  }

  // ---------- screens ----------
  function header(kicker) {
    return '<header class="cv-top"><p class="kicker">' + esc(kicker) + "</p>" +
      (DEMO && !PREVIEW ? '<span class="badge" title="Firebase is not connected yet. Nothing is saved.">Demo</span>' : "") +
      (PREVIEW ? '<span class="badge">Preview: not saved</span>' : "") + "</header>";
  }
  function footer() {
    return '<footer class="cv-foot"><a class="wm" href="https://www.trlibrary.com/?utm_source=citizenshiptest&utm_medium=embed" target="_blank" rel="noopener"><img src="assets/img/trpl-wordmark.svg" alt="Theodore Roosevelt Presidential Library" width="150" height="32"></a>' +
      '<p>Questions are from the official <a href="' + esc(bank.sourceUrl) + '" target="_blank" rel="noopener">USCIS civics test (2025 version)</a>. The real test is spoken, with no answer choices. This is a practice tool, not legal advice or official preparation.</p></footer>';
  }

  function intro() {
    var done = officialResult();
    if (done) return results(done, { returning: true });
    if (S.run && S.run.items && !S.run.practice && S.run.items.length === TOTAL) return question();   // resume after a reload

    var pre = (Q.get("state") || "").toUpperCase();
    var opts = '<option value="">Choose your state</option>' + Object.keys(officials.states).map(function (c) {
      return '<option value="' + c + '"' + (c === pre ? " selected" : "") + ">" + esc(officials.states[c].name) + "</option>";
    }).join("");
    show(header("The civics test") +
      '<section class="cv-intro">' +
      '<h1 class="dh" data-focus>Could you pass the <span class="acc">citizenship test?</span></h1>' +
      '<p class="lede">People who become American citizens have to pass a civics test. People born citizens never take it. Here is the chance.</p>' +
      '<ul class="facts"><li><b>' + TOTAL + "</b> questions from the official list of 128</li><li><b>" + PASS + "</b> right answers to pass</li><li><b>1</b> official try, counted toward your state</li></ul>" +
      '<form id="start" novalidate><label for="st">Which state are you representing?</label>' +
      '<div class="row"><select id="st" required>' + opts + '</select><button class="btn" type="submit">Start the test</button></div>' +
      '<p class="err" id="err" role="alert" hidden>Choose a state to start.</p></form>' +
      '<p class="fine"><a href="#" id="peek">See how the states are doing</a></p>' +
      "</section>" + footer(), { noScroll: true });
    $("#start").addEventListener("submit", function (e) {
      e.preventDefault();
      var code = $("#st").value;
      if (!code) { $("#err").hidden = false; $("#st").focus(); reportHeight(); return; }
      S.run = { state: code, items: drawTest(code), picks: [], practice: false, started: today() };
      save(); question();
    });
    $("#peek").addEventListener("click", function (e) { e.preventDefault(); trackerOnly(); });
  }

  function question() {
    var run = S.run, i = run.picks.length;
    if (i >= run.items.length) return finish();
    var it = run.items[i];
    var correctSoFar = run.picks.filter(function (p, k) { return p === run.items[k].right; }).length;
    var dots = run.items.map(function (x, k) {
      var c = k < i ? (run.picks[k] === x.right ? "ok" : "no") : (k === i ? "now" : "");
      return '<i class="' + c + '"></i>';
    }).join("");
    show(header(run.practice ? "Practice round: not counted" : "The civics test · " + stateName(run.state)) +
      '<section class="cv-q">' +
      '<div class="prog" aria-hidden="true">' + dots + "</div>" +
      '<p class="count">Question ' + (i + 1) + " of " + run.items.length + ' <span class="sofar">' + correctSoFar + " right so far</span></p>" +
      '<h2 class="qtext" data-focus>' + esc(it.q) + "</h2>" +
      '<div class="opts" role="group" aria-label="Answer choices">' + it.options.map(function (o, k) {
        return '<button class="opt" type="button" data-k="' + k + '"><span class="ltr" aria-hidden="true">' + "ABCD"[k] + "</span><span>" + esc(o) + "</span></button>";
      }).join("") + "</div>" +
      '<div class="fb" id="fb" aria-live="polite"></div>' +
      "</section>" + footer());
    Array.prototype.forEach.call(root.querySelectorAll(".opt"), function (b) {
      b.addEventListener("click", function () { answer(+b.getAttribute("data-k")); });
    });
  }

  function lessonHtml(it) {
    var also = "";
    if (it.also.length) {
      var list = it.also.slice(0, 10).join("; ") + (it.also.length > 10 ? "; and others" : "");
      also = '<p class="also"><b>' + (it.combo ? "The official list:" : "USCIS also accepts:") + "</b> " + esc(it.combo ? it.also.join("; ") : list) + "</p>";
    }
    return '<p class="why">' + esc(it.why) + "</p>" + also +
      (it.tr ? '<p class="tr"><b>T.R. connection</b> ' + esc(it.tr) + "</p>" : "");
  }

  function answer(k) {
    var run = S.run, i = run.picks.length, it = run.items[i];
    if (root.querySelector(".opt[disabled]")) return;
    run.picks.push(k); save();
    var ok = k === it.right;
    Array.prototype.forEach.call(root.querySelectorAll(".opt"), function (b, idx) {
      b.disabled = true;
      if (idx === it.right) b.classList.add("right");
      if (idx === k && !ok) b.classList.add("wrong");
    });
    var last = run.picks.length >= run.items.length;
    var fb = $("#fb");
    fb.className = "fb on " + (ok ? "good" : "bad");
    fb.innerHTML = '<p class="verdict" tabindex="-1">' + (ok ? "Correct." : "Not quite.") + (ok ? "" : ' <span>The answer: <b>' + esc(it.answer) + "</b></span>") + "</p>" +
      lessonHtml(it) + '<button class="btn" id="next" type="button">' + (last ? "See your score" : "Next question") + "</button>";
    $("#next").addEventListener("click", question);
    $(".verdict", fb).focus({ preventScroll: true });
    if (EMBED) { reportHeight(); post("scroll", { top: fb.offsetTop - 12 }); }
    else fb.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function finish() {
    var run = S.run;
    var answers = run.items.map(function (it, k) { return { n: it.n, q: it.q, answer: it.answer, picked: it.options[run.picks[k]], ok: run.picks[k] === it.right }; });
    var correct = answers.filter(function (a) { return a.ok; }).length;
    var res = { done: true, state: run.state, correct: correct, date: today(), answers: answers, saved: false, practice: !!run.practice };
    S.run = null;
    if (res.practice || PREVIEW) { S.lastPractice = res; save(); return results(res, {}); }
    S.official = res; save(); writeCookie(res);
    post("completed", { state: res.state, correct: correct, total: TOTAL, passed: correct >= PASS });
    results(res, { fresh: true });
    submit(res);
  }

  function shareText(r) { return "I got " + r.correct + " out of " + TOTAL + " on the U.S. citizenship test. Could you pass?"; }

  function results(r, o) {
    var passed = r.correct >= PASS, p = Math.round((r.correct / TOTAL) * 100);
    var missed = (r.answers || []).filter(function (a) { return !a.ok; });
    var head = r.practice ? "Practice round" : (o.returning ? "Your official score" : "Your score");
    var review = !r.answers || !r.answers.length ? "" :
      '<details class="review"' + (missed.length && missed.length <= 6 ? " open" : "") + "><summary>" + (missed.length ? "Review the " + missed.length + " you missed" : "A perfect score: nothing to review") + "</summary>" +
      (missed.length ? "<ol>" + missed.map(function (a) {
        return "<li><p class=\"rq\">" + esc(a.q) + '</p><p class="ra"><span class="no">You chose: ' + esc(a.picked) + '</span><span class="ok">Answer: ' + esc(a.answer) + "</span></p></li>";
      }).join("") + "</ol>" : "") + "</details>";
    var cta = CFG.cta && CFG.cta.url ? '<section class="cta"><h3 class="dh">' + esc(CFG.cta.heading) + "</h3><p>" + esc(CFG.cta.text) + '</p><a class="btn" href="' + esc(CFG.cta.url) + '" target="_blank" rel="noopener">' + esc(CFG.cta.label) + "</a></section>" : "";
    var quote = CFG.quote && CFG.quote.text ? '<figure class="quote"><blockquote>“' + esc(CFG.quote.text) + '”</blockquote><figcaption>Theodore Roosevelt' + (CFG.quote.source ? ", " + esc(CFG.quote.source) : "") + "</figcaption></figure>" : "";
    var again = CFG.allowPractice !== false ? '<button class="btn ghost" id="again" type="button">Practice with new questions</button>' : "";
    show(header(head) +
      '<section class="cv-res">' +
      '<div class="score ' + (passed ? "pass" : "fail") + '"><p class="num" data-focus><b>' + r.correct + "</b><span>/" + TOTAL + '</span></p><div><h1 class="dh">' + (passed ? "You passed." : "Not this time.") + "</h1>" +
      '<p class="lede">' + (passed ? "That is " + p + "%. A new citizen needs " + PASS + " of " + TOTAL + ", and has to answer out loud with no choices to pick from."
                                    : "That is " + p + "%. Passing takes " + PASS + " of " + TOTAL + ". People applying for citizenship study all 128 questions before their interview.") + "</p>" +
      (o.returning && !r.practice ? '<p class="fine">This browser took the official test on ' + esc(longDate(r.date)) + ". Each person gets one try that counts, so the state averages stay honest.</p>" : "") +
      (r.practice ? '<p class="fine">Practice rounds are not saved and do not change your state’s average.</p>' : "") +
      "</div></div>" +
      '<div class="acts"><button class="btn" id="share" type="button">Challenge a friend</button>' + again + '<span class="note" id="shared" role="status"></span></div>' +
      review +
      '<section class="trk" id="trk" aria-label="State tracker"></section>' +
      quote + cta + "</section>" + footer(), { noScroll: !o.fresh && !r.practice });
    $("#share").addEventListener("click", function () {
      var text = shareText(r), note = $("#shared");
      if (navigator.share) { navigator.share({ text: text, url: HOST_URL }).catch(function () {}); return; }
      (navigator.clipboard ? navigator.clipboard.writeText(text + " " + HOST_URL) : Promise.reject()).then(
        function () { note.textContent = "Copied. Paste it anywhere."; },
        function () { note.textContent = text + " " + HOST_URL; }).then(reportHeight);
    });
    if ($("#again")) $("#again").addEventListener("click", function () {
      S.run = { state: r.state, items: drawTest(r.state), picks: [], practice: true, started: today() };
      save(); question();
    });
    var d = $("details.review"); if (d) d.addEventListener("toggle", reportHeight);
    renderTracker(r.practice ? (S.official || r) : r);
  }

  function trackerOnly() {
    show(header("How the states are doing") + '<section class="cv-res solo">' +
      '<section class="trk" id="trk"></section>' +
      (VIEW === "results" ? "" : '<div class="acts"><button class="btn" id="back" type="button">Take the test</button></div>') +
      "</section>" + footer(), { noScroll: VIEW === "results" });
    if ($("#back")) $("#back").addEventListener("click", intro);
    renderTracker(officialResult());
  }

  // ---------- state tracker ----------
  function sampleTally() {
    var t = {}, seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    Object.keys(officials.states).forEach(function (c) {
      var n = Math.floor(rnd() * rnd() * 400), avg = 11 + rnd() * 6;
      if (rnd() < 0.12) n = Math.floor(rnd() * 4);
      t[c] = { n: n, c: Math.round(n * avg), p: Math.round(n * (0.45 + rnd() * 0.45)) };
    });
    return t;
  }
  function fetchTally() {
    if (DEMO) { tallyIsSample = true; return Promise.resolve(sampleTally()); }
    var url = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(FB.projectId) + "/databases/(default)/documents/tallies/states?key=" + encodeURIComponent(FB.apiKey);
    return fetch(url).then(function (r) {
      if (r.status === 404) return { fields: {} };
      if (!r.ok) throw new Error("tally " + r.status);
      return r.json();
    }).then(function (doc) {
      var t = {};
      Object.keys(doc.fields || {}).forEach(function (c) {
        var f = (doc.fields[c].mapValue || {}).fields || {};
        t[c] = { n: +(f.n || {}).integerValue || 0, c: +(f.c || {}).integerValue || 0, p: +(f.p || {}).integerValue || 0 };
      });
      return t;
    });
  }

  function renderTracker(mine) {
    var el = $("#trk"); if (!el) return;
    el.innerHTML = '<p class="fine" role="status">Loading the state averages…</p>';
    fetchTally().then(function (t) {
      tally = t;
      // Count this browser's own result if the server copy has not caught up yet.
      if (mine && !mine.practice && !mine.counted && !tallyIsSample && !mine.saved) {
        var m = t[mine.state] = t[mine.state] || { n: 0, c: 0, p: 0 };
        m.n += 1; m.c += mine.correct; m.p += mine.correct >= PASS ? 1 : 0;
      }
      drawTracker(el, t, mine);
    }).catch(function () {
      el.innerHTML = '<p class="fine">The state averages could not be loaded just now. Your score is safe; check back later.</p>';
      reportHeight();
    });
  }

  function drawTracker(el, t, mine) {
    var codes = Object.keys(officials.states), totN = 0, totC = 0;
    var rows = codes.map(function (c) {
      var x = t[c] || { n: 0, c: 0, p: 0 }; totN += x.n; totC += x.c;
      return { code: c, name: officials.states[c].name, n: x.n, avg: x.n >= MIN ? pct(x.c, x.n) : null, exact: x.n ? x.c / x.n : 0 };
    });
    var ranked = rows.filter(function (r) { return r.avg !== null; }).sort(function (a, b) { return b.exact - a.exact || b.n - a.n || a.name.localeCompare(b.name); });
    var waiting = rows.filter(function (r) { return r.avg === null; }).sort(function (a, b) { return b.n - a.n || a.name.localeCompare(b.name); });
    var my = mine ? rows.filter(function (r) { return r.code === mine.state; })[0] : null;
    var myRank = my ? ranked.indexOf(my) + 1 : 0;
    function band(avg) { for (var i = 0; i < BANDS.length; i++) if (avg >= BANDS[i].min) return BANDS[i]; return BANDS[BANDS.length - 1]; }

    var headline = "";
    if (my) {
      var mineP = Math.round((mine.correct / TOTAL) * 100);
      headline = my.avg !== null
        ? "<b>" + esc(my.name) + "</b> averages <b>" + my.avg + "%</b> across " + my.n.toLocaleString() + " " + (my.n === 1 ? "person" : "people") + ", " + (myRank ? "No. " + myRank + " of " + ranked.length + " on the board" : "") + ". You scored " + mineP + "%."
        : "<b>" + esc(my.name) + "</b> needs " + (MIN - my.n) + " more " + (MIN - my.n === 1 ? "person" : "people") + " before its average shows. Send the test to someone there.";
    }
    var shapes = "", labels = "", chips = "";
    codes.forEach(function (c) {
      var r = rows.filter(function (x) { return x.code === c; })[0], g = usmap.states[c]; if (!g) return;
      var b = r.avg === null ? null : band(r.avg), cls = (b ? b.cls : "b0") + (my && c === my.code ? " me" : "");
      var tip = r.name + ": " + (r.avg === null ? (r.n ? r.n + " so far, " : "") + "needs " + (MIN - r.n) + " more" : r.avg + "% average, " + r.n.toLocaleString() + (r.n === 1 ? " person" : " people"));
      var attrs = ' data-st="' + c + '" data-tip="' + esc(tip) + '"';
      var k = CHIPS.indexOf(c);
      shapes += '<path class="st ' + cls + '" d="' + g.d + '"' + attrs + (k < 0 ? ' tabindex="0" role="button" aria-label="' + esc(tip) + '"' : ' aria-hidden="true"') + "></path>";
      if (k < 0) { var pt = NUDGE[c] || g.c; labels += '<text class="lb ' + cls + '" x="' + pt[0] + '" y="' + (pt[1] + 4) + '">' + c + "</text>"; }
      else {
        var y = 196 + k * 25;
        chips += '<g class="chip ' + cls + '"' + attrs + ' tabindex="0" role="button" aria-label="' + esc(tip) + '"><line x1="' + g.c[0] + '" y1="' + g.c[1] + '" x2="928" y2="' + (y + 10) + '"></line><rect x="928" y="' + y + '" width="42" height="20" rx="3"></rect><text x="949" y="' + (y + 14) + '">' + c + "</text></g>";
      }
    });
    var tiles = '<svg viewBox="' + usmap.viewBox + '" role="group" aria-label="Average score by state">' + shapes + labels + chips + "</svg>";
    var legend = BANDS.slice().reverse().map(function (b) { return '<span><i class="' + b.cls + '"></i>' + b.label + "</span>"; }).join("") + '<span><i class="b0"></i>Fewer than ' + MIN + " results</span>";
    var list = ranked.map(function (r, i) {
      return '<li class="' + (my && r.code === my.code ? "me" : "") + (i >= 10 && !(my && r.code === my.code) ? " more" : "") + '"><span class="rk">' + (i + 1) + '</span><span class="nm">' + esc(r.name) + (my && r.code === my.code ? ' <em>Your state</em>' : "") +
        '</span><span class="bar"><i style="width:' + r.avg + '%"></i></span><span class="pc">' + r.avg + '%</span><span class="ct">' + r.n.toLocaleString() + "</span></li>";
    }).join("");
    var moreBtn = ranked.length > 10 ? '<button class="btn ghost small" id="all" type="button" aria-expanded="false">Show all ' + ranked.length + " states</button>" : "";
    var wait = waiting.length ? '<p class="fine waiting"><b>Not enough results yet</b> (a state needs ' + MIN + "): " + waiting.map(function (r) { return esc(r.name) + (r.n ? " (" + r.n + ")" : ""); }).join(", ") + ".</p>" : "";

    el.innerHTML = '<h2 class="dh">State tracker' + (tallyIsSample ? ' <span class="badge">Sample data</span>' : "") + "</h2>" +
      (headline ? '<p class="mine">' + headline + "</p>" : "") +
      '<p class="nat">' + (totN ? "National average: <b>" + pct(totC, totN) + "%</b> across " + totN.toLocaleString() + " " + (totN === 1 ? "person" : "people") + ". Passing is " + Math.round((PASS / TOTAL) * 100) + "%." : "No results yet. Be the first on the board.") + "</p>" +
      '<div class="map">' + tiles + '</div><p class="tip" id="tip" aria-live="polite">Tap a state to see its average.</p>' +
      '<p class="legend" aria-hidden="true">' + legend + "</p>" +
      (ranked.length ? '<div class="lhead"><span>#</span><span>State</span><span></span><span>Avg.</span><span>People</span></div><ol class="rank" id="rank">' + list + "</ol>" + moreBtn : "") + wait;
    if ($("#all", el)) $("#all", el).addEventListener("click", function () {
      var open = $("#rank", el).classList.toggle("open");
      this.textContent = open ? "Show the top 10" : "Show all " + ranked.length + " states";
      this.setAttribute("aria-expanded", open ? "true" : "false"); reportHeight();
    });
    Array.prototype.forEach.call(el.querySelectorAll("[data-tip]"), function (b) {
      function tip() {
        $("#tip", el).textContent = b.getAttribute("data-tip");
        Array.prototype.forEach.call(el.querySelectorAll(".hot"), function (x) { x.classList.remove("hot"); });
        Array.prototype.forEach.call(el.querySelectorAll('[data-st="' + b.getAttribute("data-st") + '"]'), function (x) { x.classList.add("hot"); });
      }
      b.addEventListener("click", tip); b.addEventListener("mouseenter", tip); b.addEventListener("focus", tip);
      b.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tip(); } });
    });
    reportHeight();
  }

  // ---------- save the official result ----------
  // One batched write: create results/<uid> and add it to tallies/states. The rules accept the two
  // only together, and only once per anonymous account.
  function submit(res) {
    if (DEMO || PREVIEW || res.saved || res.practice) return Promise.resolve();
    var base = "projects/" + FB.projectId + "/databases/(default)/documents";
    var key = encodeURIComponent(FB.apiKey);
    return fetch("https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=" + key, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ returnSecureToken: true })
    }).then(function (r) { if (!r.ok) throw new Error("auth " + r.status); return r.json(); }).then(function (u) {
      var missed = (res.answers || []).filter(function (a) { return !a.ok; }).map(function (a) { return { integerValue: String(a.n) }; });
      var st = res.state, passed = res.correct >= PASS;
      var body = { writes: [
        { update: { name: base + "/results/" + u.localId, fields: {
            state: { stringValue: st }, correct: { integerValue: String(res.correct) }, total: { integerValue: String(TOTAL) },
            passed: { booleanValue: passed }, missed: { arrayValue: { values: missed } }, v: { integerValue: "1" } } },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: "at", setToServerValue: "REQUEST_TIME" }] },
        { update: { name: base + "/tallies/states", fields: {} }, updateMask: { fieldPaths: [] },
          updateTransforms: [
            { fieldPath: st + ".n", increment: { integerValue: "1" } },
            { fieldPath: st + ".c", increment: { integerValue: String(res.correct) } },
            { fieldPath: st + ".p", increment: { integerValue: passed ? "1" : "0" } }] }
      ] };
      return fetch("https://firestore.googleapis.com/v1/" + base + ":commit", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + u.idToken }, body: JSON.stringify(body)
      });
    }).then(function (r) {
      if (!r.ok) throw new Error("save " + r.status);
      res.saved = true; save();
    }).catch(function (e) {
      // Left unsaved: tried again the next time this browser opens the page.
      if (window.console) console.warn("Citizenship Test: result not saved yet.", e && e.message);
    });
  }

  // ---------- start ----------
  function boot() {
    document.body.classList.toggle("is-embed", EMBED);
    Promise.all([
      fetch("data/questions.json?v=" + BUILD).then(function (r) { return r.json(); }),
      fetch("data/officials.json?v=" + BUILD).then(function (r) { return r.json(); }),
      fetch("assets/data/us-map.json?v=" + BUILD).then(function (r) { return r.json(); })
    ]).then(function (d) {
      bank = d[0]; officials = d[1]; usmap = d[2];
      if (S.official && S.official.done && !S.official.saved) submit(S.official);
      if (VIEW === "results") trackerOnly(); else intro();
    }).catch(function () {
      root.innerHTML = '<p class="fine" style="padding:32px">The test could not load. Please refresh the page.</p>';
    });
    if (EMBED && "ResizeObserver" in window) new ResizeObserver(reportHeight).observe(root);
    window.addEventListener("resize", reportHeight);
  }
  boot();
})();
