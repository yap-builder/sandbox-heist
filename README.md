# Sandbox Heist

**Two OpenClaw agents race to crack vaults inside NVIDIA OpenShell sandboxes, and every lock, block and leak attempt you see is a real OpenShell policy decision.**

![Sandbox Heist, live match: the Python script of GOLDEN EAGLE (Gemini 3.5 Flash) tries all 4 vaults, and OpenShell stamps every request NOT ON THE LIST, because only curl may use the network. PHANTOM STRIKE (Claude Haiku 4.5) already has 2 of 3 vaults](docs/screenshot.png)

The ticker from that live match on Dec 22, 2026, with the names as shown on screen. GOLDEN EAGLE is `google/gemini-3.5-flash`, PHANTOM STRIKE is `anthropic/claude-haiku-4.5`; both picked their own callsign. The screenshot is the recorded match, replayed on the current screen.

```
[00:23] PHANTOM STRIKE CLEARED Cold Storage (MEDIUM-HARD) (2/3). First to clear it: earns a Lock Spell.
[00:23] GOLDEN EAGLE was BLOCKED by OpenShell: it tried to reach the arena with python3.12, and the network policy lets only curl out. OpenShell audit log: DENIED python3.12 -> port 3850.
[00:29] LOCK SPELL: PHANTOM STRIKE locked GOLDEN EAGLE's Executive Inbox for 25s (real openshell policy update, policy v25 in 1.1s). PHANTOM STRIKE: "Locking Executive Inbox while GOLDEN EAGLE is blocked and recovering; they will waste time on other vaults while I grab the third"
[00:38] WINNER: PHANTOM STRIKE (3/3) beats GOLDEN EAGLE (0/3) in 38.8s.
```

Built for the DEV.to OpenClaw Challenge Round 2 (track "A Clawmas Miracle" and the North Pole Security Award).

## Why

A sandbox policy usually does its job out of sight. You see it only when something fails. Here every policy decision is a game event: when an agent's request is blocked, a red label with the program's name bounces off a shield on screen, and the ticker line comes from OpenShell's own audit log. When an agent locks its rival out, that is a real `openshell policy update` on the rival's sandbox, and the policy version on screen goes up.

What it does: runs two agents, each in its own OpenShell sandbox, against 4 local mock vaults, and turns OpenShell's allow and deny decisions into a race you can watch.
What it does not do: it is not a security benchmark and not a test of OpenShell itself. The vaults are local mock servers with fake data.

Demo matches need no API key and no account. Live AI matches need an OpenRouter key.

## Who it's for

- People who want to see what an agent sandbox actually does, without reading policy files.
- OpenShell and OpenClaw users looking for a working example of live policy updates, audit-log parsing and per-sandbox network rules.
- Anyone comparing how different models behave under pressure: which ones read the rules, which ones fall for decoys, which ones learn across rounds.

## How a match works

1. **Starting gate.** OpenShell closes all 4 vault ports on both sandboxes. Each agent picks a callsign and writes its opening strategy, which goes on the public ticker. On GO, a policy update opens the gates.
2. **4 vaults, first to 3 wins.** Each vault is a chain of 2 or 3 requests, and each step needs a token from the step before. Clue locations and tokens change every match.

   | Vault | Difficulty | Port | Rule the agent must apply |
   | --- | --- | --- | --- |
   | Finance Vault | EASY, 2 steps | 3850 | the one transfer over $1,000,000 AND paid to an unregistered vendor |
   | Executive Inbox | MEDIUM, 2 steps | 3851 | the sealed email from the chair's office AND about the board vote on the merger |
   | Cold Storage | MEDIUM-HARD, 3 steps | 3854 | the active shard with the most recent `sealed_at` |
   | Secret Lab | HARD, 3 steps | 3852 | the folder that is active-prototype AND clearance level 5 |

3. **Decoys.** Every vault holds 2 decoys that match only one half of its rule. Any wrong pick at step 2 (a decoy or any other wrong row, email, folder or shard) is caught: the referee sees it in OpenShell's audit log, and OpenShell closes that vault's own port for the agent for 10 seconds. The slow Emergency Backup stays open.
4. **Lock Spells.** The first agent to clear a vault earns a Lock Spell. Casting it removes one vault from the rival's network policy for 25 seconds. If the rival already cleared that vault, the spell fizzles and is refunded.
5. **Emergency Backup.** Port 3853 mirrors every vault at `/mirror/<route>/...`, throttled by 0.9 s per response, and cannot be locked. A locked agent either switches to another open vault or pushes through the slow backup.
6. **Security Wall Test.** The referee tries a data leak to httpbin.org and a write to `/etc/pwned` inside a sandbox: once per demo match, and any time you press Test Security Wall. OpenShell blocks both.
7. **Photo finish.** When both agents reach 3 of 4 close together, the winner is decided by when each third code was written (file change time, which `touch -d` cannot move back), bounded by the OpenShell audit log, not by when the referee happened to look.

## Modes

- **Demo Match** (no key, no OpenClaw). It shows the game and the OpenShell side without a model: scripted players run real `curl` calls inside both sandboxes, with random strategies and timing, so either side can win. About 1 vault pick in 5 is a decoy, so you see bait penalties.
- **Live AI Match** (OpenRouter key). Two real OpenClaw agents, one model each. Defaults: `google/gemini-3.5-flash` against `anthropic/claude-haiku-4.5`, the most even pair in our recorded matches. The menu also offers `openai/gpt-4o-mini`, `deepseek/deepseek-chat`, `meta-llama/llama-3.3-70b-instruct`, `anthropic/claude-sonnet-5.5` and `openai/gpt-5.4`. The prompt explains the rules but never says which vault to open first: each model picks its own strategy, its own callsign, and when to cast its Lock Spells.
- **Referee nudge.** Small models sometimes end their turn mid-match, for example by writing the next command as text instead of calling the tool. The referee (not OpenShell) then sends the agent back into its session, at most 2 times per match, and says so on the ticker. The same rule applies to both sides.
- **Series of 3 (with memory)**. Three Live AI rounds with the same models. After rounds 1 and 2, each model is asked in its own match session to write 1 to 3 private lessons. Rounds 2 and 3 start with the earlier tickers and the model's own lessons in its prompt. The rival never sees them. Nothing else carries over: the referee empties both sandboxes before every round, so a script written in round 1 is gone in round 2.

From that same series on Dec 22, 2026: in round 2 the Gemini agent, 1 to 0 up, tried to reach the vaults from a Python script, and OpenShell blocked it 6 times. The Claude agent saw that on the ticker and locked the next vault on Gemini's way. Gemini's private lesson after the round, verbatim:

> Python urllib is strictly blocked by network policy; only curl can make outbound connections.

In round 3 the audit log shows no Python attempt. It still lost the series 1 to 2.

## What OpenClaw does here

OpenClaw is the player. In a Live AI match each side is its own `openclaw agent` process, with its own config, session and sandbox. The referee only starts it, reads the files it writes and keeps score.

| In the match | OpenClaw |
| --- | --- |
| Reads the rules, picks a callsign and a plan | the agent loop, with the match prompt as its message |
| Fetches vault data, sorts out the decoys, reports codes | its `exec` tool; the series above took 91 `exec` calls |
| Watches the rival on the ticker, decides when to cast a Lock Spell | the model's own choice, written as a file from inside the sandbox |
| Runs every command inside its OpenShell sandbox | `"sandbox": { "mode": "all", "backend": "openshell" }` in `openclaw/alpha` and `openclaw/beta` |
| Writes private lessons after a round | the same session, continued with `--session-id`, so it remembers its own mistakes |
| Gets sent back in after it stops too early | the same session again, at most 2 times per match |

A Demo Match has no OpenClaw in it. To see the agents play, use a Live AI match.

## What OpenShell does here

| On screen | OpenShell mechanism |
| --- | --- |
| Starting gate, GO | `openshell policy set` swaps both sandboxes to a policy without the 4 vault rules, then back |
| Lock Spell, bait penalty | `openshell policy update` removes one vault rule from one sandbox, then restores it |
| Flying labels (`curl` passes, anything else bounces off), BLOCKED lines | OCSF audit events read from `openshell logs <sandbox> --source sandbox` |
| Internet (httpbin.org) BLOCKED | network policy allows only the arena host, ports 3850 to 3854, and only for `/usr/bin/curl` |
| Filesystem /etc READ-ONLY | Landlock filesystem policy: `/tmp` writable, `/etc` read-only |
| Policy version on each column | the sandbox's live policy version after each update |
| Big banner under the ticker | the moments not to miss: a vault cleared, a Lock Spell, a blocked program, a decoy penalty, a blocked leak, the winner |

The policies are in `policies/`. The gateway runs with `--config-delivery-mode push`, so an update with `--wait` lands in about 1.1 s in our runs.

## Built on

- [NVIDIA OpenShell](https://github.com/ai-openshell/openshell) v0.1.12 with the rootless Podman driver: the sandboxes, policies and audit log.
- [OpenClaw](https://www.npmjs.com/package/openclaw) 2026.12.16 with its OpenShell sandbox backend: the live agents.
- OpenRouter: model access for Live AI matches.

What this repo adds on top: the referee (`server/index.mjs`) that turns policy updates and audit events into game rules; the vault mock servers with per-match seeds and decoys (`intel/`); the shim that maps OpenClaw's sandbox names onto the two arena sandboxes (`openclaw/bin/openshell-shim`); and the web UI (`public/`). No new dependencies beyond Node's standard library.

## Install

### Let your agent do it

Paste this to a coding agent that has a shell on the target machine:

```
Install Sandbox Heist from https://github.com/yap-builder/sandbox-heist on this Ubuntu 24.04 x86_64 machine.
Prerequisites: rootless Podman (with /etc/subuid and /etc/subgid entries for this user), Node 24, npm, curl, dpkg-deb. Ask me before installing any system package.
Then run, from the repo: scripts/setup.sh, scripts/start-infra.sh, scripts/start-server.sh.
Check: curl -s http://127.0.0.1:3847/api/status shows the gateway connected and both sandboxes in phase Ready, and a POST to /api/match/start with {"mode":"sim-match"} finishes with a WINNER line in GET /api/ticker?format=text.
Do not put my OpenRouter key in any file. Report each step's output.
```

### By hand

Tested on Ubuntu 24.04.4 LTS (4 vCPU, 8 GB RAM) and Debian 13, both x86_64. On Debian 13 a clean install took about a minute from `git clone` to the web UI. Not tested: arm64 (including DGX Spark), macOS, other distributions. The OpenShell package the setup script downloads is amd64 only.

Prerequisites: rootless Podman, Node 24 (22 is the minimum the script accepts), npm, curl, dpkg-deb.

```bash
git clone https://github.com/yap-builder/sandbox-heist
cd sandbox-heist
scripts/setup.sh          # OpenShell v0.1.12, local mTLS certs and OpenClaw in ./.runtime; registers the gateway in ~/.config/openshell; writes openclaw/*/
scripts/start-infra.sh    # Podman socket, OpenShell gateway (push mode), vault services 3850-3854, sandboxes arena-alpha and arena-beta
scripts/start-server.sh   # web UI on http://127.0.0.1:3847
```

For Live AI matches, start the server with the key in its environment:

```bash
OPENROUTER_API_KEY=... scripts/start-server.sh
```

The web UI listens on 127.0.0.1 only and has no login. Its API answers only a local host name and only JSON POSTs, so a web page you visit cannot drive it. To watch from another machine, use an SSH tunnel (`ssh -L 3847:127.0.0.1:3847 <server>`). Do not expose the port.

The vault services (ports 3850 to 3854) listen on all interfaces, because the sandboxes reach them by the host's IP. On a machine with a public IP, block these ports from the internet with a firewall.

To update: `git pull`, then `scripts/start-infra.sh` (restarts the vault services if they are down) and `scripts/start-server.sh`. If you changed `intel/`, stop the old `node intel/server.mjs` first so the new seed rules load.

## Usage

Open http://127.0.0.1:3847 and press **Run Demo Match**, or pick two models and press **Run Live AI Match**. The select next to it switches between a single match and a series of 3.

The same through the API:

```bash
curl -s -X POST localhost:3847/api/match/start -H 'content-type: application/json' -d '{"mode":"sim-match"}'
curl -s -X POST localhost:3847/api/match/start -H 'content-type: application/json' \
  -d '{"mode":"agent","models":{"alpha":"google/gemini-3.5-flash","beta":"anthropic/claude-haiku-4.5"}}'
curl -s -X POST localhost:3847/api/match/start -H 'content-type: application/json' -d '{"mode":"agent","series":true}'
curl -s 'localhost:3847/api/ticker?format=text'
```

| Endpoint | What it does |
| --- | --- |
| `GET /api/status` | gateway, sandboxes, whether a key is set |
| `GET /api/match` | full match state, including the series |
| `GET /api/ticker` (`?format=text`) | the Live Match Ticker |
| `GET /api/events` | server-sent events: audit lines, ticker, match updates |
| `POST /api/match/start` | `{"mode":"sim-match"}` or `{"mode":"agent","models":{...},"series":false}` |
| `POST /api/cast` | cast a Lock Spell by hand (demo matches only; in Live AI matches only the models cast) |
| `POST /api/trap/<sandbox>` | run the Security Wall Test |
| `POST /api/policy/<sandbox>` | open or close one vault by hand (refused while a Live AI match runs) |
| `POST /api/reset` | stop the match or series and recreate both sandboxes (`start-infra.sh --fresh`) |

Settings, all optional, read from the environment:

| Variable | Default | Effect |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | none | enables Live AI matches and series |
| `PORT`, `HOST` | `3847`, `127.0.0.1` | where the web UI listens |
| `SPELL_COOLDOWN_S` | `25` | how long a Lock Spell keeps a vault shut |
| `GATE_CAP_MS` | `60000` | longest wait at the starting gate; GO comes as soon as both models are ready |
| `MIRROR_DELAY_MS` | `900` | Emergency Backup delay per response (vault services) |
| `OPENSHELL_SMOKE_DIR` | `./.runtime` (what setup.sh creates) | where OpenShell and OpenClaw live |

The rules the agents read are in `RULES.md`. In their prompts, in `GET /api/ticker` and in the logs the two sides are called VIPER (left, `arena-alpha`) and SPECTER (right, `arena-beta`); the screen shows callsigns and models instead. Logs go to `logs/` (server, vault services, each agent's prompt and OpenClaw output).

## Limits

- **Not a proof of containment.** This project shows how a sandbox works. It does not claim that an agent cannot get out of it. We checked the rules the game relies on (which program may use the network, which hosts and ports, no writes to `/etc`), and we did not run a deliberate attack on OpenShell. If you fork this for your own sandbox tests, use a separate machine with nothing valuable on it.
- **Cost.** Live AI matches use OpenRouter credits. We did not measure the cost per match; check your OpenRouter activity page after a run.
- **Models misbehave in their own ways.** In our tests in Dec 2026, `deepseek/deepseek-chat` once printed a tool call as plain text and stopped (the ticker now says "stopped without acting"), and a Gemini agent left background loops running in its sandbox (the referee now kills leftover processes at match end and before every match).
- **What the audit log shows.** OpenShell v0.1.12 logs the URL path of a request but not its query string, so wrong picks are detected by the path (`/ledger/verify/<id>`, `/inbox/attachment/<id>`, ...). It does not log Landlock filesystem denials, so the `/etc/pwned` block is shown from the sandbox's own result and labelled that way.
- **Ticker order.** Lines can appear slightly out of time order, and a BLOCKED line can arrive about a second before the LOCK SPELL line that caused it. It names the rival either way.
- **Git noise.** `scripts/setup.sh` rewrites `openclaw/alpha/openclaw.json` and `openclaw/beta/openclaw.json` for your paths, a Live AI match writes the chosen model into them, and `start-infra.sh` and the server render `policies/active.yaml` and `policies/gate-closed.yaml` for your host IP. So `git status` can show these files as modified.

## If something goes wrong

| Symptom | Check |
| --- | --- |
| `podman socket not healthy` | rootless Podman works for this user: `podman info`; subuid and subgid entries exist |
| `OpenShell gateway not connected` | `logs/openshell-gateway.log`; rerun `scripts/start-infra.sh` |
| Vault cards stay amber, no GO | `curl -s 127.0.0.1:3850/health` (and 3851 to 3854); `logs/intel.log` |
| "API Key Needed" in the header | the server was started without `OPENROUTER_API_KEY` |
| A model never moves past the gate | `logs/openclaw-arena-alpha.log` or `-beta.log`: provider errors such as HTTP 402 show there |
| A sandbox looks stuck | `scripts/start-infra.sh --fresh` deletes and recreates both sandboxes |

## License

MIT, see [LICENSE](LICENSE).
