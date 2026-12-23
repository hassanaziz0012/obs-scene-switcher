#!/usr/bin/env bash
# Load the extension code now on disk, without logging out. --pull updates it first.
set -euo pipefail
UUID="obs-scene-switcher@hassandev.me"
cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"
# Lets this work over SSH too.
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=/run/user/$(id -u)/bus}"

[ "${1:-}" = "--pull" ] && git pull --ff-only
gnome-extensions disable "$UUID"
sleep 1
gnome-extensions enable "$UUID"
echo "Reloaded $UUID"
