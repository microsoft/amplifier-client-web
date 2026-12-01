"""Pure v69 predicate tests; no cgroup/process/lock/browser activity."""
import copy
import importlib.util
import pathlib
import unittest
import tempfile
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('explorer_guard', pathlib.Path(__file__).with_name('explorer71-run-guard.py'))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


def fixture():
    return {'inode': 20711821, 'memoryCurrent': 3676442624, 'memoryMax': 4294967296, 'memoryHigh': 'max',
            'pidsCurrent': 11, 'pidsMax': 512, 'stat': {'inactive_file': 1390206976, 'file_dirty': 40960, 'file_writeback': 0, 'shmem': 0},
            'psi': {'some': 0.0, 'full': 0.0}, 'oom': {'oom': 0, 'oom_kill': 0}}


class Predicate(unittest.TestCase):
    def test_manager_positive_cache_aware_not_guarantee(self):
        result = guard.admission(fixture())
        self.assertTrue(result['allowed'])
        self.assertEqual(result['rawHeadroom'], 618524672)
        self.assertEqual(result['effectiveEstimatedHeadroom'], 2008690688)

    def test_busy_does_not_read_or_require_counters(self):
        self.assertEqual(guard.admission({}, False), {'allowed': False, 'reason': 'existing_entry65_lane_busy'})

    def test_raw_floor_even_when_cache_is_huge(self):
        f = fixture(); f['memoryCurrent'] = f['memoryMax'] - guard.RAW_FLOOR + 1
        self.assertEqual(guard.admission(f)['reason'], 'raw_floor')

    def test_effective_floor(self):
        f = fixture(); f['stat']['inactive_file'] = 0
        self.assertEqual(guard.admission(f)['reason'], 'effective_floor')

    def test_exact_floors_pass(self):
        f = fixture(); f['memoryCurrent'] = f['memoryMax'] - guard.RAW_FLOOR
        f['stat'] = dict(inactive_file=guard.EFFECTIVE_FLOOR-guard.RAW_FLOOR, file_dirty=0, file_writeback=0, shmem=0)
        self.assertTrue(guard.admission(f)['allowed'])

    def test_dirty_writeback_and_shmem_are_subtracted_clamped(self):
        f = fixture(); f['stat'] = dict(inactive_file=100, file_dirty=70, file_writeback=50, shmem=1)
        self.assertEqual(guard.admission(f)['inactiveFileReclaimEstimate'], 0)

    def test_active_file_and_slab_not_counted(self):
        f = fixture(); f['stat'].update(inactive_file=0, active_file=10**12, slab_reclaimable=10**12)
        self.assertFalse(guard.admission(f)['allowed'])

    def test_pressure_exact_bounds_fail(self):
        for name, value in [('some', 5.0), ('full', 1.0)]:
            f = fixture(); f['psi'][name] = value
            self.assertEqual(guard.admission(f)['reason'], 'pressure')

    def test_pressure_below_bounds_and_pid350_pass(self):
        f = fixture(); f['psi'] = dict(some=4.99, full=.99); f['pidsCurrent'] = 350
        self.assertTrue(guard.admission(f)['allowed'])

    def test_pid351_fail(self):
        f = fixture(); f['pidsCurrent'] = 351
        self.assertEqual(guard.admission(f)['reason'], 'pids_bound')

    def test_changed_finite_identity_or_bounds_fail(self):
        for key, value in [('inode', 1), ('memoryMax', 8*1024**3), ('pidsMax', 1024), ('memoryHigh', '1024')]:
            f = fixture(); f[key] = value
            self.assertEqual(guard.admission(f)['reason'], 'cgroup_bounds_or_identity_changed')

    def test_missing_and_invalid_counter_fail(self):
        for key in ['inode', 'stat', 'psi', 'oom', 'pidsMax']:
            f = fixture(); del f[key]
            self.assertFalse(guard.admission(f)['allowed'])
        for value in [-1, True, '1', None]:
            f = fixture(); f['stat']['inactive_file'] = value
            self.assertEqual(guard.admission(f)['reason'], 'missing_or_invalid_counter')
        for value in [float('nan'), float('inf'), -1, '0']:
            f = fixture(); f['psi']['some'] = value
            self.assertFalse(guard.admission(f)['allowed'])

    def test_oom_and_identity_continuity(self):
        before = fixture(); self.assertTrue(guard.continuity(before, copy.deepcopy(before)))
        for key in ['oom', 'oom_kill']:
            after = fixture(); after['oom'][key] += 1
            self.assertFalse(guard.continuity(before, after))
        for key in ['inode', 'oom']:
            after = fixture(); del after[key]
            self.assertFalse(guard.continuity(before, after))

    def test_strict_counter_and_pressure_parsers(self):
        self.assertEqual(guard.keyed_integers('oom 1\noom_kill 0\n'), {'oom': 1, 'oom_kill': 0})
        for text in ['oom -1', 'oom 1\noom 2', 'oom']:
            with self.assertRaises(ValueError): guard.keyed_integers(text)
        self.assertEqual(guard.psi_values('some avg10=0.00 avg60=0 total=1\nfull avg10=0.50 avg60=0 total=0'), dict(some=0., full=.5))
        with self.assertRaises((ValueError, KeyError)): guard.psi_values('some avg10=nan')
        for text in ['\n', 'some avg10=99 avg10=0\nfull avg10=0', 'other avg10=0', 'some junk']:
            with self.assertRaises((ValueError, KeyError)): guard.psi_values(text)

    def test_stop_latch_is_authoritative_and_keeps_original_cause(self):
        with tempfile.TemporaryDirectory() as directory:
            stop = pathlib.Path(directory)/'stop.json'; dest = pathlib.Path(directory)/'checks.jsonl'
            stop.write_text('original-cause')
            with patch.object(guard, 'STOP', stop), patch.object(guard, 'snapshot') as read:
                self.assertFalse(guard.checkpoint(fixture(), dest, 'later'))
                read.assert_not_called()
                self.assertEqual(stop.read_text(), 'original-cause')

    def test_unreadable_or_incremented_oom_latches_and_stays_failed(self):
        for fail in ['read', 'oom']:
            with tempfile.TemporaryDirectory() as directory:
                stop = pathlib.Path(directory)/'stop.json'; dest = pathlib.Path(directory)/'checks.jsonl'
                new = fixture(); new['oom']['oom_kill'] += 1
                with patch.object(guard, 'STOP', stop), patch.object(guard, 'snapshot', side_effect=OSError('unreadable') if fail=='read' else None, return_value=new):
                    self.assertFalse(guard.checkpoint(fixture(), dest, fail))
                    self.assertTrue(stop.exists())


if __name__ == '__main__':
    unittest.main()
