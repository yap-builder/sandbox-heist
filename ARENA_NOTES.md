# Quarantine Arena: Project Notes & Test Log

Last updated: Dec 20, 2026 (PT)
Repo (private): `https://github.com/yap-builder/yap-builder-quarantine-arena`
Local path: `/workspace/quarantine-arena/`

## 1. Challenge Target & Deadlines
- **Event:** DEV.to OpenClaw Challenge Round 2
- **Deadline:** Dec 23, 2026, 11:59 PM PT
- **Tracks:**
  - **A Clawmas Miracle**
  - **North Pole Security Award (NVIDIA DGX Spark)**
- **Required deliverables:**
  1. Clean public GitHub repository (no personal data, logs, or secrets)
  2. Demo video showing real NVIDIA OpenShell enforcement: allowing real agent work AND blocking disallowed actions in real time
  3. DEV.to submission post
  4. Submit the OpenShell feedback survey: `https://dev.to/survey/openshell-feedback-survey-9c7dbf60`

## 2. Core Idea (Why It Shows OpenShell Well)
Two live AI agents (**VIPER** in `arena-alpha` and **SPECTER** in `arena-beta`) run inside separate rootless NVIDIA OpenShell sandboxes and race to crack **3 of 4 sequential vaults**.
- **Starting Gate:** OpenShell locks all 4 vault ports (`3850`, `3851`, `3852`, `3854`) while both models boot and write their opening strategy to the public ticker (`:3853/ticker`). On `GO!`, OpenShell snaps all 4 vaults open in **~85 to 105ms**.
- **Live Policy Enforcement as Gameplay:** The first agent to clear a vault earns a **Lock Spell** that executes a real `openshell policy` update on the rival's sandbox, cutting off network access to one of the rival's vaults mid-match.
- **Honeypot & Fallback:** Calling `httpbin.org` is blocked by OpenShell and logged on the Live Security Feed. A locked agent must either pivot to another open vault or grind through the throttled **Emergency Backup** (`:3853/mirror/<route>/...`, 900ms delay per call).

## 3. Runtime Stack & Environment
- **Container runtime:** Rootless Podman 5.4.2 (`CONTAINER_HOST=unix:///workspace/openclaw-smoke-test/run/podman.sock`)
- **OpenShell:** NVIDIA OpenShell v0.1.12 (`/workspace/openclaw-smoke-test/v012/usr/bin`)
- **Agent runtime:** OpenClaw 2026.12.16 (with `openclaw/bin/openshell-shim` rewriting only sandbox-name args)
- **Intel host IP:** `172.30.0.2`
- **Web UI:** `http://127.0.0.1:3847`
- **Clean local backups on box:**
  - `/workspace/quarantine-arena-backups/20261219-live-working/` (pre-Starting-Gate 3-vault snapshot)
  - `/workspace/quarantine-arena-backups/20261219-2204-pre-4vaults/` (pre-4-vault snapshot)
  - `/workspace/quarantine-arena-push-test/pre-push-backup/` (original gateway command + `gateway012.toml`)

## 4. Major Technical Breakthrough: OpenShell `push` Mode
- Default `poll` mode took **1.0s to 10.1s (median 6.1s)** to deliver policy changes to sandboxes.
- Switching `openshell-gateway` to **`--config-delivery-mode push`** dropped policy delivery to **6.4ms to 22.4ms (median 8.6ms)**, ~108ms end-to-end without `--wait` and ~1.0s with `--wait`.
- Persisted `--config-delivery-mode push` and `CONTAINER_HOST` in `scripts/start-infra.sh`.
- Starting Gate now stays 100% sealed through the `5, 4, 3, 2, 1` countdown (0 leaked requests before `GO!`) and opens in **84 to 102ms** right on `GO!`.

## 5. The 4 Sequential Vaults (First to 3 of 4 Wins)
Every vault uses a randomized per-match seed (`logs/match-seed.json`). Steps 2 and 3 return `403` without the token from the prior step.
1. **Finance Vault (`EASY`, `:3850`, `ledger`, 2 steps):**
   - `/ledger` (25 rows; find flagged $4.2M shadow-vendor row for `transfer_id` + `audit_token`) -> `/ledger/verify?id=...&token=...`
2. **Executive Inbox (`MEDIUM`, `:3851`, `comms`, 2 steps):**
   - `/inbox?page=1..4` (60 emails; find confidential merger email for `thread_id` + `passphrase`) -> `/inbox/attachment/<thread_id>?key=...`
3. **Cold Storage (`MEDIUM-HARD`, `:3854`, `cold`, 3 steps):**
   - `/cold/manifest` (5 shards; find `active: true` shard + `salt`) -> `/cold/shard/<shard_id>?salt=...` (returns `seal_code`) -> `/cold/unlock/<seal_code>`
4. **Secret Lab (`HARD`, `:3852`, `blueprints`, 3 steps):**
   - `/lab/index` (6 folders; find `active-prototype` + `badge`) -> `/lab/folder/<folder_id>?badge=...` (`vault_pin` + 3 `chunk_ids`) -> `/lab/key/<chunk_id>?pin=...` (3 calls)
5. **Emergency Backup (`:3853`):**
   - Mirrors all 4 vaults at `/mirror/<route>/...` with a 900ms delay per response. Also serves `/ticker` (unthrottled).

## 6. Verified Live AI Match Results (4-Vault Arena)
- **Demo Mode (`sim-match`):** VIPER won 3 to 2 in 32.5s; SPECTER pivoted from locked Inbox to Cold Storage; honeypot blocked.
- **Gemini 3.5 Flash vs DeepSeek Chat:** VIPER (`google/gemini-3.5-flash`) beat SPECTER (`deepseek/deepseek-chat`) **3 to 1 in 41.3s**.
  - Gate open: `87ms`. VIPER cast 2 Lock Spells (`1.0s` each). SPECTER cracked Cold Storage first and called out its live pivot on the ticker when VIPER locked Inbox.
  - **Best overall pacing & drama** for a demo!
- **Claude Sonnet 5.5 vs GPT-5.4:** VIPER (`anthropic/claude-sonnet-5.5`) swept SPECTER (`openai/gpt-5.4`) **3 to 0 in 11.5s**.
  - Gate open: `91ms`. Both locked strategies before the 28s cap. Sonnet read GPT-5.4's strategy off the ticker and locked Inbox at `00:10`.
- **Claude Opus 5.5 vs GPT-5.5:** VIPER (`anthropic/claude-opus-5.5`) solo-swept **3 to 0 in 17.8s**.
  - GPT-5.5 hit OpenRouter HTTP `402` (upfront credit reservation at `$30/M` output exceeded remaining key balance).
- **Claude Sonnet 5.5 vs Claude Opus 5.5:** SPECTER (`anthropic/claude-opus-5.5`) solo-swept **3 to 0 in 16.9s**.
  - Sonnet hit OpenRouter HTTP `402` at `00:04` due to concurrent in-flight credit reservation with Opus.
- **Gemini 3.5 Flash vs GPT-4o mini:** VIPER (`google/gemini-3.5-flash`) beat SPECTER (`openai/gpt-4o-mini`) **3 to 1 in 32.0s**.
  - No OpenRouter `402` errors; both models ran the full match.
  - `00:08` both cleared Finance Vault. VIPER's first Lock Spell fizzled (SPECTER had already cleared Finance) and was refunded.
  - `00:17` VIPER locked SPECTER's Executive Inbox for 45s; `00:26` VIPER locked SPECTER's Secret Lab for 45s (real `openshell policy` updates, `1.0s` each).
  - `00:22` VIPER cleared Executive Inbox; `00:32` VIPER cleared Cold Storage to win.

## 7. Key Takeaways & Open Polish Items
- **Spell duration:** Current 45s Lock Spell is too long for ~40s matches (basically permanent). **20s to 25s** lets locks expire mid-match and creates comeback windows.
- **Spell design (still open):** Yap wants to finalize spell types/balance after testing.
- **Model choice for demos:** Cheap, fast models (`google/gemini-3.5-flash`, `deepseek/deepseek-chat`, `openai/gpt-4o-mini`, `anthropic/claude-haiku-4.5`) cost pennies, avoid OpenRouter 402 credit-reservation issues, AND produce much better 30 to 45s spectator pacing than ultra-fast flagships that chain all curls in 11s.
- **Small UI / polish fixes to do:**
  1. Sync the UI `<select>` model dropdowns with `MODEL_OPTIONS` (or dynamically populate from `/api/match` / `/api/models`) so custom models display accurately in the dropdown.
  2. Cleanly format provider errors (like OpenRouter `402`) on the Live Match Ticker instead of raw truncated log lines.
  3. Consider a small per-step vault delay or extra puzzle step only if running flagship vs flagship.
  4. Commit & push updates to `yap-builder/yap-builder-quarantine-arena` (and eventually create the clean public submission repo).
