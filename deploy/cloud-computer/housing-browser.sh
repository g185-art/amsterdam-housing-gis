#!/bin/sh
set -eu
: "${HOUSING_ROOT:?}" "${HOUSING_PROFILE:?}" "${CHROMIUM_BIN:?}" "${XDG_RUNTIME_DIR:?}"
if [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then echo 'No graphical session DISPLAY or WAYLAND_DISPLAY in the user service environment' >&2; exit 1; fi
[ -x "$CHROMIUM_BIN" ] || { echo 'Chromium executable not found' >&2; exit 1; }
if [ -n "${AHI_COVERAGE_DIR:-}" ] && [ -z "${AHI_EXTENSION_DIR:-}" ]; then echo "Coverage requires a dedicated extension" >&2; exit 1; fi
extension=${AHI_EXTENSION_DIR:-"$HOUSING_ROOT/outputs/Amsterdam-Housing-Watch"}
[ -f "$extension/manifest.json" ] || { echo 'Extension not found' >&2; exit 1; }
if [ -n "${AHI_COVERAGE_DIR:-}" ]; then
  "$NODE_BIN" "$HOUSING_ROOT/deploy/cloud-computer/ourdomain-build.mjs" "$extension" --verify
fi
mkdir -p "$HOUSING_PROFILE"
# Lock is held by flock for the life of the foreground browser, and released on exit.
# One collector per user even if a second service tries a different profile.
exec flock -n "$XDG_RUNTIME_DIR/housing-collector.lock" "$CHROMIUM_BIN" \
 --user-data-dir="$HOUSING_PROFILE" \
 --disable-extensions-except="$extension" \
 --load-extension="$extension" --no-first-run
