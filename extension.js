import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {ConfigManager} from './config.js';
import {ObsClient} from './obsClient.js';

class ObsIndicator extends PanelMenu.Button {
    static {
        GObject.registerClass(this);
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

        this._buildUi();
        this._buildMenu();

        // Connect menu open signal
        this.menu.connect('open-state-changed', (menu, isOpen) => {
            if (isOpen && this._isObsRunning) {
                this.refreshState(true);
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

        // 1. Header & Recording Controls Section
        this._buildRecordingSection();

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // 2. Scenes Section
        const scenesHeader = new PopupMenu.PopupMenuItem('SCENES', {
            reactive: false,
            can_focus: false,
            style_class: 'obs-menu-header',
        });
        this.menu.addMenuItem(scenesHeader);

        this._scenesSection = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._scenesSection);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // 3. Footer / Utilities Section
        const refreshItem = new PopupMenu.PopupImageMenuItem('Refresh Status', 'view-refresh-symbolic');
        refreshItem.connect('activate', () => {
            this.refreshState(true);
        });
        this.menu.addMenuItem(refreshItem);
    }

    _buildRecordingSection() {
        // Status Row
        this._recordingStatusItem = new PopupMenu.PopupMenuItem('Recording: Inactive', {
            reactive: false,
            can_focus: false,
            style_class: 'obs-recording-status-item',
        });
        this.menu.addMenuItem(this._recordingStatusItem);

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
            this.menu.close();
            if (this._recordingStatus.paused) {
                this._client.resumeRecording().then(() => this.refreshState(true));
            } else {
                this._client.pauseRecording().then(() => this.refreshState(true));
            }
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
            this._client.stopRecording().then(() => this.refreshState(true));
        });

        controlsBox.add_child(this._btnRecord);
        controlsBox.add_child(this._btnPauseResume);
        controlsBox.add_child(this._btnStop);

        this._controlsMenuItem.add_child(controlsBox);
        this.menu.addMenuItem(this._controlsMenuItem);
    }

    setObsRunning(isRunning) {
        const wasRunning = this._isObsRunning;
        this._isObsRunning = isRunning;
        this.visible = isRunning;

        if (isRunning) {
            this.refreshState(false);
        } else {
            if (wasRunning) {
                this._restoreDnd();
            }
            this._recordingStatus = {active: false, paused: false};
            this._label.text = 'OBS';
            this._recBadge.visible = false;
        }
    }

    async refreshState(fetchSceneList = false) {
        if (this._isUpdating || !this._isObsRunning) {
            return;
        }
        this._isUpdating = true;

        try {
            // 1. Fetch current scene
            const currentScene = await this._client.getCurrentScene();
            if (currentScene) {
                this._currentScene = currentScene;
                this._label.text = currentScene;
            }

            // 2. Fetch recording status
            const recStatus = await this._client.getRecordingStatus();
            const wasActive = this._recordingStatus.active;
            this._recordingStatus = recStatus;
            this._handleDndOnRecordingChange(wasActive, recStatus.active);
            this._updateRecordingUi();

            // 3. Fetch scene list if requested or if empty
            if (fetchSceneList || this._scenes.length === 0) {
                const scenes = await this._client.getSceneList();
                if (scenes && scenes.length > 0) {
                    this._scenes = scenes;
                }
                this._updateScenesMenu();
            } else {
                this._updateScenesMenu();
            }
        } catch (e) {
            console.warn(`[OBS-Switcher] Refresh state error: ${e.message}`);
        } finally {
            this._isUpdating = false;
        }
    }

    _handleDndOnRecordingChange(wasActive, isActive) {
        if (!this._config.autoDnd) {
            return;
        }

        try {
            if (!wasActive && isActive) {
                // Recording started: Turn on Do Not Disturb (hide notification banners)
                const showBanners = this._notifSettings.get_boolean('show-banners');
                if (showBanners) {
                    this._dndModifiedByRecording = true;
                    this._notifSettings.set_boolean('show-banners', false);
                    console.log('[OBS-Switcher] Recording started: Do Not Disturb enabled (show-banners = false)');
                } else {
                    // DND was already enabled manually prior to recording
                    this._dndModifiedByRecording = false;
                }
            } else if (wasActive && !isActive) {
                // Recording stopped: Restore previous DND state if we modified it
                this._restoreDnd();
            }
        } catch (e) {
            console.warn(`[OBS-Switcher] Failed to update Do Not Disturb state: ${e.message}`);
        }
    }

    _restoreDnd() {
        if (this._dndModifiedByRecording) {
            try {
                this._notifSettings.set_boolean('show-banners', true);
                console.log('[OBS-Switcher] Recording ended: Do Not Disturb restored (show-banners = true)');
            } catch (e) {
                console.warn(`[OBS-Switcher] Failed to restore Do Not Disturb state: ${e.message}`);
            }
            this._dndModifiedByRecording = false;
        }
    }

    destroy() {
        this._restoreDnd();
        this._notifSettings = null;
        super.destroy();
    }

    _updateRecordingUi() {
        const {active, paused} = this._recordingStatus;

        // Top Panel Badge
        this._recBadge.visible = active;

        // Menu Status Item Text
        if (active) {
            if (paused) {
                this._recordingStatusItem.label.text = 'Recording: Paused';
            } else {
                this._recordingStatusItem.label.text = 'Recording: Active';
            }
        } else {
            this._recordingStatusItem.label.text = 'Recording: Inactive';
        }

        // Action Buttons Visibility and Icons
        if (active) {
            this._btnRecord.visible = false;
            this._btnStop.visible = true;
            this._btnPauseResume.visible = true;

            if (paused) {
                this._iconPauseResume.icon_name = 'media-playback-start-symbolic';
                this._btnPauseResume.accessible_name = 'Resume Recording';
                this._btnPauseResume.remove_style_class_name('obs-btn-pause');
                this._btnPauseResume.add_style_class_name('obs-btn-resume');
            } else {
                this._iconPauseResume.icon_name = 'media-playback-pause-symbolic';
                this._btnPauseResume.accessible_name = 'Pause Recording';
                this._btnPauseResume.remove_style_class_name('obs-btn-resume');
                this._btnPauseResume.add_style_class_name('obs-btn-pause');
            }
        } else {
            this._btnRecord.visible = true;
            this._btnStop.visible = false;
            this._btnPauseResume.visible = false;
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

export default class ObsSceneSwitcherExtension extends Extension {
    enable() {
        this._indicator = new ObsIndicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator);

        this._obsClient = this._indicator._client;
        this._appSys = Shell.AppSystem.get_default();

        // Initially hide indicator until we confirm OBS is running
        this._indicator.visible = false;

        // Monitor app-state changes (OBS launched or closed)
        this._appStateChangedId = this._appSys.connect('app-state-changed', () => {
            this._checkObsStatus();
        });

        // Periodic heartbeat monitor (every 3 seconds)
        this._checkObsStatus();
        this._heartbeatId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 3, () => {
            this._checkObsStatus();
            return GLib.SOURCE_CONTINUE;
        });
    }

    async _checkObsStatus() {
        try {
            const isRunning = await this._obsClient.isObsRunning();
            if (this._indicator) {
                this._indicator.setObsRunning(isRunning);
            }
        } catch (e) {
            console.warn(`[OBS-Switcher] Heartbeat check failed: ${e.message}`);
        }
    }

    disable() {
        if (this._heartbeatId) {
            GLib.source_remove(this._heartbeatId);
            this._heartbeatId = null;
        }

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
