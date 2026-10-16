import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export class ObsClient {
    constructor(configManager) {
        this._config = configManager;
        this._obsCmdPath = GLib.find_program_in_path('obs-cmd') || 'obs-cmd';
    }

    async _runCommand(args, cancellable = null) {
        this._config.load(); // Refresh .env config if modified
        const wsUrl = this._config.getWebSocketUrl();
        const fullArgs = [this._obsCmdPath, '-w', wsUrl, ...args];

        return new Promise((resolve, reject) => {
            try {
                const proc = new Gio.Subprocess({
                    argv: fullArgs,
                    flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
                });

                proc.init(cancellable);

                proc.communicate_utf8_async(null, cancellable, (procObj, res) => {
                    try {
                        const [, stdout, stderr] = procObj.communicate_utf8_finish(res);
                        const exitCode = procObj.get_exit_status();
                        if (procObj.get_if_exited() && exitCode === 0) {
                            resolve(stdout ? stdout.trim() : '');
                        } else {
                            const errMessage = (stderr || stdout || `Process exited with code ${exitCode}`).trim();
                            reject(new Error(errMessage));
                        }
                    } catch (e) {
                        reject(e);
                    }
                });
            } catch (err) {
                reject(err);
            }
        });
    }

    async isObsRunning(cancellable = null) {
        return new Promise((resolve) => {
            try {
                const proc = new Gio.Subprocess({
                    argv: ['pgrep', '-x', 'obs'],
                    flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
                });

                proc.init(cancellable);

                proc.communicate_utf8_async(null, cancellable, (procObj, res) => {
                    try {
                        const [, stdout] = procObj.communicate_utf8_finish(res);
                        const isSuccess = procObj.get_if_exited() && procObj.get_exit_status() === 0;
                        resolve(isSuccess && stdout.trim().length > 0);
                    } catch {
                        resolve(false);
                    }
                });
            } catch {
                resolve(false);
            }
        });
    }

    async getCurrentScene(cancellable = null) {
        try {
            const output = await this._runCommand(['scene', 'current'], cancellable);
            if (!output) return null;

            const lines = output.split(/\r?\n/);
            for (let line of lines) {
                line = line.trim();
                if (line.toLowerCase().startsWith('current scene:')) {
                    return line.substring('current scene:'.length).trim();
                }
            }

            // Fallback: return last non-command line
            for (let i = lines.length - 1; i >= 0; i--) {
                const line = lines[i].trim();
                if (line && !line.startsWith('Executing:')) {
                    return line;
                }
            }
            return null;
        } catch (e) {
            console.warn(`[OBS-Switcher] Failed to get current scene: ${e.message}`);
            return null;
        }
    }

    async getSceneList(cancellable = null) {
        try {
            const output = await this._runCommand(['scene', 'list'], cancellable);
            if (!output) {
                return [];
            }

            const lines = output.split(/\r?\n/);
            const scenes = [];
            for (let line of lines) {
                line = line.trim();
                if (
                    !line ||
                    line.startsWith('Executing:') ||
                    line.toLowerCase().startsWith('available scenes:')
                ) {
                    continue;
                }

                // Strip leading bullet points or numbering if any
                line = line.replace(/^[\*\-\•\d+\.]\s*/, '').trim();

                // Strip surrounding quotes
                if (
                    (line.startsWith('"') && line.endsWith('"')) ||
                    (line.startsWith("'") && line.endsWith("'"))
                ) {
                    line = line.substring(1, line.length - 1);
                }

                if (line && !scenes.includes(line)) {
                    scenes.push(line);
                }
            }
            return scenes;
        } catch (e) {
            console.warn(`[OBS-Switcher] Failed to get scene list: ${e.message}`);
            return [];
        }
    }

    async switchScene(sceneName, cancellable = null) {
        try {
            await this._runCommand(['scene', 'switch', sceneName], cancellable);
            return true;
        } catch (e) {
            console.error(`[OBS-Switcher] Failed to switch scene to "${sceneName}": ${e.message}`);
            return false;
        }
    }

    async getRecordingStatus(cancellable = null) {
        try {
            const output = await this._runCommand(['recording', 'status'], cancellable);
            const lines = output.split(/\r?\n/);

            let active = false;
            let paused = false;
            let timecode = null;

            for (let line of lines) {
                const trimmed = line.trim();
                const lower = trimmed.toLowerCase();
                if (lower.startsWith('active:')) {
                    active = lower.includes('true');
                } else if (lower.startsWith('paused:')) {
                    paused = lower.includes('true');
                } else if (lower.startsWith('timecode:')) {
                    timecode = trimmed.substring('timecode:'.length).trim();
                }
            }

            return {
                active,
                paused,
                timecode,
                raw: output,
            };
        } catch (e) {
            return {
                active: false,
                paused: false,
                timecode: null,
                raw: e.message,
            };
        }
    }

    async startRecording(cancellable = null) {
        try {
            await this._runCommand(['recording', 'start'], cancellable);
            return true;
        } catch (e) {
            console.error(`[OBS-Switcher] Failed to start recording: ${e.message}`);
            return false;
        }
    }

    async stopRecording(cancellable = null) {
        try {
            await this._runCommand(['recording', 'stop'], cancellable);
            return true;
        } catch (e) {
            console.error(`[OBS-Switcher] Failed to stop recording: ${e.message}`);
            return false;
        }
    }

    async pauseRecording(cancellable = null) {
        try {
            await this._runCommand(['recording', 'pause'], cancellable);
            return true;
        } catch (e) {
            console.error(`[OBS-Switcher] Failed to pause recording: ${e.message}`);
            return false;
        }
    }

    async resumeRecording(cancellable = null) {
        try {
            await this._runCommand(['recording', 'resume'], cancellable);
            return true;
        } catch (e) {
            console.error(`[OBS-Switcher] Failed to resume recording: ${e.message}`);
            return false;
        }
    }

    async getRecordDirectory(cancellable = null) {
        try {
            const output = await this._runCommand(['record-directory', 'get'], cancellable);
            if (!output) return null;

            const lines = output.split(/\r?\n/);
            for (let line of lines) {
                line = line.trim();
                if (line.toLowerCase().startsWith('current record directory:')) {
                    return line.substring('current record directory:'.length).trim();
                }
            }
            return null;
        } catch (e) {
            console.warn(`[OBS-Switcher] Failed to get record directory: ${e.message}`);
            return null;
        }
    }
}
