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
  - OBS controls appear when OBS Studio launches and hide when it closes.
  - The panel button itself stays, so you can start a call recording while OBS is closed.
- **Call Recording**: One click records a call from any app, then transcribes it. See [Call recording](#call-recording).
- **Google Meet reminder**: Opening a meeting in Chrome while nothing is being recorded shows a notification with a record button. See [Meet reminder](#meet-reminder).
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
MEET_REMINDER=true # (Optional, default: true) Remind you to record when a Google Meet opens
```

## Meet reminder

When a Chrome window shows a Google Meet meeting (the waiting screen or the call itself) and nothing is being recorded, a notification says so and stays until you dismiss it, even if another extension times out your other notifications. **It never records on its own**: only its **Record** button does.

It reminds once per meeting. The same meeting counts as new again after 30 minutes out of sight. There is no Chrome extension to install: it reads window titles, so a meeting opened in a background tab is noticed when you switch to it.

Turn it off with `MEET_REMINDER=false` in `.env`, then reload.

## Call recording

Records the screen, your microphone and the computer's sound output, so it works with Google Meet, Zoom, Slack, Discord or anything else. OBS opens by itself, records with its own `Calls` profile, and goes back to how it was afterwards. Your other profiles and scenes are not changed.

Click **Record Call**, and later **Stop and Transcribe**. Each call gets a folder:

| File | What it is |
|---|---|
| `recording.mkv` | Video with three audio tracks: mixed, me, them |
| `transcript.md` | Who said what and when, labelled Me / Them |
| `transcript.json` | The same, as data |
| `frames/` | Screenshots taken when the screen changed, named by time |
| `notes-prompt.md` | A prompt that has Claude write notes. **Copy Notes Prompt** copies it. |
| `meta.json` | Start time, duration and settings |

The speaker labels come from the separate audio tracks. Wear headphones, or your microphone also picks up the others.

**Setup**, once per computer, with OBS closed:

```bash
./recorder/callrec setup
```

GNOME asks which screen to share on the first recording. Tick the box to remember it.

This needs `ffmpeg`, `obs-cmd`, and a transcription command. The default is `phantom edit transcribe-cloud`, which **uploads the call audio to Groq**. Only the parts with speech are sent.

### Presets

A preset says where a project's calls go and what to do with them. Put a `callrec.json` in the project and register it:

```bash
callrec add ~/path/to/project
```

```json
{
  "name": "Acme",
  "output_dir": "calls",
  "vocabulary": "vocabulary.txt",
  "documents": ["handbook.md"],
  "instructions": "notes-instructions.md",
  "after_command": ["./file-call.sh", "{folder}"],
  "transcribe_command": ["my-tool", "{audio}", "-o", "{srt}"],
  "screenshots": {"min_gap": 6, "limit": 60}
}
```

Every setting is optional, and paths are relative to the file. Without a preset, calls go to `~/Videos/Calls`.

- `vocabulary`: names the transcript may misspell, one per line. They go into the notes prompt.
- `documents`: files Claude should read along with the call.
- `instructions`: what to ask for in the notes.
- `after_command`: runs in the project folder when a call is ready.
- `transcribe_command`: must write an SRT file to `{srt}`. A word-by-word one next to it, ending in `-1word.srt`, makes times more exact.

### Command line

```bash
callrec start "team sync"   # --preset NAME to pick a preset
callrec stop
callrec status              # time and audio levels
callrec process <folder>    # redo the transcript and screenshots
```

If more than two minutes of speech come back without any text, you are told which part, and `transcript.md` says so at the top.

If transcription fails, the recording is kept. Use **Retry Last Call** or `callrec process`. The log is `~/.local/state/obs-scene-switcher/calls.log`.

Tests: `python3 -m unittest discover tests` and `gjs -m tests/test_meet.js`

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
