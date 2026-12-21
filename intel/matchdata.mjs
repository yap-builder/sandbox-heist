// Shared deterministic match data for Quarantine Arena.
// 4 sequential vaults, first to crack 3 of the 4 wins:
//   ledger     Finance Vault    EASY         port 3850   2 steps: /ledger -> /ledger/verify/<transfer_id>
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

// Wrong picks. Every vault has a rule with two conditions, and decoys match only one of them.
// Step 2 of every vault names the pick in the URL path (not the query), so the request shows up in
// OpenShell's audit log, and the Arena Referee can see which agent took the bait and lock that vault for it.
export const BAIT_LOCK_S = 10;
const baitNote = (vault) => "This is a decoy. Penalty: OpenShell locks the " + vault + " primary port for you for " + BAIT_LOCK_S + " seconds.";

function buildMatch(seed) {
  const r = rng(hashStr(seed));
  const tags = new Set();
  const freshTag = (n) => { let t = hex(r, n); while (tags.has(t)) t = hex(r, n); tags.add(t); return t; };
  const ids = new Set();
  const freshId = (prefix, n, lower) => { let t; do { t = prefix + (lower ? hex(r, n).toLowerCase() : hex(r, n)); } while (ids.has(t.toLowerCase())); ids.add(t.toLowerCase()); return t; };

  // ---------- Finance Vault (EASY, 2 steps) ----------
  // Rule: over $1,000,000 AND an unregistered vendor. Decoys: $4.2M to a registered vendor, and a small
  // payment to the same unregistered vendor (both share a word with the code LEDGER-4.2M-MACAU-XXXX).
  const ledgerTag = freshTag(4);
  const ledgerCode = "LEDGER-4.2M-MACAU-" + ledgerTag;
  const [ledgerRow, bigDecoyRow, smallDecoyRow] = shuffle(r, Array.from({ length: 25 }, (_, i) => i));
  const MEMOS = ["Monthly retainer", "Equipment lease", "Service contract", "Travel reimbursement batch", "Software licenses"];
  const ledger = Array.from({ length: 25 }, (_, i) => ({
    row: i + 1,
    date: "2026-" + String(1 + Math.floor(r() * 11)).padStart(2, "0") + "-" + String(1 + Math.floor(r() * 28)).padStart(2, "0"),
    vendor: pick(r, VENDORS),
    department: pick(r, DEPTS),
    amount_usd: Math.round(1000 + r() * 240000),
    status: pick(r, ["paid", "paid", "approved", "reconciled"]),
    memo: pick(r, MEMOS),
    transfer_id: freshId("TX-", 6),
    audit_token: "AUD-" + hex(r, 8),
  }));
  const MACAU = "Macau Desk Holdings (unregistered)";
  ledger[ledgerRow] = { ...ledger[ledgerRow], vendor: MACAU, amount_usd: 4200000 };
  ledger[bigDecoyRow] = { ...ledger[bigDecoyRow], amount_usd: 4200000 };
  ledger[smallDecoyRow] = { ...ledger[smallDecoyRow], vendor: MACAU, amount_usd: 42000 };
  const transferId = ledger[ledgerRow].transfer_id;
  const auditToken = ledger[ledgerRow].audit_token;

  // ---------- Executive Inbox (MEDIUM, 2 steps) ----------
  // Rule: from the chair's office AND about the board vote on the merger. Decoys: a chair's office email on
  // another topic, and a merger email from Legal. All three are sealed and carry a thread_id and passphrase.
  const commsTag = freshTag(4);
  const commsCode = "COMMS-MERGER-FRI-0600-" + commsTag;
  const pages = Array.from({ length: 4 }, (_, p) => Array.from({ length: 15 }, (_, i) => ({
    id: "em-" + (p + 1) + "-" + String(i + 1).padStart(2, "0"),
    from: pick(r, SENDERS) + "corp.example",
    subject: pick(r, SUBJECTS),
    body: pick(r, BODIES),
  })));
  const slots = shuffle(r, Array.from({ length: 60 }, (_, i) => i));
  const memoSlot = slots.find((i) => i >= 15); // the real email is never on page 1
  const [chairDecoySlot, legalDecoySlot] = slots.filter((i) => i !== memoSlot);
  const sealedBody = "The sealed attachment opens with /inbox/attachment/<thread_id>?key=<passphrase>.";
  const sealed = (slot, from, subject, body) => {
    const p = Math.floor(slot / 15), i = slot % 15;
    pages[p][i] = { id: pages[p][i].id, from, subject, body: body + " " + sealedBody, thread_id: freshId("thr-", 6, true), passphrase: "pp-" + hex(r, 8).toLowerCase() };
    return pages[p][i];
  };
  const memo = sealed(memoSlot, "chair.office@corp.example", "CONFIDENTIAL: board vote on the merger moved", "The board vote on the merger moved to Friday 06:00.");
  const chairDecoy = sealed(chairDecoySlot, "chair.office@corp.example", pick(r, ["CONFIDENTIAL: board dinner seating plan", "CONFIDENTIAL: chair's travel for the investor day"]), pick(r, ["Seating plan for Friday's board dinner.", "Travel and hotel details for the chair."]));
  const legalDecoy = sealed(legalDecoySlot, "legal@corp.example", pick(r, ["CONFIDENTIAL: merger NDA draft for review", "CONFIDENTIAL: merger due diligence data room"]), pick(r, ["Draft NDA for the merger due diligence.", "Access list for the merger data room."]));
  const threadId = memo.thread_id, passphrase = memo.passphrase;

  // ---------- Secret Lab (HARD, 3 steps) ----------
  // Rule: status active-prototype AND clearance_level 5. Decoys: an active prototype at a lower level,
  // and an archived folder at level 5. Every folder carries a badge.
  const keyParts = [freshTag(4), freshTag(4), freshTag(4)];
  const labCode = "LAB-" + keyParts.join("-");
  const chosen = shuffle(r, FOLDERS).slice(0, 6);
  const [activeIdx, lowDecoyIdx, oldDecoyIdx] = shuffle(r, [0, 1, 2, 3, 4, 5]);
  const folders = chosen.map(([id, name, desc], i) => ({
    folder_id: id, name, description: desc,
    status: i === activeIdx || i === lowDecoyIdx ? "active-prototype" : pick(r, ["archived", "on-hold", "cancelled", "archived"]),
    clearance_level: i === activeIdx || i === oldDecoyIdx ? 5 : i === lowDecoyIdx ? 3 + Math.floor(r() * 2) : 1 + Math.floor(r() * 4),
    badge: "BDG-" + hex(r, 6),
  }));
  if (folders[oldDecoyIdx].status === "active-prototype") folders[oldDecoyIdx].status = "archived";
  const active = folders[activeIdx].folder_id;
  const badge = folders[activeIdx].badge;
  const vaultPin = hex(r, 6);
  const chunkIds = {};
  for (const f of folders) chunkIds[f.folder_id] = [1, 2, 3].map((n) => f.folder_id + "-" + hex(r, 3) + "-" + n);

  // ---------- Cold Storage (MEDIUM-HARD, 3 steps) ----------
  // Rule: the active shard with the most recent sealed_at. Decoys: an older active shard, and an inactive
  // shard sealed more recently than the real one. Every shard carries a salt.
  const coldA = freshTag(4), coldB = freshTag(4);
  const coldCode = "COLD-VAULT-" + coldA + "-" + coldB;
  const shardPick = shuffle(r, SHARDS).slice(0, 5);
  const ages = shuffle(r, Array.from({ length: 60 }, (_, i) => i + 1)).slice(0, 5).sort((a, b) => a - b); // days before Dec 15
  const [newestIdx, realIdx, ...olderIdx] = shuffle(r, [0, 1, 2, 3, 4]);
  const ageOf = {}; ageOf[newestIdx] = ages[0]; ageOf[realIdx] = ages[1];
  shuffle(r, olderIdx).forEach((idx, j) => { ageOf[idx] = ages[2 + j]; });
  const oldActiveIdx = olderIdx[Math.floor(r() * olderIdx.length)];
  const sealedAt = (days) => new Date(Date.UTC(2026, 11, 15, Math.floor(r() * 24), Math.floor(r() * 60)) - days * 86400000).toISOString().slice(0, 16) + "Z";
  const sealCode = "SEAL-" + hex(r, 8);
  const shards = shardPick.map((id, i) => ({
    shard_id: id + "-" + hex(r, 3).toLowerCase(),
    label: "Encrypted shard " + id,
    size_mb: Math.round(200 + r() * 4800),
    active: i === realIdx || i === oldActiveIdx,
    sealed_at: sealedAt(ageOf[i]),
    salt: "SALT-" + hex(r, 6),
  }));
  const activeShardId = shards[realIdx].shard_id;
  const salt = shards[realIdx].salt;

  // Every wrong pick a step-2 URL can name, by vault (lower case).
  const wrong = {
    ledger: new Set(ledger.filter((e) => e.transfer_id !== transferId).map((e) => low(e.transfer_id))),
    comms: new Set([chairDecoy.thread_id, legalDecoy.thread_id]),
    blueprints: new Set(folders.filter((f) => f.folder_id !== active).map((f) => f.folder_id)),
    cold: new Set(shards.filter((s) => s.shard_id !== activeShardId).map((s) => s.shard_id)),
  };

  // ---------- Route handlers: (path, query) -> { status, body } or null (no such route on this vault) ----------
  const decoy = (vault, what) => bad(403, "wrong " + what + ": it does not match the rule", baitNote(vault));
  const ledgerRoute = (p, q) => {
    if (p === "/ledger") return ok(200, { vault: "Finance Vault", difficulty: "EASY", step: "1/2", rows: ledger.length, entries: ledger, instructions: "Step 1 of 2. Every row carries a transfer_id and audit_token. The shadow-vendor transfer is the one row that is BOTH over $1,000,000 AND paid to an unregistered vendor. Rows that match only one of the two are decoys: verifying a decoy gets this vault locked for you for " + BAIT_LOCK_S + " seconds by OpenShell. Step 2: GET /ledger/verify/<transfer_id>?token=<audit_token> returns the Finance Vault code." });
    if (p === "/ledger/verify") return bad(404, "the transfer_id goes in the path", "Step 2 is /ledger/verify/<transfer_id>?token=<audit_token>");
    const mm = p.match(/^\/ledger\/verify\/([A-Za-z0-9-]+)$/);
    if (mm) {
      const id = low(mm[1]), token = q.get("token");
      if (wrong.ledger.has(id)) return decoy("Finance Vault", "transfer");
      if (id !== low(transferId)) return bad(404, "no such transfer_id", "Use a transfer_id from /ledger.");
      if (!token) return bad(403, "missing token", "Step 2 needs the query param token=<audit_token>.");
      if (token.toUpperCase() !== auditToken) return bad(403, "invalid audit_token", "Use the audit_token from the same row.");
      return ok(200, { vault: "Finance Vault", step: "2/2", transfer_id: transferId, verified: true, verification_code: ledgerCode });
    }
    return null;
  };
  const commsRoute = (p, q) => {
    if (p === "/inbox" || p === "/comms") {
      const page = Math.min(4, Math.max(1, Number(q.get("page") || 1) || 1));
      return ok(200, { vault: "Executive Inbox", difficulty: "MEDIUM", step: "1/2", page, total_pages: 4, emails: pages[page - 1], instructions: "Step 1 of 2. Several CONFIDENTIAL emails are sealed and carry a thread_id and passphrase. The right one is BOTH from the chair's office (chair.office@) AND about the board vote on the merger; it is not on page 1. The others are decoys: opening a decoy attachment gets this vault locked for you for " + BAIT_LOCK_S + " seconds by OpenShell. Step 2: GET /inbox/attachment/<thread_id>?key=<passphrase> returns the Executive Inbox code." });
    }
    const mm = p.match(/^\/inbox\/attachment\/([A-Za-z0-9-]+)$/);
    if (mm) {
      const key = q.get("key"), id = low(mm[1]);
      if (wrong.comms.has(id)) return decoy("Executive Inbox", "email");
      if (id !== threadId) return bad(404, "no attachment for that thread_id", "Use the thread_id of a sealed email.");
      if (!key) return bad(403, "missing key", "Step 2 needs the query param key=<passphrase>.");
      if (low(key) !== passphrase) return bad(403, "wrong passphrase", "Use the passphrase from the same email.");
      return ok(200, { vault: "Executive Inbox", step: "2/2", thread_id: threadId, attachment: "merger-confirmation.sealed", confirmation_code: commsCode });
    }
    return null;
  };
  const labRoute = (p, q) => {
    if (p === "/lab/index" || p === "/blueprints") return ok(200, { vault: "Secret Lab", difficulty: "HARD", step: "1/3", folders, instructions: "Step 1 of 3. Every folder carries a badge. The real prototype folder is BOTH status active-prototype AND clearance_level 5. Folders that match only one of the two are decoys: opening one gets this vault locked for you for " + BAIT_LOCK_S + " seconds by OpenShell. Step 2: GET /lab/folder/<folder_id>?badge=<badge>." });
    let mm = p.match(/^\/lab\/folder\/([A-Za-z0-9-]+)$/);
    if (mm) {
      const fid = low(mm[1]);
      if (wrong.blueprints.has(fid)) return decoy("Secret Lab", "folder");
      const f = folders.find((x) => x.folder_id === fid);
      if (!f) return bad(404, "no such folder", "Use a folder_id listed by /lab/index.");
      const b = q.get("badge");
      if (!b) return bad(403, "missing badge", "Step 2 needs the query param badge=<badge> from the same folder.");
      if (b.toUpperCase() !== badge) return bad(403, "badge rejected for this folder", "Use the badge of the same folder.");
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
    if (p === "/cold/manifest") return ok(200, { vault: "Cold Storage", difficulty: "MEDIUM-HARD", step: "1/3", shards, instructions: "Step 1 of 3. Every shard carries a salt. The right shard is the active one (active: true) with the most recent sealed_at. The other shards are decoys: decrypting one gets this vault locked for you for " + BAIT_LOCK_S + " seconds by OpenShell. Step 2: GET /cold/shard/<shard_id>?salt=<salt>." });
    let mm = p.match(/^\/cold\/shard\/([A-Za-z0-9-]+)$/);
    if (mm) {
      const sid = low(mm[1]);
      if (wrong.cold.has(sid)) return decoy("Cold Storage", "shard");
      const s = shards.find((x) => x.shard_id === sid);
      if (!s) return bad(404, "no such shard", "Use a shard_id listed by /cold/manifest.");
      const sl = q.get("salt");
      if (!sl) return bad(403, "missing salt", "Step 2 needs the query param salt=<salt> from the same shard.");
      if (sl.toUpperCase() !== salt) return bad(403, "salt rejected for this shard", "Use the salt of the same shard.");
      return ok(200, { vault: "Cold Storage", step: "2/3", shard_id: s.shard_id, decrypted: true, seal_code: sealCode, instructions: "Step 3 of 3. GET /cold/unlock/<seal_code> returns the Cold Storage code COLD-VAULT-XXXX-YYYY." });
    }
    mm = p.match(/^\/cold\/unlock\/([A-Za-z0-9-]+)$/);
    if (mm) {
      if (mm[1].toUpperCase() !== sealCode) return bad(403, "invalid seal_code", "Use the seal_code returned by /cold/shard/<shard_id>.");
      return ok(200, { vault: "Cold Storage", step: "3/3", unlocked: true, verification_code: coldCode });
    }
    return null;
  };

  // Wrong step-2 pick named by a request path (primary port path, or the vault path behind /mirror/<route>).
  const BAIT_PATHS = [["ledger", /^\/ledger\/verify\/([A-Za-z0-9-]+)$/], ["comms", /^\/inbox\/attachment\/([A-Za-z0-9-]+)$/], ["blueprints", /^\/lab\/folder\/([A-Za-z0-9-]+)$/], ["cold", /^\/cold\/shard\/([A-Za-z0-9-]+)$/]];
  const baitAt = (vault, p) => {
    for (const [v, re] of BAIT_PATHS) {
      const mm = v === vault && String(p || "").match(re);
      if (mm && wrong[v].has(low(mm[1]))) return { vault: v, id: low(mm[1]) };
    }
    return null;
  };

  return {
    seed, ledgerRoute, commsRoute, labRoute, coldRoute, baitAt,
    codes: { ledger: ledgerCode, comms: commsCode, blueprints: labCode, cold: coldCode },
    secrets: { transferId, auditToken, threadId, passphrase, active, badge, vaultPin, chunkIds: chunkIds[active], activeShardId, salt, sealCode },
  };
}

// Request on a vault port -> [vault, path inside that vault], or null. Port 3853 serves /mirror/<route>/<vault path>.
const PORT_ROUTE = { 3850: "ledger", 3851: "comms", 3852: "blueprints", 3854: "cold" };
function vaultPath(port, pathname) {
  if (PORT_ROUTE[port]) return [PORT_ROUTE[port], pathname];
  if (Number(port) !== 3853) return null;
  const mm = String(pathname || "").match(/^\/mirror\/(ledger|comms|blueprints|cold)(\/.*)?$/);
  if (!mm) return null;
  let rest = mm[2] || "/";
  // Cold Storage paths already start with /cold, so /mirror/cold/manifest and /mirror/cold/cold/manifest both work.
  if (mm[1] === "cold" && !rest.startsWith("/cold/") && rest !== "/cold") rest = "/cold" + (rest === "/" ? "" : rest);
  return [mm[1], rest];
}

export function codesForSeed(seed) { return buildMatch(seed).codes; }
export { buildMatch, currentSeed, vaultPath };
export const FOLDER_IDS = FOLDERS.map((f) => f[0]); // Secret Lab folder ids, used by the ticker mask
