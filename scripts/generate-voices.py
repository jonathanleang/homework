#!/usr/bin/env python3
"""Generate the pre-built neural voice packs for the letter games.

Reads YEAR2_WORDS / PRAISES from src/lib/letterHelpers.js and the PACKS word
lists from src/lib/WordMissingLetterGame.svelte, then synthesises every clip
with Microsoft Edge neural TTS (edge_tts) into public/audio/voice/<voice>/.

Usage:
    /tmp/tts-venv/bin/python scripts/generate-voices.py

Re-running skips clips that already exist and are non-empty.
"""

import asyncio
import re
import string
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parents[1]
HELPERS_JS = ROOT / "src" / "lib" / "letterHelpers.js"
MISSING_LETTER_SVELTE = ROOT / "src" / "lib" / "WordMissingLetterGame.svelte"
OUT_DIR = ROOT / "public" / "audio" / "voice"

VOICES = {
    "maisie": "en-GB-MaisieNeural",  # British kid voice
    "libby": "en-GB-LibbyNeural",  # Warm British teacher voice
    "jenny": "en-US-JennyNeural",  # Warm US teacher voice
}

LETTER_RATE = "-5%"  # slightly slower so every letter name lands clearly

# Bare letters that neural voices mumble (e.g. "A" -> "uh") get a crisp,
# unambiguous spelling instead; everything else is "<Letter>." which the
# neural voices pronounce as the letter name.
LETTER_TEXT_OVERRIDES = {
    "a": "Ay.",
}

PHONICS = {
    "A": "A is for apple!",
    "B": "B is for bear!",
    "C": "C is for cat!",
    "D": "D is for dog!",
    "E": "E is for elephant!",
    "F": "F is for frog!",
    "G": "G is for grapes!",
    "H": "H is for hat!",
    "I": "I is for igloo!",
    "J": "J is for jam!",
    "K": "K is for kite!",
    "L": "L is for lion!",
    "M": "M is for moon!",
    "N": "N is for nest!",
    "O": "O is for ocean!",
    "P": "P is for panda!",
    "Q": "Q is for queen!",
    "R": "R is for rainbow!",
    "S": "S is for sun!",
    "T": "T is for tree!",
    "U": "U is for umbrella!",
    "V": "V is for van!",
    "W": "W is for whale!",
    "X": "X is for xylophone!",
    "Y": "Y is for yo-yo!",
    "Z": "Z is for zebra!",
}

CUES = {
    "watch": "Watch how to draw!",
    "start": "Start at the blue dot!",
    "try": "Nice try! Follow the blue dot.",
    "new_word": "Let's write a new word!",
}

MIN_BYTES = 500
MAX_ATTEMPTS = 4
CONCURRENCY = 6


def extract_js_string_array(source: str, name: str) -> list[str]:
    """Pull the single-quoted strings out of `export const <name> = [...]`."""
    m = re.search(rf"export const {name}\s*=\s*\[(.*?)\]", source, re.S)
    if not m:
        raise SystemExit(f"could not find `export const {name}` in {HELPERS_JS}")
    return re.findall(r"'([^']+)'", m.group(1))


def build_clip_list() -> list[tuple[str, str, str]]:
    """Return (clip_name, text, rate) for every clip, shared by all voices."""
    helpers_src = HELPERS_JS.read_text(encoding="utf-8")
    svelte_src = MISSING_LETTER_SVELTE.read_text(encoding="utf-8")

    year2_words = extract_js_string_array(helpers_src, "YEAR2_WORDS")
    praises = extract_js_string_array(helpers_src, "PRAISES")
    if len(praises) != 7:
        raise SystemExit(f"expected 7 PRAISES, found {len(praises)}")

    # Every { w: 'word', e: 'emoji' } entry in the PACKS definition.
    pack_words = re.findall(r"\{\s*w:\s*'([a-z]+)'", svelte_src)
    if not pack_words:
        raise SystemExit("no PACKS words found in WordMissingLetterGame.svelte")

    words = sorted({w.lower() for w in year2_words + pack_words})

    clips: list[tuple[str, str, str]] = []
    for ch in string.ascii_lowercase:
        text = LETTER_TEXT_OVERRIDES.get(ch, f"{ch.upper()}.")
        clips.append((f"letter_{ch}", text, LETTER_RATE))
    for ch in string.ascii_lowercase:
        clips.append((f"phonics_{ch}", PHONICS[ch.upper()], "+0%"))
    for w in words:
        clips.append((f"word_{w}", w, "+0%"))
    for i, praise in enumerate(praises):
        clips.append((f"praise_{i}", praise, "+0%"))
    clips.append(("praise_best", "New best time! Amazing!", "+0%"))
    for cue_id, text in CUES.items():
        clips.append((f"cue_{cue_id}", text, "+0%"))
    return clips


async def synthesize(sem: asyncio.Semaphore, voice_id: str, voice_name: str,
                     name: str, text: str, rate: str) -> tuple[Path, bool]:
    """Generate one clip; returns (path, skipped). Retries transient errors."""
    path = OUT_DIR / voice_id / f"{name}.mp3"
    if path.exists() and path.stat().st_size > MIN_BYTES:
        return path, True
    async with sem:
        for attempt in range(MAX_ATTEMPTS):
            try:
                await edge_tts.Communicate(text, voice_name, rate=rate).save(str(path))
                if path.exists() and path.stat().st_size > MIN_BYTES:
                    return path, False
                raise RuntimeError(f"{path.name} is only {path.stat().st_size if path.exists() else 0} bytes")
            except Exception:
                if attempt == MAX_ATTEMPTS - 1:
                    raise
                await asyncio.sleep(1.5 * (attempt + 1))
    return path, False  # unreachable, keeps type-checkers happy


async def main() -> None:
    clips = build_clip_list()
    for voice_id in VOICES:
        (OUT_DIR / voice_id).mkdir(parents=True, exist_ok=True)

    sem = asyncio.Semaphore(CONCURRENCY)
    jobs = [
        synthesize(sem, voice_id, voice_name, name, text, rate)
        for voice_id, voice_name in VOICES.items()
        for name, text, rate in clips
    ]
    total = len(jobs)
    print(f"generating {total} clips ({len(clips)} per voice x {len(VOICES)} voices)…")

    done = 0
    skipped = 0
    for fut in asyncio.as_completed(jobs):
        _, was_skipped = await fut
        done += 1
        skipped += 1 if was_skipped else 0
        if done % 30 == 0 or done == total:
            print(f"  {done}/{total} clips done ({skipped} already existed)")

    # Verify every expected clip exists and is non-trivial.
    missing = []
    for voice_id in VOICES:
        for name, _, _ in clips:
            path = OUT_DIR / voice_id / f"{name}.mp3"
            if not path.exists() or path.stat().st_size <= MIN_BYTES:
                missing.append(str(path.relative_to(ROOT)))
    if missing:
        raise SystemExit("missing/too-small clips:\n  " + "\n  ".join(missing))

    files = sorted(OUT_DIR.rglob("*.mp3"))
    total_bytes = sum(f.stat().st_size for f in files)
    print(f"OK: {len(files)} clips, {total_bytes / (1024 * 1024):.1f} MB "
          f"({total_bytes} bytes) in {OUT_DIR.relative_to(ROOT)}/")


if __name__ == "__main__":
    if sys.version_info < (3, 9):
        raise SystemExit("python 3.9+ required")
    asyncio.run(main())
