"""Pure v69 admission checks; no browser, cgroup changes, or real lock needed."""
import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("owned_admission", Path(__file__).with_name("workspace62-locked.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


def valid():
    return {"inode": 20711821, "maximum": 4294967296, "high": 4294967296,
            "current": 3676442624, "pids": 11, "pidsMaximum": 512,
            "stat": {"inactive_file": 1390206976, "file_dirty": 40960,
                     "file_writeback": 0, "shmem": 0},
            "pressure": {"some": 0.0, "full": 0.0},
            "events": {"oom": 32, "oom_kill": 11}}


class Admission(unittest.TestCase):
    def test_measured_cache_positive(self):
        result = guard.admission(valid())
        self.assertTrue(result["admitted"])
        self.assertEqual(result["effectiveEstimatedHeadroomBytes"], 2008690688)

    def test_busy_is_not_admission(self):
        self.assertFalse(guard.admission(valid(), busy=True)["admitted"])

    def test_raw_floor(self):
        value = valid()
        value["current"] = value["maximum"] - guard.RAW_FLOOR
        self.assertTrue(guard.admission(value)["admitted"])
        value["current"] += 1
        self.assertFalse(guard.admission(value)["admitted"])

    def test_effective_floor(self):
        value = valid()
        value["current"] = value["maximum"] - guard.RAW_FLOOR
        value["stat"].update(inactive_file=guard.EFFECTIVE_FLOOR - guard.RAW_FLOOR,
                             file_dirty=0)
        self.assertTrue(guard.admission(value)["admitted"])
        value["stat"]["inactive_file"] -= 1
        self.assertFalse(guard.admission(value)["admitted"])

    def test_dirty_writeback_and_shmem_subtracted(self):
        value = valid()
        value["stat"].update(inactive_file=100, file_dirty=40, file_writeback=40, shmem=40)
        self.assertEqual(guard.admission(value)["inactiveFileEstimateBytes"], 0)
        self.assertFalse(guard.admission(value)["admitted"])

    def test_active_file_and_slab_do_not_count(self):
        value = valid()
        value["stat"].update(inactive_file=0, active_file=10**12, slab_reclaimable=10**12)
        self.assertFalse(guard.admission(value)["admitted"])

    def test_pressure_pid_and_identity_negatives(self):
        for key, bad in [("pids", 351), ("pidsMaximum", 513), ("inode", 1), ("maximum", 8589934592)]:
            value = valid()
            value[key] = bad
            self.assertFalse(guard.admission(value)["admitted"])
        for key, bad in [("some", 5.0), ("full", 1.0), ("full", float("nan"))]:
            value = valid()
            value["pressure"][key] = bad
            self.assertFalse(guard.admission(value)["admitted"])

    def test_missing_or_invalid_fails_closed(self):
        for category, key in [("stat", "inactive_file"), ("events", "oom"), ("pressure", "full")]:
            value = valid()
            del value[category][key]
            self.assertFalse(guard.admission(value)["admitted"])
        value = valid()
        value["current"] = -1
        self.assertFalse(guard.admission(value)["admitted"])

    def test_each_finite_high_bound_applies_without_summing(self):
        value = valid()
        value["high"] = value["current"] + guard.RAW_FLOOR - 1
        self.assertFalse(guard.admission(value)["admitted"])

    def test_identity_and_oom_counters_must_remain_equal(self):
        before = valid()
        self.assertTrue(guard.same_epoch(before, copy.deepcopy(before)))
        for category, key in [("events", "oom"), ("events", "oom_kill")]:
            after = copy.deepcopy(before)
            after[category][key] += 1
            self.assertFalse(guard.same_epoch(before, after))
        after = copy.deepcopy(before)
        after["inode"] += 1
        self.assertFalse(guard.same_epoch(before, after))
        del after["events"]
        self.assertFalse(guard.same_epoch(before, after))
        after = copy.deepcopy(before)
        after["maximum"] *= 2
        self.assertFalse(guard.same_epoch(before, after))
        after = copy.deepcopy(before)
        after["high"] -= 1
        self.assertFalse(guard.same_epoch(before, after))


if __name__ == "__main__":
    unittest.main()