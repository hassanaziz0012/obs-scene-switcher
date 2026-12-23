"""Everything that touches OBS: its files, its process and its WebSocket."""
import json
import os
import re
import signal
import subprocess
import time
import uuid
from pathlib import Path

NAME = "Calls"  # the OBS profile and the scene collection
SCREEN = "Call Screen"
OBS_DIR = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "obs-studio"


class ObsError(Exception):
    pass


def socket_config():
    path = OBS_DIR / "plugin_config/obs-websocket/config.json"
    try:
        config = json.loads(path.read_text())
    except (OSError, ValueError):
        raise ObsError("OBS WebSocket is not set up. In OBS, open Tools > WebSocket Server Settings and enable it.")
    if not config.get("server_enabled"):
        raise ObsError("The OBS WebSocket server is off. Turn it on in Tools > WebSocket Server Settings.")
    return config


def cmd(*args, timeout=20):
    """Run obs-cmd. The password goes through the environment, so `ps` never shows it."""
    config = socket_config()
    password = config.get("server_password", "") if config.get("auth_required") else ""
    url = f"obsws://localhost:{config.get('server_port', 4455)}/{password}"
    try:
        result = subprocess.run(["obs-cmd", *args], capture_output=True, text=True, timeout=timeout,
                                env={**os.environ, "OBS_WEBSOCKET_URL": url})
    except FileNotFoundError:
        raise ObsError("obs-cmd is not installed.")
    except subprocess.TimeoutExpired:
        raise ObsError(f"OBS did not answer `{args[0]} {args[1]}`.")
    if result.returncode:
        message = (result.stderr or result.stdout).strip()
        if password:
            message = message.replace(password, "***")
        raise ObsError(message.splitlines()[-1] if message else f"obs-cmd {args[0]} failed")
    return result.stdout


def pid():
    out = subprocess.run(["pgrep", "-x", "-u", str(os.getuid()), "obs"], capture_output=True, text=True).stdout.split()
    return int(out[0]) if out else None


def ready():
    try:
        cmd("recording", "status", timeout=5)
        return True
    except ObsError:
        return False


def wait_for(check, seconds, step=0.3):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if check():
            return True
        time.sleep(step)
    return bool(check())


def recording():
    out = cmd("recording", "status")
    return bool(re.search(r"^\s*active:\s*true", out, re.I | re.M))


def streaming():
    return bool(re.search(r"active:\s*true", cmd("streaming", "status"), re.I))


def current(kind):
    """The active profile or scene collection."""
    lines = [l.strip() for l in cmd(kind, "current").splitlines() if l.strip() and not l.startswith("Executing")]
    if not lines:
        raise ObsError(f"Could not read the active OBS {kind}.")
    return lines[-1].split(":", 1)[-1].strip().strip('"')


def saved_selection():
    """The profile and collection OBS will open with, read from its settings while it is closed."""
    text = (OBS_DIR / "user.ini").read_text() if (OBS_DIR / "user.ini").exists() else ""
    def get(key):
        found = re.search(rf"^{key}=(.*)$", text, re.M)
        return found.group(1) if found else "Untitled"
    return get("Profile"), get("SceneCollection")


def save_selection(profile, collection):
    """Make OBS open with these next time, while it is closed. Changes nothing else in its settings.

    Switching back inside OBS instead would load those scenes, which turns the cameras on.
    """
    path = OBS_DIR / "user.ini"
    text = path.read_text()
    profile_dir = next((p.parent.name for p in (OBS_DIR / "basic/profiles").glob("*/basic.ini")
                        if re.search(rf"^Name={re.escape(profile)}$", p.read_text(), re.M)), profile)
    scene_file = f"{collection}.json"
    for candidate in (OBS_DIR / "basic/scenes").glob("*.json"):
        try:
            if json.loads(candidate.read_text()).get("name") == collection:
                scene_file = candidate.name
        except ValueError:
            continue
    for key, value in (("Profile", profile), ("ProfileDir", profile_dir),
                       ("SceneCollection", collection), ("SceneCollectionFile", scene_file)):
        text = re.sub(rf"^{key}=.*$", lambda _: f"{key}={value}", text, flags=re.M)
    temporary = path.with_name("user.ini.callrec")
    temporary.write_text(text)
    temporary.replace(path)


def select(profile, collection):
    if current("scene-collection") != collection:
        cmd("scene-collection", "switch", collection, timeout=40)
        if not wait_for(lambda: current("scene-collection") == collection, 20):
            raise ObsError(f"OBS did not switch to the {collection} scenes.")
        time.sleep(1)
    if current("profile") != profile:
        cmd("profile", "switch", profile, timeout=40)
        if not wait_for(lambda: current("profile") == profile, 20):
            raise ObsError(f"OBS did not switch to the {profile} profile.")
        time.sleep(1)


def launch(profile, collection):
    # After a crash OBS opens a dialog about Safe Mode and does nothing until it is
    # answered. Its marker files are stale when no OBS is running.
    for marker in (OBS_DIR / ".sentinel").glob("run_*"):
        marker.unlink()
    env = {k: v for k, v in os.environ.items() if k != "OBS_WEBSOCKET_URL"}
    process = subprocess.Popen(["obs", "--profile", profile, "--collection", collection, "--minimize-to-tray",
                      "--disable-missing-files-check"],
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     start_new_session=True, env=env)
    if not wait_for(ready, 30):
        process.terminate()
        raise ObsError("OBS opened but did not answer. Look for a dialog waiting in OBS.")


def quit_obs():
    """Close OBS the same way closing its window does."""
    running = pid()
    if running:
        os.kill(running, signal.SIGINT)
        return wait_for(lambda: pid() is None, 20)
    return True


def screen_ready():
    """False until a screen was picked in GNOME's sharing dialog."""
    target = Path(os.environ.get("XDG_RUNTIME_DIR", "/tmp")) / f"callrec-{uuid.uuid4().hex}.png"
    try:
        cmd("save-screenshot", SCREEN, "png", str(target), timeout=8)
        return target.exists() and target.stat().st_size > 0
    except ObsError:
        return False
    finally:
        target.unlink(missing_ok=True)


def screen_live():
    """False once screen sharing has ended. OBS does not notice; it keeps recording the last picture."""
    try:
        nodes = json.loads(subprocess.run(["pw-dump"], capture_output=True, text=True, timeout=10).stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return True  # cannot tell, so do not raise a false alarm
    for node in nodes:
        info = node.get("info") or {}
        props = info.get("props") or {}
        if props.get("node.name") == "obs" and props.get("media.class") == "Stream/Input/Video":
            return info.get("state") == "running"
    return False


# --- one-time setup -------------------------------------------------------

def _encoder():
    """VAAPI if this machine can encode with it, else x264."""
    for device in sorted(Path("/dev/dri/by-path").glob("*-render")):
        test = subprocess.run(
            ["ffmpeg", "-v", "error", "-vaapi_device", str(device), "-f", "lavfi", "-i", "color=s=640x360:d=0.2",
             "-vf", "format=nv12,hwupload", "-c:v", "h264_vaapi", "-f", "null", "-"], capture_output=True)
        if test.returncode == 0:
            return "ffmpeg_vaapi_tex", {"vaapi_device": str(device), "rate_control": "CQP", "qp": 26, "keyint_sec": 5}
    return "obs_x264", {"rate_control": "CRF", "crf": 26, "preset": "veryfast", "keyint_sec": 5}


def _source(name, kind, settings, mixers, **extra):
    return {"name": name, "uuid": str(uuid.uuid4()), "id": kind, "versioned_id": kind, "settings": settings,
            "mixers": mixers, "sync": 0, "flags": 0, "volume": 1.0, "balance": 0.5, "enabled": True, "muted": False,
            "hotkeys": {}, "monitoring_type": 0, "private_settings": {}, **extra}


def installed():
    return ((OBS_DIR / "basic/profiles" / NAME / "basic.ini").exists()
            and (OBS_DIR / "basic/scenes" / f"{NAME}.json").exists())


def install(fps=10):
    """Create the Calls profile and scenes. Never touches any other profile or collection."""
    if installed():
        return False
    if pid():
        raise ObsError("Close OBS once, so the Calls profile can be added.")
    encoder, settings = _encoder()
    profile = OBS_DIR / "basic/profiles" / NAME
    profile.mkdir(parents=True, exist_ok=True)
    (profile / "recordEncoder.json").write_text(json.dumps(settings))
    videos = Path.home() / "Videos"
    (profile / "basic.ini").write_text(f"""[General]
Name={NAME}

[Output]
Mode=Advanced
FilenameFormatting=%CCYY-%MM-%DD %hh-%mm-%ss

[AdvOut]
RecType=Standard
RecFilePath={videos}
RecFormat2=mkv
RecEncoder={encoder}
RecAudioEncoder=ffmpeg_aac
RecTracks=7
Track1Bitrate=128
Track2Bitrate=96
Track3Bitrate=128
Track1Name=Mixed
Track2Name=Me
Track3Name=Them

[Video]
BaseCX=1920
BaseCY=1080
OutputCX=1920
OutputCY=1080
FPSType=1
FPSInt={fps}
ScaleType=bicubic
ColorFormat=NV12
ColorSpace=709
ColorRange=Partial

[Audio]
SampleRate=48000
ChannelSetup=Stereo
""")
    # Mixer bits: 1 = track 1 (mixed), 2 = track 2 (me), 4 = track 3 (them).
    screen = _source(SCREEN, "pipewire-screen-capture-source", {"ShowCursor": True}, 0)
    item = {"name": SCREEN, "source_uuid": screen["uuid"], "visible": True, "locked": False, "rot": 0.0,
            "align": 5, "bounds_type": 2, "bounds_align": 0, "id": 1, "pos": {"x": 0.0, "y": 0.0},
            "scale": {"x": 1.0, "y": 1.0}, "bounds": {"x": 1920.0, "y": 1080.0}}
    scene = _source("Call", "scene", {"id_counter": 1, "custom_size": False, "items": [item]}, 0)
    scenes = OBS_DIR / "basic/scenes" / f"{NAME}.json"
    scenes.parent.mkdir(parents=True, exist_ok=True)
    scenes.write_text(json.dumps({
        "name": NAME,
        "DesktopAudioDevice1": _source("Call Audio", "pulse_output_capture", {"device_id": "default"}, 5),
        "AuxAudioDevice1": _source("Microphone", "pulse_input_capture", {"device_id": "default"}, 3),
        "sources": [screen, scene],
        "scene_order": [{"name": "Call"}],
        "current_scene": "Call", "current_program_scene": "Call",
        "current_transition": "Cut", "transition_duration": 300, "transitions": [],
    }, indent=4))
    return True
