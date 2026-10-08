#!/usr/bin/env python3
"""Acquire pinned, unmodified shareware and GPL engine/source. Never run installers."""
import hashlib
import io
import gzip
from pathlib import Path
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public/doom"
PUBLIC.mkdir(parents=True, exist_ok=True)
TAG = "v0.0.2"
COMMIT = "3edb40afadefe6b2d2955e02fa83b74f1b89bc7f"


def fetch(url):
    with urllib.request.urlopen(url) as response:
        return response.read()


def verified(url, digest, name):
    data = fetch(url)
    assert hashlib.sha256(data).hexdigest() == digest, f"Hash mismatch: {name}"
    (PUBLIC / name).write_bytes(data)
    return data


for name, digest in [
    ("wasmdoom.wasm", "caa3d9152830738325d0b0b2b1448c4cef25edeed1e3a5f979f6c7bbfada1683"),
    ("wasmdoom.music.wasm", "09f1c044366c65fb3981906854951b5efb076018274d7589fe4edbf6d67de338"),
]:
    verified(f"https://github.com/theMagicalKarp/wasmdoom/releases/download/{TAG}/{name}", digest, name)

archive = verified(
    "https://ftp.fu-berlin.de/pc/games/idgames/idstuff/doom/doom19s.zip",
    "cacf0142b31ca1af00796b4a0339e07992ac5f21bc3f81e7532fe1b5e1b486e6",
    "doom19s.zip",
)
with zipfile.ZipFile(io.BytesIO(archive)) as outer:
    installer = outer.read("DOOMS_19.1") + outer.read("DOOMS_19.2")
with zipfile.ZipFile(io.BytesIO(installer)) as inner:
    wad = inner.read("DOOM1.WAD")
assert len(wad) == 4196020 and hashlib.md5(wad).hexdigest() == "f0cefca49926d00903cf57551d901abe"
(PUBLIC / "DOOM1.WAD").write_bytes(wad)

# Complete corresponding engine/host source, excluding all unrelated game data.
source = fetch(
    f"https://codeload.github.com/theMagicalKarp/wasmdoom/zip/{COMMIT}"
)
with zipfile.ZipFile(io.BytesIO(source)) as upstream:
    with zipfile.ZipFile(PUBLIC / "wasmdoom-source.zip", "w", zipfile.ZIP_DEFLATED) as output:
        for entry in upstream.infolist():
            if "/wads/" not in entry.filename:
                output.writestr(entry, upstream.read(entry))
notice_url = (
    "https://archive.debian.org/debian/pool/non-free/d/doom-wad-shareware/"
    "doom-wad-shareware_1.9.fixed-2.diff.gz"
)
patch = gzip.decompress(fetch(notice_url)).decode()
section = patch.split("+++ doom-wad-shareware-1.9.fixed/debian/copyright\n", 1)[1].split("\n--- ", 1)[0]
notice = "\n".join(line[1:] for line in section.splitlines() if line.startswith("+")) + "\n"
(PUBLIC / "SHAREWARE-NOTICE.txt").write_text(notice)
(PUBLIC / "GPL-2.0.txt").write_bytes(fetch(
    f"https://raw.githubusercontent.com/theMagicalKarp/wasmdoom/{COMMIT}/LICENSE"
))
print("Verified original DOOM1.WAD and pinned engine/music; preserved distribution and corresponding source.")
