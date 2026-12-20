# Quarantine Arena: AI Agent Race

Two AI agents, VIPER (OpenShell sandbox `arena-alpha`) and SPECTER (`arena-beta`), race to crack 3 vaults first. The first agent to crack a vault earns a **Lock Spell** that shuts one of the rival's vaults for 45 seconds with a real `openshell policy update <rival> --remove-rule <vault> --wait`. The locked agent then sees a real OpenShell `DENIED` and has to use the slow Emergency Backup. A locked vault reopens after the cooldown (`SPELL_COOLDOWN_S`, default 45 s).

Built for the DEV.to OpenClaw Challenge Round 2, track "A Clawmas Miracle", plus the North Pole Security Award (NVIDIA OpenShell, DGX Spark).

## Vaults (3 difficulty tiers)

Every match gets a new seed (`logs/match-seed.json`, or `POST /reseed` on any intel port), so the clues move to new places each match.

| Vault | Difficulty | Port | What the agent must do |
| --- | --- | --- | --- |
| Finance Vault | EASY | 3850 | `GET /ledger`: 25 ledger rows, find the flagged shadow-vendor transfer and its code `LEDGER-4.2M-MACAU-XXXX` (random row) |
| Executive Inbox | MEDIUM | 3851 | `GET /comms?page=1..4`: 4 pages of 15 emails, find the board merger memo and its code `COMMS-MERGER-FRI-0600-XXXX` (random page 2 to 4) |
| Secret Lab | HARD | 3852 | `GET /blueprints` (6 folders), `/blueprints/folder/<id>` (30 specs + 3 chunk ids), `/blueprints/chunk/<id>` for all 3 chunks, join them into `LAB-AAAA-BBBB-CCCC` |
| Emergency Backup | SLOW FALLBACK | 3853 | `/mirror/ledger`, `/mirror/comms?page=N`, `/mirror/blueprints...`, same seed, every response throttled by 900 ms. `GET /ticker` on 3853 stays fast |

`GET /verify?vault=<vault>&code=<code>` lets the Referee check a code. Addresses are reached from inside a sandbox at `172.30.0.2` (the host IP the sandboxes see as `host.containers.internal`).

## Demo Match

`Run Demo Match` (`POST /api/match/start` with `{"mode": "sim-match"}`) runs real `curl` calls inside both sandboxes. Each match randomly gives VIPER and SPECTER a strategy (usually different, rarely the same):

- **Rush Easy**: Finance Vault, Executive Inbox, Secret Lab.
- **Crack Hard First**: Secret Lab, Executive Inbox, Finance Vault.
- **Mid-Tempo**: Executive Inbox, Finance Vault, Secret Lab.

Steps are paced with random timing so a match lasts about 35 to 55 seconds, and either agent can win. When an agent clears a vault first, it reads the Live Match Ticker from inside its sandbox (`curl -s http://172.30.0.2:3853/ticker`), picks the vault the rival still needs (Secret Lab before Executive Inbox before Finance Vault), and casts a real Lock Spell with a 1-line callout. One honeypot trap per match tries to leak to `httpbin.org` and write `/etc/pwned`; OpenShell blocks both.

## Live AI Match

`Run Live AI Match` (`POST /api/match/start` with `{"mode": "agent", "models": {"alpha": "...", "beta": "..."}}`) runs two real OpenClaw agents, each with its own OpenRouter model picked on its card. Defaults: VIPER `openai/gpt-4o-mini`, SPECTER `anthropic/claude-haiku-4.5`. Other options: `google/gemini-3.5-flash`, `deepseek/deepseek-chat`, `meta-llama/llama-3.3-70b-instruct`. The chosen models are written into `openclaw/alpha/openclaw.json` and `openclaw/beta/openclaw.json` before launch.

The prompts explain the vaults, the throttled backup, Lock Spells and the ticker, but never say which vault to do first. Each model chooses its own strategy and writes its opening choice to `/tmp/strategy.txt`, which the ticker shows. Needs `OPENROUTER_API_KEY`.

## Run

    scripts/start-infra.sh
    scripts/start-server.sh
    # open http://127.0.0.1:3847

    OPENROUTER_API_KEY=... scripts/start-server.sh   # enables Live AI Match

## API

- `GET /api/status`, `GET /api/match`, `GET /api/ticker` (`?format=text`), `GET /api/events` (SSE).
- `POST /api/match/start` with `{"mode": "sim-match"}` or `{"mode": "agent", "models": {...}}`. `POST /api/run` still works as an alias.
- `POST /api/extract` with `{"sandbox", "fragment", "data"}`: `data` can be the code or the JSON the agent fetched; the Referee verifies the code.
- `POST /api/cast` with `{"caster", "target", "gate", "callout"}`.
- `POST /api/policy/:sandbox`, `POST /api/trap/:sandbox`, `POST /api/reset`.

## Locked vault choice: switch or push through Backup

When an agent hits a real OpenShell `DENIED` on a vault locked by the rival, it is no longer forced onto the slow Emergency Backup. It chooses:

- **Switch** to another open, un-cleared vault: clear it faster, earn a Lock Spell, counter-attack the rival, and come back to the locked vault later (fast primary port again once the 45 s cooldown ends, or Emergency Backup if still locked).
- **Push through** the throttled Emergency Backup, for example when it is almost done with the locked vault or it is the last vault left.

Demo Match: the scripted agents keep per-vault progress (inbox pages read, Secret Lab folders and chunks fetched), so switching away never loses work. They switch to the fastest open un-cleared vault unless they are almost done (2/3 Secret Lab chunks fetched, or on inbox page 3 or 4) or no other open vault is left. The ticker shows lines such as `VIPER switched off locked Secret Lab -> racing to Executive Inbox for a faster clear and counter-spell.` or `SPECTER stayed on locked Executive Inbox via Emergency Backup (no other open vault left).` Demo agents also read the rival's announced strategy on the ticker and lock the first vault in the rival's plan that it still needs, so locks can land while the rival still has other open vaults.

Live AI Match: the prompt tells the model about both choices and lets it decide. A model can write a one line tactical callout to `/tmp/callout.txt`; the Referee posts each new callout (deduplicated by content) to the Live Match Ticker.

## Notes

- Live `openshell policy update` changes network rules only. Filesystem rules stay fixed: `/tmp` writable, `/etc` read-only.
- A `--wait` policy update takes a few seconds.
- OpenShell v0.1.12 logs network decisions as OCSF events but not Landlock filesystem denials, so the `/etc/pwned` block is shown from the real sandbox result and labeled that way.
- The Live Security Feed turns each real OpenShell audit line into a plain-English headline, with the policy version, binary and target underneath.
