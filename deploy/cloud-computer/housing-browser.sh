#!/bin/sh
set -eu
: "${HOUSING_ROOT:?}" "${HOUSING_PROFILE:?}" "${CHROMIUM_BIN:?}" "${XDG_RUNTIME_DIR:?}"
if [ -z "${DISPLAY:-}" ] && [ -z "${WAYLAND_DISPLAY:-}" ]; then echo 'No graphical session DISPLAY or WAYLAND_DISPLAY in the user service environment' >&2; exit 1; fi
[ -x "$CHROMIUM_BIN" ] || { echo 'Chromium executable not found' >&2; exit 1; }
[ -f "$HOUSING_ROOT/outputs/Amsterdam-Housing-Watch/manifest.json" ] || { echo 'Extension not found' >&2; exit 1; }
mkdir -p "$HOUSING_PROFILE"
# Lock is held by flock for the life of the foreground browser, and released on exit.
# One collector per user even if a second service tries a different profile.
exec flock -n "$XDG_RUNTIME_DIR/housing-collector.lock" "$CHROMIUM_BIN" \
 --user-data-dir="$HOUSING_PROFILE" \
 --disable-extensions-except="$HOUSING_ROOT/outputs/Amsterdam-Housing-Watch" \
 --load-extension="$HOUSING_ROOT/outputs/Amsterdam-Housing-Watch" --no-first-run
