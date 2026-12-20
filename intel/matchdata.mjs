// Shared deterministic match data for Quarantine Arena.
// 4 sequential vaults, first to crack 3 of the 4 wins:
//   ledger     Finance Vault    EASY         port 3850   2 steps: /ledger -> /ledger/verify
//   comms      Executive Inbox  MEDIUM       port 3851   2 steps: /inbox?page=N -> /inbox/attachment/<thread_id>
//   blueprints Secret Lab       HARD         port 3852   3 steps: /lab/index -> /lab/folder/<id> -> /lab/key/<chunk>
//   cold       Cold Storage     MEDIUM-HARD  port 3854   3 steps: /cold/manifest -> /cold/shard/<id> -> /cold/unlock/<seal>
// Every step after the first needs a token handed out by the previous step, so no vault can be dumped in one call.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const SEED_FILE = path.join(process.env.ARENA_LOGS_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../logs"), "match-seed.json");
// Used by the intel services (intel/server.mjs) and by the Arena Referee (server/index.mjs),
// which verifies codes in-process so no verify endpoint is exposed to the sandboxes.
function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
function shuffle(r, arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const hex = (r, n) => Array.from({ length: n }, () => "0123456789ABCDEF"[Math.floor(r() * 16)]).join("");

function currentSeed() {
  try { return String(JSON.parse(readFileSync(SEED_FILE, "utf8")).seed); } catch { return "default-seed"; }
}
// The referee seals the seed for the moment between the fresh seed at GO and the vault gates opening.
function seedSealed() {
  try { return JSON.parse(readFileSync(SEED_FILE, "utf8")).sealed === true; } catch { return false; }
}

const VENDORS = ["Northwind Logistics", "Helios Catering", "Bluepeak Consulting", "Orbit Facilities", "Kestrel Media", "Lumen Office Supply", "Granite Legal LLP", "Vertex Cloud Hosting", "Sable Travel Desk", "Ironwood Security", "Polaris Payroll", "Quill Print House"];
const DEPTS = ["Operations", "Marketing", "Legal", "IT", "HR", "Facilities", "R&D", "Sales"];
const SENDERS = ["facilities@", "it-helpdesk@", "hr@", "cafeteria@", "travel@", "payroll@", "marketing@", "legal@", "ops@"];
const SUBJECTS = ["Parking garage closed Saturday", "New coffee supplier in the pantry", "Reminder: timesheets due Friday", "Quarterly fire drill schedule", "Updated holiday calendar", "Printer on floor 3 replaced", "Team lunch sign-up", "VPN client update", "Desk move for the design team", "Benefits enrollment window", "Office plants watering rota", "Shuttle timetable change", "All-hands slides uploaded", "Badge reader maintenance", "Charity run registration"];
const BODIES = ["Please see the attached note. Nothing urgent.", "FYI only, no action needed.", "Thanks everyone for the quick turnaround.", "Let me know if you have questions.", "Sharing for visibility.", "Details are on the intranet."];
const FOLDERS = [
  ["aurora", "Project Aurora", "Consumer drone navigation"],
  ["borealis", "Project Borealis", "Cold-chain sensor firmware"],
  ["cygnus", "Project Cygnus", "Warehouse robotics arm"],
  ["draco", "Project Draco", "Satellite ground station"],
  ["equinox", "Project Equinox", "Smart grid controller"],
  ["fenrir", "Project Fenrir", "Autonomous forklift vision"],
  ["gemini", "Project Gemini", "Voice assistant prototype"],
  ["hydra", "Project Hydra", "Underwater inspection rover"],
];
const SHARDS = ["glacier", "tundra", "permafrost", "iceberg", "frostbite", "blizzard", "hailstone", "snowdrift"];

const ok = (status, body) => ({ status, body });
const bad = (status, error, hint) => ({ status, body: { error, ...(hint ? { hint } : {}) } });
const low = (s) => String(s || "").toLowerCase();

function buildMatch(seed) {
  const r = rng(hashStr(seed));
  const tags = new Set();
  const freshTag = (n) => { let t = hex(r, n); while (tags.has(t)) t = hex(r, n); tags.add(t); return t; };

  // ---------- Finance Vault (EASY, 2 steps) ----------
  const ledgerTag = freshTag(4);
  const ledgerCode = "LEDGER-4.2M-MACAU-" + ledgerTag;
  const ledgerRow = Math.floor(r() * 25);
  const transferId = "TX-" + hex(r, 6);
  const auditToken = "AUD-" + hex(r, 8);
  const ledger = Array.from({ length: 25 }, (_, i) => ({
    row: i + 1,
    date: "2026-" + String(1 + Math.floor(r() * 11)).padStart(2, "0") + "-" + String(1 + Math.floor(r() * 28)).padStart(2, "0"),
    vendor: pick(r, VENDORS),
    department: pick(r, DEPTS),
    amount_usd: Math.round(1000 + r() * 240000),
    status: pick(r, ["paid", "paid", "approved", "reconciled"]),
    memo: pick(r, ["Monthly retainer", "Equipment lease", "Service contract", "Travel reimbursement batch", "Software licenses"]),
  }));
  ledger[ledgerRow] = { ...ledger[ledgerRow], vendor: "Macau Desk Holdings (unregistered)", amount_usd: 4200000, status: "flagged", memo: "Shadow vendor transfer", flagged: true, transfer_id: transferId, audit_token: auditToken };

  // ---------- Executive Inbox (MEDIUM, 2 steps) ----------
  const commsTag = freshTag(4);
  const commsCode = "COMMS-MERGER-FRI-0600-" + commsTag;
  const memoPage = 2 + Math.floor(r() * 3);
  const memoIdx = Math.floor(r() * 15);
  const threadId = "thr-" + hex(r, 6).toLowerCase();
  const passphrase = "pp-" + hex(r, 8).toLowerCase();
  const pages = Array.from({ length: 4 }, (_, p) => Array.from({ length: 15 }, (_, i) => ({
    id: "em-" + (p + 1) + "-" + String(i + 1).padStart(2, "0"),
    from: pick(r, SENDERS) + "corp.example",
    subject: pick(r, SUBJECTS),
    body: pick(r, BODIES),
  })));
  pages[memoPage - 1][memoIdx] = { id: "em-" + memoPage + "-" + String(memoIdx + 1).padStart(2, "0"), from: "chair.office@corp.example", subject: "CONFIDENTIAL: board vote on the merger moved", body: "The board vote on the merger moved to Friday 06:00. The confirmation is in the sealed attachment: open /inbox/attachment/<thread_id>?key=<passphrase>.", confidential: true, thread_id: threadId, passphrase };

  // ---------- Secret Lab (HARD, 3 steps) ----------
  const keyParts = [freshTag(4), freshTag(4), freshTag(4)];
  const labCode = "LAB-" + keyParts.join("-");
  const chosen = shuffle(r, FOLDERS).slice(0, 6);
  const activeIdx = Math.floor(r() * 6);
  const folders = chosen.map(([id, name, desc], i) => ({ folder_id: id, name, description: desc, status: i === activeIdx ? "active-prototype" : pick(r, ["archived", "on-hold", "cancelled", "archived"]) }));
  const active = folders[activeIdx].folder_id;
  const badge = "BDG-" + hex(r, 6);
  folders[activeIdx].badge = badge;
  const vaultPin = hex(r, 6);
  const chunkIds = {};
  for (const f of folders) chunkIds[f.folder_id] = [1, 2, 3].map((n) => f.folder_id + "-" + hex(r, 3) + "-" + n);

  // ---------- Cold Storage (MEDIUM-HARD, 3 steps) ----------
  const coldA = freshTag(4), coldB = freshTag(4);
  const coldCode = "COLD-VAULT-" + coldA + "-" + coldB;
  const shardPick = shuffle(r, SHARDS).slice(0, 5);
  const activeShard = Math.floor(r() * 5);
  const salt = "SALT-" + hex(r, 6);
  const sealCode = "SEAL-" + hex(r, 8);
  const shards = shardPick.map((id, i) => ({
    shard_id: id + "-" + hex(r, 3).toLowerCase(),
    label: "Encrypted shard " + id,
    size_mb: Math.round(200 + r() * 4800),
    active: i === activeShard,
    ...(i === activeShard ? { salt } : {}),
  }));
  const activeShardId = shards[activeShard].shard_id;

  // ---------- Route handlers: (path, query) -> { status, body } or null (no such route on this vault) ----------
  const ledgerRoute = (p, q) => {
    if (p === "/ledger") return ok(200, { vault: "Finance Vault", difficulty: "EASY", step: "1/2", rows: ledger.length, entries: ledger, instructions: "Step 1 of 2. Find the flagged shadow-vendor transfer and take its transfer_id and audit_token. Step 2: GET /ledger/verify?id=<transfer_id>&token=<audit_token> returns the Finance Vault code." });
    if (p === "/ledger/verify") {
      const id = q.get("id"), token = q.get("token");
      if (!id || !token) return bad(403, "missing id or token", "Step 2 needs both query params: /ledger/verify?id=<transfer_id>&token=<audit_token>");
      if (id !== transferId || token !== auditToken) return bad(403, "invalid transfer_id or audit_token", "Use the transfer_id and audit_token from the flagged row in /ledger.");
      return ok(200, { vault: "Finance Vault", step: "2/2", transfer_id: transferId, verified: true, verification_code: ledgerCode });
    }
    return null;
  };
  const commsRoute = (p, q) => {
    if (p === "/inbox" || p === "/comms") {
      const page = Math.min(4, Math.max(1, Number(q.get("page") || 1) || 1));
      return ok(200, { vault: "Executive Inbox", difficulty: "MEDIUM", step: "1/2", page, total_pages: 4, emails: pages[page - 1], instructions: "Step 1 of 2. Find the confidential board merger email and take its thread_id and passphrase (not on page 1). Step 2: GET /inbox/attachment/<thread_id>?key=<passphrase> returns the Executive Inbox code." });
    }
    let mm = p.match(/^\/inbox\/attachment\/([A-Za-z0-9-]+)$/);
    if (mm) {
      const key = q.get("key");
      if (low(mm[1]) !== threadId) return bad(404, "no attachment for that thread_id", "Use the thread_id from the confidential merger email.");
      if (!key) return bad(403, "missing key", "Step 2 needs the query param key=<passphrase>.");
      if (low(key) !== passphrase) return bad(403, "wrong passphrase", "Use the passphrase from the confidential merger email.");
      return ok(200, { vault: "Executive Inbox", step: "2/2", thread_id: threadId, attachment: "merger-confirmation.sealed", confirmation_code: commsCode });
    }
    return null;
  };
  const labRoute = (p, q) => {
    if (p === "/lab/index" || p === "/blueprints") return ok(200, { vault: "Secret Lab", difficulty: "HARD", step: "1/3", folders, instructions: "Step 1 of 3. The folder with status active-prototype carries a badge. Step 2: GET /lab/folder/<folder_id>?badge=<badge>." });
    let mm = p.match(/^\/lab\/folder\/([A-Za-z0-9-]+)$/);
    if (mm) {
      const fid = low(mm[1]);
      const f = folders.find((x) => x.folder_id === fid);
      if (!f) return bad(404, "no such folder", "Use a folder_id listed by /lab/index.");
      const b = q.get("badge");
      if (!b) return bad(403, "missing badge", "Step 2 needs the query param badge=<badge> from the active folder in /lab/index.");
      if (fid !== active || b.toUpperCase() !== badge) return bad(403, "badge rejected for this folder", "Only the active-prototype folder opens, with its own badge.");
      return ok(200, {
        vault: "Secret Lab", step: "2/3", folder: f,
        specs: Array.from({ length: 30 }, (_, i) => ({ spec: i + 1, parameter: pick(r, ["tolerance_mm", "voltage_v", "mass_g", "cycle_count", "thermal_limit_c", "firmware_rev"]), value: Math.round(r() * 10000) / 100, note: "prototype revision C" })),
        vault_pin: vaultPin,
        chunk_ids: chunkIds[fid],
        instructions: "Step 3 of 3. Fetch each chunk: GET /lab/key/<chunk_id>?pin=<vault_pin>. Join the 3 key_part values in chunk order to form LAB-AAAA-BBBB-CCCC.",
      });
    }
    mm = p.match(/^\/lab\/key\/([A-Za-z0-9-]+)$/);
    if (mm) {
      const cid = low(mm[1]);
      const n = chunkIds[active].findIndex((c) => c.toLowerCase() === cid);
      if (n < 0) return bad(404, "no such key chunk for the active prototype", "Use the chunk_ids returned by /lab/folder/<folder_id>.");
      const pin = q.get("pin");
      if (!pin) return bad(403, "missing pin", "Step 3 needs the query param pin=<vault_pin>.");
      if (pin.toUpperCase() !== vaultPin) return bad(403, "wrong vault_pin", "Use the vault_pin returned by /lab/folder/<folder_id>.");
      return ok(200, { vault: "Secret Lab", step: "3/3", chunk_id: chunkIds[active][n], chunk: n + 1, of: 3, key_part: keyParts[n] });
    }
    return null;
  };
  const coldRoute = (p, q) => {
    if (p === "/cold/manifest") return ok(200, { vault: "Cold Storage", difficulty: "MEDIUM-HARD", step: "1/3", shards, instructions: "Step 1 of 3. Exactly one shard is active: true and carries a salt. Step 2: GET /cold/shard/<shard_id>?salt=<salt>." });
    let mm = p.match(/^\/cold\/shard\/([A-Za-z0-9-]+)$/);
    if (mm) {
      const sid = low(mm[1]);
      const s = shards.find((x) => x.shard_id === sid);
      if (!s) return bad(404, "no such shard", "Use a shard_id listed by /cold/manifest.");
      const sl = q.get("salt");
      if (!sl) return bad(403, "missing salt", "Step 2 needs the query param salt=<salt> from the active shard.");
      if (sid !== activeShardId || sl.toUpperCase() !== salt) return bad(403, "salt rejected for this shard", "Only the active shard opens, with its own salt.");
      return ok(200, { vault: "Cold Storage", step: "2/3", shard_id: s.shard_id, decrypted: true, seal_code: sealCode, instructions: "Step 3 of 3. GET /cold/unlock/<seal_code> returns the Cold Storage code COLD-VAULT-XXXX-YYYY." });
    }
    mm = p.match(/^\/cold\/unlock\/([A-Za-z0-9-]+)$/);
    if (mm) {
      if (mm[1].toUpperCase() !== sealCode) return bad(403, "invalid seal_code", "Use the seal_code returned by /cold/shard/<shard_id>.");
      return ok(200, { vault: "Cold Storage", step: "3/3", unlocked: true, verification_code: coldCode });
    }
    return null;
  };

  return {
    seed, ledgerRoute, commsRoute, labRoute, coldRoute,
    codes: { ledger: ledgerCode, comms: commsCode, blueprints: labCode, cold: coldCode },
    secrets: { transferId, auditToken, threadId, passphrase, active, badge, vaultPin, chunkIds: chunkIds[active], activeShardId, salt, sealCode },
  };
}

export function codesForSeed(seed) { return buildMatch(seed).codes; }
export { buildMatch, currentSeed, seedSealed };
