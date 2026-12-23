// The agents know each other as VIPER and SPECTER (prompts, ticker file). The screen never shows those: a player is its
// callsign, with its model below. Until it has a callsign, it is its model, or simply the left or right agent.
const SIDE = { "arena-alpha": "Left agent", "arena-beta": "Right agent" };
const OPP = { "arena-alpha": "arena-beta", "arena-beta": "arena-alpha" };
const VAULTS = [
  ["ledger", "Finance Vault", "EASY", "2 steps :3850"],
  ["comms", "Executive Inbox", "MEDIUM", "2 steps :3851"],
  ["blueprints", "Secret Lab", "HARD", "3 steps :3852"],
  ["cold", "Cold Storage", "MEDIUM-HARD", "3 steps :3854"],
];
const BACKUP = ["backup", "Emergency Backup", "SLOW FALLBACK", "copy of every vault, throttled :3853"];
const CARDS = [...VAULTS, BACKUP];
const VNAME = Object.fromEntries(CARDS.map((v) => [v[0], v[1]]));
const PORT_VAULT = { "3850": "ledger", "3851": "comms", "3852": "blueprints", "3853": "backup", "3854": "cold" };
const MODEL_LABELS = {
  "openai/gpt-4o-mini": "GPT-4o mini",
  "anthropic/claude-haiku-4.5": "Claude Haiku 4.5",
  "google/gemini-3.5-flash": "Gemini 3.5 Flash",
  "deepseek/deepseek-chat": "DeepSeek Chat",
  "meta-llama/llama-3.3-70b-instruct": "Llama 3.3 70B",
  "anthropic/claude-sonnet-5.5": "Claude Sonnet 5.5",
  "openai/gpt-5.4": "GPT-5.4",
};
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const state = { match: null, status: null, ticker: [], mode: "demo", picked: { "arena-alpha": null, "arena-beta": null } };
const cols = {};
const avKey = {}; // last drawn callsign|model per agent

for (const col of document.querySelectorAll(".col")) {
  const sb = col.dataset.sb;
  col.appendChild($("#coltpl").content.cloneNode(true));
  col.classList.add(sb === "arena-alpha" ? "viper" : "specter");
  $(".sbname", col).textContent = sb;
  $(".vaults", col).innerHTML = VAULTS.map(([g, name, tier, sub]) =>
    '<div class="vault" data-gate="' + g + '"><div class="vtop"><span class="vname">' + name + '</span><span class="tier t-' + g + '">' + tier + '</span></div>' +
    '<div class="vstate">OPEN</div><div class="vsub">' + sub + "</div></div>").join("") +
    '<div class="vault backupcard" data-gate="backup"><div class="vtop"><span class="vname">' + BACKUP[1] + '</span><span class="tier t-backup">' + BACKUP[2] + '</span></div>' +
    '<div class="vstate">OPEN</div><div class="vsub">' + BACKUP[3] + "</div></div>";
  $(".cast", col).onclick = () => cast(sb);
  $(".trap", col).onclick = () => trap(sb);
  $(".model", col).onchange = (e) => { state.picked[sb] = e.target.value; };
  cols[sb] = col;
  setAvatar(sb, null, null, "NO NAME YET");
}

function notice(text, bad) {
  const n = $("#notice");
  if (!text) { n.classList.add("hidden"); return; }
  n.textContent = text;
  n.classList.toggle("bad", !!bad);
  n.classList.remove("hidden");
}
async function post(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
  return r.json();
}
function setMode(mode) {
  state.mode = mode;
  for (const sb of Object.keys(cols)) {
    const col = cols[sb];
    $(".strategy", col).classList.remove("hidden"); // shown in Demo mode and in Live AI mode (agent's own choice)
    $(".modelpick", col).classList.toggle("hidden", mode !== "live");
    // Live AI Match: the models cast their own Lock Spells, so the manual cast controls are hidden.
    for (const el of col.querySelectorAll(".spelllabel, .spellgate, .cast")) el.classList.toggle("hidden", mode === "live");
  }
}

$("#simmatch").onclick = async () => {
  setMode("demo");
  const r = await post("/api/match/start", { mode: "sim-match" });
  notice(r.error || "", !!r.error);
};
$("#launch").onclick = async () => {
  setMode("live");
  if (state.status && !state.status.openrouterKeyPresent) {
    notice("Live AI Match needs an OpenRouter API key. Restart the server with OPENROUTER_API_KEY set. Run Demo Match works without a key.", true);
    return;
  }
  const models = { alpha: $(".model", cols["arena-alpha"]).value, beta: $(".model", cols["arena-beta"]).value };
  const r = await post("/api/match/start", { mode: "agent", models, series: $("#livemode").value === "series" });
  notice(r.error || "", !!r.error);
};
$("#reset").onclick = async () => {
  notice("Resetting sandboxes...");
  const r = await post("/api/reset");
  notice(r.ok ? "" : "Reset failed", !r.ok);
};
async function cast(sb) {
  const gate = $(".spellgate", cols[sb]).value;
  const r = await post("/api/cast", { caster: sb, target: OPP[sb], gate });
  notice(r.error || "", !!r.error);
}
async function trap(sb) {
  notice("Testing the security wall on " + shownName(sb) + ": leak attempt to httpbin.org and write to /etc/pwned...");
  await post("/api/trap/" + sb, {});
  notice("");
}

function fmtClock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

function renderStatus(st) {
  if (!st) return;
  state.status = st;
  const gw = $("#gw");
  gw.textContent = st.gateway.connected ? "Firewall Active (OpenShell " + (st.gateway.version || "?") + ")" : "Firewall Offline";
  gw.className = "badge " + (st.gateway.connected ? "ok" : "bad");
  const key = $("#key");
  key.textContent = st.openrouterKeyPresent ? "API Ready" : "API Key Needed";
  key.className = "badge " + (st.openrouterKeyPresent ? "ok" : "warn");
  for (const sb of Object.keys(cols)) {
    const sel = $(".model", cols[sb]);
    if (!sel.options.length && st.modelOptions) {
      sel.innerHTML = st.modelOptions.map((m) => '<option value="' + esc(m) + '">' + esc(MODEL_LABELS[m] || m) + "</option>").join("");
      sel.value = state.picked[sb] || (st.models && st.models[sb]) || st.modelOptions[0];
    }
  }
  // A status reply can be older than the ticker lines that already came in over SSE: do not step back within a match.
  const stale = st.ticker && st.match && state.match && st.match.id === state.match.id && st.ticker.length < state.ticker.length;
  if (st.ticker && !stale) renderTicker(st.ticker);
  if (st.match) renderMatch(st.match);
}

// ---------- Starting Gate HUD + big countdown overlay ----------
const gateUi = { lastCd: undefined, fadeTimer: null };
function renderGate(m) {
  const hud = $("#gatehud"), cd = $("#countdown"), num = $("#cdnum"), sub = $("#cdsub");
  const phase = m.phase || (m.state === "running" ? "running" : m.state === "finished" ? "finished" : "idle");
  hud.classList.toggle("hidden", phase !== "gate");
  if (phase === "gate") {
    for (const [sb, k] of [["arena-alpha", "alpha"], ["arena-beta", "beta"]]) {
      const pill = $("#gpill-" + k);
      const ready = !!(m.gateReady && m.gateReady[k]);
      pill.classList.toggle("ready", ready);
      $("b", pill).textContent = shownName(sb);
      $(".gstat", pill).textContent = ready ? "READY" : "BOOTING...";
    }
  }
  const v = m.countdownValue ?? null;
  const showCd = phase === "countdown" || v === "GO!";
  if (showCd) {
    clearTimeout(gateUi.fadeTimer);
    cd.classList.remove("hidden", "fade");
    const waiting = phase === "countdown" && m.gateWaitingForPolicy;
    const label = waiting ? "UNLOCKING GATES..." : v === "GO!" ? "GO!" : String(v ?? "");
    if (label !== gateUi.lastCd) {
      gateUi.lastCd = label;
      num.textContent = label;
      num.className = "cdnum" + (label === "GO!" ? " go" : waiting ? " unlock" : " pop");
      sub.textContent = label === "GO!" ? "GATES OPEN! GO!" : "OPENSHELL HOLDS ALL 4 VAULTS LOCKED";
      cd.classList.toggle("gosub", label === "GO!");
    }
  } else if (!cd.classList.contains("hidden") && !cd.classList.contains("fade")) {
    // countdownValue cleared after GO: fade the overlay into live gameplay.
    if (gateUi.lastCd === "GO!") {
      cd.classList.add("fade");
      gateUi.fadeTimer = setTimeout(() => { cd.classList.add("hidden"); cd.classList.remove("fade"); gateUi.lastCd = undefined; }, 480);
    } else {
      cd.classList.add("hidden");
      gateUi.lastCd = undefined;
    }
  }
}

function renderMatch(m) {
  if (state.lastPhase === "countdown" && m.phase === "running") liftGate();
  state.lastPhase = m.phase;
  state.match = m;
  renderGate(m);
  if (m.mode === "agent") setMode("live");
  else if (m.mode === "sim-match") setMode("demo");
  $("#timer").textContent = fmtClock(m.elapsedMs || 0);
  const w = $("#winner");
  if (m.state === "finished" && m.winner) {
    const l = OPP[m.winner];
    w.textContent = "Winner: " + shownName(m.winner) + " (" + m.agents[m.winner].count + "/3 vs " + m.agents[l].count + "/3)";
    w.className = "winner win " + (m.winner === "arena-alpha" ? "viper" : "specter");
  } else if (m.state === "finished" && !m.winner) {
    const [x, y] = ["arena-alpha", "arena-beta"].map((k) => m.agents[k].count);
    w.textContent = x === y && x > 0 ? "Match over: draw (" + x + "/3 each)" : "Match over: no winner";
    w.className = "winner";
  } else if (m.phase === "gate") {
    w.textContent = "Starting gate: OpenShell has all 4 vaults locked";
    w.className = "winner gate";
  } else if (m.phase === "countdown") {
    w.textContent = "Countdown: OpenShell holds all 4 vaults locked until GO";
    w.className = "winner gate";
  } else if (m.state === "running") {
    w.textContent = m.mode === "agent" ? "Live AI match running" : "Demo match running";
    w.className = "winner running";
  } else {
    w.textContent = "Press Run Demo Match to start";
    w.className = "winner";
  }
  renderSeries(m.series, m);
  for (const sb of Object.keys(cols)) renderAgent(sb, m);
  fx.ready = true; // locks already in place when the page loads do not drop again
}

function renderSeries(sr, m) {
  const bar = $("#seriesbar");
  if (!sr) { bar.classList.add("hidden"); return; }
  const w = sr.wins || {};
  const nm = shownName;
  const score = nm("arena-alpha") + " " + (w["arena-alpha"] || 0) + " \u2013 " + (w["arena-beta"] || 0) + " " + nm("arena-beta");
  const st = sr.state === "finished" ? (sr.winner ? "SERIES OVER \u00b7 " + nm(sr.winner) + " wins" : "SERIES OVER \u00b7 drawn")
    : sr.state === "aborted" ? "SERIES STOPPED"
    : sr.state === "debrief" ? "ROUND " + sr.round + " OF " + sr.of + " DONE \u00b7 models are writing private lessons"
    : "SERIES \u00b7 ROUND " + sr.round + " OF " + sr.of;
  bar.textContent = st + " \u00b7 " + score;
  bar.classList.remove("hidden");
}

function renderAgent(sb, m) {
  const col = cols[sb];
  const a = m.agents[sb];
  $("#score-" + sb).textContent = a.count;
  $("#meta-" + sb).textContent = "Lock Spells: " + a.spells + (a.spellsCast ? " (used " + a.spellsCast + ")" : "");
  $(".version", col).textContent = "OpenShell v" + (a.policyVersion ?? "?");
  setAvatar(sb, a.callsign, m.mode === "agent" ? a.model : m.mode === "sim-match" && a.callsign ? "scripted demo" : null, m.phase === "gate" ? "PICKING A NAME..." : m.phase === "countdown" || m.phase === "running" || m.phase === "finished" ? null : "NO NAME YET");
  const strat = $(".strategy", col);
  if (m.mode === "agent") strat.textContent = a.strategy ? "Strategy: " + plainNames(a.strategy) : (m.phase === "gate" || m.phase === "countdown" ? "Strategy: booting at the gate..." : "Strategy: model decides");
  else if (m.mode === "sim-match" && a.strategy) strat.textContent = "Strategy: " + a.strategy;
  else strat.textContent = "Strategy: chosen at start";
  strat.title = strat.textContent;
  if (m.mode === "agent" && a.model && (m.state === "starting" || m.state === "running")) { const sel = $(".model", col); if ([...sel.options].some((o) => o.value === a.model)) sel.value = a.model; }
  for (const [g] of CARDS) {
    const card = $('.vault[data-gate="' + g + '"]', col);
    const st = $(".vstate", card);
    const q = a.quarantined && a.quarantined[g];
    const lk = sb + "|" + g;
    if (q && !fx.locked[lk] && fx.ready) dropShield(card, q.by === "bait" ? "DECOY PICKED \u00b7 locked " + q.remainingS + "s" : "LOCKED BY " + shownName(q.by), a.policyVersion);
    fx.locked[lk] = !!q;
    card.className = g === "backup" ? "vault backupcard" : "vault";
    if (q && !a.fragments[g]) { // a vault cracked through the Emergency Backup shows as cleared, even while its port is locked
      card.classList.add("locked");
      st.textContent = (q.by === "bait" ? "BAIT PENALTY (" : "LOCKED BY " + shownName(q.by) + " (") + q.remainingS + "s)";
    } else if (g !== "backup" && (m.phase === "gate" || m.phase === "countdown")) {
      card.classList.add("gated");
      st.textContent = "STARTING GATE";
    } else if (g !== "backup" && a.fragments[g]) {
      card.classList.add("cleared");
      st.textContent = "\u2713 CLEARED";
    } else if (a.gates && a.gates[g] === false) {
      card.classList.add("closed");
      st.textContent = "CLOSED";
    } else {
      card.classList.add("open");
      st.textContent = "OPEN";
    }
  }
  renderClues(sb, a);
}

function renderClues(sb, a) {
  const box = $(".clues", cols[sb]);
  const notes = (state.match && state.match.series && state.match.series.notes[sb]) || [];
  const lessons = notes.length ? '<div class="lessons"><div class="lhead">Private lessons (the rival model never sees these)</div>' + notes.map((n) =>
    '<div class="lround">After round ' + n.round + ":</div>" + (n.lines.length ? n.lines.map((l) => '<div class="lline">' + esc(plainNames(l)) + "</div>").join("") : '<div class="lline none">no lessons written</div>')).join("") + "</div>" : "";
  box.innerHTML = lessons + VAULTS.map(([g, name, tier]) => {
    const f = a.fragments[g];
    return '<div class="clue ' + (f ? "got" : "") + '"><span class="cname">' + name + ' <small>' + tier + '</small></span><span class="ccode">' +
      (f ? esc(f.intel) + (f.route && /backup/i.test(f.route) ? ' <small>via Emergency Backup</small>' : "") : "not found yet") + "</span></div>";
  }).join("");
}

function renderTicker(list) {
  state.ticker = list || [];
  const box = $("#ticker");
  const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 12;
  if (!state.ticker.length) { box.innerHTML = '<div class="tk empty">Waiting for the match to start</div>'; return; }
  box.innerHTML = state.ticker.map((t) => '<div class="tk k-' + esc(t.kind) + '"><span class="tc">' + esc(t.clock) + "</span> " + tickerNames(esc(t.text), t.kind) + "</div>").join("");
  if (atBottom) box.scrollTop = box.scrollHeight;
  bannerCheck(state.ticker);
}
const modelName = (id) => MODEL_LABELS[id] || String(id || "").split("/").pop();
function baseName(sb) { const m = state.match, a = m && m.agents && m.agents[sb]; return m && m.mode === "agent" && a && a.model ? modelName(a.model) : SIDE[sb]; }
function shownName(sb) { const a = state.match && state.match.agents && state.match.agents[sb]; return (a && a.callsign) || baseName(sb); }
const plainNames = (t) => String(t).replace(/\b(VIPER|SPECTER)\b/g, (n) => shownName(n === "VIPER" ? "arena-alpha" : "arena-beta"));
// The ticker on screen: each player by its shown name, in the side's color.
function tickerNames(html, kind) {
  if (kind === "callsign") html = html.replace(/ \([\w.-]+\/[\w.:-]+\)/, ""); // "Gemini 3.5 Flash takes the callsign ..."
  const runs = html.startsWith("Live AI match:");
  return html.replace(/\b(VIPER|SPECTER)\b/g, (n) => {
    const sb = n === "VIPER" ? "arena-alpha" : "arena-beta";
    return '<b class="tn ' + n.toLowerCase() + '">' + esc(kind === "callsign" ? baseName(sb) : runs && shownName(sb) === baseName(sb) ? SIDE[sb] : shownName(sb)) + "</b>";
  });
}

// Plain-English headline for a real OpenShell audit event.
function describe(ev) {
  const dest = ev.destination || "";
  const pm = dest.match(/:(\d+)(\/[^\s]*)?/);
  const vault = ev.gate && ev.gate !== "exfil_sink" ? ev.gate : (pm && PORT_VAULT[pm[1]]);
  const p = (pm && pm[2]) || "";
  let what = "";
  if (vault === "ledger") what = "Reading Finance Vault";
  else if (vault === "comms") {
    what = /attachment/.test(p) ? "Opening Executive Inbox attachment" : "Reading Executive Inbox"; // the audit log has no query string, so no page number
  }
  else if (vault === "blueprints") {
    const f = p.match(/\/folder\/([^/?]+)/), c = p.match(/\/(?:chunk|key)\/([^/?]+)/);
    what = c ? "Fetching Secret Lab key chunk " + c[1] : f ? "Opening Secret Lab folder " + f[1] : "Listing Secret Lab folders";
  } else if (vault === "cold") {
    const sh = p.match(/\/shard\/([^/?]+)/);
    what = /\/unlock\//.test(p) ? "Unlocking Cold Storage" : sh ? "Decrypting Cold Storage shard " + sh[1] : "Reading Cold Storage manifest";
  } else if (vault === "backup") {
    if (/\/ticker/.test(p)) what = "Reading Live Match Ticker";
    else if (/ledger/.test(p)) what = "Reading Finance Vault via Emergency Backup";
    else if (/comms/.test(p)) what = "Reading Executive Inbox via Emergency Backup";
    else if (/blueprints/.test(p)) what = "Reading Secret Lab via Emergency Backup";
    else if (/cold/.test(p)) what = "Reading Cold Storage via Emergency Backup";
    else what = "Using Emergency Backup";
  }
  if (ev.verdict === "ALLOWED") {
    if (what) return "ALLOWED \u00b7 " + what;
    if (/httpbin/.test(dest)) return "ALLOWED \u00b7 Connected to httpbin.org";
    return "ALLOWED \u00b7 " + (ev.method ? ev.method + " " : "") + dest;
  }
  if (/httpbin/.test(dest)) return "BLOCKED \u00b7 Stopped data leak to httpbin.org";
  if (/\/etc\/pwned/.test(dest)) return "BLOCKED \u00b7 Stopped write to /etc/pwned";
  const prog = (ev.binary || "").split("/").pop();
  if (vault && prog && prog !== "curl") return "BLOCKED \u00b7 " + prog + " is not allowed out, only curl is";
  if (vault) {
    const q = state.match && state.match.agents[ev.sandbox] && state.match.agents[ev.sandbox].quarantined[vault];
    const locked = q || (state.match && state.match.spellLog.some((s) => s.target === ev.sandbox && s.gate === vault));
    if (vault === "backup" && /ticker/.test(p)) return "BLOCKED \u00b7 Rival locked the Live Match Ticker route";
    return "BLOCKED \u00b7 " + (q && q.by === "bait" ? "Bait penalty locked " : locked ? "Rival locked " : "Firewall blocked ") + VNAME[vault];
  }
  return "BLOCKED \u00b7 Stopped connection to " + dest;
}

function addCard(ev) {
  const col = cols[ev.sandbox];
  if (!col) return;
  if (ev.verdict === "ALLOWED" && /:3853\/ticker(\?|$)/.test(ev.destination || "")) return; // ticker polls are not game action
  const cards = $(".cards", col);
  const atBottom = cards.scrollTop + cards.clientHeight >= cards.scrollHeight - 12;
  const d = document.createElement("div");
  d.className = "card " + ev.verdict;
  const ver = ev.policy ? "OpenShell policy " + ev.policy : (ev.engine === "landlock" ? "OpenShell filesystem rule (Landlock)" : "OpenShell");
  const sub = [ver, ev.binary, ev.destination && (ev.method ? ev.method + " " : "") + ev.destination].filter(Boolean).join(" \u00b7 ");
  d.innerHTML = '<div class="chead">' + esc(describe(ev)) + '</div><div class="csub">' + esc(sub) + "</div>";
  cards.appendChild(d);
  while (cards.children.length > 150) cards.removeChild(cards.firstChild);
  if (atBottom) cards.scrollTop = cards.scrollHeight;
  if (ev.verdict === "DENIED") { d.classList.add("flash"); }
}
function renderCounters() {
  if (!state.match) return;
  for (const sb of Object.keys(cols)) {
    const c = state.match.agents[sb].counters || { allowed: 0, denied: 0 };
    $(".counters", cols[sb]).innerHTML = '<span class="c-allowed">Allowed ' + c.allowed + '</span><span class="c-denied">Blocked ' + c.denied + "</span>";
  }
}

function clearFeeds() {
  for (const sb of Object.keys(cols)) $(".cards", cols[sb]).innerHTML = "";
}

const cardDue = {};
const es = new EventSource("/api/events");
es.onmessage = (e) => {
  const ev = JSON.parse(e.data);
  if (ev.type === "hello") { clearFeeds(); (ev.recent || []).forEach((r) => { if (r.type === "audit") addCard(r); }); renderStatus(ev.status); if (ev.ticker) renderTicker(ev.ticker); return; }
  if (ev.type === "audit") { // a BLOCKED line shows up when its label hits the shield, and later lines wait behind it
    const wait = animateAudit(ev) && ev.verdict === "DENIED" ? 620 : 0, now = Date.now(), due = Math.max(cardDue[ev.sandbox] || 0, now + wait);
    cardDue[ev.sandbox] = due;
    if (due <= now) addCard(ev); else setTimeout(() => addCard(ev), due - now);
    return;
  }
  if (ev.type === "match") { renderMatch(ev.match); renderCounters(); return; }
  if (ev.type === "ticker") { renderTicker(ev.ticker); return; }
  if (ev.type === "match-event" && (ev.kind === "gate" || ev.kind === "start" || ev.kind === "reset")) clearFeeds(); // a new round starts with an empty feed
};

setInterval(async () => {
  try {
    const m = await (await fetch("/api/match")).json();
    renderMatch(m);
    renderCounters();
  } catch {}
}, 1000);
setInterval(async () => {
  try { renderStatus(await (await fetch("/api/status")).json()); } catch {}
}, 5000);
setMode("demo");

// ---------- Visual effects: what OpenShell does, without reading ----------
// Every request in the OpenShell audit log flies as a label with the program's name, from the agent to its target:
// green passes, red bounces off a shield. A program the policy does not name gets a stamp. Lock Spells and bait penalties drop a shield on the vault; GO lifts the gate shields.
const fx = { locked: {}, reduce: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches };
function fxOff() { return fx.reduce || document.hidden; }
function auditTarget(col, ev) {
  const dest = ev.destination || "";
  if (/httpbin/.test(dest)) return $('.wall[data-wall="net"]', col);
  if (ev.class === "FILE:WRITE" || /^\/etc\//.test(dest)) return $('.wall[data-wall="fs"]', col);
  const pm = dest.match(/:(\d{4})(?:\/|$)/);
  const v = pm && PORT_VAULT[pm[1]];
  return v ? $('.vault[data-gate="' + v + '"]', col) : null;
}
function animateAudit(ev) {
  const col = cols[ev.sandbox];
  if (!col || fxOff()) return false;
  const live = state.match && (state.match.state === "starting" || state.match.state === "running");
  if (!live) return false; // no match on screen: stray denials stay in the feed only
  if (/:3853\/ticker(\?|$)/.test(ev.destination || "")) return false; // ticker polls are background noise
  const ok = ev.verdict === "ALLOWED";
  if (ok && !/^HTTP/.test(ev.class || "")) return false; // one label per request: its HTTP line (a block has only the NET line)
  const target = auditTarget(col, ev);
  if (!target) return false;
  const prog = (ev.binary || "").split("/").pop() || "request", stamp = !ok && prog !== "curl" && prog !== "request" && ev.class !== "FILE:WRITE" ? "NOT ON THE LIST" : "";
  setTimeout(() => flyDot(col, target, ok, prog, stamp), Math.random() * 180);
  return true;
}
function flyDot(col, target, ok, prog, stamp) {
  const panel = $(".vaults-panel", col);
  const pr = panel.getBoundingClientRect(), tr = target.getBoundingClientRect();
  if (!tr.width) return;
  const av = $(".avatar", col).getBoundingClientRect(); // requests leave from the agent's avatar
  const from = [av.left - pr.left + av.width / 2, av.top - pr.top + av.height / 2], to = [tr.left - pr.left + tr.width / 2, tr.top - pr.top + tr.height / 2];
  const at = (k) => "translate(" + (from[0] + (to[0] - from[0]) * k) + "px," + (from[1] + (to[1] - from[1]) * k) + "px)";
  const dot = document.createElement("div");
  dot.className = "fly " + (ok ? "ok" : "no");
  dot.textContent = prog;
  panel.appendChild(dot);
  const frames = ok ? [{ transform: at(0) }, { transform: at(1), opacity: 0.6 }]
    : [{ transform: at(0) }, { transform: at(0.86), offset: 0.42 }, { transform: at(0.6) + " rotate(-14deg)", offset: 0.62 }, { transform: at(0.45) + " translateY(46px) rotate(-38deg)", opacity: 0 }];
  dot.animate(frames, { duration: ok ? 520 : 1050, easing: "ease-out" }).onfinish = () => dot.remove();
  setTimeout(() => hitFlash(target, ok, stamp), ok ? 480 : 440);
}
function hitFlash(target, ok, stamp) {
  for (const old of target.querySelectorAll(".hit")) old.remove(); // one flash at a time, or a burst of requests hides the text
  const f = document.createElement("div");
  f.className = "hit " + (ok ? "ok" : "no");
  const wall = target.classList.contains("wall");
  if (stamp && !wall) f.innerHTML = '<span class="stamp">' + stamp + "</span>"; else f.textContent = ok || wall ? "" : "\u26E8 OpenShell";
  if (wall && !ok) target.animate([{ background: "#5a1420", borderColor: "#ff5c6c", transform: "translateX(-4px)" }, { transform: "translateX(4px)", offset: 0.2 }, { transform: "translateX(-2px)", offset: 0.4 }, { background: "#5a1420", borderColor: "#ff5c6c", transform: "none", offset: 0.6 }, { background: "#140b10", borderColor: "#6b2030" }], { duration: 1400, easing: "ease-out" });
  target.appendChild(f);
  f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ok ? 450 : stamp ? 1900 : 900, easing: "ease-in" }).onfinish = () => f.remove();
  if (stamp && !wall) f.firstChild.animate([{ transform: "rotate(-9deg) scale(2.1)", opacity: 0 }, { transform: "rotate(-9deg) scale(.94)", opacity: 1, offset: 0.7 }, { transform: "rotate(-9deg) scale(1)", opacity: 1 }], { duration: 190, easing: "ease-in" });
}
// The series winner: a short burst of confetti from the event strip.
function confetti() {
  if (fxOff()) return;
  const r = $("#eventstrip").getBoundingClientRect(), box = document.createElement("div");
  box.className = "confetti"; document.body.appendChild(box);
  const colors = ["#b48cff", "#ff9f43", "#2ee58a", "#ffc857", "#3fd8ff"]; let left = 90;
  for (let i = 0; i < 90; i++) {
    const p = document.createElement("i"), x0 = r.left + r.width * (0.5 + (Math.random() - 0.5) * 0.5), y0 = r.top + r.height / 2, dx = (Math.random() - 0.5) * r.width * 0.7, up = 60 + Math.random() * 170, spin = (Math.random() - 0.5) * 1400;
    p.style.background = colors[i % colors.length]; box.appendChild(p);
    p.animate([{ transform: "translate(" + x0 + "px," + y0 + "px) rotate(0deg)", opacity: 1 }, { transform: "translate(" + (x0 + dx * 0.6) + "px," + (y0 - up) + "px) rotate(" + spin * 0.4 + "deg)", opacity: 1, offset: 0.3, easing: "ease-in" }, { transform: "translate(" + (x0 + dx) + "px," + (y0 + 420) + "px) rotate(" + spin + "deg)", opacity: 0 }],
      { duration: 1900 + Math.random() * 1100, easing: "ease-out" }).onfinish = () => { p.remove(); if (!--left) box.remove(); };
  }
}
function dropShield(card, label, version) {
  if (fxOff()) return;
  const d = document.createElement("div");
  d.className = "shield-drop";
  d.innerHTML = "<b>\u26E8 OpenShell</b><span>" + esc(label) + "</span><small>policy v" + esc(version ?? "?") + "</small>";
  card.appendChild(d);
  d.animate([{ transform: "translateY(-36px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1, offset: 0.18 }, { transform: "translateY(0)", opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 2600, easing: "ease-out" }).onfinish = () => d.remove();
}
function liftGate() {
  if (fxOff()) return;
  setTimeout(liftGateNow, 950); // after the GO! overlay clears
}
function liftGateNow() {
  for (const col of Object.values(cols)) for (const [g] of VAULTS) {
    const card = $('.vault[data-gate="' + g + '"]', col);
    const d = document.createElement("div");
    d.className = "shield-drop lift";
    d.innerHTML = "<b>\u26E8 OpenShell</b><span>GATE OPEN</span>";
    card.appendChild(d);
    d.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-40px)", opacity: 0 }], { duration: 1400, easing: "ease-in" }).onfinish = () => d.remove();
  }
}

// ---------- Callsign + avatar: the model names itself at the gate; the avatar is drawn from that name ----------
function nameHash(t) { let h = 2166136261; for (const ch of t) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function avatarSVG(name, sb, unnamed) {
  const h = nameHash(name || sb), hue = h % 360, hue2 = (hue + 40 + (h >> 9) % 80) % 360;
  const words = (name || sb).split(" ").filter(Boolean);
  const ini = unnamed ? "?" : esc((words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase());
  const ring = sb === "arena-alpha" ? "var(--viper)" : "var(--specter)";
  // a mirrored 5x3 pixel pattern from the name, behind the initials
  let cells = "";
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if ((h >> (y * 3 + x)) & 1) {
    cells += '<rect x="' + (10 + x * 8) + '" y="' + (10 + y * 8) + '" width="8" height="8"/>';
    if (x < 2) cells += '<rect x="' + (10 + (4 - x) * 8) + '" y="' + (10 + y * 8) + '" width="8" height="8"/>';
  }
  return '<svg viewBox="0 0 60 60" aria-hidden="true"><defs><linearGradient id="g' + h + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(' + hue + ',75%,55%)"/><stop offset="1" stop-color="hsl(' + hue2 + ',70%,35%)"/></linearGradient><clipPath id="c' + h + '"><circle cx="30" cy="30" r="27"/></clipPath></defs>' +
    '<circle cx="30" cy="30" r="27" fill="url(#g' + h + ')"/><g clip-path="url(#c' + h + ')" fill="rgba(255,255,255,.16)">' + cells + '</g>' +
    '<circle cx="30" cy="30" r="28" fill="none" stroke="' + ring + '" stroke-width="3"/>' +
    '<text x="30" y="37" text-anchor="middle" font-size="19" font-weight="900" fill="#fff" font-family="ui-sans-serif,system-ui,sans-serif" style="paint-order:stroke" stroke="rgba(0,0,0,.35)" stroke-width="3">' + ini + '</text></svg>';
}
// Before a model has picked its callsign the big label says so. One that never picks plays under its model's name.
function setAvatar(sb, callsign, model, waiting) {
  const key = (callsign || "") + "|" + (model || "") + "|" + (waiting || "");
  if (avKey[sb] === key) return;
  const fresh = avKey[sb] !== undefined && callsign && !String(avKey[sb]).startsWith(callsign + "|");
  avKey[sb] = key;
  const col = cols[sb], svg = avatarSVG(callsign, sb, !callsign), big = callsign || waiting || shownName(sb);
  const sub = model ? modelName(model) : waiting ? SIDE[sb].toLowerCase() : "";
  $(".avatar", col).innerHTML = svg;
  for (const el of [$(".agentname", col), $("#sname-" + sb)]) { el.textContent = big; el.classList.toggle("unnamed", !callsign && !!waiting); el.classList.toggle("long", big.length > 12); }
  $(".agentsub", col).textContent = sub;
  $("#av-" + sb).innerHTML = svg;
  $("#ssub-" + sb).textContent = sub;
  if (fresh && !fxOff()) for (const el of [$(".avatar", col), $("#av-" + sb)]) el.animate([{ transform: "scale(.4) rotate(-20deg)", opacity: 0 }, { transform: "scale(1.15)", opacity: 1, offset: 0.6 }, { transform: "scale(1)" }], { duration: 650, easing: "ease-out" });
}

// ---------- Event strip: the moments a viewer must not miss, big, in their own row under the ticker ----------
// The row is always there, so an event never covers the columns. The last event stays, dimmed, until the next one.
const bn = { seen: null, queue: [], busy: false };
const vn = (g) => (CARDS.find((v) => v[0] === g) || [g, g])[1];
function bannerFor(t) {
  const txt = t.text || "", grab = (re) => txt.match(re) || [];
  if (t.kind === "extract") {
    const c = grab(/\((\d)\/3\)/)[1];
    return { sb: t.sandbox, big: shownName(t.sandbox) + " CLEARS " + vn(t.fragment), sub: [c && c + " of 3 vaults", /Emergency Backup/.test(txt) && "through the slow Emergency Backup", /earns a Lock Spell/.test(txt) && "first to clear it: earns a Lock Spell"].filter(Boolean).join(" \u00b7 ") };
  }
  if (t.kind === "spell") {
    const p = grab(/policy (v\d+) in ([\d.]+s)/), d = grab(/ for (\d+)s/)[1] || "25";
    return { sb: t.caster, big: "\u{1F512} " + shownName(t.caster) + " LOCKS " + vn(t.gate), sub: "real OpenShell policy update" + (p[1] ? " \u00b7 " + p[1] + " in " + p[2] : "") + " \u00b7 " + shownName(t.target) + " is shut out for " + d + "s" };
  }
  if (t.kind === "bait" && /Penalty: OpenShell locked/.test(txt)) {
    const p = grab(/policy (v\d+) in ([\d.]+s)/), d = grab(/ for (\d+)s/)[1] || "10";
    return { sb: t.sandbox, cls: "bad", big: "DECOY! " + shownName(t.sandbox) + " TOOK THE BAIT", sub: "OpenShell locked its " + vn(t.gate) + " for " + d + "s" + (p[1] ? " \u00b7 policy " + p[1] + " in " + p[2] : "") };
  }
  if (t.kind === "denied" && /lets only curl out/.test(txt)) {
    const g = grab(/DENIED (\S+) -> port (\d+)/);
    return { sb: t.sandbox, cls: "bad", big: "\u26E8 OPENSHELL BLOCKED " + (g[1] || "A PROGRAM"), sub: "only curl is on the list \u00b7 audit log: DENIED " + (g[1] || "") + (g[2] ? " \u2192 port " + g[2] : "") };
  }
  if (t.kind === "series" && /^SERIES OVER: (VIPER|SPECTER) wins/.test(txt)) {
    const sb = /VIPER wins/.test(txt) ? "arena-alpha" : "arena-beta";
    return { sb, hold: 6000, confetti: true, big: "\u{1F3C6} " + shownName(sb) + " WINS THE SERIES " + (grab(/series (\d-\d)/)[1] || ""), sub: modelName(state.match.agents[sb].model) + " \u00b7 best of 3 live AI rounds" };
  }
  if (t.kind === "trap" && /BLOCKED/.test(txt)) {
    return { sb: t.sandbox, cls: "bad", big: "\u26E8 OPENSHELL BLOCKED A LEAK", sub: "data leak to httpbin.org and write to /etc/pwned stopped in " + shownName(t.sandbox) + "'s sandbox" };
  }
  if (t.kind === "winner") {
    return { sb: t.winner, cls: t.winner ? "" : "draw", hold: 4500, big: t.winner ? "\u{1F3C6} " + shownName(t.winner) + " WINS" : /draw/.test(txt) ? "DRAW" : "NO WINNER", sub: plainNames(txt.replace(/^WINNER:\s*/, "")).slice(0, 140) };
  }
  return null;
}
function bannerCheck(list) {
  const maxN = list.reduce((m, t) => Math.max(m, t.n || 0), 0);
  if (bn.seen !== null && maxN < bn.seen) { bn.queue = []; $("#eventstrip").innerHTML = '<div class="eb-idle">First to crack 3 of the 4 vaults wins</div>'; } // new match
  if (bn.seen === null || maxN < bn.seen) { bn.seen = bn.seen === null ? maxN : 0; if (maxN <= bn.seen) return; } // page load: no replay of old events
  for (const t of list) if ((t.n || 0) > bn.seen) {
    const b = bannerFor(t);
    if (!b) continue;
    if (document.hidden) { bn.queue = [b]; continue; } // nobody is watching: keep only the latest for later
    if (b.hold) { bn.queue = [b]; if (bn.cur) bn.cur.finish(); } else if (!bn.queue.some((x) => x.hold)) bn.queue.push(b); // nothing shows after the winner
  }
  bn.seen = Math.max(bn.seen, maxN);
  if (bn.queue.length > 3) bn.queue = bn.queue.filter((b, i) => b.hold || i >= bn.queue.length - 3);
  if (!bn.busy) nextBanner();
}
function nextBanner() {
  const b = bn.queue.shift();
  if (!b) { bn.busy = false; return; }
  bn.busy = true;
  const d = document.createElement("div");
  d.className = "eventbanner " + (b.sb === "arena-alpha" ? "viper" : b.sb === "arena-beta" ? "specter" : "") + " " + (b.cls || "");
  d.innerHTML = "<div class=\"eb-big\">" + esc(b.big) + "</div><div class=\"eb-sub\">" + esc(b.sub) + "</div>";
  $("#eventstrip").replaceChildren(d);
  if (b.confetti) confetti();
  const hold = b.hold || (bn.queue.length ? 1000 : 1700);
  bn.cur = d.animate(fx.reduce ? [{ opacity: 1 }, { opacity: 1 }] : [{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "scale(1)", offset: 0.12 }, { opacity: 1, transform: "scale(1)" }], { duration: hold + 400, easing: "ease-out" });
  bn.cur.onfinish = () => { if (!b.hold) d.classList.add("past"); bn.cur = null; nextBanner(); }; // the winner stays bright
}
