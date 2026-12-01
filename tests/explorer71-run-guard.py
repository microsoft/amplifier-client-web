"""Owned v69 admission/checkpoint helper. No reclaim, peer control or polling.
Inside existing b9d as UID65534, under mandatory reap-command.py. Its caller
keeps the existing Entry65 nonblocking lock through compile/run/normal teardown.
"""
import fcntl
import hashlib
import json
import math
import os
import pathlib
import subprocess
import sys

EPOCH = 'manager-cache-aware-v69'
EXPECTED_INODE = 20711821
RAW_FLOOR = 268435456
EFFECTIVE_FLOOR = 1610612736
STOP = pathlib.Path('output/explorer71-v69-admissions-stopped.json')
CGROUP = pathlib.Path('/sys/fs/cgroup')


def number(value):
    if type(value) is not int or value < 0:
        raise ValueError('Expected nonnegative integer')
    return value


def keyed_integers(text):
    result = {}
    for line in text.splitlines():
        key, value = line.split()
        if key in result:
            raise ValueError('Duplicate cgroup counter')
        result[key] = number(int(value))
    return result


def psi_values(text):
    result = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) < 2 or parts[0] not in ['some', 'full']:
            raise ValueError('Malformed PSI row')
        values = {}
        for item in parts[1:]:
            key, value = item.split('=', 1)
            if key in values:
                raise ValueError('Duplicate PSI field')
            values[key] = value
        if parts[0] in result:
            raise ValueError('Duplicate PSI row')
        value = float(values['avg10'])
        if not math.isfinite(value) or value < 0:
            raise ValueError('Invalid PSI avg10')
        result[parts[0]] = value
    return {key: result[key] for key in ['some', 'full']}


def snapshot(root=CGROUP):
    identity = root.stat().st_ino
    raw = {name: (root / name).read_text() for name in [
        'memory.current', 'memory.max', 'memory.high', 'memory.stat',
        'memory.pressure', 'memory.events', 'pids.current', 'pids.max']}
    stat = keyed_integers(raw['memory.stat'])
    events = keyed_integers(raw['memory.events'])
    value = {
        'inode': identity,
        'memoryCurrent': number(int(raw['memory.current'])),
        'memoryMax': number(int(raw['memory.max'])),
        'memoryHigh': raw['memory.high'].strip(),
        'pidsCurrent': number(int(raw['pids.current'])),
        'pidsMax': number(int(raw['pids.max'])),
        'stat': {key: stat[key] for key in ['inactive_file', 'file_dirty', 'file_writeback', 'shmem']},
        'psi': psi_values(raw['memory.pressure']),
        'oom': {key: events[key] for key in ['oom', 'oom_kill']},
        'rawFiles': raw,
    }
    if identity != root.stat().st_ino:
        raise ValueError('Cgroup identity changed during read')
    return value


def admission(value, lock_free=True):
    """Pure predicate; result is a heuristic, never a memory guarantee."""
    if not lock_free:
        return {'allowed': False, 'reason': 'existing_entry65_lane_busy'}
    try:
        for key in ['inode', 'memoryCurrent', 'memoryMax', 'pidsCurrent', 'pidsMax']:
            number(value[key])
        if value['inode'] != EXPECTED_INODE or value['memoryMax'] != 4294967296 or value['pidsMax'] != 512 or value['memoryHigh'] != 'max':
            return {'allowed': False, 'reason': 'cgroup_bounds_or_identity_changed'}
        stat = value['stat']
        for key in ['inactive_file', 'file_dirty', 'file_writeback', 'shmem']:
            number(stat[key])
        for key in ['oom', 'oom_kill']:
            number(value['oom'][key])
        for key in ['some', 'full']:
            v = value['psi'][key]
            if type(v) not in [int, float] or not math.isfinite(v) or v < 0:
                raise ValueError('Invalid PSI')
        raw = value['memoryMax'] - value['memoryCurrent']
        reclaim = max(0, stat['inactive_file'] - stat['file_dirty'] - stat['file_writeback'] - stat['shmem'])
        effective = raw + reclaim
        facts = {'rawHeadroom': raw, 'inactiveFileReclaimEstimate': reclaim, 'effectiveEstimatedHeadroom': effective,
                 'rawFloor': RAW_FLOOR, 'effectiveFloor': EFFECTIVE_FLOOR, 'excluded': ['active_file', 'slab']}
        reason = ('raw_floor' if raw < RAW_FLOOR else 'effective_floor' if effective < EFFECTIVE_FLOOR
                  else 'pids_bound' if value['pidsCurrent'] > 350
                  else 'pressure' if value['psi']['some'] >= 5.0 or value['psi']['full'] >= 1.0 else 'admitted')
        return {'allowed': reason == 'admitted', 'reason': reason, **facts}
    except (KeyError, TypeError, ValueError, OverflowError):
        return {'allowed': False, 'reason': 'missing_or_invalid_counter'}


def continuity(before, after):
    try:
        if after['inode'] != before['inode'] or after['inode'] != EXPECTED_INODE:
            return False
        return all(number(after['oom'][k]) == number(before['oom'][k]) for k in ['oom', 'oom_kill'])
    except (KeyError, TypeError, ValueError):
        return False


def checkpoint(baseline, destination, phase):
    if STOP.exists():
        with destination.open('a') as output:
            output.write(json.dumps({'epoch': EPOCH, 'phase': phase, 'stoppedByPriorDisposition': True}) + '\n')
        return False
    try:
        current = snapshot()
        identity_ok = continuity(baseline, current)
        predicate = admission(current)
        result = {'epoch': EPOCH, 'phase': phase, 'snapshot': current,
                  'identityAndOOMUnchanged': identity_ok, 'admissionHeuristic': predicate}
    except (OSError, ValueError, KeyError) as error:
        identity_ok = False
        result = {'epoch': EPOCH, 'phase': phase, 'identityAndOOMUnchanged': False, 'error': str(error)}
    with destination.open('a') as output:
        output.write(json.dumps(result) + '\n')
    if not identity_ok:
        if not STOP.exists():
            STOP.write_text(json.dumps(result))
    # Once OOM/identity/read disposition is uncertain, no further case/admission.
    return identity_ok and result.get('admissionHeuristic', {}).get('allowed', False)


def input_manifest():
    files = [p for prefix in ['src', 'tests', 'public', '.build-inputs'] for p in pathlib.Path(prefix).rglob('*') if p.is_file() and '__pycache__' not in p.parts]
    files += [pathlib.Path(p) for p in ['index.html', 'package.json', 'package-lock.json'] if pathlib.Path(p).is_file()]
    return {str(p): hashlib.sha256(p.read_bytes()).hexdigest() for p in files}


def run():
    assert os.getuid() == 65534
    args = sys.argv[1:]
    if args[0] == '--checkpoint':
        baseline = pathlib.Path(os.environ['EXPLORER71_CGROUP_BASELINE'])
        destination = pathlib.Path(os.environ['EXPLORER71_CGROUP_CHECKPOINTS'])
        return 0 if checkpoint(json.loads(baseline.read_text()), destination, args[1]) else 76
    label, command = args[0], args[1:]
    assert command and '/' not in label and '..' not in label
    out = pathlib.Path('output') / label
    out.mkdir(parents=True, exist_ok=False)
    def finish(value, code):
        (out / 'terminal.json').write_text(json.dumps({'epoch': EPOCH, **value}, indent=2))
        print(json.dumps(value), flush=True)
        return code
    lock = open('/tmp/entry65-v33-browser.lock', 'a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return finish({'status': 'DEFERRED_BEFORE_BROWSER', 'reason': admission({}, False)['reason'], 'browserStarted': False}, 75)
    if STOP.exists():
        return finish({'status': 'DEFERRED_BEFORE_BROWSER', 'reason': 'earlier_oom_identity_or_counter_disposition_unsettled', 'browserStarted': False}, 75)
    try:
        before = snapshot()
        predicate = admission(before)
    except (OSError, ValueError, KeyError) as error:
        STOP.write_text(json.dumps({'epoch': EPOCH, 'phase': 'initial-read', 'error': str(error)}))
        return finish({'status': 'DEFERRED_BEFORE_BROWSER', 'reason': 'missing_or_invalid_input', 'error': str(error), 'browserStarted': False}, 75)
    (out / 'preflight.json').write_text(json.dumps({'epoch': EPOCH, 'snapshot': before, 'predicate': predicate,
        'ancestorEvidence': 'Manager v69 verified host system.slice unlimited memory.max/high/pids.max and root no finite controls; own cgroup is namespace root. Changed own finite bounds/identity fail closed. No host sibling count used.'}, indent=2))
    if not predicate['allowed']:
        if predicate['reason'] in ['cgroup_bounds_or_identity_changed', 'missing_or_invalid_counter']:
            STOP.write_text(json.dumps({'epoch': EPOCH, 'phase': 'initial-predicate', 'predicate': predicate}))
        return finish({'status': 'DEFERRED_BEFORE_BROWSER', 'reason': predicate['reason'], 'facts': predicate, 'browserStarted': False}, 75)
    baseline = out / 'cgroup-baseline.json'
    baseline.write_text(json.dumps(before))
    checks = out / 'cgroup-checkpoints.jsonl'
    # Compiler checks are short-lived, serial and finish before Chrome starts.
    node = '/home/test/node-runtime/node_modules/.bin/node'
    for file in sorted(pathlib.Path('tests').glob('explorer71-*.mjs')):
        check = subprocess.run([node, '--v8-pool-size=1', '--check', str(file)], capture_output=True)
        stable_compile = checkpoint(before, checks, 'after-syntax-compiler-'+file.name)
        if check.returncode:
            (out / 'compile-failure.log').write_bytes(check.stdout + check.stderr)
            return finish({'status': 'SETUP_COMPILE_FAILED', 'returncode': check.returncode, 'browserStarted': False}, check.returncode)
        if not stable_compile:
            return finish({'status': 'DEFERRED_BEFORE_BROWSER', 'reason': 'compiler_checkpoint', 'browserStarted': False}, 75)
    if not checkpoint(before, checks, 'after-compile-before-browser'):
        return finish({'status': 'DEFERRED_BEFORE_BROWSER', 'reason': 'post_compile_pressure_or_identity', 'browserStarted': False}, 75)
    manifest = input_manifest()
    (out / 'inputs-before.json').write_text(json.dumps(manifest, sort_keys=True))
    environment = {**os.environ, 'EXPLORER71_OUT': str(out), 'EXPLORER71_SOURCE': 'v69-explicit-manifest-not-baseline',
        'EXPLORER71_CGROUP_BASELINE': str(baseline.resolve()), 'EXPLORER71_CGROUP_CHECKPOINTS': str(checks.resolve())}
    result = subprocess.run(command, env=environment, capture_output=True)
    (out / 'command.log').write_bytes(result.stdout + result.stderr)
    stable = checkpoint(before, checks, 'after-command-normal-teardown')
    after_manifest = input_manifest()
    changed = [p for p in manifest.keys() | after_manifest.keys() if manifest.get(p) != after_manifest.get(p)]
    effective = result.returncode or (1 if changed or not stable else 0)
    terminal = {'status': 'COMPLETED' if effective == 0 else 'FAILED', 'returncode': effective,
        'commandReturncode': result.returncode, 'command': command, 'changedInputs': changed,
        'postRunQualified': stable, 'underExistingLock': True, 'directCommandTerminal': True}
    print(result.stdout.decode(errors='replace')[-14000:]); print(result.stderr.decode(errors='replace')[-4000:])
    return finish(terminal, effective)


if __name__ == '__main__':
    sys.exit(run())
