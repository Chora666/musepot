"""Build the private experiment only. Never include a test result or a configured target."""
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

here = Path(__file__).resolve().parent
repo = here.parents[2]
name = "MusePot-v1.0.23-Workbench-Lab"
archive = repo.parent / (name + ".zip")
prompt = repo.parent / (name + "-提示词.txt")
if archive.exists() or prompt.exists():
    raise FileExistsError(name)


def sha(data):
    return hashlib.sha256(data).hexdigest()


with TemporaryDirectory() as work:
    root = Path(work)
    for args in (["prepare.mjs"], ["--experimental-sqlite", "check.mjs"]):
        subprocess.run(["node", *args, work], cwd=here, check=True)
    files = {f: root / f for f in ("manifest.json", "binding.json", "host/schema.sql")}
    for side, names in (("client", ["App.tsx", "workbench.mjs", "workbench.d.mts", "workbench.css"]),
                        ("server", ["actions.ts", "target.ts", "core.mjs", "core.d.mts"])):
        for f in names:
            key = f"host/{side}/src/{f}"
            files[key] = root / key
    files.update({f: here / f for f in ("README.md", "mock.mjs", "check.mjs")})
    files["LICENSE"] = repo / "LICENSE"
    files["licenses/zod.txt"] = repo / "node_modules/zod/LICENSE"
    data = {}
    for key, path in files.items():
        if path.is_symlink() or not path.is_file():
            raise ValueError(key)
        data[key] = path.read_bytes()
        if any(s in data[key] for s in (b"/Users/", b"/private/var/", b"-----BEGIN PRIVATE KEY")):
            raise ValueError(key)
    if data["host/server/src/target.ts"].strip() != b'export const target={slug:"",build:""};':
        raise ValueError("configured target")
    binding = json.loads(data["binding.json"])
    for f, digest in binding["digests"].items():
        if sha(data["host/" + f]) != digest:
            raise ValueError(f)
    data["SHA256SUMS"] = "".join(f"{sha(data[k])}  {k}\n" for k in sorted(data)).encode()
    with ZipFile(archive, "x") as out:
        for key in sorted(data):
            out.writestr(ZipInfo(key), data[key], compress_type=ZIP_DEFLATED)
    payload = archive.read_bytes()
    text = (here / "prompt.txt").read_text().replace("@FILE@", archive.name).replace("@TAG@", binding["tag"])
    with prompt.open("x") as out:
        out.write(text.replace("@SIZE@", str(len(payload))).replace("@SHA@", sha(payload)))
    print(archive.name, len(payload), sha(payload))
