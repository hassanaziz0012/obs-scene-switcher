import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {ConfigManager} from './config.js';
import {ObsClient} from './obsClient.js';
import {CallRecorder} from './callRecorder.js';
import {MeetReminder} from './meetReminder.js';

// Desktop IDs OBS registers under (native/Flatpak, and older builds)
const OBS_APP_IDS = ['com.obsproject.Studio.desktop', 'obs.desktop'];

class ObsIndicator extends PanelMenu.Button {
    static {
        // Every reload registers the class again, so each copy needs its own type name.
        const copyId = import.meta.url.split('/').at(-2).replace(/\W/g, '_');
        GObject.registerClass({GTypeName: `ObsIndicator_${copyId}`}, this);
    }

    constructor(extension) {
        super(0.0, 'OBS Scene Switcher', false);
        this._extension = extension;
        this._config = new ConfigManager(extension.path);
        this._client = new ObsClient(this._config);

        this._notifSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
        this._dndModifiedByRecording = false;

        this._currentScene = null;
        this._scenes = [];
        this._recordingStatus = {active: false, paused: false};
        this._isObsRunning = false;
        this._isUpdating = false;

        // Recording duration and timestamp markers (synced with OBS)
        this._lastObsSeconds = null;
        this._lastObsSyncTime = null;
        this._timerId = null;
        this._timestamps = [];
        this._recordingStartTime = null;

        this._buildUi();
        this._buildMenu();
        this._calls = new CallRecorder(extension.path, () => this._updateCallUi());
        this._updateCallUi();
        this._loadPresets();

        this._config.load();
        this._meet = this._config.meetReminder ? new MeetReminder({
            isRecording: () => this._calls.recording || this._calls.busy || this._recordingStatus.active,
            presets: () => this._calls.presets.length ? this._calls.presets : ['Calls'],
            record: preset => this._startCall(preset),
        }) : null;

        // Connect menu open signal
        this.menu.connect('open-state-changed', (menu, isOpen) => {
            if (isOpen) {
                this._loadPresets();
                this._updateCallUi();
                if (this._recordingStatus.active) {
                    this._updateRecordingUi();
                }
                if (this._isObsRunning) {
                    this.refreshState(true);
                }
            }
        });
    }

    _buildUi() {
        this._box = new St.BoxLayout({
            style_class: 'obs-panel-box',
            reactive: true,
            can_focus: true,
            track_hover: true,
        });

        this._icon = new St.Icon({
            icon_name: 'camera-video-symbolic',
            style_class: 'system-status-icon obs-panel-icon',
        });

        this._label = new St.Label({
            text: 'OBS',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'obs-panel-label',
        });

        this._recBadge = new St.Widget({
            style_class: 'obs-recording-badge',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });

        this._box.add_child(this._icon);
        this._box.add_child(this._label);
        this._box.add_child(this._recBadge);

        this.add_child(this._box);
    }

    _buildMenu() {
        this.menu.removeAll();

        this._buildCallSection();

        // Everything in here needs OBS to be open
        this._obsSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._obsSection);
        this._obsSection.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // 1. Header & Recording Controls Section
        this._buildRecordingSection();

        this._obsSection.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // 2. Scenes Section
        const scenesHeader = new PopupMenu.PopupMenuItem('SCENES', {
            reactive: false,
            can_focus: false,
            style_class: 'obs-menu-header',
        });
        this._obsSection.addMenuItem(scenesHeader);

        this._scenesSection = new PopupMenu.PopupMenuSection();
        this._obsSection.addMenuItem(this._scenesSection);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // 3. Footer / Utilities Section
        const refreshItem = new PopupMenu.PopupImageMenuItem('Refresh Status', 'view-refresh-symbolic');
        refreshItem.connect('activate', () => {
            this.refreshState(true);
        });
        this.menu.addMenuItem(refreshItem);

        const reloadItem = new PopupMenu.PopupImageMenuItem('Reload Extension', 'system-reboot-symbolic');
        reloadItem.connect('activate', () => {
            this._extension.reload().catch(e =>
                Main.notifyError('OBS Scene Switcher did not reload', e.message));
        });
        this.menu.addMenuItem(reloadItem);
    }

    _buildCallSection() {
        // One "record" item per preset, shown when no call is being recorded
        this._callStartSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._callStartSection);

        this._callStatusItem = new PopupMenu.PopupMenuItem('', {
            reactive: false,
            can_focus: false,
            style_class: 'obs-recording-status-item',
        });
        this.menu.addMenuItem(this._callStatusItem);

        this._callStopItem = new PopupMenu.PopupImageMenuItem('Stop and Transcribe', 'media-playback-stop-symbolic');
        this._callStopItem.connect('activate', () => this._stopCall());
        this.menu.addMenuItem(this._callStopItem);

        this._callProcessingItem = new PopupMenu.PopupMenuItem('', {
            reactive: false,
            can_focus: false,
            style_class: 'obs-recording-status-item',
        });
        this.menu.addMenuItem(this._callProcessingItem);

        this._callRetryItem = new PopupMenu.PopupImageMenuItem('Retry Last Call', 'view-refresh-symbolic');
        this._callRetryItem.connect('activate', () => {
            this._calls.retry(this._calls.state.last.folder).catch(() => {});
        });
        this.menu.addMenuItem(this._callRetryItem);

        this._callOpenItem = new PopupMenu.PopupImageMenuItem('Open Last Call', 'folder-open-symbolic');
        this._callOpenItem.connect('activate', () => {
            const uri = Gio.File.new_for_path(this._calls.state.last.folder).get_uri();
            Gio.AppInfo.launch_default_for_uri(uri, global.create_app_launch_context(0, -1));
        });
        this.menu.addMenuItem(this._callOpenItem);

        this._callPromptItem = new PopupMenu.PopupImageMenuItem('Copy Notes Prompt', 'edit-copy-symbolic');
        this._callPromptItem.connect('activate', () => {
            try {
                const [, data] = this._lastCallFile('notes-prompt.md').load_contents(null);
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, new TextDecoder().decode(data));
            } catch (e) {
                Main.notifyError('Could not copy the prompt', e.message);
            }
        });
        this.menu.addMenuItem(this._callPromptItem);
    }

    _lastCallFile(name) {
        return Gio.File.new_for_path(GLib.build_filenamev([this._calls.state.last.folder, name]));
    }

    async _loadPresets() {
        try {
            const presets = await this._calls.loadPresets();
            this._callStartSection.removeAll();
            for (const preset of presets) {
                const title = presets.length > 1 || preset !== 'Calls' ? `Record ${preset} Call` : 'Record Call';
                const item = new PopupMenu.PopupImageMenuItem(title, 'call-start-symbolic');
                item.connect('activate', () => this._startCall(preset));
                this._callStartSection.addMenuItem(item);
            }
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.warn(`[OBS-Switcher] Could not load call presets: ${e.message}`);
        }
    }

    async _startCall(preset) {
        try {
            await this._calls.start(preset);
        } catch (e) {
            this._callFailed('The call is not being recorded', e);
        }
    }

    async _stopCall() {
        try {
            await this._calls.stop();
        } catch (e) {
            this._callFailed('Could not stop the call recording', e);
        }
    }

    _callFailed(title, e) {
        if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
            Main.notifyError(title, e.message);
    }

    _updateCallUi() {
        // Runs once from the CallRecorder constructor, before this._calls is set
        if (!this._calls)
            return;
        const {phase, call, processing, last} = this._calls.state;
        const {recording, busy} = this._calls;
        const active = recording || busy;
        if (active)
            this._meet?.dismiss();

        if (recording && !this._callTimerId) {
            this._callTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                this._updateCallUi();
                return GLib.SOURCE_CONTINUE;
            });
        } else if (!recording && this._callTimerId) {
            GLib.source_remove(this._callTimerId);
            this._callTimerId = null;
        }

        this._callStartSection.actor.visible = !active;
        this._callStatusItem.visible = active;
        this._callStopItem.visible = recording;
        if (active) {
            const time = this._formatTime(this._calls.elapsed);
            const title = recording ? `Recording call (${time})`
                : phase === 'starting' ? 'Starting call recording…' : 'Saving call…';
            this._callStatusItem.label.text = [title, ...recording ? call.warnings : []].join('\n');
        }

        this._callProcessingItem.visible = processing.length > 0;
        if (processing.length)
            this._callProcessingItem.label.text = `Transcribing ${processing.map(j => j.name).join(', ')}…`;

        const haveLast = !active && !processing.length && last !== null &&
            GLib.file_test(last.folder, GLib.FileTest.IS_DIR);
        this._callRetryItem.visible = haveLast && !last.ok;
        this._callOpenItem.visible = haveLast;
        this._callPromptItem.visible = haveLast && this._lastCallFile('notes-prompt.md').query_exists(null);
        this._updatePanel();
    }

    // The panel button stays visible while OBS is closed, so a call can be started
    _updatePanel() {
        const {recording, busy, state} = this._calls;
        const inCall = recording || busy;
        this._icon.icon_name = inCall ? 'call-start-symbolic' : 'camera-video-symbolic';
        this._obsSection.actor.visible = this._isObsRunning && !inCall;
        this._label.visible = this._isObsRunning || inCall;
        if (recording)
            this._label.text = this._formatTime(this._calls.elapsed) + (state.call.warnings.length ? ' ⚠' : '');
        else if (busy)
            this._label.text = 'Call';
        else
            this._label.text = this._currentScene ?? 'OBS';
        this._recBadge.visible = recording || this._recordingStatus.active;
    }

    _buildRecordingSection() {
        // Status Row (shows active time format when recording)
        this._recordingStatusItem = new PopupMenu.PopupMenuItem('Recording: Inactive', {
            reactive: false,
            can_focus: false,
            style_class: 'obs-recording-status-item',
        });
        this._obsSection.addMenuItem(this._recordingStatusItem);

        // Control Actions Box
        this._controlsMenuItem = new PopupMenu.PopupBaseMenuItem({
            reactive: true,
            activate: false,
            hover: false,
            can_focus: false,
            style_class: 'obs-controls-menu-item',
        });

        const controlsBox = new St.BoxLayout({
            style_class: 'obs-controls-button-box',
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        });

        // Record Button (shown when inactive)
        this._iconRecord = new St.Icon({
            icon_name: 'media-record-symbolic',
            icon_size: 18,
            style_class: 'obs-btn-icon obs-icon-record',
        });
        this._btnRecord = new St.Button({
            style_class: 'obs-action-btn obs-btn-record button',
            can_focus: true,
            reactive: true,
            track_hover: true,
            accessible_name: 'Start Recording',
            child: this._iconRecord,
        });
        this._btnRecord.connect('clicked', () => {
            this.menu.close();
            this._recordingStartTime = new Date();
            this._startTimer();
            this._client.startRecording().then(() => this.refreshState(true));
        });

        // Pause / Resume Button (shown when active)
        this._iconPauseResume = new St.Icon({
            icon_name: 'media-playback-pause-symbolic',
            icon_size: 18,
            style_class: 'obs-btn-icon obs-icon-pause',
        });
        this._btnPauseResume = new St.Button({
            style_class: 'obs-action-btn obs-btn-pause button',
            can_focus: true,
            reactive: true,
            track_hover: true,
            accessible_name: 'Pause Recording',
            child: this._iconPauseResume,
            visible: false,
        });
        this._btnPauseResume.connect('clicked', () => {
            const action = this._recordingStatus.paused
                ? this._client.resumeRecording()
                : this._client.pauseRecording();
            action.then(() => this.refreshState(true));
        });

        // Stop Button (shown when active)
        this._iconStop = new St.Icon({
            icon_name: 'media-playback-stop-symbolic',
            icon_size: 18,
            style_class: 'obs-btn-icon obs-icon-stop',
        });
        this._btnStop = new St.Button({
            style_class: 'obs-action-btn obs-btn-stop button',
            can_focus: true,
            reactive: true,
            track_hover: true,
            accessible_name: 'Stop Recording',
            child: this._iconStop,
            visible: false,
        });
        this._btnStop.connect('clicked', () => {
            this.menu.close();
            if (this._calls.recording) {
                this._stopCall();
                return;
            }
            this._client.stopRecording().then(() => this.refreshState(true));
        });

        // Mark Timestamp Button (shown when active next to pause/stop)
        this._btnMark = new St.Button({
            style_class: 'obs-action-btn obs-btn-mark button',
            can_focus: true,
            reactive: true,
            track_hover: true,
            accessible_name: 'Mark Timestamp',
            child: new St.Icon({
                icon_name: 'bookmark-new-symbolic',
                icon_size: 18,
                style_class: 'obs-btn-icon obs-icon-mark',
            }),
            visible: false,
        });
        this._btnMark.connect('clicked', () => {
            this._markCurrentTimestamp();
        });

        controlsBox.add_child(this._btnRecord);
        controlsBox.add_child(this._btnPauseResume);
        controlsBox.add_child(this._btnStop);
        controlsBox.add_child(this._btnMark);

        this._controlsMenuItem.add_child(controlsBox);
        this._obsSection.addMenuItem(this._controlsMenuItem);

        // Marked Timestamps List (shown below buttons)
        this._markersItem = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
            style_class: 'obs-markers-menu-item',
        });
        this._markersLabel = new St.Label({
            text: '',
            style_class: 'obs-markers-text',
        });
        this._markersItem.add_child(this._markersLabel);
        this._markersItem.visible = false;
        this._obsSection.addMenuItem(this._markersItem);
    }

    _parseTimecodeToSeconds(timecodeStr) {
        if (!timecodeStr) return 0;
        const s = timecodeStr.trim();

        if (s.includes(':')) {
            const parts = s.split(':');
            if (parts.length === 3) {
                return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + Math.floor(parseFloat(parts[2]));
            } else if (parts.length === 2) {
                return parseInt(parts[0], 10) * 60 + Math.floor(parseFloat(parts[1]));
            }
        }

        let totalSec = 0;
        const d = s.match(/(\d+)\s*d/i);
        const h = s.match(/(\d+)\s*h/i);
        const m = s.match(/(\d+)\s*m(?!s)/i);
        const sec = s.match(/(\d+(?:\.\d+)?)\s*s/i);

        if (d) totalSec += parseInt(d[1], 10) * 86400;
        if (h) totalSec += parseInt(h[1], 10) * 3600;
        if (m) totalSec += parseInt(m[1], 10) * 60;
        if (sec) totalSec += Math.floor(parseFloat(sec[1]));

        if (d || h || m || sec) return totalSec;

        const num = parseFloat(s);
        return isNaN(num) ? 0 : Math.floor(num);
    }

    _formatTime(secs) {
        const h = Math.floor(secs / 3600);
        const m = Math.floor((secs % 3600) / 60);
        const s = secs % 60;
        if (h > 0) {
            return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        }
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    _getElapsedSecs() {
        if (!this._recordingStatus.active || this._lastObsSeconds === null) {
            return 0;
        }
        if (this._recordingStatus.paused) {
            return this._lastObsSeconds;
        }
        const diffUs = Math.max(0, GLib.get_monotonic_time() - this._lastObsSyncTime);
        return this._lastObsSeconds + Math.floor(diffUs / 1e6);
    }

    _startTimer() {
        if (!this._timerId) {
            this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                this._updateRecordingUi();
                return GLib.SOURCE_CONTINUE;
            });
        }
    }

    async _markCurrentTimestamp() {
        if (!this._recordingStatus.active) return;
        try {
            const status = await this._client.getRecordingStatus();
            if (status.timecode) {
                this._lastObsSeconds = this._parseTimecodeToSeconds(status.timecode);
                this._lastObsSyncTime = GLib.get_monotonic_time();
            }
        } catch {}

        const timeStr = this._formatTime(this._getElapsedSecs());
        this._timestamps.push(timeStr);
        this._renderMarkers('Marked Timestamps');
    }

    _renderMarkers(title = 'Marked Timestamps') {
        if (!this._timestamps.length) {
            this._markersItem.visible = false;
            return;
        }
        this._markersItem.visible = true;
        const rows = this._timestamps.map((t, idx) => `  Mistake #${idx + 1}   ${t}`).join('\n');
        this._markersLabel.text = `${title} (${this._timestamps.length}):\n${rows}`;
    }

    _findMatchingVideoBasename(dirPath, startTime, stopTime = new Date()) {
        try {
            const dir = Gio.File.new_for_path(dirPath);
            if (!dir.query_exists(null)) return null;

            const enumerator = dir.enumerate_children(
                'standard::name,standard::type,time::modified',
                Gio.FileQueryInfoFlags.NONE,
                null
            );

            const videoExtensions = new Set(['.mp4', '.mkv', '.mov', '.flv', '.ts', '.m4v', '.webm']);
            let bestNameMatch = null;
            let smallestNameDiff = Infinity;

            let recentMtimeMatch = null;
            let smallestMtimeDiff = Infinity;

            const pad = (n) => String(n).padStart(2, '0');
            const startPrefix = `${startTime.getFullYear()}-${pad(startTime.getMonth() + 1)}-${pad(startTime.getDate())}`;
            const startTargetSec = Math.floor(startTime.getTime() / 1000);
            const stopTargetSec = Math.floor(stopTime.getTime() / 1000);

            let info;
            while ((info = enumerator.next_file(null)) !== null) {
                if (info.get_file_type() !== Gio.FileType.REGULAR) continue;
                const name = info.get_name();
                const dotIdx = name.lastIndexOf('.');
                if (dotIdx === -1) continue;

                const ext = name.substring(dotIdx).toLowerCase();
                if (!videoExtensions.has(ext)) continue;

                const baseName = name.substring(0, dotIdx);

                // 1. Try matching timestamp in filename
                if (baseName.startsWith(startPrefix)) {
                    const match = baseName.match(/(\d{4})-(\d{2})-(\d{2})[ _](\d{2})-(\d{2})-(\d{2})/);
                    if (match) {
                        const fileDate = new Date(
                            parseInt(match[1], 10),
                            parseInt(match[2], 10) - 1,
                            parseInt(match[3], 10),
                            parseInt(match[4], 10),
                            parseInt(match[5], 10),
                            parseInt(match[6], 10)
                        );
                        const fileTimeSec = Math.floor(fileDate.getTime() / 1000);
                        const diff = Math.abs(fileTimeSec - startTargetSec);
                        if (diff < smallestNameDiff) {
                            smallestNameDiff = diff;
                            bestNameMatch = baseName;
                        }
                    }
                }

                // 2. Track video files modified near stop time (fallback)
                const mtime = info.get_modification_date_time();
                if (mtime) {
                    const mtimeSec = mtime.to_unix();
                    const mtimeDiff = Math.abs(mtimeSec - stopTargetSec);
                    if (mtimeDiff < smallestMtimeDiff) {
                        smallestMtimeDiff = mtimeDiff;
                        recentMtimeMatch = baseName;
                    }
                }
            }

            if (bestNameMatch && smallestNameDiff <= 60) {
                return bestNameMatch;
            }

            if (recentMtimeMatch && smallestMtimeDiff <= 30) {
                return recentMtimeMatch;
            }
        } catch (e) {
            console.warn(`[OBS-Switcher] Failed to find matching video: ${e.message}`);
        }
        return null;
    }

    async _onRecordingEnded() {
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
        const duration = this._formatTime(this._getElapsedSecs());
        const stopTime = new Date();
        const startTime = this._recordingStartTime || new Date(Date.now() - this._getElapsedSecs() * 1000);
        this._recordingStartTime = null;
        this._lastObsSeconds = null;
        this._lastObsSyncTime = null;

        if (this._timestamps.length) {
            let targetDir = null;
            try {
                targetDir = await this._client.getRecordDirectory();
            } catch {}

            if (!targetDir || !GLib.file_test(targetDir, GLib.FileTest.IS_DIR)) {
                targetDir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_VIDEOS)
                    || GLib.build_filenamev([GLib.get_home_dir(), 'Videos']);
            }

            try {
                GLib.mkdir_with_parents(targetDir, 0o755);
            } catch {}

            const pad = (n) => String(n).padStart(2, '0');
            const matchedBasename = this._findMatchingVideoBasename(targetDir, startTime, stopTime);
            const fallbackBasename = `${startTime.getFullYear()}-${pad(startTime.getMonth() + 1)}-${pad(startTime.getDate())} ${pad(startTime.getHours())}-${pad(startTime.getMinutes())}-${pad(startTime.getSeconds())}`;
            const baseName = matchedBasename || fallbackBasename;
            const fileName = `${baseName}.txt`;
            const filePath = GLib.build_filenamev([targetDir, fileName]);

            const fileContent = `OBS Recording Timestamps (${duration})\nDate: ${startTime.toLocaleString()}\n\n` +
                this._timestamps.map((t, i) => `Mistake #${i + 1}: ${t}`).join('\n') + '\n';

            try {
                const file = Gio.File.new_for_path(filePath);
                file.replace_contents(new TextEncoder().encode(fileContent), null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            } catch (e) {
                console.warn(`[OBS-Switcher] Failed to save timestamps: ${e.message}`);
            }

            const targetDirName = GLib.path_get_basename(targetDir);
            try {
                new Gio.Subprocess({
                    argv: ['notify-send', '-a', 'OBS Scene Switcher', '-i', 'camera-video-symbolic',
                        `OBS Recording Stopped (${duration})`,
                        `Saved ${this._timestamps.length} timestamp(s) to ${targetDirName}/${fileName}\n` + this._timestamps.map((t, i) => `• #${i + 1} at ${t}`).join('\n')],
                    flags: Gio.SubprocessFlags.NONE,
                }).init(null);
            } catch {}

            this._renderMarkers('Last Recording Timestamps');
        }
    }

    setObsRunning(isRunning) {
        const wasRunning = this._isObsRunning;
        this._isObsRunning = isRunning;

        if (isRunning) {
            this.refreshState(false);
        } else {
            if (wasRunning) {
                if (this._recordingStatus.active) {
                    this._onRecordingEnded();
                }
                this._restoreDnd();
            }
            this._recordingStatus = {active: false, paused: false};
            this._recordingStartTime = null;
            this._currentScene = null;
            // OBS closed or crashed in the middle of a call: save what there is
            if (wasRunning && this._calls.recording)
                this._stopCall();
        }
        this._updatePanel();
    }

    async refreshState(fetchSceneList = false) {
        if (this._isUpdating || !this._isObsRunning) {
            return;
        }
        this._isUpdating = true;

        try {
            // 1. Current scene
            const currentScene = await this._client.getCurrentScene();
            if (currentScene) {
                this._currentScene = currentScene;
                this._updatePanel();
            }

            // 2. Recording status & timer lifecycle
            const recStatus = await this._client.getRecordingStatus();
            const wasActive = this._recordingStatus.active;
            this._recordingStatus = recStatus;
            if (recStatus.active)
                this._meet?.dismiss();

            if (recStatus.timecode) {
                this._lastObsSeconds = this._parseTimecodeToSeconds(recStatus.timecode);
                this._lastObsSyncTime = GLib.get_monotonic_time();
            }

            this._handleDndOnRecordingChange(wasActive, recStatus.active);

            if (!wasActive && recStatus.active) {
                this._timestamps = [];
                this._markersItem.visible = false;
                const elapsedSecs = this._lastObsSeconds ?? 0;
                if (!this._recordingStartTime) {
                    this._recordingStartTime = new Date(Date.now() - elapsedSecs * 1000);
                }
                this._startTimer();
            } else if (wasActive && !recStatus.active) {
                await this._onRecordingEnded();
            }

            this._updateRecordingUi();

            // 3. Scene list
            if (fetchSceneList || this._scenes.length === 0) {
                const scenes = await this._client.getSceneList();
                if (scenes && scenes.length > 0) {
                    this._scenes = scenes;
                }
            }
            this._updateScenesMenu();
        } catch (e) {
            console.warn(`[OBS-Switcher] Refresh state error: ${e.message}`);
        } finally {
            this._isUpdating = false;
        }
    }

    _handleDndOnRecordingChange(wasActive, isActive) {
        if (!this._config.autoDnd) return;
        try {
            if (!wasActive && isActive) {
                const showBanners = this._notifSettings.get_boolean('show-banners');
                if (showBanners) {
                    this._dndModifiedByRecording = true;
                    this._notifSettings.set_boolean('show-banners', false);
                } else {
                    this._dndModifiedByRecording = false;
                }
            } else if (wasActive && !isActive) {
                this._restoreDnd();
            }
        } catch (e) {
            console.warn(`[OBS-Switcher] Failed to update Do Not Disturb: ${e.message}`);
        }
    }

    _restoreDnd() {
        if (this._dndModifiedByRecording) {
            try {
                this._notifSettings.set_boolean('show-banners', true);
            } catch (e) {
                console.warn(`[OBS-Switcher] Failed to restore Do Not Disturb: ${e.message}`);
            }
            this._dndModifiedByRecording = false;
        }
    }

    destroy() {
        if (this._callTimerId) {
            GLib.source_remove(this._callTimerId);
            this._callTimerId = null;
        }
        this._meet?.destroy();
        this._meet = null;
        this._calls.destroy();
        if (this._timerId) {
            GLib.source_remove(this._timerId);
            this._timerId = null;
        }
        this._restoreDnd();
        this._notifSettings = null;
        this._recordingStartTime = null;
        super.destroy();
    }

    _updateRecordingUi() {
        const {active, paused} = this._recordingStatus;
        this._updatePanel();

        const timeStr = this._formatTime(this._getElapsedSecs());
        if (active) {
            this._recordingStatusItem.label.text = paused ? `Recording: Paused (${timeStr})` : `Recording: Active (${timeStr})`;
            this._btnRecord.visible = false;
            this._btnStop.visible = true;
            this._btnPauseResume.visible = true;
            this._btnMark.visible = true;

            this._iconPauseResume.icon_name = paused ? 'media-playback-start-symbolic' : 'media-playback-pause-symbolic';
            this._btnPauseResume.accessible_name = paused ? 'Resume Recording' : 'Pause Recording';
            this._btnPauseResume.remove_style_class_name(paused ? 'obs-btn-pause' : 'obs-btn-resume');
            this._btnPauseResume.add_style_class_name(paused ? 'obs-btn-resume' : 'obs-btn-pause');
        } else {
            this._recordingStatusItem.label.text = 'Recording: Inactive';
            this._btnRecord.visible = true;
            this._btnStop.visible = false;
            this._btnPauseResume.visible = false;
            this._btnMark.visible = false;
        }
    }

    _updateScenesMenu() {
        this._scenesSection.removeAll();

        if (!this._scenes || this._scenes.length === 0) {
            const noScenesItem = new PopupMenu.PopupMenuItem('No scenes available', {
                reactive: false,
                can_focus: false,
            });
            this._scenesSection.addMenuItem(noScenesItem);
            return;
        }

        for (const scene of this._scenes) {
            const isCurrent = scene === this._currentScene;
            const item = new PopupMenu.PopupMenuItem(scene, {
                style_class: isCurrent ? 'obs-scene-item active-scene' : 'obs-scene-item',
            });

            item.connect('activate', () => {
                this._onSceneSelected(scene);
            });

            this._scenesSection.addMenuItem(item);
        }
    }

    async _onSceneSelected(sceneName) {
        if (sceneName === this._currentScene) {
            return;
        }

        // Optimistic UI update
        this._currentScene = sceneName;
        this._label.text = sceneName;
        this._updateScenesMenu();

        const success = await this._client.switchScene(sceneName);
        if (!success) {
            this.refreshState(true);
        }
    }
}

export default class ObsSceneSwitcher {
    constructor(extension) {
        this._extension = extension;
    }

    enable() {
        this._indicator = new ObsIndicator(this._extension);
        Main.panel.addToStatusArea(this._extension.uuid, this._indicator);

        this._obsClient = this._indicator._client;
        this._appSys = Shell.AppSystem.get_default();

        // Event-driven detection: only check when OBS itself is launched or closed
        this._appStateChangedId = this._appSys.connect('app-state-changed', (appSys, app) => {
            if (OBS_APP_IDS.includes(app.get_id())) {
                this._checkObsStatus();
            }
        });

        // Initial check in case OBS is already running
        this._checkObsStatus();
    }

    async _checkObsStatus() {
        try {
            const isRunning = await this._obsClient.isObsRunning();
            if (!this._indicator) return;
            this._indicator.setObsRunning(isRunning);

            // Live sync heartbeat (every 1 second) only runs while OBS is up
            if (isRunning) {
                this._startHeartbeat();
            } else {
                this._stopHeartbeat();
            }
        } catch (e) {
            console.warn(`[OBS-Switcher] Heartbeat check failed: ${e.message}`);
        }
    }

    _startHeartbeat() {
        if (this._heartbeatId) return;
        this._heartbeatId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            this._checkObsStatus();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopHeartbeat() {
        if (this._heartbeatId) {
            GLib.source_remove(this._heartbeatId);
            this._heartbeatId = null;
        }
    }

    disable() {
        this._stopHeartbeat();

        if (this._appStateChangedId && this._appSys) {
            this._appSys.disconnect(this._appStateChangedId);
            this._appStateChangedId = null;
        }

        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        this._obsClient = null;
        this._appSys = null;
    }
}
