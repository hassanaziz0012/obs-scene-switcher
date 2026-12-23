# OBS Scene Switcher — Features Overview

## What It Is

**OBS Scene Switcher** is a desktop companion application that lives right in your computer's top toolbar. It gives you instant, one-click control over OBS Studio — the popular screen recording and live streaming software — without ever having to switch windows, open a separate control panel, or navigate through menus.

Once installed, a small element sits in your top bar. While OBS is running it is showing you which scene is currently active and letting you switch scenes, start or stop recording, pause and resume, and even mark important moments — all from a single click.

This document describes every capability of the software from a user's perspective. It is written for non-technical audiences and can be used for presentations, product documentation, and landing page copy.

---

## Who It's For

| Audience | How It Helps |
|---|---|
| **Content creators** who record videos, tutorials, or podcasts | Quickly swap between camera angles and screen layouts without breaking your flow. |
| **Live streamers** broadcasting on Twitch, YouTube, or other platforms | Control your entire broadcast setup from the top bar while interacting with your audience. |
| **Professionals** giving presentations or recording demos | Seamlessly transition between presentation scenes, screen shares, and talking-head camera views. |
| **Educators & trainers** recording instructional content | Switch between slides, screen capture, and webcam with effortless ease. |
| **Anyone using GNOME-based Linux desktops** (Ubuntu, Fedora, Debian, Pop!\_OS, etc.) | Get a streamlined, clutter-free OBS control experience integrated directly into the desktop. |

---

## Core Capabilities

### 1. Live Scene Display in the Top Bar

**What it does:** The current name of your active OBS scene is displayed directly in the top toolbar at all times.

**How it helps:** You always know exactly which scene — for example "Intro," "Screen Share," or "Webcam Only" — is currently live or recording. No need to peek at OBS to confirm where you are. If your scene is named "Mic+Camera," that text appears in the top bar and updates in real time whenever the scene changes, whether you switch it from this extension or directly in OBS.

**Key details:**
- Text updates instantly when a new scene becomes active.
- The display automatically disappears when OBS is not running, keeping your top bar clean.
- If the scene name is long, it is intelligently shown in the expanded menu for full visibility.

---

### 2. One-Click Scene Switching Menu

**What it does:** Clicking the top bar element opens a dropdown menu listing every scene configured in your OBS profile.

**How it helps:** Jumping between scenes is instantaneous. For example, during a live coding tutorial you can switch from "Code Editor" to "Terminal Demo" to "Full Screen Browser" with a single click — no need to find and click inside the OBS window first.

**Key details:**
- All scenes from your current OBS profile appear as individual, clickable items.
- The currently active scene is visually highlighted with a blue accent and bold text so you can instantly identify it.
- Scene names appear in the exact order they are arranged in OBS.
- The list refreshes automatically whenever OBS scene changes are detected, or you can manually refresh with a "Refresh Status" button.

---

### 3. Full Recording Controls

#### Start Recording
- A prominent record button (styled in red) begins a new recording session immediately when clicked.
- A live duration timer starts counting at the same moment, showing elapsed time in MM:SS (or HH:MM:SS) format directly in the menu.

#### Pause Recording
- While recording is active, a pause/resume toggle button lets you freeze the recording at any point.
- This is ideal for taking a break mid-recording without splitting the file into multiple segments.
- The button icon and label update to show "Resume" when paused.

#### Resume Recording
- A single click of the same toggle resumes the recording, and the timer continues from where it left off.

#### Stop Recording
- A stop button (styled in red) ends the current recording and immediately saves the file.
- The duration timer stops and the recording badge disappears from the top bar.

**Key details:**
- All four controls (Record, Pause/Resume, Stop) are presented in a clean, color-coded row for quick recognition.
- The menu dynamically shows only the relevant buttons based on the current state — for example, the record button is replaced by pause/stop when recording is active.
- A live recording indicator badge — a small red dot — appears next to the scene name in the top bar whenever recording is in progress.

---

### 4. Live Recording Status & Duration Timer

**What it does:** The dropdown menu shows a status line that always communicates the current recording state and, when recording, a running timer of elapsed time.

**How it helps:** At a single glance you can tell whether you are:
- **Inactive:** "Recording: Inactive" — no recording session is running.
- **Active:** "Recording: Active (02:45)" — recording is in progress and 2 minutes 45 seconds have elapsed.
- **Paused:** "Recording: Paused (02:45)" — recording is temporarily frozen; the timer holds its current value until you resume.

**Key details:**
- The timer counts up in real time with one-second precision.
- When paused, the timer freezes at the last elapsed time.
- The time format automatically adjusts: short recordings show MM:SS, while recordings longer than one hour show HH:MM:SS.
- The status is synchronized with OBS in real time; if you start or stop recording from within OBS itself, the extension updates to match.

---

### 5. Red Recording Badge in the Top Bar

**What it does:** When recording is active, a small red indicator dot (or badge) appears next to the scene name in the top bar.

**How it helps:** This provides an immediate, at-a-glance visual cue that you are recording. It's particularly useful when you are presenting or streaming and need to confirm at a moment's notice that your session is captured — without opening any menu.

**Key details:**
- The badge is prominently red, universally recognized as the "recording" color.
- It appears and disappears automatically as recording state changes.
- It is visible even from a distance or in your peripheral vision while working.

---

### 6. Automatic Do Not Disturb (DND) Integration

**What it does:** When a recording session starts, the extension automatically enables your desktop's "Do Not Disturb" mode. When the recording stops, it restores your previous notification preferences.

**How it helps:** This prevents disruptive pop-up notifications, banners, message sounds, and chat alerts from appearing on screen and being captured in your video or broadcast. It's a critical feature for anyone producing professional-looking content where interruptions would ruin the final output.

**Key details:**
- The feature activates automatically and transparently — no manual steps needed.
- It intelligently tracks whether you had notifications enabled or disabled before recording started, and restores your exact previous state afterward.
- If you had already turned on Do Not Disturb before starting a recording, the extension leaves it on and does not override your preference.
- The behavior can be completely enabled or disabled through configuration, giving you full control.
- DND is also restored if OBS closes unexpectedly while recording was active.

---

### 7. Smart OBS Lifecycle Detection

**What it does:** The extension continuously monitors whether OBS Studio is running and automatically shows, hides, and syncs with it.

**How it helps:** You never see a stale or non-functional control element in your top bar. When you launch OBS, the scene switcher appears and immediately connects. When you close OBS, the element disappears entirely.

**Key details:**
- **Auto-appearance:** The scene switcher icon and scene name appear in the top bar as soon as OBS is detected as running.
- **Auto-hiding:** When OBS is closed, its controls disappear. Only a small button stays, so you can start a call recording.
- **Live synchronization:** If you start, stop, pause, or switch scenes from within OBS itself, the extension mirrors those changes in real time — and vice versa.
- **Robust detection:** Uses background monitoring to detect OBS launches and closures within a second, even if triggered from another workspace or application.
- **Graceful handling:** If OBS crashes or disconnects, the extension cleans up its state, restores notification settings, and returns to a standby mode until OBS is available again.

---

### 8. Timestamp Markers During Recording

**What it does:** While a recording is active, you can place timestamp markers at important moments. When the recording ends, these timestamps are automatically saved to a text file alongside your video, and a summary notification is displayed.

**How it helps:** This is invaluable for post-production. Instead of remembering which timecodes are important after a long recording, you press a single "Mark Timestamp" button at each key moment — such as "mistake here," "good take," "cut to ad read," or "important announcement." The extension logs the exact elapsed time of each marker and delivers a ready-to-use list for editing.

**Key details:**
- A dedicated bookmark button appears in the controls row while recording is active.
- Each marker is recorded with its precise elapsed time (e.g., "01:23", "05:47").
- Markers are labeled sequentially (e.g., "Mistake #1," "Mistake #2") and listed directly in the menu for immediate reference.
- When you stop recording, a desktop notification appears summarizing the recording duration and how many timestamps were saved.
- The timestamps are written to a `.txt` file with the same base name as your video recording (matched intelligently to the actual output file name), placed in your default video recordings folder.
- The most recent set of timestamps is also displayed in the menu as "Last Recording Timestamps" for quick recall after the session ends.

---

### 9. Manual Status Refresh

**What it does:** A "Refresh Status" button at the bottom of the dropdown menu forces an immediate re-sync of all state with OBS.

**How it helps:** If for any reason the display appears out of date — for example, if you made changes in OBS from a second monitor or a touch device, or if the automatic sync missed an update — a single click brings everything back in alignment.

**Key details:**
- Refreshes the current scene, recording status, and the full scene list simultaneously.
- Useful after OBS has been running for an extended session to ensure the menu reflects the latest configuration.

---

### 10. Non-Blocking, Always-Responsive Operation

**What it does:** All communication with OBS happens in the background, so navigating menus, clicking buttons, and using your computer never causes the desktop or the extension to freeze.

**How it helps:** The experience feels instant and fluid. Even during busy recording sessions or when OBS is processing heavy loads, you can open the menu, switch scenes, or stop a recording without any perceptible lag or desktop stutter.

**Key details:**
- Built-in asynchronous architecture means the top bar and menus remain fully responsive at all times.
- Background monitoring runs continuously without impacting system performance.
- Error handling is designed to silently recover from temporary connection issues, so you are rarely interrupted by error messages.

---

### 11. Clean, Integrated Visual Design

**What it does:** The extension blends seamlessly into the GNOME desktop environment with a polished, purposefully designed interface.

**How it helps:** It looks and feels like a native part of your desktop — not a third-party add-on. The color scheme uses intuitive conventions (red for record/stop, green for resume, amber for pause) so you can identify actions at a glance.

**Key details:**
- Top bar styling uses the same font weight and spacing as other system status items.
- Buttons are circular with subtle hover and press animations for a tactile feel.
- Color coding follows universal media convention — red for recording, amber/yellow for pause, green for resume/play.
- The active scene in the menu is highlighted with a left border and blue background for clear visual hierarchy.
- The recorded timestamps list uses a monospace font to align timecodes cleanly for readability.
- The red recording badge uses the standard "on-air" red (#e01b24), matching broadcast industry conventions.

---

### 12. Flexible Configuration

**What it does:** The extension is configured through a simple text file, allowing you to set up the connection to OBS and customize behavior.

**How it helps:** Installation is straightforward, and the configuration format is human-readable and easy to edit. Power users and system administrators can script or version-control their settings.

**Key details:**
- **WebSocket address and port:** Specify where OBS's WebSocket server is running (default: `localhost:4455`).
- **WebSocket password:** Securely connect to OBS with password authentication.
- **Auto Do Not Disturb toggle:** Enable or disable the automatic DND feature entirely with a single setting.
- The configuration file is read on every interaction, so changes take effect without restarting the extension or the desktop session.
- The file can be placed in the extension's own directory or in a standard user configuration directory.

---

### 13. Broad System Compatibility

**What it does:** The extension supports a wide range of recent GNOME desktop versions.

**How it helps:** Whether you are on the latest Ubuntu, Fedora, or a stable enterprise Linux distribution, the extension works out of the box without requiring a specific older version.

**Key details:**
- Compatible with GNOME Shell 45, 46, 47, 48, 49, and 50.
- Works on both X11 and Wayland display servers.
- Relies on the open-source `obs-cmd` command-line tool, which is widely available in Linux package repositories.
- Connects to OBS Studio via the official OBS WebSocket protocol, the standard, well-supported method for remote controlling OBS.
- Released under the MIT license — free to use, inspect, and share.

---

## Feature Summary Table

| Feature | Category | Description |
|---|---|---|
| Live Scene Name in Top Bar | Scene Control | Shows the name of the currently active OBS scene at all times |
| One-Click Scene Switching | Scene Control | Dropdown menu of all scenes for instant switching |
| Start Recording | Recording | Begin a new recording session with one click |
| Pause Recording | Recording | Temporarily freeze a recording without ending it |
| Resume Recording | Recording | Continue a paused recording |
| Stop Recording | Recording | End the recording and save the file |
| Live Duration Timer | Recording | Real-time elapsed time display while recording |
| Recording Status Indicator | Recording | Text status showing Inactive, Active, or Paused state |
| Red "On-Air" Badge | Recording | Prominent red dot in the top bar when recording |
| Timestamp Markers | Workflow | Mark and save key moments during a recording |
| Automatic Timestamp File | Workflow | Saves markers to a text file alongside the video |
| Auto Do Not Disturb | Automation | Silences notifications during recording, restores after |
| OBS Lifecycle Detection | Automation | Auto-shows when OBS launches, auto-hides when it closes |
| Live State Synchronization | Sync | Mirrors changes made in OBS and vice versa in real time |
| Manual Refresh | Sync | One-click re-sync of all state with OBS |
| Non-Blocking Operations | Performance | Desktop never freezes or stutters during use |
| Clean GNOME Integration | Design | Native-looking interface that matches the desktop theme |
| Intuitive Color Coding | Design | Red=record/stop, green=resume, amber=pause |
| Configurable Settings | Configuration | Set WebSocket connection, password, and DND preference |
| Multi-Version Support | Compatibility | Works on GNOME Shell 45 through 50 |

---

## Ideal Use Cases

1. **Tutorial Creators:** Set up scenes for "Intro," "Demonstration," and "Outro." Switch between them with one click as you teach, pause to take breaks without ending the recording, and mark mistakes for easy editing later.

2. **Live Streamers:** Toggle between "Starting Soon," "Live Camera," "Screen Share," and "BRB" scenes. Start and stop streams, pause for quick breaks, and ensure no viewer notifications pop up during the broadcast thanks to automatic DND.

3. **Software Developers & Educators:** Transition between "Code Overview," "Live Coding," "Terminal Output," and "Final Demo" scenes. Record polished tutorials without manual window-hopping or accidental notification interruptions.

4. **Presenters & Professionals:** Move from "Presentation Slides" to "Screen Demo" to "Q&A Camera" seamlessly during client presentations or webinars, all controlled from the top bar.

5. **Multi-Guest Interviewers:** Switch between "Host Only," "Guest 1," "Guest 2," "All Participants," and "Screen Share" scenes to create dynamic, professional-looking interview layouts.

---

## Getting Started (Overview)

1. **Install OBS WebSocket support:** Enable the WebSocket server in OBS Studio's Tools menu and set a password.
2. **Install `obs-cmd`:** This is the lightweight command-line tool the extension uses to talk to OBS. It is available in most Linux package repositories.
3. **Configure the connection:** Enter your WebSocket address and password in the `.env` file.
4. **Install the extension:** Run the included installation script, which sets everything up in seconds.
5. **Launch OBS:** The scene switcher will appear in your top bar automatically.

> **Note:** On Wayland sessions, a brief log-out and log-back-in may be required the first time, simply so the desktop environment registers the new extension.

---

## Conclusion

OBS Scene Switcher transforms the OBS Studio experience for GNOME desktop users by bringing every essential control — scene switching, recording management, timestamping, and do-not-disturb automation — directly into the desktop's top toolbar. It eliminates the friction of window-switching, prevents notification interruptions, and streamlines the entire recording and streaming workflow with a clean, integrated, always-available interface.

Whether you are producing content, teaching, presenting, or broadcasting live, the extension keeps you focused on your performance while giving you professional-grade control at your fingertips.