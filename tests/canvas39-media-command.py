"""One owned guest command with a durable nested exit, not a replacement reaper."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time

out = Path(os.environ["MEDIA_OUT"])
assert out.parent == Path("/tmp/ux-canvas39-media-08fe")
if sys.argv[1:] == ["--under-lock"]:
    out.with_suffix(".acquired.json").open("x").write(
        json.dumps({"status": "lock acquired", "time": time.time()}))
    cgroup = Path("/sys/fs/cgroup")
    stats = {key: int(value) for key, value in
             (line.split() for line in (cgroup / "memory.stat").read_text().splitlines())}
    current = int((cgroup / "memory.current").read_text())
    limit = (cgroup / "memory.max").read_text().strip()
    working = current - stats.get("inactive_file", 0) - stats.get("slab_reclaimable", 0)
    pids = int((cgroup / "pids.current").read_text())
    pid_limit = (cgroup / "pids.max").read_text().strip()
    headroom = None if limit == "max" else int(limit) - working
    raw_headroom = None if limit == "max" else int(limit) - current
    capacity = {"memoryCurrent": current, "memoryMax": limit,
                "estimatedWorkingBytes": working, "estimatedHeadroomBytes": headroom,
                "rawHeadroomBytes": raw_headroom,
                "pidsCurrent": pids, "pidsMax": pid_limit}
    with out.with_suffix(".capacity.json").open("x") as stream:
        json.dump(capacity, stream, indent=2)
    if raw_headroom is not None and raw_headroom < 768 * 1024 * 1024:
        sys.exit(76)
    if pids > 350 or pid_limit != "max" and int(pid_limit) - pids < 80:
        sys.exit(76)
    sys.exit(subprocess.run([
        "/home/test/node-runtime/node_modules/.bin/node", "--v8-pool-size=1",
        "tests/canvas39-media-browser.mjs",
    ]).returncode)
assert not out.exists(), "Never overwrite original evidence"
receipt = out.with_suffix(".command.json")
log = out.with_suffix(".log")
assert not receipt.exists() and not log.exists()
command = [
    "/usr/bin/flock", "-n", "-x", "-E", "75", "/tmp/entry65-v33-browser.lock",
    "/workspace/.venv/bin/python", "tests/canvas39-media-command.py", "--under-lock",
]
started = time.time()
with log.open("x") as stream:
    result = subprocess.run(command, stdout=stream, stderr=subprocess.STDOUT)
acquired = out.with_suffix(".acquired.json").exists()
runner_started = (out / "frozen.json").exists()
browser_started = (out / "browser-started.json").exists()
capacity_checked = out.with_suffix(".capacity.json").exists()
with receipt.open("x") as stream:
    json.dump({
        "command": command, "started": started, "ended": time.time(),
        "returncode": result.returncode, "source": os.environ["MEDIA_SOURCE"],
        "lockAcquired": acquired, "capacityChecked": capacity_checked,
        "runnerStarted": runner_started,
        "browserStarted": browser_started,
        "compileOnlyRequested": os.environ.get("MEDIA_COMPILE_ONLY") == "1",
        "disposition": "BUSY_NODE_NEVER_STARTED" if result.returncode == 75
                       and not acquired and not capacity_checked
                       and not runner_started and not browser_started else
                       "CAPACITY_NODE_NEVER_STARTED" if result.returncode == 76
                       and acquired and capacity_checked
                       and not runner_started and not browser_started else
                       "NESTED_COMMAND_TERMINAL",
        "meaning": "Nested command exit only; outer reaper and descendant closure must still be verified",
    }, stream, indent=2)
sys.exit(result.returncode)