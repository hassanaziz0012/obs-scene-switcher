"""Turns a finished recording into a transcript and screenshots."""
import bisect
import difflib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

RATE = 16000
WINDOW = 0.1  # seconds per loudness reading
# Silence put between pieces of speech in the audio that gets transcribed. Below about
# 1.5 s, Whisper runs neighbouring pieces together and its word times drift by seconds.
GAP = 2.0
# The transcriber gets speech only, so this many seconds of it without a word means words were lost.
LONGEST_UNTRANSCRIBED = 120.0


class MediaError(Exception):
    pass


def run(argv, **kwargs):
    result = subprocess.run(argv, capture_output=True, **kwargs)
    if result.returncode:
        error = result.stderr if isinstance(result.stderr, str) else result.stderr.decode(errors="replace")
        output = result.stdout if isinstance(result.stdout, str) else ""
        tail = [l for l in (error or output).strip().splitlines() if l.strip()]
        raise MediaError(f"{Path(argv[0]).name}: {tail[-1] if tail else 'failed'}")
    return result.stdout


def duration(video):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)], text=True)
    try:
        return float(out.strip())
    except ValueError:
        # A recording cut off by a crash has no duration in its header.
        out = run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "packet=pts_time",
                   "-of", "csv=p=0", str(video)], text=True)
        times = [float(t.strip(",")) for t in out.split() if t.strip(",") not in ("", "N/A")]
        return max(times, default=0.0)


def clock(seconds, sep=":"):
    s = int(seconds)
    return sep.join(f"{n:02d}" for n in (s // 3600, s % 3600 // 60, s % 60))


# --- speech ---------------------------------------------------------------

def loudness(audio):
    """RMS level in dB for each WINDOW of a 16 kHz mono file."""
    out = run(["ffmpeg", "-v", "error", "-i", str(audio), "-af",
               f"asetnsamples={int(RATE * WINDOW)},astats=metadata=1:reset=1,"
               "ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-", "-f", "null", "-"], text=True)
    levels = []
    for value in re.findall(r"RMS_level=(\S+)", out):
        level = float(value) if value not in ("-inf", "nan", "-nan") else -120.0
        levels.append(max(level, -120.0))
    return levels


def speech_intervals(levels, pad=0.3, join=1.0, shortest=0.3):
    """Start and end of each stretch that is clearly louder than the track's own background noise."""
    if not levels:
        return []
    audible = sorted(l for l in levels if l > -90)
    if not audible:
        return []
    floor = audible[len(audible) // 10]
    threshold = min(max(floor + 8, -55), -38)
    intervals = []
    start = None
    for i, level in enumerate([*levels, -120.0]):
        if level > threshold and start is None:
            start = i
        elif level <= threshold and start is not None:
            a, b = start * WINDOW, i * WINDOW
            start = None
            if intervals and a - intervals[-1][1] <= join:
                intervals[-1][1] = b
            else:
                intervals.append([a, b])
    total = len(levels) * WINDOW
    padded = []
    for a, b in intervals:
        if b - a < shortest:
            continue
        a, b = max(0.0, a - pad), min(total, b + pad)
        if padded and a <= padded[-1][1]:
            padded[-1][1] = b
        else:
            padded.append([a, b])
    return padded


def cut_speech(wav, intervals, target):
    """Write only the speech, and return where each piece starts: [(start in target, start in call, length)]."""
    size = os.path.getsize(wav)
    pieces, position = [], 0.0
    raw = target.with_suffix(".raw")
    with open(wav, "rb") as source, open(raw, "wb") as out:
        for a, b in intervals:
            if pieces:
                out.write(b"\0\0" * int(GAP * RATE))
                position += int(GAP * RATE) / RATE
            first, last = int(a * RATE) * 2, min(int(b * RATE) * 2, size)
            source.seek(first)
            out.write(source.read(last - first))
            length = (last - first) / 2 / RATE
            pieces.append((position, first / 2 / RATE, length))
            position += length
    run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", str(raw), str(target)])
    raw.unlink()
    return pieces


def nearest_piece(t, pieces):
    """The piece that holds t. A time in the silence between two pieces goes to the closer one."""
    i = max(0, bisect.bisect_right([p[0] for p in pieces], t + 0.001) - 1)
    if i + 1 < len(pieces) and pieces[i + 1][0] - t < t - (pieces[i][0] + pieces[i][2]):
        i += 1
    return i


def to_call_time(t, pieces):
    i = nearest_piece(t, pieces)
    start, original, length = pieces[i]
    return original + min(max(t - start, 0.0), length), i


def longest_overlap(a, b, pieces):
    """The piece that shares the most time with a to b."""
    first, last = nearest_piece(a, pieces), nearest_piece(b, pieces)
    return max(range(first, last + 1),
               key=lambda i: min(b, pieces[i][0] + pieces[i][2]) - max(a, pieces[i][0]))


def parse_srt(path):
    if not path.exists():
        return []
    def seconds(value):
        h, m, s = value.replace(",", ".").split(":")
        return int(h) * 3600 + int(m) * 60 + float(s)
    entries = []
    for block in re.split(r"\n\s*\n", path.read_text(encoding="utf-8").strip()):
        found = re.search(r"([\d:,.]+) --> ([\d:,.]+)\n(.*)", block, re.S)
        if found and found.group(3).strip():
            entries.append((seconds(found.group(1)), seconds(found.group(2)), " ".join(found.group(3).split())))
    return entries


def untranscribed(segments, pieces, longest=LONGEST_UNTRANSCRIBED):
    """Stretches of the call, as (start, end), whose speech has no text at all."""
    total = pieces[-1][0] + pieces[-1][2]
    gaps, done = [], 0.0
    for a, b in [*sorted((s[0], s[1]) for s in segments), (total, total)]:
        if a - done > longest:
            gaps.append((to_call_time(done, pieces)[0], to_call_time(a, pieces)[0]))
        done = max(done, b)
    return gaps


def place(segments, words, pieces):
    """Move transcript times back to call time.

    A segment can run across two pieces that were minutes apart in the call, so it
    is split wherever its words land in different pieces.
    """
    result = []
    starts = [w[0] for w in words]
    for a, b, text in segments:
        inside = words[bisect.bisect_left(starts, a - 0.05):bisect.bisect_left(starts, b - 0.01)]
        tokens = text.split()
        if len(inside) == len(tokens) and tokens:
            groups = []
            for token, (wa, wb, _) in zip(tokens, inside):
                start, piece = to_call_time((wa + min(wb, wa + 0.2)) / 2, pieces)
                if groups and groups[-1]["piece"] == piece:
                    groups[-1]["words"].append(token)
                    groups[-1]["last"] = wb
                else:
                    groups.append({"piece": piece, "first": wa, "last": wb, "words": [token]})
            for g in groups:
                original, length, at = pieces[g["piece"]][1], pieces[g["piece"]][2], pieces[g["piece"]][0]
                clamp = lambda t: original + min(max(t - at, 0.0), length)
                result.append({"start": clamp(g["first"]), "end": clamp(g["last"]), "text": " ".join(g["words"])})
        else:
            at, original, length = pieces[longest_overlap(a, b, pieces)]
            clamp = lambda t: original + min(max(t - at, 0.0), length)
            result.append({"start": clamp(a), "end": clamp(b), "text": text})
    # Whisper's times drift, so real words can land just outside their piece and end up with
    # no length. Never drop them for that: it loses whole sentences.
    for line in result:
        line["end"] = max(line["end"], line["start"] + 0.1)
    return result


def transcribe_track(video, stream, work, command):
    wav = work / f"track{stream}.pcm"
    flac = work / f"track{stream}.flac"
    run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-map", f"0:a:{stream}", "-ar", str(RATE), "-ac", "1",
         "-f", "s16le", str(wav)])
    probe = work / f"track{stream}.wav"
    run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", str(wav), str(probe)])
    intervals = speech_intervals(loudness(probe))
    probe.unlink()
    if not intervals:
        wav.unlink()
        return [], []
    pieces = cut_speech(wav, intervals, flac)
    wav.unlink()
    srt = work / f"track{stream}.srt"
    argv = [a.format(audio=str(flac), srt=str(srt)) for a in command]
    argv[0] = shutil.which(argv[0]) or argv[0]
    try:
        run(argv, text=True, timeout=3600)
    except FileNotFoundError:
        raise MediaError(f"{command[0]} is not installed")
    if not srt.exists():
        raise MediaError(f"{command[0]} finished but wrote no transcript")
    segments = parse_srt(srt)
    lines = place(segments, parse_srt(srt.with_name(srt.stem + "-1word.srt")), pieces)
    return lines, untranscribed(segments, pieces)


def _plain(text):
    return re.sub(r"[^\w\s]", "", text.lower()).split()


def drop_echo(me, them):
    """Without headphones the mic also hears the others. Drop lines of mine that repeat theirs."""
    kept = []
    for line in me:
        words = _plain(line["text"])
        nearby = [w for t in them if t["start"] < line["end"] + 1.5 and t["end"] > line["start"] - 1.5
                  for w in _plain(t["text"])]
        if len(words) >= 4 and nearby:
            match = difflib.SequenceMatcher(None, words, nearby, autojunk=False)
            if sum(b.size for b in match.get_matching_blocks()) / len(words) >= 0.8:
                continue
        kept.append(line)
    return kept


def merge(me, them):
    lines = sorted([{**l, "speaker": "Me"} for l in drop_echo(me, them)] +
                   [{**l, "speaker": "Them"} for l in them], key=lambda l: l["start"])
    return lines


def paragraphs(lines, pause=2.5, longest=45):
    """Join neighbouring lines by one speaker into readable paragraphs."""
    out = []
    for line in lines:
        last = out[-1] if out else None
        if (last and last["speaker"] == line["speaker"] and line["start"] - last["end"] <= pause
                and line["end"] - last["start"] <= longest):
            last["text"] += " " + line["text"]
            last["end"] = max(last["end"], line["end"])
        else:
            out.append(dict(line))
    return out


def transcribe(video, folder, command, title, started):
    work = folder / ".work"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir()
    try:
        me, my_gaps = transcribe_track(video, 1, work, command)
        them, their_gaps = transcribe_track(video, 2, work, command)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    warnings = [f"The transcript may be missing speech: nothing for \"{speaker}\" from {clock(a)} to {clock(b)}."
                for speaker, gaps in (("Me", my_gaps), ("Them", their_gaps)) for a, b in gaps]
    lines = merge(me, them)
    for line in lines:
        line["start"], line["end"] = round(line["start"], 2), round(line["end"], 2)
    write(folder / "transcript.json", json.dumps(lines, indent=2, ensure_ascii=False))
    body = "\n\n".join(f"**[{clock(p['start'])}] {p['speaker']}:** {p['text']}" for p in paragraphs(lines))
    write(folder / "transcript.md",
          f"# {title}\n\n{started}. Times are positions in the recording. The text is machine-made, so names and "
          f"numbers can be wrong.\n\n{''.join(f'**Warning:** {w}' + chr(10) * 2 for w in warnings)}"
          f"{body or 'No speech was found in this recording.'}\n")
    return len(lines), warnings


def write(path, text):
    temporary = path.with_name(f".{path.name}.tmp")
    temporary.write_text(text, encoding="utf-8")
    temporary.replace(path)


# --- screenshots ----------------------------------------------------------

THUMB = (128, 72)


def changed(a, b, after=None):
    """Share of the picture that differs, from 0 to 1.

    With `after`, the picture that follows b, only parts that then stay still count.
    That finds a new slide but ignores people moving on camera.
    """
    if a == b:
        return 0.0
    if after is None:
        return sum(1 for x, y in zip(a, b) if abs(x - y) > 24) / len(a)
    return sum(1 for x, y, z in zip(a, b, after) if abs(x - y) > 24 and abs(y - z) < 8) / len(a)


def pick_frames(thumbs, min_gap=6.0, limit=60, threshold=0.01):
    """Choose times where the screen changed for good. thumbs: [(time, grey bytes)]"""
    picks = []  # (time, thumb, change)
    for i, (t, thumb) in enumerate(thumbs):
        change = 1.0
        if picks:
            if t - picks[-1][0] < min_gap:
                continue
            if i + 1 == len(thumbs):
                break  # nothing follows, so there is no telling whether it stayed
            after = thumbs[i + 1][1]
            change = changed(picks[-1][1], thumb, after)
            if change < threshold:
                continue
            # Skip pictures already saved, such as switching back to a tab.
            if any(changed(p[1], thumb, after) < threshold for p in picks[-20:-1]):
                continue
        picks.append((t, thumb, change))
    if len(picks) > limit:
        picks = sorted(sorted(picks, key=lambda p: p[2], reverse=True)[:limit])
    return [p[0] for p in picks]


def screenshots(video, folder, **options):
    """Only keyframes are decoded, which makes this quick even for long calls."""
    out = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time,flags",
               "-of", "csv=p=0", str(video)], text=True)
    times = [float(l.split(",")[0]) for l in out.splitlines() if "K" in l.split(",")[1] and l[0].isdigit()]
    w, h = THUMB
    raw = run(["ffmpeg", "-v", "error", "-skip_frame", "nokey", "-i", str(video), "-map", "0:v:0",
               "-fps_mode", "passthrough", "-vf", f"scale={w}:{h}:flags=area,format=gray", "-f", "rawvideo", "-"])
    size = w * h
    thumbs = [(t, raw[i * size:(i + 1) * size]) for i, t in enumerate(times[:len(raw) // size])]
    # A blank picture means no screen was shared yet.
    thumbs = [(t, p) for t, p in thumbs if max(p) - min(p) > 8]

    fresh = folder / ".frames.new"
    shutil.rmtree(fresh, ignore_errors=True)
    fresh.mkdir()
    for t in pick_frames(thumbs, **options):
        run(["ffmpeg", "-v", "error", "-ss", f"{max(t - 0.02, 0):.3f}", "-i", str(video), "-frames:v", "1",
             "-q:v", "3", str(fresh / f"{clock(t, '-')}.jpg")])
    frames = folder / "frames"
    shutil.rmtree(frames, ignore_errors=True)
    fresh.rename(frames)
    return len(list(frames.iterdir()))
