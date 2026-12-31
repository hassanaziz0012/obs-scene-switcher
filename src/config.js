import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

export class ConfigManager {
    constructor(extensionPath) {
        this._extensionPath = extensionPath;
        this._address = 'localhost:4455';
        this._password = '';
        this._autoDnd = true;
        this._meetReminder = true;
    }

    load() {
        // Search candidate paths for .env
        const candidatePaths = [
            GLib.build_filenamev([this._extensionPath, '.env']),
            GLib.build_filenamev([GLib.get_home_dir(), '.config', 'obs-scene-switcher', '.env']),
            GLib.build_filenamev([GLib.get_home_dir(), 'Desktop', 'programming', 'obs-scene-switcher', '.env']),
        ];

        let content = null;
        for (const filePath of candidatePaths) {
            const file = Gio.File.new_for_path(filePath);
            if (file.query_exists(null)) {
                try {
                    const [, data] = file.load_contents(null);
                    content = new TextDecoder('utf-8').decode(data);
                    break;
                } catch (e) {
                    console.warn(`[OBS-Switcher] Error reading .env from ${filePath}: ${e}`);
                }
            }
        }

        if (content) {
            this._parseEnv(content);
        }
    }

    _parseEnv(content) {
        const lines = content.split(/\r?\n/);
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) {
                continue;
            }

            const eqIndex = trimmed.indexOf('=');
            if (eqIndex === -1) {
                continue;
            }

            const key = trimmed.substring(0, eqIndex).trim();
            let value = trimmed.substring(eqIndex + 1).trim();

            // Strip surrounding quotes
            if (
                (value.startsWith('"') && value.endsWith('"')) ||
                (value.startsWith("'") && value.endsWith("'"))
            ) {
                value = value.substring(1, value.length - 1);
            }

            if (key === 'WS_ADDRESS') {
                this._address = value;
            } else if (key === 'WS_PASSWORD') {
                this._password = value;
            } else if (key === 'AUTO_DND') {
                this._autoDnd = value.toLowerCase() !== 'false' && value !== '0';
            } else if (key === 'MEET_REMINDER') {
                this._meetReminder = value.toLowerCase() !== 'false' && value !== '0';
            }
        }
    }

    get address() {
        return this._address || 'localhost:4455';
    }

    get password() {
        return this._password || '';
    }

    get autoDnd() {
        return this._autoDnd !== false;
    }

    get meetReminder() {
        return this._meetReminder;
    }

    getWebSocketUrl() {
        return `obsws://${this.address}/${this.password}`;
    }
}
