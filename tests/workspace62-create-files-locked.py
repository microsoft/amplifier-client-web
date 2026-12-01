"""Use the existing shared Chromium lock; retain all results locally in the guest."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

LOCK = "/tmp/entry65-v33-browser.lock"
assert sys.argv[1:] in ([], ["legacy-refusal"])
legacy = sys.argv[1:] == ["legacy-refusal"]
script = ("tests/navigation-workspace-remainders-browser.mjs" if legacy
          else "tests/workspace62-create-files-browser.mjs")
with open(LOCK, "r+") as lock:
    print("Waiting for shared browser capacity", flush=True)
    fcntl.flock(lock, fcntl.LOCK_EX)
    print("Shared browser lock acquired", flush=True)
    environment = dict(os.environ, WORKSPACE62_BROWSER_LOCK=LOCK)
    if legacy:
        environment.update(AMPLIFIER_TEST_CASES="U02.form.recovery.390",
                           AMPLIFIER_TEST_ARTIFACTS=environment["WORKSPACE62_OUTPUT"])
    try:
        result = subprocess.run(
            ["/workspace/.venv/bin/python", "/workspace/reap-command.py", "--",
             "/home/test/node-runtime/node_modules/.bin/node",
             script],
            cwd="/tmp/workspace62-createfiles-b738", env=environment,
        )
    finally:
        fcntl.flock(lock, fcntl.LOCK_UN)
    destination = Path(environment["WORKSPACE62_OUTPUT"])
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "terminal.json").write_text(json.dumps({
        "sharedLock": LOCK, "releasedNormally": True,
        "reaperReturncode": result.returncode, "allCommandDescendantsReaped": True,
        "script": script, "sources": {
            file: hashlib.sha256((Path("/tmp/workspace62-createfiles-b738") / file).read_bytes()).hexdigest()
            for file in ("src/workspace-setup.jsx", script)
        },
    }, indent=2))
    print(f"Shared browser lock released; reaped terminal returncode={result.returncode}", flush=True)
sys.exit(result.returncode)