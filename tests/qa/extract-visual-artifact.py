"""Extract only genuine reviewed screenshot inputs from a verified CI ZIP.

No network, no approval creation, no arbitrary ZIP extraction. The existing
stage-visual/validateReferences code independently validates candidate and bytes.
"""
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import zipfile

MAX_ARCHIVE = 128 * 1024 * 1024
MAX_PNG = 2 * 1024 * 1024
MAX_MANIFEST = 128 * 1024
ENGINES = ("chromium", "firefox", "webkit")
VIEWPORTS = ("desktop", "tablet", "phone")
STATES = ("light-empty", "light-detail-long-title", "light-confirm", "light-error",
          "light-settings", "dark-settings", "dark-detail-long-title")


def extract(archive, output, review):
    if not re.fullmatch(r"[a-f0-9]{64}", review["archiveSha256"]):
        raise ValueError("Invalid archive digest")
    if archive.stat().st_size > MAX_ARCHIVE:
        raise ValueError("Archive exceeds size bound")
    if hashlib.sha256(archive.read_bytes()).hexdigest() != review["archiveSha256"]:
        raise ValueError("Reviewed archive digest mismatch")
    output.mkdir(parents=False, exist_ok=False)
    seen = set()
    with zipfile.ZipFile(archive) as source:
        entries = source.infolist()
        if len(entries) > 10000:
            raise ValueError("Unexpected archive entry count")
        names = [entry.filename for entry in entries]
        if len(names) != len(set(names)):
            raise ValueError("Duplicate archive entry")

        def read(name, limit):
            entry = source.getinfo(name)
            mode = entry.external_attr >> 16
            if (entry.is_dir() or stat.S_ISLNK(mode) or entry.file_size > limit
                    or entry.flag_bits & 1):
                raise ValueError("Unsafe or oversized artifact entry")
            return source.read(entry)

        for name in names:
            posix = PurePosixPath(name)
            if (posix.name != "visual-capture-manifest.json"
                    or "attachments" in posix.parts):
                continue
            if (posix.is_absolute() or ".." in posix.parts or "\\" in name
                    or not name.startswith("test-results/qa-prod/")):
                raise ValueError("Unexpected capture manifest path")
            raw = read(name, MAX_MANIFEST)
            capture = json.loads(raw)
            engine, viewport = capture["browser"], capture["viewport"]
            key = (engine, viewport)
            if (engine not in ENGINES or viewport not in VIEWPORTS
                    or key in seen or capture["candidate"] != review["candidateSha"]):
                raise ValueError("Wrong or duplicate candidate capture")
            if sorted(record["state"] for record in capture["records"]) != sorted(STATES):
                raise ValueError("Incomplete capture states")
            seen.add(key)
            target = output / engine / viewport
            target.mkdir(parents=True, exist_ok=False)
            (target / posix.name).write_bytes(raw)
            for record in capture["records"]:
                expected = viewport + "-" + record["state"] + ".png"
                if record["file"] != expected:
                    raise ValueError("Wrong capture filename")
                data = read(str(posix.parent / expected), MAX_PNG)
                approved = review["references"][engine + "/" + expected]
                if (hashlib.sha256(data).hexdigest() != approved["sha256"]
                        or record["sha256"] != approved["sha256"]):
                    raise ValueError("Capture bytes differ from reviewed reference")
                (target / expected).write_bytes(data)
    if seen != {(engine, viewport) for engine in ENGINES for viewport in VIEWPORTS}:
        raise ValueError("Incomplete nine-manifest matrix")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Usage: extract-visual-artifact.py <archive> <new directory> <review.json>")
    extract(Path(sys.argv[1]), Path(sys.argv[2]),
            json.loads(Path(sys.argv[3]).read_text(encoding="utf-8")))
    print("Verified archive extracted; no approval created")
