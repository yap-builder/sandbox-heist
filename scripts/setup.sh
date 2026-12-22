#!/usr/bin/env bash
# Sandbox Heist: standalone bootstrap for a fresh Ubuntu 24.04 (or Debian 13) x86_64 machine.
# Installs/configures OpenShell v0.1.12, local mTLS certs, gateway012.toml, OpenClaw 2026.12.16,
# and agent configs under OPENSHELL_SMOKE_DIR (default: <repo>/.runtime) with zero /workspace paths.
#
# Usage:
#   scripts/setup.sh                 # downloads OpenShell v0.1.12 + OpenClaw into <repo>/.runtime
#   OPENSHELL_SMOKE_DIR=/opt/arena-rt scripts/setup.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUNTIME="${OPENSHELL_SMOKE_DIR:-$ROOT/.runtime}"
OPENSHELL_VERSION="${OPENSHELL_VERSION:-0.1.12}"
OPENSHELL_DEB_URL="${OPENSHELL_DEB_URL:-https://github.com/ai-openshell/openshell/releases/download/v${OPENSHELL_VERSION}/openshell_${OPENSHELL_VERSION}-1_amd64.deb}"
OPENCLAW_VERSION="${OPENCLAW_VERSION:-2026.12.16}"
GATEWAY_PORT="${OPENSHELL_GATEWAY_PORT:-17670}"
GATEWAY_NAME="${OPENSHELL_GATEWAY_NAME:-openshell}"

log() { printf '[setup] %s\n' "$*"; }
need() { command -v "$1" >/dev/null 2>&1 || { log "Missing required command: $1"; exit 1; }; }

log "Repo root:   $ROOT"
log "Runtime dir: $RUNTIME"

# 1. Verify prerequisites (Podman, Node 24+, npm, curl, jq, dpkg-deb)
for cmd in podman node npm curl dpkg-deb; do need "$cmd"; done
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 22 ]; then
  log "Node 24 recommended (found $(node -v)). Install Node 24 via NodeSource or nvm."
  exit 1
fi
log "Prereqs ok: $(node -v), $(podman --version)"

# Check rootless subuid/subgid mapping
if ! grep -q "^${USER}:" /etc/subuid 2>/dev/null || ! grep -q "^${USER}:" /etc/subgid 2>/dev/null; then
  log "WARNING: No /etc/subuid or /etc/subgid entry for $USER."
  log "Run: sudo usermod --add-subuids 100000-165535 --add-subgids 100000-165535 $USER && podman system migrate"
fi

mkdir -p "$RUNTIME/dl" "$RUNTIME/v012" "$RUNTIME/state" "$RUNTIME/run" "$RUNTIME/openclaw"

# 2. Download & extract OpenShell v0.1.12 (.deb includes CLI, gateway, and Podman compute driver)
if [ ! -x "$RUNTIME/v012/usr/bin/openshell-gateway" ]; then
  DEB="$RUNTIME/dl/openshell_${OPENSHELL_VERSION}-1_amd64.deb"
  log "Downloading OpenShell v${OPENSHELL_VERSION} from $OPENSHELL_DEB_URL"
  curl -fsSL "$OPENSHELL_DEB_URL" -o "$DEB"
  log "Extracting into $RUNTIME/v012"
  dpkg-deb -x "$DEB" "$RUNTIME/v012"
fi
log "OpenShell ok: $("$RUNTIME/v012/usr/bin/openshell" --version)"

# 3. Write gateway012.toml pointing at the extracted Podman compute driver
cat > "$RUNTIME/gateway012.toml" << TOML
[openshell]
version = 2

[openshell.gateway]
compute_driver = "podman"
driver_dir = "$RUNTIME/v012/usr/libexec/openshell"
# A TLS-enabled Podman gateway refuses to start without the CA that sandboxes use to trust it.
guest_tls_ca = "$RUNTIME/tls012/ca.crt"

# Sandbox launch signing (separate from listener TLS). generate-certs writes this bundle in step 4.
# ttl_secs is omitted on purpose: non-expiring session credentials for a local single-machine gateway.
[openshell.gateway.gateway_jwt]
signing_key_path = "$RUNTIME/tls012/jwt/signing.pem"
public_key_path = "$RUNTIME/tls012/jwt/public.pem"
kid_path = "$RUNTIME/tls012/jwt/kid"
gateway_id = "openshell"
TOML
log "Wrote $RUNTIME/gateway012.toml"

# 4. Generate local mTLS PKI using openshell-gateway generate-certs + register CLI gateway
if [ ! -f "$RUNTIME/tls012/ca.crt" ] || [ ! -f "$RUNTIME/tls012/server/tls.crt" ] || [ ! -f "$RUNTIME/tls012/client/tls.crt" ]; then
  log "Generating local mTLS certs in $RUNTIME/tls012"
  "$RUNTIME/v012/usr/bin/openshell-gateway" generate-certs --output-dir "$RUNTIME/tls012"
fi

GW_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/openshell/gateways/$GATEWAY_NAME"
mkdir -p "$GW_DIR/mtls"
chmod 700 "$GW_DIR" "$GW_DIR/mtls"
cp "$RUNTIME/tls012/ca.crt" "$GW_DIR/mtls/ca.crt"
cp "$RUNTIME/tls012/client/tls.crt" "$GW_DIR/mtls/tls.crt"
cp "$RUNTIME/tls012/client/tls.key" "$GW_DIR/mtls/tls.key"
chmod 600 "$GW_DIR/mtls/tls.key"
cat > "$GW_DIR/metadata.json" << JSON
{
  "name": "$GATEWAY_NAME",
  "gateway_endpoint": "https://127.0.0.1:$GATEWAY_PORT",
  "is_remote": false,
  "gateway_port": 0,
  "auth_mode": "mtls"
}
JSON
printf '%s\n' "$GATEWAY_NAME" > "${XDG_CONFIG_HOME:-$HOME/.config}/openshell/active_gateway"
log "Registered local mTLS gateway in $GW_DIR"

# 5. Install OpenClaw + @openclaw/openshell-sandbox locally
if [ ! -f "$RUNTIME/openclaw/node_modules/openclaw/openclaw.mjs" ]; then
  log "Installing openclaw@${OPENCLAW_VERSION} and @openclaw/openshell-sandbox@${OPENCLAW_VERSION}"
  (cd "$RUNTIME/openclaw" && [ -f package.json ] || npm init -y >/dev/null && npm install --no-audit --no-fund "openclaw@${OPENCLAW_VERSION}" "@openclaw/openshell-sandbox@${OPENCLAW_VERSION}")
fi
log "OpenClaw ok: $RUNTIME/openclaw/node_modules/openclaw/openclaw.mjs"

# 6. Wire alpha & beta agent configs + openshell extension with $ROOT paths
for side in alpha beta; do
  ADIR="$ROOT/openclaw/$side"
  mkdir -p "$ADIR/workspace" "$ADIR/extensions"
  if [ ! -d "$ADIR/extensions/openshell" ] && [ -d "$RUNTIME/openclaw/node_modules/@openclaw/openshell-sandbox" ]; then
    cp -r "$RUNTIME/openclaw/node_modules/@openclaw/openshell-sandbox" "$ADIR/extensions/openshell"
  fi
  DEFAULT_MODEL="openrouter/google/gemini-3.5-flash"
  [ "$side" = "beta" ] && DEFAULT_MODEL="openrouter/anthropic/claude-haiku-4.5"
  cat > "$ADIR/openclaw.json" << JSON
{
  "plugins": {
    "entries": {
      "openshell": {
        "enabled": true,
        "config": {
          "command": "$ROOT/openclaw/bin/openshell-shim",
          "mode": "remote",
          "from": "localhost/quarantine-arena:1",
          "policy": "$ROOT/policies/active.yaml",
          "remoteWorkspaceDir": "/sandbox"
        }
      }
    }
  },
  "agents": {
    "defaults": {
      "model": {
        "primary": "$DEFAULT_MODEL"
      },
      "sandbox": {
        "mode": "all",
        "backend": "openshell",
        "scope": "agent"
      },
      "workspace": "$ADIR/workspace"
    }
  }
}
JSON
done
chmod +x "$ROOT/openclaw/bin/openshell-shim" "$ROOT/scripts/start-infra.sh" "$ROOT/scripts/start-server.sh"
log "Agent configs rendered for $ROOT"

cat << DONE

Setup complete! Next steps:
  1. Start Podman socket, OpenShell gateway (push mode), intel services, and sandboxes:
       OPENSHELL_SMOKE_DIR="$RUNTIME" "$ROOT/scripts/start-infra.sh"
  2. Start the Sandbox Heist web UI (http://127.0.0.1:3847). Demo matches need no key:
       OPENSHELL_SMOKE_DIR="$RUNTIME" "$ROOT/scripts/start-server.sh"
     Only for Live AI matches, start it with an OpenRouter key instead:
       OPENROUTER_API_KEY="your-key" OPENSHELL_SMOKE_DIR="$RUNTIME" "$ROOT/scripts/start-server.sh"
DONE
