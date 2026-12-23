import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

/*
 * Loader. GNOME Shell keeps every imported module until logout, so code in this
 * file only updates after logging out. Keep it small and put everything else in
 * src/. Each enable copies src/ to a new folder and imports it from there, which
 * makes the shell see new modules. To update: ./reload.sh, or Reload Extension
 * in the menu.
 */
const CACHE_NAME = 'obs-scene-switcher';

function removeTree(dir) {
    const children = dir.enumerate_children('standard::name,standard::type',
        Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
    let info;
    while ((info = children.next_file(null)) !== null) {
        const child = dir.get_child(info.get_name());
        if (info.get_file_type() === Gio.FileType.DIRECTORY)
            removeTree(child);
        else
            child.delete(null);
    }
    dir.delete(null);
}

function copyTree(from, to) {
    to.make_directory_with_parents(null);
    const children = from.enumerate_children('standard::name,standard::type',
        Gio.FileQueryInfoFlags.NONE, null);
    let info;
    while ((info = children.next_file(null)) !== null) {
        const source = from.get_child(info.get_name());
        const target = to.get_child(info.get_name());
        if (info.get_file_type() === Gio.FileType.DIRECTORY)
            copyTree(source, target);
        else
            source.copy(target, Gio.FileCopyFlags.OVERWRITE, null, null);
    }
}

export default class ObsSceneSwitcherLoader extends Extension {
    enable() {
        this._load().catch(e => console.error(`[OBS-Switcher] Failed to load: ${e.message}\n${e.stack}`));
    }

    disable() {
        this._token = null;
        this._unload();
    }

    // Swap in the code now on disk. If it does not load, the running code stays.
    reload() {
        return this._load();
    }

    async _load() {
        const token = this._token = {};
        const base = Gio.File.new_for_path(
            GLib.build_filenamev([GLib.get_user_runtime_dir(), CACHE_NAME]));
        const copy = base.get_child(`${GLib.get_real_time()}`);
        let main;
        try {
            copyTree(this.dir.get_child('src'), copy);
            main = await import(copy.get_child('main.js').get_uri());
        } catch (e) {
            if (copy.query_exists(null))
                removeTree(copy);
            throw e;
        }

        // Disabled, or reloaded again, while the import was running.
        if (this._token !== token) {
            removeTree(copy);
            return;
        }

        this._unload();
        this._copy = copy;
        this._stylesheet = copy.get_child('stylesheet.css');
        St.ThemeContext.get_for_stage(global.stage).get_theme().load_stylesheet(this._stylesheet);
        this._impl = new main.default(this);
        this._impl.enable();
    }

    _unload() {
        try {
            this._impl?.disable();
        } catch (e) {
            console.error(`[OBS-Switcher] Failed to unload cleanly: ${e.message}\n${e.stack}`);
        }
        this._impl = null;
        if (this._stylesheet)
            St.ThemeContext.get_for_stage(global.stage).get_theme().unload_stylesheet(this._stylesheet);
        this._stylesheet = null;
        if (this._copy?.query_exists(null))
            removeTree(this._copy);
        this._copy = null;
    }
}
