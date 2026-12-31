import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {MeetSessions, meetingName} from './meetSessions.js';

/*
 * Reminds you to record when a Google Meet meeting is opened in Chrome, by
 * watching window titles. It never starts a recording itself: only the button
 * on the notification does.
 */
export class MeetReminder {
    constructor({isRecording, presets, record}) {
        this._isRecording = isRecording;
        this._presets = presets;
        this._record = record;
        this._sessions = new MeetSessions();
        this._windows = new Set();
        this._notification = null;

        global.display.connectObject('window-created',
            (display, window) => this._watch(window), this);
        for (const window of global.display.list_all_windows())
            this._watch(window);
    }

    // Take the reminder down once it has been acted on.
    dismiss() {
        this._notification?.destroy();
    }

    destroy() {
        global.display.disconnectObject(this);
        for (const window of this._windows)
            window.disconnectObject(this);
        this._windows.clear();
        this.dismiss();
    }

    _watch(window) {
        this._windows.add(window);
        window.connectObject(
            'notify::title', () => this._check(window),
            'notify::wm-class', () => this._check(window),
            'unmanaged', () => {
                this._sessions.update(window, null, this._now());
                this._windows.delete(window);
            }, this);
        this._check(window);
    }

    _now() {
        return GLib.get_monotonic_time() / 1000;
    }

    _check(window) {
        const name = meetingName(window.get_title(), window.get_wm_class());
        if (this._sessions.update(window, name, this._now()) && !this._isRecording())
            this._notify(name);
    }

    _notify(name) {
        this.dismiss();
        console.log('[OBS-Switcher] Meet opened while not recording; showing the reminder');
        const source = new MessageTray.Source({title: 'Call Recorder', iconName: 'call-start-symbolic'});
        Main.messageTray.add(source);
        const notification = new MessageTray.Notification({
            source,
            title: 'Not recording this meeting',
            body: `${name}. If you record, tell anyone outside the team.`,
        });
        // Stays on screen until you act on it. Defined on this one notification
        // so that extensions which time out every banner cannot lower it.
        Object.defineProperty(notification, 'urgency', {get: () => MessageTray.Urgency.CRITICAL});
        const presets = this._presets().slice(0, 3);
        for (const preset of presets) {
            notification.addAction(presets.length > 1 ? `Record ${preset}` : `Record ${preset} call`,
                () => this._record(preset));
        }
        notification.connect('destroy', () => {
            if (this._notification === notification)
                this._notification = null;
        });
        this._notification = notification;
        source.addNotification(notification);
    }
}
