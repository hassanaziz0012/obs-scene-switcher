#!/usr/bin/env bash
set -e

EXTENSION_UUID="obs-scene-switcher@hassandev.me"
EXTENSIONS_DIR="$HOME/.local/share/gnome-shell/extensions"
TARGET_DIR="$EXTENSIONS_DIR/$EXTENSION_UUID"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Installing OBS Scene Switcher Extension..."
mkdir -p "$EXTENSIONS_DIR"

if [ -e "$TARGET_DIR" ] || [ -L "$TARGET_DIR" ]; then
    echo "==> Removing existing extension link/directory at $TARGET_DIR"
    rm -rf "$TARGET_DIR"
fi

echo "==> Creating symlink to $SRC_DIR"
ln -s "$SRC_DIR" "$TARGET_DIR"

echo "==> Enabling extension ($EXTENSION_UUID)..."
gnome-extensions enable "$EXTENSION_UUID" || true

echo "==> OBS Scene Switcher extension installed and enabled successfully!"
echo "Note: If you are using Wayland, you may need to log out and log back in (or restart GNOME Shell) if loading for the very first time."
