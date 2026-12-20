#!/usr/bin/env bash
# Quarantine Arena: idempotent infra bootstrap.
# Ensures the rootless Podman socket and the NVIDIA OpenShell v0.1.12 gateway are up,
# builds the arena sandbox image, and (re)creates arena-alpha and arena-beta.
# Usage: scripts/start-infra.sh [--fresh]   (--fresh deletes and recreates both sandboxes)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEFAULT_SMOKE="$ROOT/.runtime"; [ -d /workspace/openclaw-smoke-test/v012 ] && [ ! -d "$DEFAULT_SMOKE/v012" ] && DEFAULT_SMOKE="/workspace/openclaw-smoke-test"
SMOKE="${OPENSHELL_SMOKE_DIR:-$DEFAULT_SMOKE}"
OS_BIN="$SMOKE/v012/usr/bin"
export PATH="$OS_BIN:$PATH"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp/xdg-runtime-box}"
PODMAN_SOCK="$SMOKE/run/podman.sock"
IMAGE="localhost/quarantine-arena:1"
POLICY="$ROOT/policies/active.yaml"
# OpenClaw's openshell backend only reuses an existing sandbox when it carries a
# creation-source annotation of the form v1:<64 hex>. The shim maps OpenClaw's
# own oc-... sandbox name onto arena-alpha / arena-beta.
ANNOTATION="openclaw.ai/creation-source=v1:$(printf 'a%.0s' {1..64})"
FRESH=0
[ "${1:-}" = "--fresh" ] && FRESH=1
mkdir -p "$ROOT/logs" "$ROOT/run" "$SMOKE/run"

log() { printf '[start-infra] %s\n' "$*"; }

# 1. Rootless Podman API socket
if ! curl -s --unix-socket "$PODMAN_SOCK" http://d/v4.0.0/libpod/_ping >/dev/null 2>&1; then
  log "starting rootless podman system service"
  rm -f "$PODMAN_SOCK"
  setsid nohup podman system service --time=0 "unix://$PODMAN_SOCK" >"$ROOT/logs/podman-service.log" 2>&1 < /dev/null &
  for i in $(seq 1 30); do
    curl -s --unix-socket "$PODMAN_SOCK" http://d/v4.0.0/libpod/_ping >/dev/null 2>&1 && break
    sleep 0.5
  done
fi
curl -s --unix-socket "$PODMAN_SOCK" http://d/v4.0.0/libpod/_ping >/dev/null 2>&1 || { log "podman socket not healthy"; exit 1; }
log "podman socket ok ($PODMAN_SOCK)"

# 2. OpenShell gateway (v0.1.12, Podman driver, local mTLS)
if ! openshell status 2>/dev/null | grep -q "Status: Connected"; then
  log "starting OpenShell gateway (policy delivery: push)"
  export CONTAINER_HOST="unix://$PODMAN_SOCK"
  ( cd "$SMOKE" && setsid nohup ./v012/usr/bin/openshell-gateway --config gateway012.toml --port 17670 \
      --tls-cert "$SMOKE/tls012/server/tls.crt" --tls-key "$SMOKE/tls012/server/tls.key" \
      --tls-client-ca "$SMOKE/tls012/ca.crt" --db-url "sqlite://$SMOKE/state/openshell012.db" \
      --config-delivery-mode push \
      --log-level info >>"$ROOT/logs/openshell-gateway.log" 2>&1 < /dev/null & )
  for i in $(seq 1 40); do
    openshell status 2>/dev/null | grep -q "Status: Connected" && break
    sleep 0.5
  done
fi
openshell status 2>/dev/null | grep -q "Status: Connected" || { log "OpenShell gateway not connected"; openshell status || true; exit 1; }
log "openshell gateway ok ($(openshell --version 2>/dev/null | head -1))"

# 3. Sandbox image
if ! podman image exists "$IMAGE"; then
  log "building $IMAGE"
  podman build -t "$IMAGE" -f "$ROOT/Containerfile" "$ROOT" >"$ROOT/logs/image-build.log" 2>&1
fi
log "image ok ($IMAGE)"

# 3b. Corporate Intel services (local mock servers, one port per intel gate)
intel_up() { for p in 3850 3851 3852 3853 3854; do curl -s -m 2 "http://127.0.0.1:$p/health" >/dev/null 2>&1 || return 1; done; }
if ! intel_up; then
  log "starting Corporate Intel services on ports 3850-3854"
  setsid nohup node "$ROOT/intel/server.mjs" >"$ROOT/logs/intel.log" 2>&1 < /dev/null &
  for i in $(seq 1 20); do intel_up && break; sleep 0.3; done
fi
intel_up || { log "intel services not healthy (need 3850-3854)"; exit 1; }
log "intel services ok (3850 ledger, 3851 comms, 3852 blueprints, 3853 backup mirror, 3854 cold)"

# 3c. Render the base policy with the host IP that sandboxes use to reach the host.
# OpenShell sandboxes map host.containers.internal to the host side of their network.
# On a fresh machine arena-alpha does not exist yet: the lookups below fail (|| true keeps set -e and
# pipefail from aborting the script), the policy is rendered with the route source IP, and step 5
# re-renders it once the sandbox can resolve host.containers.internal itself.
sandbox_host_ip() { timeout 20 openshell sandbox exec "$1" --no-tty -- getent hosts host.containers.internal 2>/dev/null | awk '{ print $1 }' | head -1 || true; }
render_policy() {
  sed "s/__HOST_IP__/$1/g" "$ROOT/policies/base.yaml" > "$POLICY"
  openshell policy lint "$POLICY" >/dev/null 2>&1 || { log "rendered policy invalid"; exit 1; }
  log "policy rendered for host IP $1"
}
HOST_IP="$(sandbox_host_ip arena-alpha)"
[ -n "$HOST_IP" ] || HOST_IP="$(sandbox_host_ip smoke)"
[ -n "$HOST_IP" ] || HOST_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") {print $(i+1); exit}}' || true)"
[ -n "$HOST_IP" ] || HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
render_policy "$HOST_IP"

# 4. Sandboxes
phase_of() { openshell sandbox list 2>/dev/null | awk -v n="$1" '$1 == n { print $NF }'; }
for sb in arena-alpha arena-beta; do
  if [ "$FRESH" = 1 ] && [ -n "$(phase_of "$sb")" ]; then
    openshell sandbox delete "$sb" >/dev/null 2>&1 || true
    for i in $(seq 1 60); do [ -z "$(phase_of "$sb")" ] && break; sleep 0.5; done
  fi
  if [ "$(phase_of "$sb")" != "Ready" ]; then
    log "creating $sb"
    openshell sandbox create --name "$sb" --from "$IMAGE" --policy "$POLICY" \
      --annotation "$ANNOTATION" --no-tty --detach -- sleep infinity >"$ROOT/logs/create-$sb.log" 2>&1 || true
  else
    # Existing sandbox: restore the base network policy (all intel gates and the backup route open).
    openshell policy set "$sb" --policy "$POLICY" --wait >/dev/null 2>&1 || true
  fi
  for i in $(seq 1 60); do [ "$(phase_of "$sb")" = "Ready" ] && break; sleep 0.5; done
  log "$sb: $(phase_of "$sb")"
done

# 5. Fresh machine: now that the sandboxes exist, use the host IP they actually resolve.
SB_IP="$(sandbox_host_ip arena-alpha)"
if [ -n "$SB_IP" ] && [ "$SB_IP" != "$HOST_IP" ]; then
  render_policy "$SB_IP"
  for sb in arena-alpha arena-beta; do openshell policy set "$sb" --policy "$POLICY" --wait >/dev/null 2>&1 || true; done
fi

openshell sandbox list
