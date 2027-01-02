#!/usr/bin/env python3
"""Controls for tests/run-browser-checks.py: synthetic registries, no browser.

Each control runs the driver as its own process against a throwaway checkout
and reads the report it leaves. They show that the supervisor's meaning
arrives here unchanged: a zero exit code with a process left behind is a
failure, a check that cannot start is a failure and not a missing row, and
the next check still runs after any of them.

usage: python3 tests/run-browser-checks.test.py --supervisor PATH
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

DRIVER = Path(__file__).resolve().parent / 'run-browser-checks.py'
PYTHON = sys.executable
OK = [PYTHON, '-c', 'print("ok")']


def checkout(folder, rows):
    """A git checkout that holds only a registry."""
    (folder / 'tests').mkdir(parents=True)
    (folder / 'tests/browser-checks.json').write_text(json.dumps({'schemaVersion': 1, 'scenarios': rows}))
    for command in (['init', '-q'], ['add', '-A'],
                    ['-c', 'user.name=controls', '-c', 'user.email=controls@example.invalid',
                     'commit', '-q', '-m', 'controls']):
        subprocess.run(['git', *command], cwd=folder, check=True, capture_output=True)


def drive(supervisor, rows, *options):
    """Exit code, report (or None) and printed text of one driver run."""
    with tempfile.TemporaryDirectory(prefix='browser-check-controls-') as name:
        folder = Path(name)
        checkout(folder, rows)
        result = subprocess.run([PYTHON, str(DRIVER), '--supervisor', str(supervisor), '--root', str(folder), *options],
                                capture_output=True, text=True, timeout=120)
        report = folder / 'output/browser-checks/results.json'
        return result.returncode, json.loads(report.read_text()) if report.exists() else None, result.stdout + result.stderr


def by_id(report):
    return {row['id']: row for row in report['scenarios']}


def control_pass(supervisor):
    code, report, _ = drive(supervisor, [{'id': 'first', 'command': OK}, {'id': 'second', 'command': OK}],
                            '--leave-out', 'second=a control')
    row = by_id(report)['first']
    assert code == 0 and report['complete'] and report['passed'], report
    assert row['status'] == 'passed' and row['exitCode'] == 0 and row['cleanup'] == {'remaining': [], 'terminated': 0}, row
    # An entry that is left out is named with its reason; it is not a missing result.
    assert report['notSelected'] == [{'id': 'second', 'reason': 'a control'}] and report['registered'] == 2, report
    assert list(by_id(report)) == ['first'], report
    # The declared command and the identities are in the report.
    assert row['command'] == OK and report['source']['revision'] and report['identities']['driverSha256'], report
    assert report['identities']['imageBrowser']['path'] == '/usr/bin/chromium', report


def control_failure(supervisor):
    code, report, text = drive(supervisor, [{'id': 'fails', 'command': [PYTHON, '-c', 'print("the reason"); raise SystemExit(3)']},
                                            {'id': 'after', 'command': OK}])
    rows = by_id(report)
    assert code == 1 and report['complete'] and not report['passed'], report
    assert rows['fails']['status'] == 'failed' and rows['fails']['exitCode'] == 3, rows['fails']
    assert rows['after']['status'] == 'passed', rows['after']
    assert 'FAILED fails' in text and 'the reason' in text, text


def control_timeout(supervisor):
    started = time.monotonic()
    code, report, _ = drive(supervisor, [{'id': 'hangs', 'command': [PYTHON, '-c', 'import time; time.sleep(90)']},
                                         {'id': 'after', 'command': OK}], '--case-timeout-seconds', '1')
    rows = by_id(report)
    assert code == 1 and time.monotonic() - started < 60, (code, time.monotonic() - started)
    assert rows['hangs']['status'] == 'failed' and rows['hangs']['reason'] == 'timeout', rows['hangs']
    assert not rows['hangs']['cleanup']['remaining'], rows['hangs']
    assert rows['after']['status'] == 'passed', rows['after']


def control_cannot_start(supervisor):
    code, report, _ = drive(supervisor, [{'id': 'absent', 'command': ['browser-check-control-no-such-program']},
                                         {'id': 'after', 'command': OK}])
    rows = by_id(report)
    assert code == 1 and report['complete'], report
    assert rows['absent']['status'] == 'failed' and rows['absent']['reason'] == 'FileNotFoundError', rows['absent']
    assert rows['after']['status'] == 'passed', rows['after']


def control_leaked_process(supervisor):
    with tempfile.TemporaryDirectory(prefix='browser-check-leak-') as name:
        record = Path(name) / 'pid'
        # The child leaves the check's process group, as a browser can, and the check exits with 0.
        leak = ('import subprocess, sys; child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(90)"], '
                'start_new_session=True, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); '
                f'open({str(record)!r}, "w").write(str(child.pid))')
        code, report, _ = drive(supervisor, [{'id': 'leaks', 'command': [PYTHON, '-c', leak]},
                                             {'id': 'after', 'command': OK}])
        rows = by_id(report)
        pid = int(record.read_text())
        assert code == 1 and not report['passed'], report
        assert rows['leaks']['exitCode'] == 0 and rows['leaks']['status'] == 'failed', rows['leaks']
        assert rows['leaks']['cleanup']['terminated'] == 1 and not rows['leaks']['cleanup']['remaining'], rows['leaks']
        try:
            state = Path(f'/proc/{pid}/stat').read_text().rsplit(')', 1)[1].split()[0]
        except FileNotFoundError:
            state = 'gone'
        assert state in ('gone', 'Z'), f'The process that the check left behind still runs: {state}'
        assert rows['after']['status'] == 'passed', rows['after']


def control_refusals(supervisor):
    rows = [{'id': 'first', 'command': OK}]
    for options, said in ((('--leave-out', 'unknown=no such entry'), 'Not a registered browser check: unknown'),
                          (('--only', 'unknown'), 'Not a registered browser check: unknown'),
                          (('--leave-out', 'first=everything'), 'No check is selected'),
                          (('--leave-out', 'first=x', '--only', 'first'), 'named twice'),
                          (('--case-timeout-seconds', '0'), 'positive whole number'),
                          (('--budget-seconds', '-5'), 'positive whole number'),
                          (('--leave-out', 'first'), 'NAME=REASON'),
                          (('--supervisor-sha256', '0' * 64), 'not the expected file')):
        code, report, text = drive(supervisor, rows, *options)
        assert code != 0 and report is None and said in text, (options, code, text)
    # The report of an earlier run is never replaced.
    with tempfile.TemporaryDirectory(prefix='browser-check-controls-') as name:
        folder = Path(name)
        checkout(folder, rows)
        command = [PYTHON, str(DRIVER), '--supervisor', str(supervisor), '--root', str(folder)]
        first = subprocess.run(command, capture_output=True, text=True, timeout=120)
        kept = (folder / 'output/browser-checks/results.json').read_bytes()
        second = subprocess.run(command, capture_output=True, text=True, timeout=120)
        assert first.returncode == 0 and second.returncode != 0 and 'earlier run' in second.stderr, second.stderr
        assert (folder / 'output/browser-checks/results.json').read_bytes() == kept


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--supervisor', type=Path, required=True)
    supervisor = parser.parse_args().supervisor.resolve()
    environment = {name: value for name, value in os.environ.items() if name != 'GITHUB_STEP_SUMMARY'}
    os.environ.clear()
    os.environ.update(environment)  # A control must not write into a job's summary.
    for control in (control_pass, control_failure, control_timeout, control_cannot_start,
                    control_leaked_process, control_refusals):
        started = time.monotonic()
        control(supervisor)
        print(f'ok {control.__name__} ({time.monotonic() - started:.1f} s)', flush=True)


if __name__ == '__main__':
    main()
