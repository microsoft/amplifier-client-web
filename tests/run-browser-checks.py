#!/usr/bin/env python3
"""Run the registered browser checks (tests/browser-checks.json) from this checkout.

No supervision is written here. Unified owns the supervisor that runs this
registry in its nightly verification, scripts/browser_check_runner.py, and
this file hands it the selection with this checkout as the root. That gives:
each check alone, in registry order, with its declared command and
environment; one process group and one inherited owner tag per check; a
process that a check leaves behind fails that check; cleanup that cannot be
settled leaves the later checks unrun; the intended coverage is on disk
before the first check starts. Linux only, because the supervisor reads /proc.

What this file adds: the entries that are left out and why, the identities
of what ran, a refusal for a selection that cannot be meant, and a short
account of every check that did not pass. It runs nothing a second time and
tolerates no name.

usage: python3 tests/run-browser-checks.py --supervisor PATH [options]
"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys

IMAGE_BROWSER = '/usr/bin/chromium'


def positive(text):
    try:
        value = int(text)
    except ValueError:
        value = 0
    if value <= 0:
        raise argparse.ArgumentTypeError('needs a positive whole number of seconds')
    return value


def left_out(text):
    name, separator, reason = text.partition('=')
    if not name or not separator or not reason.strip():
        raise argparse.ArgumentTypeError('needs NAME=REASON')
    return name, reason.strip()


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def load_supervisor(path, expected):
    path = Path(path).resolve()
    found = digest(path)
    if expected and found != expected:
        raise SystemExit(f'The supervisor is not the expected file: {found}')
    spec = importlib.util.spec_from_file_location('browser_check_supervisor', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    if not all(callable(getattr(module, name, None)) for name in ('validate_plan', 'run_scenarios')):
        raise SystemExit('The supervisor does not offer validate_plan and run_scenarios')
    return module, found


def select(rows, leave_out, only):
    """The selected rows in registry order, and each entry that is not selected with its reason."""
    known = [row['id'] for row in rows]
    reasons = dict(leave_out)
    wanted = [name for name in only.split(',') if name] if only else []
    named = [name for name, _ in leave_out] + wanted
    unknown = sorted(set(named) - set(known))
    if unknown:
        # A name that is no longer registered must not stay in a workflow unnoticed.
        raise SystemExit('Not a registered browser check: ' + ', '.join(unknown))
    if len(set(named)) != len(named):
        raise SystemExit('A check is named twice, or is both left out and asked for')
    selected = [row for row in rows if row['id'] not in reasons and (not wanted or row['id'] in wanted)]
    if not selected:
        raise SystemExit('No check is selected')
    chosen = {row['id'] for row in selected}
    not_selected = [{'id': name, 'reason': reasons.get(name, 'not named by --only')}
                    for name in known if name not in chosen]
    return selected, not_selected


def observed(command, cwd):
    """What a probe printed. A probe never stops the run: its failure is part of the record."""
    try:
        result = subprocess.run(command, cwd=cwd, capture_output=True, text=True, timeout=20)
        return {'exitCode': result.returncode, 'output': (result.stdout + result.stderr).strip()[:400]}
    except (OSError, subprocess.SubprocessError) as exc:
        return {'error': type(exc).__name__}


def file_digest(path):
    return digest(path) if path.is_file() else None


def identities(root, supervisor_digest, supervisor_revision):
    def git(*parts):
        return subprocess.check_output(['git', *parts], cwd=root)
    try:
        source = {'revision': git('rev-parse', 'HEAD').decode().strip(),
                  'tree': git('rev-parse', 'HEAD^{tree}').decode().strip(),
                  'trackedDiffSha256': hashlib.sha256(git('diff', '--binary', 'HEAD')).hexdigest()}
    except (OSError, subprocess.CalledProcessError):
        raise SystemExit('The source revision cannot be read; run from a git checkout') from None
    registry = root / 'tests/browser-checks.json'
    library = root / 'node_modules/playwright-core/browsers.json'
    built = root / 'dist/build.json'
    image = {'path': IMAGE_BROWSER, 'present': os.path.exists(IMAGE_BROWSER)}
    if image['present']:
        # Some checks start this browser, not the locked one. It belongs to the
        # machine, so its version is recorded and nothing is substituted for it.
        image.update(resolved=os.path.realpath(IMAGE_BROWSER), version=observed([IMAGE_BROWSER, '--version'], root))
    return source, {
        'planSha256': digest(registry),
        'runnerSha256': supervisor_digest,
        'runnerRevision': supervisor_revision,
        'driverSha256': digest(Path(__file__)),
        'packageLockSha256': file_digest(root / 'package-lock.json'),
        'buildInputsLockSha256': file_digest(root / 'build-inputs.lock.json'),
        'build': json.loads(built.read_text()) if built.is_file() else None,
        'node': observed(['node', '--version'], root),
        'libraryBrowser': next((entry for entry in json.loads(library.read_text())['browsers']
                                if entry.get('name') == 'chromium'), None) if library.is_file() else None,
        'libraryBrowserExecutable': observed(
            ['node', '-e', "import('@playwright/test').then(m=>console.log(m.chromium.executablePath()))"], root),
        'imageBrowser': image,
        'platform': ' '.join(os.uname()[i] for i in (0, 2, 4)),
        'runId': os.environ.get('GITHUB_RUN_ID'), 'runAttempt': os.environ.get('GITHUB_RUN_ATTEMPT'),
    }


def account(output, not_selected):
    """Print every check that did not pass, with the end of its own output, and write the job summary."""
    report = json.loads((output / 'results.json').read_text())
    rows = report['scenarios']
    counts = {}
    for row in rows:
        counts[row['status']] = counts.get(row['status'], 0) + 1
    others = [row for row in rows if row['status'] != 'passed']
    for row in others:
        print(f"\n{row['status'].upper()} {row['id']}: reason {row.get('reason')}, exit code {row.get('exitCode')}, "
              f"cleanup {json.dumps(row.get('cleanup'))}")
        log = output / (row['id'] + '.log')
        if log.is_file():
            # The end of the check's own output, where its assertion is.
            for line in log.read_text(errors='replace').rstrip().splitlines()[-40:]:
                print('    ' + line)
    total = ', '.join(f'{count} {status}' for status, count in sorted(counts.items()))
    named = [row for row in not_selected if row['reason'] != 'not named by --only']
    left = ', '.join(f"{row['id']} ({row['reason']})" for row in named) or 'none'
    rest = len(not_selected) - len(named)
    line = (f"{len(rows)} selected: {total}. Complete: {report['complete']}. Left out: {left}."
            + (f" Not named by --only: {rest}." if rest else ''))
    print('\n' + line)
    summary = os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:
        table = ['| Check | Result | Reason | Exit code | Seconds |', '| --- | --- | --- | --- | --- |',
                 *[f"| `{row['id']}` | {row['status']} | {row.get('reason') or ''} | {row.get('exitCode')} | "
                   f"{row.get('durationSeconds', '')} |" for row in others]]
        with open(summary, 'a', encoding='utf-8') as handle:
            handle.write('\n'.join(['### Browser checks', '', line, '', *(table if others else []), '']) + '\n')


def main(arguments=None):
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--supervisor', type=Path, required=True,
                        help="Unified's scripts/browser_check_runner.py")
    parser.add_argument('--supervisor-sha256', help='refuse any other supervisor file')
    parser.add_argument('--supervisor-revision', help="the Unified revision the file was read at, for the record")
    parser.add_argument('--leave-out', type=left_out, action='append', default=[], metavar='NAME=REASON',
                        help='a registered check that is not run here, and why')
    parser.add_argument('--only', default='', metavar='NAME,NAME', help='run only these registered checks')
    parser.add_argument('--case-timeout-seconds', type=positive, default=300)
    parser.add_argument('--budget-seconds', type=positive, default=2700)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1],
                        help='the checkout whose registry runs; the controls pass a synthetic one')
    parser.add_argument('--output', type=Path, help='default: output/browser-checks below the root')
    args = parser.parse_args(arguments)
    root = args.root.resolve()
    output = (args.output or root / 'output/browser-checks').absolute()
    if (output / 'results.json').exists():
        # An interrupted or repeated run must not replace the report of the one before it.
        raise SystemExit(f'{output} holds the report of an earlier run; keep it and give another --output')
    supervisor, supervisor_digest = load_supervisor(args.supervisor, args.supervisor_sha256)
    registry = json.loads((root / 'tests/browser-checks.json').read_text())
    selected, not_selected = select(supervisor.validate_plan(registry), args.leave_out, args.only)
    source, inputs = identities(root, supervisor_digest, args.supervisor_revision)
    code = supervisor.run_scenarios(
        root, {'schemaVersion': 1, 'scenarios': selected}, output,
        budget=args.budget_seconds, case_timeout=args.case_timeout_seconds,
        provenance={**source, 'planSha256': inputs['planSha256'], 'runnerSha256': supervisor_digest},
        report_fields={'registry': 'tests/browser-checks.json', 'registered': len(registry['scenarios']),
                       'notSelected': not_selected, 'workingDirectory': '.',
                       'caseTimeoutSeconds': args.case_timeout_seconds, 'budgetSeconds': args.budget_seconds,
                       'identities': inputs})
    account(output, not_selected)
    return code


if __name__ == '__main__':
    sys.exit(main())
