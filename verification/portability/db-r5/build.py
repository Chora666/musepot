"""Reproducible, offline review kit only. No release or migrations."""
from pathlib import Path
import hashlib
import json
import sys
import zipfile

src = Path(__file__).resolve().parent
repo = src.parents[2]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else repo.parent
revision = json.loads((repo / "version.json").read_text())["revision"]
if revision != "1.0.23":
    raise SystemExit("Recheck this disposable probe for the new version")
name = f"MusePot-v{revision}-DB-Probe-R5"
out.mkdir(parents=True, exist_ok=True)
kit = out / (name + ".zip")
prompt = out / (name + "-提示词.txt")
if kit.exists() or prompt.exists():
    raise SystemExit("Choose an empty directory to preserve earlier kits")


def sha(data):
    return hashlib.sha256(data).hexdigest()


files = {path: (src / path).read_bytes() for path in [
    "server/src/actions.ts", "server/src/target.ts", "client/src/App.tsx",
    "verify.test.mjs", "elapsed.test.mjs", "offline.mjs", "README.md",
]}
if b'{slug: "", build: ""}' not in files["server/src/target.ts"]:
    raise SystemExit("Pack only the unconfigured target")
files["LICENSE"] = (repo / "LICENSE").read_bytes()
files["SHA256SUMS"] = "".join(f"{sha(data)}  {path}\n" for path, data in files.items()).encode()
with zipfile.ZipFile(kit, "x") as archive:
    for path, data in files.items():
        entry = zipfile.ZipInfo(path)
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
digest = sha(kit.read_bytes())
prompt.write_text((src / "prompt.txt").read_text().format(
    zip=kit.name, size=kit.stat().st_size, sha=digest))
print(kit.name, kit.stat().st_size, digest)
