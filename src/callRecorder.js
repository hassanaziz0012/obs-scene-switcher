import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

/*
 * The panel's side of call recording. recorder/callrec does the work and writes
 * its state to a file; this runs its commands and watches that file.
 */
export class CallRecorder {
    constructor(extensionPath, onChange) {
        this._callrec = GLib.build_filenamev([extensionPath, 'recorder', 'callrec']);
        this._onChange = onChange;
        this._file = Gio.File.new_for_path(GLib.build_filenamev(
            [GLib.get_user_state_dir(), 'obs-scene-switcher', 'calls.json']));
        this.presets = [];
        this.state = {phase: 'idle', call: null, processing: [], last: null};
        this._cancellable = new Gio.Cancellable();
        this._monitor = this._file.monitor_file(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._monitorId = this._monitor.connect('changed', () => this._read());
        this._read();
    }

    // A start or stop that died halfway counts as recording, so Stop can still save it.
    get recording() {
        return this.state.phase === 'recording' || (this.state.phase !== 'idle' && !this.busy);
    }

    get busy() {
        return ['starting', 'stopping'].includes(this.state.phase) &&
            GLib.file_test(`/proc/${this.state.pid}`, GLib.FileTest.EXISTS);
    }

    // Seconds since the current call started.
    get elapsed() {
        const started = Date.parse(this.state.call?.started ?? '');
        return isNaN(started) ? 0 : Math.max(0, Math.floor((Date.now() - started) / 1000));
    }

    start(preset, name) {
        const args = ['start', '--preset', preset];
        if (name)
            args.push('--', name);
        return this._run(args);
    }

    stop() {
        return this._run(['stop']);
    }

    retry(folder) {
        return this._run(['process', '--quiet', folder]);
    }

    async loadPresets() {
        this.presets = JSON.parse(await this._run(['presets', '--json']));
        return this.presets;
    }

    destroy() {
        this._monitor.disconnect(this._monitorId);
        this._monitor.cancel();
        this._cancellable.cancel();
        this._onChange = null;
    }

    _read() {
        try {
            const [, data] = this._file.load_contents(null);
            this.state = JSON.parse(new TextDecoder().decode(data));
        } catch {
            // Not written yet.
        }
        this._onChange?.();
    }

    _run(args) {
        return new Promise((resolve, reject) => {
            const proc = Gio.Subprocess.new([this._callrec, ...args],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
            // Cancelling only stops listening; a call that is starting still starts.
            proc.communicate_utf8_async(null, this._cancellable, (source, result) => {
                try {
                    const [, stdout, stderr] = source.communicate_utf8_finish(result);
                    if (source.get_successful())
                        resolve(stdout.trim());
                    else
                        reject(new Error(stderr.trim() || 'callrec failed'));
                } catch (e) {
                    reject(e);
                }
            });
        });
    }
}
