"""Owned finite-group admission; v69 cache estimate is not a memory guarantee."""
import fcntl
import json
import math
import os
from pathlib import Path
import subprocess
import sys

EPOCH = "manager-cache-aware-v69"
EXPECTED_INODE = 20711821
RAW_FLOOR = 268435456
EFFECTIVE_FLOOR = 1610612736


def nonnegative(value):
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError("Expected a nonnegative integer")
    return value


def key_values(text):
    result = {}
    for line in text.splitlines():
        key, value = line.split()
        if key in result:
            raise ValueError("Duplicate cgroup field")
        result[key] = nonnegative(int(value))
    return result


def snapshot(root=Path("/sys/fs/cgroup")):
    files = {name: (root / name).read_text().strip() for name in [
        "memory.current", "memory.max", "memory.high", "memory.stat",
        "memory.pressure", "memory.events", "pids.current", "pids.max",
    ]}
    pressure = {}
    for line in files["memory.pressure"].splitlines():
        name, *fields = line.split()
        if name in pressure:
            raise ValueError("Duplicate pressure field")
        value = float(dict(field.split("=", 1) for field in fields)["avg10"])
        if not math.isfinite(value) or value < 0:
            raise ValueError("Invalid pressure value")
        pressure[name] = value
    maximum = nonnegative(int(files["memory.max"]))
    high = maximum if files["memory.high"] == "max" else nonnegative(int(files["memory.high"]))
    return {
        "inode": root.stat().st_ino, "files": files,
        "maximum": maximum, "high": high,
        "current": nonnegative(int(files["memory.current"])),
        "pids": nonnegative(int(files["pids.current"])),
        "pidsMaximum": nonnegative(int(files["pids.max"])),
        "stat": key_values(files["memory.stat"]),
        "events": key_values(files["memory.events"]), "pressure": pressure,
    }


def admission(value, busy=False):
    if busy:
        return {"admitted": False, "reason": "shared-lock-busy"}
    try:
        for key in ["inode", "maximum", "high", "current", "pids", "pidsMaximum"]:
            nonnegative(value[key])
        stat = value["stat"]
        for key in ["inactive_file", "file_dirty", "file_writeback", "shmem"]:
            nonnegative(stat[key])
        for key in ["oom", "oom_kill"]:
            nonnegative(value["events"][key])
        for key in ["some", "full"]:
            pressure = value["pressure"][key]
            if isinstance(pressure, bool) or not isinstance(pressure, (int, float)) or not math.isfinite(pressure) or pressure < 0:
                raise ValueError("Invalid pressure")
        if (value["inode"] != EXPECTED_INODE or value["pidsMaximum"] != 512
                or value["maximum"] != 4294967296):
            raise ValueError("Unexpected cgroup identity or PID bound")
        limit = min(value["maximum"], value["high"])
        if limit <= 0:
            raise ValueError("Invalid finite memory bound")
        raw = limit - value["current"]
        reclaim_estimate = max(0, stat["inactive_file"] - stat["file_dirty"]
                               - stat["file_writeback"] - stat["shmem"])
        effective = raw + reclaim_estimate
        ok = (raw >= RAW_FLOOR and effective >= EFFECTIVE_FLOOR
              and value["pids"] <= 350 and value["pressure"]["some"] < 5
              and value["pressure"]["full"] < 1)
        return {"admitted": ok, "reason": "within-v69-bounds" if ok else "capacity-or-pressure",
                "rawHeadroomBytes": raw, "inactiveFileEstimateBytes": reclaim_estimate,
                "effectiveEstimatedHeadroomBytes": effective}
    except (KeyError, TypeError, ValueError, OverflowError) as error:
        return {"admitted": False, "reason": "invalid-or-missing-input", "error": str(error)}


def same_epoch(before, after):
    try:
        return (after["inode"] == before["inode"] == EXPECTED_INODE
                and after["maximum"] == before["maximum"] == 4294967296
                and after["high"] == before["high"]
                and after["pidsMaximum"] == before["pidsMaximum"] == 512
                and all(nonnegative(after["events"][key]) == nonnegative(before["events"][key])
                        for key in ["oom", "oom_kill"]))
    except (KeyError, TypeError, ValueError):
        return False


def main(arguments):
    assert os.getuid() == 65534, "Use isolated test UID 65534."
    assert arguments[0:1] == ["--"] and len(arguments) > 1
    # --next keeps this single existing lock held across bounded compiler/browser
    # checkpoints. It does not start a watcher or retry a refused command.
    commands = [[]]
    for word in arguments[1:]:
        if word == "--next":
            assert commands[-1]
            commands.append([])
        else:
            commands[-1].append(word)
    assert commands[-1]
    with open("/tmp/entry65-v33-browser.lock", "a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print(json.dumps({"epoch": EPOCH, "status": "CAPACITY_BUSY",
                              "commandStarted": False}), flush=True)
            return 75
        try:
            baseline = snapshot()
            decision = admission(baseline)
        except (OSError, KeyError, ValueError) as error:
            print(json.dumps({"epoch": EPOCH, "status": "INVALID_CGROUP",
                              "error": str(error), "commandStarted": False}), flush=True)
            return 75
        print(json.dumps({"epoch": EPOCH, "status": "ADMITTED" if decision["admitted"] else "CAPACITY_GUARD",
                          "snapshot": baseline, "decision": decision}), flush=True)
        if not decision["admitted"]:
            return 75
        codes = []
        for index, command in enumerate(commands):
            before = snapshot()
            gate = admission(before)
            if not same_epoch(baseline, before) or not gate["admitted"]:
                print(json.dumps({"epoch": EPOCH, "status": "CHECKPOINT_REFUSED",
                                  "index": index, "snapshot": before, "decision": gate,
                                  "furtherCommandsStarted": False}), flush=True)
                return 76
            code = subprocess.call(command)
            codes.append(code)
            try:
                after = snapshot()
                gate = admission(after)
                qualified = code != 76 and same_epoch(baseline, after) and gate["admitted"]
            except (OSError, KeyError, ValueError) as error:
                after, gate, qualified = {"error": str(error)}, {}, False
            print(json.dumps({"epoch": EPOCH, "status": "CHECKPOINT",
                              "index": index, "returncode": code, "snapshot": after,
                              "decision": gate, "qualified": qualified}), flush=True)
            if not qualified:
                # Preserve the actual exit separately. A pressure/OOM/identity
                # failure is never permission to replay the completed effect.
                return 76
            if code != 0:
                # A failed compiler/test ends this group. Its observed result is
                # preserved, never justification to start a dependent command.
                return code
        print(json.dumps({"epoch": EPOCH, "status": "TERMINAL",
                          "returncodes": codes, "qualified": True,
                          "sharedLockReleasedOnExit": True}), flush=True)
        return next((code for code in codes if code), 0)


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (OSError, ValueError) as error:
        print(json.dumps({"epoch": EPOCH, "status": "UNQUALIFIED",
                          "error": str(error), "furtherCommandsStarted": False}), flush=True)
        sys.exit(76)