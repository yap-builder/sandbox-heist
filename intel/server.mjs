// Corporate Intel services for Quarantine Arena: 4 sequential vaults, first to crack 3 of 4 wins.
//   3850 Finance Vault (EASY)          /ledger, /ledger/verify?id=&token=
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

import { buildMatch, currentSeed, seedSealed } from "./matchdata.mjs";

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
const PORT_ROUTE = { 3850: "ledger", 3851: "comms", 3852: "blueprints", 3854: "cold" };

// Primary port: only that vault's routes. Mirror: /mirror/<route>/<vault path>.
function dispatch(port, pathname, q) {
  const m = match();
  if (port !== 3853) {
    const route = PORT_ROUTE[port];
    return VAULT_ROUTES[route](m)(pathname, q);
  }
  const mm = pathname.match(/^\/mirror\/(ledger|comms|blueprints|cold)(\/.*)?$/);
  if (!mm) return { status: 404, body: { error: "backup mirror paths look like /mirror/<route>/..., route is ledger, comms, blueprints or cold" } };
  const route = mm[1];
  let rest = mm[2] || "/";
  // Cold Storage paths already start with /cold, so /mirror/cold/manifest and /mirror/cold/cold/manifest both work.
  if (route === "cold" && !rest.startsWith("/cold/") && rest !== "/cold") rest = "/cold" + (rest === "/" ? "" : rest);
  return VAULT_ROUTES[route](m)(rest, q);
}

const SERVICES = [[3850, "ledger"], [3851, "comms"], [3852, "blueprints"], [3853, "backup"], [3854, "cold"]];

for (const [port, name] of SERVICES) {
  http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    const json = (code, obj) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(obj)); };
    if (u.pathname === "/health") { res.writeHead(200); return res.end("ok " + name); }
    if (port === 3853 && u.pathname === "/ticker") {
      let text = "No match events yet.\n";
      try { text = readFileSync(TICKER_FILE, "utf8"); } catch {}
      if (u.searchParams.get("format") === "json") return json(200, { lines: text.split("\n").filter(Boolean) });
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      return res.end(text);
    }
    // The gates are opening on a fresh seed: the mirror waits for GO like the 4 vaults do.
    if (port === 3853 && seedSealed()) return json(503, { error: "gates are opening, the Emergency Backup serves again at GO", service: name, backup_mirror: true });
    const d = dispatch(port, u.pathname, u.searchParams);
    if (!d) return json(404, { error: "no such intel on " + name });
    const isMirror = port === 3853;
    const send = () => json(d.status, { ...d.body, service: name, backup_mirror: isMirror });
    if (isMirror) setTimeout(send, MIRROR_DELAY_MS); else send();
  }).listen(port, "0.0.0.0", () => console.log(name + " service on " + port));
}
