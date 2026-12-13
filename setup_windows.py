"""Prepare a native, project-local Windows development environment."""
import hashlib
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
LOCAL = ROOT / ".local"
PYTHON = ROOT / ".venv/Scripts/python.exe"
URL = "https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-7.0.50.zip"
SHA256 = "7f38e36c17d83b3cdb41298c559c6cff5175ca2e984d3a6618ba4ff0262e9868"


def install_mongo():
    binary = LOCAL / "mongod.exe"
    if binary.exists():
        return
    archive = LOCAL / "mongo.zip"
    if not archive.exists():
        print("Downloading MongoDB Community 7.0.50...", flush=True)
        temp = LOCAL / "mongo.part"
        with urlopen(URL, timeout=90) as response, temp.open("wb") as output:
            shutil.copyfileobj(response, output)
        temp.replace(archive)
    with archive.open("rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != SHA256:
            raise SystemExit("MongoDB checksum mismatch. Check .local/mongo.zip before retrying.")
    with ZipFile(archive) as package:
        executable, = [path for path in package.namelist() if path.endswith("/bin/mongod.exe")]
        temp = LOCAL / "mongod.part"
        with package.open(executable) as source, temp.open("wb") as output:
            shutil.copyfileobj(source, output)
        temp.replace(binary)
    archive.unlink()


def main():
    if sys.version_info < (3, 11) or sys.platform != "win32":
        raise SystemExit("Use Python 3.11-3.13 on Windows x64. See README.md.")
    npm = shutil.which("npm.cmd")
    if not npm or not shutil.which("node"):
        raise SystemExit("Install Node.js 22 with npm first.")
    LOCAL.mkdir(exist_ok=True)
    subprocess.run([sys.executable, "setup.py"], cwd=ROOT, check=True)
    if not PYTHON.exists():
        subprocess.run([sys.executable, "-m", "venv", ".venv"], cwd=ROOT, check=True)
    subprocess.run([PYTHON, "-m", "pip", "install", "-r", "inference/requirements.txt",
                    "--cache-dir", LOCAL / "pip", "--disable-pip-version-check"], cwd=ROOT, check=True)
    for folder in ("server", "web"):
        subprocess.run([npm, "ci", "--no-audit", "--no-fund", "--cache", LOCAL / "npm"],
                       cwd=ROOT / folder, check=True)
    subprocess.run([npm, "run", "build"], cwd=ROOT / "web", check=True)
    install_mongo()
    print("Ready. Run Start-NoteDesk.cmd")


if __name__ == "__main__":
    main()
