"""Run ONE finite browser group; outer /workspace/reap-command.py is required.

Existing shared lock only, no waiting, no capacity mutation, no retries.
All logs remain in the explicitly supplied local guest output directory.
"""
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys

assert os.getuid() == 65534
root = Path(__file__).resolve().parent.parent
output = Path(os.environ["WORKSPACE62_ARCHIVE_OUTPUT"])
assert output.is_absolute() and not output.is_relative_to(root)
output.mkdir(parents=True, exist_ok=True)
attempt = sys.argv[1]
assert attempt.isalnum(), "Use a distinct short literal attempt name"
assert not (output / f"guard-{attempt}.json").exists(), "Do not overwrite an earlier attempt"
receipt = {"attempt": attempt, "status": "not-started", "runnerStarted": False}


def counters():
    return {
        name: Path("/sys/fs/cgroup", name).read_text().strip()
        for name in ["memory.max", "memory.current", "pids.current"]
    }


code = 75
with open("/tmp/entry65-v33-browser.lock", "r+") as lock:
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        receipt.update(status="blocked", reason="existing shared browser lock busy")
    else:
        receipt["lock"] = "acquired-nonblocking"
        try:
            receipt["before"] = before = counters()
            enough = (
                int(before["memory.max"]) - int(before["memory.current"])
                >= 768 * 1024 * 1024
                and int(before["pids.current"]) <= 350
            )
            if not enough:
                receipt.update(status="blocked", reason="raw cgroup capacity floor")
            else:
                receipt["runnerStarted"] = True
                with open(output / f"run-{attempt}.log", "w") as log:
                    result = subprocess.run(
                        ["node", str(root / "tests/workspace62-archive-consumer-browser.mjs")],
                        stdout=log,
                        stderr=subprocess.STDOUT,
                    )
                code = result.returncode
                receipt.update(status="runner-terminal", returncode=code, after=counters())
                if (output / "result.json").exists():
                    (output / f"result-{attempt}.json").write_bytes((output / "result.json").read_bytes())
        finally:
            fcntl.flock(lock, fcntl.LOCK_UN)
            receipt["lockReleased"] = True
(output / f"guard-{attempt}.json").write_text(json.dumps(receipt, indent=2) + "\n")
print(json.dumps(receipt), flush=True)
sys.exit(code)