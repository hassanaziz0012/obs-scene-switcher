/*
 * Decides when a Google Meet window title means "a meeting was just opened".
 * No GNOME imports, so tests/test_meet.js can run it.
 */

// What Chrome appends to a tab title while it is the window title
const SUFFIX = / - (?:Camera and microphone recording|Camera recording|Microphone recording|Audio playing|Audio muted|(?:High )?[Mm]emory usage|Tab content shared|Google Chrome|Chromium)\b.*$/;
const TITLE = /^(?:Google Meet - )?Meet [-–—] (.+)$/;
const CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

/* The meeting's name or code, or null if the window is not showing a meeting.
 * Meet's home page is titled "Google Meet", so it does not match. */
export function meetingName(title, wmClass) {
    if (!/chrome|chromium|^crx_/i.test(wmClass ?? ''))
        return null;
    return TITLE.exec((title ?? '').replace(SUFFIX, ''))?.[1] ?? null;
}

export class MeetSessions {
    // forgetMs: how long a meeting must be out of sight to count as a new one
    constructor({forgetMs = 30 * 60_000, renameMs = 2 * 60_000} = {}) {
        this._forgetMs = forgetMs;
        this._renameMs = renameMs;
        this._shown = new Map();    // window -> meeting it is showing
        this._seen = new Map();     // meeting -> when it was last on screen
        this._left = new Map();     // window -> the last meeting it showed
    }

    // Call on every title change. True if this is a meeting not yet announced.
    update(window, name, now) {
        const before = this._shown.get(window) ?? null;
        if (before === name)
            return false;
        if (before) {
            this._seen.set(before, now);
            this._left.set(window, {name: before, at: now});
            this._shown.delete(window);
        }
        if (!name)
            return false;

        const onScreen = [...this._shown.values()].includes(name);
        const recent = now - (this._seen.get(name) ?? -Infinity) < this._forgetMs;
        // A meeting opened by its code is retitled with its calendar name on joining
        const left = this._left.get(window);
        const renamed = !!left && CODE.test(left.name) && !CODE.test(name) &&
            now - left.at < this._renameMs;
        this._shown.set(window, name);
        return !(onScreen || recent || renamed);
    }
}
