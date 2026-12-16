"""Build static guidance audio on Windows x64. Only --fetch uses the network."""
import hashlib
import json
import subprocess
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CACHE = ROOT / "node_modules/.cache/guidance"
OUT = ROOT / "public/guidance"
VOICE = "en_US-ljspeech-medium.onnx"
BASE = ("https://huggingface.co/rhasspy/piper-voices/resolve/"
        "58a8b9408e89ae616f72cdef2df05ebce43aa58d/en/en_US/ljspeech/medium/")
ZIP = "piper_windows_amd64.zip"
FILES = {
    ZIP: ("https://github.com/rhasspy/piper/releases/download/2023.11.14-2/" + ZIP,
          "f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea"),
    VOICE: (BASE + VOICE, "6f52a751e2349abe7a76735eb09dc1875298c77ea2342ffd2fef79ff81b87f22"),
    VOICE + ".json": (BASE + VOICE + ".json",
                      "141d612cc0a95ed7efc1ca936b845c2364967f2e9217c5dbfcf69fc4d6c65860"),
}

CACHE.mkdir(parents=True, exist_ok=True)
for name, (url, digest) in FILES.items():
    path = CACHE / name
    if "--fetch" in sys.argv and not path.exists():
        subprocess.run(["curl.exe", "-q", "-fsSL", "--retry", "2", url, "-o", path], check=True)
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        sys.exit(f"Missing or invalid {path}. Remove invalid download and run with --fetch.")
if "--fetch" in sys.argv:
    sys.exit(0)

with zipfile.ZipFile(CACHE / ZIP) as archive:
    archive.extractall(CACHE)

phrases = json.loads((HERE / "phrases.json").read_text(encoding="utf-8"))
jobs = []
for key, phrase in phrases.items():
    wav = CACHE / (key + ".wav")
    wav.unlink(missing_ok=True)
    jobs.append(json.dumps({"text": phrase, "output_file": wav.name}))
subprocess.run([CACHE / "piper/piper.exe", "-m", VOICE, "--json-input", "-q",
                "--sentence_silence", "0.16", "--length_scale", "1.05"],
               cwd=CACHE, input="\n".join(jobs) + "\n", text=True, check=True)
OUT.mkdir(parents=True, exist_ok=True)
print("ID WAV_bytes MP3_bytes")
for key in phrases:
    wav = CACHE / (key + ".wav")
    mp3 = OUT / (key + ".mp3")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav,
                    "-map_metadata", "-1", "-af", "loudnorm=I=-18:TP=-2:LRA=7",
                    "-ac", "1", "-ar", "22050", "-c:a", "libmp3lame", "-b:a", "64k",
                    mp3], check=True)
    print(key, wav.stat().st_size, mp3.stat().st_size)
