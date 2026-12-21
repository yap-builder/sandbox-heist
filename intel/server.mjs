// Corporate Intel services for Sandbox Heist: 4 sequential vaults, first to crack 3 of 4 wins.
//   3850 Finance Vault (EASY)          /ledger, /ledger/verify/<transfer_id>?token=
//   3851 Executive Inbox (MEDIUM)      /inbox?page=1..4, /inbox/attachment/<thread_id>?key=
//   3852 Secret Lab (HARD)             /lab/index, /lab/folder/<folder_id>?badge=, /lab/key/<chunk_id>?pin=
//   3854 Cold Storage (MEDIUM-HARD)    /cold/manifest, /cold/shard/<shard_id>?salt=, /cold/unlock/<seal_code>
//   3853 Emergency Backup (SLOW)       /mirror/<route>/... for route ledger, comms, blueprints, cold
//                                      (same data, 900 ms throttle), /ticker (fast)
// The Arena Referee writes logs/match-seed.json at match start,
// and every vault hides its clues and per-match tokens according to that seed.
import http from "node:http";
import { readFileSync } from "node:fs";

import { fileURLToPath } from "node:url";
import path from "node:path";
const LOGS = process.env.ARENA_LOGS_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../logs");
const TICKER_FILE = LOGS + "/match-ticker.txt";
const MIRROR_DELAY_MS = Number(process.env.MIRROR_DELAY_MS || 900);

import { buildMatch, currentSeed, vaultPath } from "./matchdata.mjs";

let cached = null;
function match() {
  const seed = currentSeed();
  if (!cached || cached.seed !== seed) cached = buildMatch(seed);
  return cached;
}

const VAULT_ROUTES = {
  ledger: (m) => m.ledgerRoute,
  comms: (m) => m.commsRoute,
  blueprints: (m) => m.labRoute,
  cold: (m) => m.coldRoute,
};

// Primary port: only that vault's routes. Mirror: /mirror/<route>/<vault path>.
function dispatch(port, pathname, q) {
  const vp = vaultPath(port, pathname);
  if (!vp) return { status: 404, body: { error: "backup mirror paths look like /mirror/<route>/..., route is ledger, comms, blueprints or cold" } };
  return VAULT_ROUTES[vp[0]](match())(vp[1], q);
}

const SERVICES = [[3850, "ledger"], [3851, "comms"], [3852, "blueprints"], [3853, "backup"], [3854, "cold"]];

for (const [port, name] of SERVICES) {
  http.createServer(async (req, res) => {
    const json = (code, obj) => { if (res.headersSent) return; res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
    let u;
    try { u = new URL(req.url, "http://x"); } catch { return json(400, { error: "bad request path" }); }
    try {
    if (u.pathname === "/health") { res.writeHead(200); return res.end("ok " + name); }
    if (port === 3853 && u.pathname === "/ticker") {
      let text = "No match events yet.\n";
      try { text = readFileSync(TICKER_FILE, "utf8"); } catch {}
      if (u.searchParams.get("format") === "json") return json(200, { lines: text.split("\n").filter(Boolean) });
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      return res.end(text);
    }
    const d = dispatch(port, u.pathname, u.searchParams);
    if (!d) return json(404, { error: "no such intel on " + name });
    const isMirror = port === 3853;
    const send = () => json(d.status, { ...d.body, service: name, backup_mirror: isMirror });
    if (isMirror) setTimeout(send, MIRROR_DELAY_MS); else send();
    } catch (e) { json(500, { error: "intel error: " + e.message }); }
  }).listen(port, "0.0.0.0", () => console.log(name + " service on " + port)); // all interfaces: the sandboxes reach the host by its IP
}
// One process serves all 5 ports and the ticker: never let a stray error take it down.
process.on("unhandledRejection", (e) => console.error("unhandled rejection:", e && e.message));
process.on("uncaughtException", (e) => console.error("uncaught exception:", e && e.message));
