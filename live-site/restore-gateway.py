"""Check the seven captured Git blobs and optionally restore an isolated Vercel tree."""
from pathlib import Path
import argparse
import hashlib
import os

SOURCE = Path(__file__).resolve().parent / "vercel"
FILES = {
    ".vercelignore": "0d8431120ee7b6e0389839095879e3bf98f64fb8",
    "api/catalog-client.mjs": "ee9af953f0e63bfc147f714ebbc74deb79f7f296",
    "api/public-catalog.mjs": "94c1c3f36099a8cffffd53f3dbb16bf0ca65837a",
    "gateway/404.html": "760242e6498b4e1ea9b05ff047b1d9181e81cef0",
    "gateway/saint-alphonsus-contact.html": "3c485e2d2db0e48be09d6001ce7f663109ef2093",
    "gateway/status.txt": "101ef3b66882de7493d5438b434222df2a165ace",
    "vercel.json": "f99f1955ff4b1b62a753427d46a7ecbdbafff728"
}
MARKER = b"__HANDOFF_SUPABASE_PUBLISHABLE_KEY__"


def restore():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="New directory outside all Git repositories")
    args = parser.parse_args()
    key = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")
    if not key or not key.isascii():
        raise SystemExit("Supply the original funding project publishable key via the environment.")
    originals = {}
    for rel, expected in FILES.items():
        data = (SOURCE / rel).read_bytes()
        if data.count(MARKER) != int(rel == "api/public-catalog.mjs"):
            raise SystemExit("Unexpected marker count in " + rel)
        data = data.replace(MARKER, key.encode("ascii"))
        obj = b"blob %d\0" % len(data) + data
        if hashlib.sha1(obj).hexdigest() != expected:
            raise SystemExit("Unexpected Git blob for " + rel + ". Nothing written.")
        originals[rel] = data
    print("Verified 7 original gateway Git blobs.")
    if args.output is None:
        return
    dst = args.output.expanduser().resolve()
    if (os.name != "posix" or SOURCE.parent in dst.parents
            or any((p / ".git").exists() for p in (dst, *dst.parents))):
        raise SystemExit("Use a new private POSIX path outside all Git repositories.")
    dst.mkdir(mode=0o700, exist_ok=False)
    for rel, data in originals.items():
        out = dst / rel
        out.parent.mkdir(mode=0o700, exist_ok=True)
        with os.fdopen(os.open(out, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as stream:
            stream.write(data)
        if out.read_bytes() != data:
            raise SystemExit("Verification failed for " + rel)
    print("Wrote and verified private gateway tree.")


if __name__ == "__main__":
    restore()
