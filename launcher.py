"""Launch the desktop from a source checkout or an isolated npm runtime."""

import hashlib
from importlib.metadata import PackageNotFoundError, version
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
DESKTOP_CLI = "src/tools/default/cli.cjs"
LOCAL_COMMANDS = {
    "append", "avatar", "commands", "completion", "config", "get", "help",
    "internals", "list", "move", "prepend", "ps", "read", "rename", "search",
    "set", "@-get", "@-set", "--commands", "--version", "--help", "-h",
}


def tool(name, override=None, required_version=None):
    binary = shutil.which(override or name)
    if binary is None:
        raise RuntimeError(f"Install {required_version or name} and put {name} on PATH.")
    return binary


def node():
    binary = tool("node", os.environ.get("YHWH_NODE"), "Node.js 22.12 or newer")
    result = subprocess.run([binary, "--version"], check=True, capture_output=True, text=True)
    version = tuple(map(int, result.stdout.lstrip("v").strip().split("-")[0].split(".")[:2]))
    if version < (22, 12):
        raise RuntimeError("Install Node.js 22.12 or newer.")
    return binary, result.stdout.strip()


def runtime_ready(root):
    return (root / "var/tmp/yhwh/default/ui/renderer.js").is_file() and (
        root / "src/node_modules/node-pty/package.json"
    ).is_file()


def runtime_root(binary, node_version):
    if runtime_ready(ROOT):
        return ROOT
    npm = tool("npm")
    cache_home = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
    cache = cache_home / "yhwh" / "el"
    lock = (ROOT / "src/package-lock.json").read_bytes()
    try:
        release = version("yhwh-el")
    except PackageNotFoundError:
        release = "source"
    digest = hashlib.sha256(lock + release.encode() + node_version.encode() + os.fsencode(binary)).hexdigest()[:16]
    runtime = cache / digest
    if runtime_ready(runtime):
        return runtime

    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".prepare-", dir=cache) as folder:
        candidate = Path(folder) / "el"
        shutil.copytree(
            ROOT, candidate, symlinks=True,
            ignore=shutil.ignore_patterns(".git", "build", "dist", "node_modules", "tmp", "*.egg-info", "__pycache__"),
        )
        # Python wheels store package data as ordinary files.
        trail = candidate / "mnt/sinai/media/On The Lamb"
        if trail.is_file() and not trail.is_symlink():
            trail.unlink()
            trail.symlink_to("../boot/kernel/Documentation/FOLLOWME.md")
        env = {**os.environ, "PATH": str(Path(binary).parent) + os.pathsep + os.environ.get("PATH", "")}
        env.pop("YHWH_BUILD_DIR", None)
        if Path("/etc/NIXOS").exists() or env.get("YHWH_ELECTRON"):
            env.setdefault("ELECTRON_SKIP_BINARY_DOWNLOAD", "1")
        print("Preparing the YHWH El npm runtime.", file=sys.stderr)
        subprocess.run(
            [npm, "ci", "--include=dev", "--no-audit", "--no-fund"],
            cwd=candidate / "src", env=env, stdout=sys.stderr, check=True,
        )
        subprocess.run(
            [binary, "src/tools/default/build.cjs"], cwd=candidate,
            env=env, stdout=sys.stderr, check=True,
        )
        try:
            candidate.rename(runtime)
        except OSError:
            if not runtime_ready(runtime):
                raise
    return runtime


def needs_runtime(args):
    if not args:
        return True
    if args[0] == "create":
        return "--open" in args[1:]
    return args[0] not in LOCAL_COMMANDS


def main():
    args = sys.argv[1:]
    if args == ["--source-root"]:
        print(ROOT)
        return 0
    try:
        binary, version = node()
        if args == ["--runtime-root"]:
            print(runtime_root(binary, version))
            return 0
        if args[:2] == ["--workspace-command", "thwh"]:
            source = ROOT if any(arg in ("-h", "--help") for arg in args[2:]) else runtime_root(binary, version)
            os.execv(binary, [binary, str(source / "src/tools/company/thwh.cjs"), *args[2:]])
        if args and args[0] == "--workspace-cli":
            workspace = args[1:]
            browser = workspace[:1] == ["create"] and "--open" in workspace[1:]
            source = runtime_root(binary, version) if browser else ROOT
            os.execv(binary, [binary, str(source / "src/tools/yhwh.cjs"), *workspace])
        root = runtime_root(binary, version) if needs_runtime(args) else ROOT
        os.execv(binary, [binary, str(root / DESKTOP_CLI), *args])
    except subprocess.CalledProcessError:
        print("yhwh-el: Could not prepare the npm runtime. Check Node.js, npm and the native build tools.", file=sys.stderr)
        return 1
    except (OSError, RuntimeError) as error:
        print(f"yhwh-el: {error}", file=sys.stderr)
        return 1


def support(name):
    command = ROOT / "bin" / name
    os.execv(command, [str(command), *sys.argv[1:]])


def cvnt():
    support("cvnt")


def nhs():
    support("nhs")


def review():
    support("review")


def thwh():
    sys.argv[1:1] = ["--workspace-command", "thwh"]
    return main()
