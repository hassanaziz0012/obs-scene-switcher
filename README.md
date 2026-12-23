# OBS Scene Switcher & Controller (GNOME Extension)

A lightweight and elegant GNOME Shell (45+) extension to switch OBS Studio scenes and manage recording states directly from your top panel.

## Features

- **Active Scene Indicator**: Displays the currently active OBS scene in the GNOME top bar.
- **Scene Switcher Menu**: Click to open a dropdown of all available OBS scenes and switch scenes instantly.
- **Recording Controls**:
  - Start / Stop recording
  - Pause / Resume recording
  - Live recording status (Active, Paused, Inactive) with a red recording badge in the top panel.
- **Automatic Do Not Disturb (DND)**:
  - Automatically enables GNOME's Do Not Disturb mode when recording starts to hide private OS notifications and banners.
  - Automatically restores your previous notification state when recording stops, OBS closes, or the extension disables.
- **Smart OBS Lifecycle Visibility**:
  - Automatically hidden when OBS Studio is closed.
  - Automatically activates and displays in the top bar when OBS Studio launches.
- **Non-Blocking Asynchronous Operations**: Uses GNOME's `Gio.Subprocess` so the top panel and desktop never freeze or stutter.

## Requirements

1. **GNOME Shell 45+** (GNOME 45, 46, 47, 48, 49, 50).
2. **`obs-cmd` CLI** installed on your system:
   ```bash
   # Make sure obs-cmd is available in PATH
   which obs-cmd
   ```
3. **OBS Studio with WebSocket Server enabled**:
   - In OBS Studio: **Tools** → **WebSocket Server Settings**.
   - Check **Enable WebSocket server**.
   - Note down the Server Port (default `4455`) and Server Password.

## Configuration

Place your WebSocket connection details in `.env` in this directory:

```env
WS_ADDRESS=localhost:4455
WS_PASSWORD=your_obs_websocket_password
AUTO_DND=true # (Optional, default: true) Automatically turn on Do Not Disturb while recording
```

## Installation

Run the provided installation script:

```bash
./install.sh
```

Or manually link this repository into your GNOME extensions folder:

```bash
mkdir -p ~/.local/share/gnome-shell/extensions
ln -s "$(pwd)" ~/.local/share/gnome-shell/extensions/obs-scene-switcher@hassandev.me
gnome-extensions enable obs-scene-switcher@hassandev.me
```

> **Note**: On Wayland sessions, restart your session (log out and log back in) after first installing the extension so GNOME Shell discovers it.

## Updating without logging out

`extension.js` is only a loader. The real code is in `src/`, and each reload imports a fresh copy of it, so changes apply straight away:

```bash
./reload.sh          # load the code now on disk
./reload.sh --pull   # git pull first
```

**Reload Extension** in the menu does the same. Only changes to `extension.js` or `metadata.json` still need a logout, because GNOME Shell never re-reads those. That applies to extensions installed from extensions.gnome.org too.

## License

MIT
