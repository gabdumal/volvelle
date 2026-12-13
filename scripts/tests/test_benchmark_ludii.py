"""Tests for the baseline report integrity checks."""

from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[1] / "benchmark_ludii.py"
SPEC = importlib.util.spec_from_file_location("analyze_ludii_baseline", MODULE_PATH)
assert SPEC is not None and SPEC.loader is not None
ANALYZER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ANALYZER)


def build_report(worker_count: int, *, changed_seed_index: int | None = None) -> dict:
    trials = []
    for trial_index in range(4):
        game_seed = 10_000 + trial_index * 10
        if changed_seed_index == trial_index:
            game_seed += 1
        trials.append(
            {
                "globalTrialIndex": trial_index,
                "seedOfGame": game_seed,
                "seedOfPlayout": game_seed + 1,
                "seedsOfAgents": [game_seed + 2, game_seed + 3],
            }
        )
    return {
        "schemaVersion": 6,
        "_path": f"baseline-{worker_count}.json",
        "trialDistribution": "fixed-work",
        "requestedTotalTrialCount": 4,
        "workerCount": worker_count,
        "globalExecutionSlots": worker_count,
        "seedBase": 10_000,
        "repetitionNumber": 1,
        "workload": "fixture",
        "topology": "process-per-worker",
        "workerProcesses": [
            {"summary": {"trials": trials}},
        ],
    }


class TestTrialIdentityValidation(unittest.TestCase):
    def test_accepts_fixed_work_reports_with_identical_trial_seeds(self) -> None:
        reports = [build_report(1), build_report(2), build_report(4)]
        ANALYZER.validate_report_trial_integrity(reports)
        ANALYZER.validate_fixed_work_equivalence(reports)

    def test_rejects_duplicate_global_trial_index(self) -> None:
        report = build_report(1)
        trials = report["workerProcesses"][0]["summary"]["trials"]
        trials[1]["globalTrialIndex"] = trials[0]["globalTrialIndex"]
        with self.assertRaisesRegex(ValueError, "duplicate global Trial index"):
            ANALYZER.validate_report_trial_integrity([report])

    def test_rejects_duplicate_game_seed(self) -> None:
        report = build_report(1)
        trials = report["workerProcesses"][0]["summary"]["trials"]
        trials[1]["seedOfGame"] = trials[0]["seedOfGame"]
        with self.assertRaisesRegex(ValueError, "assigned to more than one Trial"):
            ANALYZER.validate_report_trial_integrity([report])

    def test_rejects_missing_trial_index(self) -> None:
        report = build_report(1)
        report["workerProcesses"][0]["summary"]["trials"].pop()
        with self.assertRaisesRegex(ValueError, "incomplete or unexpected"):
            ANALYZER.validate_report_trial_integrity([report])

    def test_rejects_seed_drift_between_worker_counts(self) -> None:
        reports = [build_report(1), build_report(2, changed_seed_index=2)]
        with self.assertRaisesRegex(ValueError, "identities/seeds differ"):
            ANALYZER.validate_fixed_work_equivalence(reports)


class TestResourceTimelineValidation(unittest.TestCase):
    def test_summarizes_complete_and_partial_rss_samples(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            directory = Path(temporary_directory)
            report_path = directory / "baseline.json"
            resource_path = directory / "resources.csv"
            resource_path.write_text(
                "sampleIndex,elapsedNanoseconds,sampledAtEpochMilliseconds,aggregateResidentSetBytes,"
                "liveProcessCount,rssAvailableProcessCount,systemFreeMemoryBytes,systemCpuLoad,"
                "workerIndex,processId,processResidentSetBytes\n"
                "0,1000000,1000,300,2,2,1000,0.4,0,100,100\n"
                "0,1000000,1000,300,2,2,1000,0.4,1,101,200\n"
                "1,51000000,1050,,2,1,900,0.7,0,100,120\n"
                "1,51000000,1050,,2,1,900,0.7,1,101,\n",
                encoding="utf-8",
            )
            report = {
                "schemaVersion": 6,
                "_path": str(report_path),
                "resourceSamplesCsvFile": "resources.csv",
            }

            summary = ANALYZER.resource_sample_summary(report)

            self.assertEqual(summary["resourceSampleCount"], 2)
            self.assertEqual(summary["resourceSampleDurationMilliseconds"], 51.0)
            self.assertEqual(summary["medianResourceSampleIntervalMilliseconds"], 50.0)
            self.assertEqual(summary["maximumResourceSampleIntervalMilliseconds"], 50.0)
            self.assertEqual(summary["meanSampledAggregateResidentSetBytes"], 300)
            self.assertEqual(summary["peakSampledAggregateResidentSetBytesFromTimeline"], 300)
            self.assertEqual(summary["maximumLiveWorkerProcessCount"], 2)
            self.assertEqual(summary["completeAggregateRssSampleCount"], 1)
            self.assertEqual(summary["minimumSampledSystemFreeMemoryBytes"], 900)
            self.assertAlmostEqual(summary["meanSampledSystemCpuLoad"], 0.55)

    def test_rejects_missing_resource_timeline(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            report = {
                "schemaVersion": 6,
                "_path": str(Path(temporary_directory) / "baseline.json"),
                "resourceSamplesCsvFile": "resources.csv",
            }
            with self.assertRaisesRegex(ValueError, "does not exist"):
                ANALYZER.resource_sample_summary(report)

    def test_rejects_non_contiguous_sample_indexes(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            directory = Path(temporary_directory)
            report = {
                "schemaVersion": 6,
                "_path": str(directory / "baseline.json"),
                "resourceSamplesCsvFile": "resources.csv",
            }
            (directory / "resources.csv").write_text(
                "sampleIndex,elapsedNanoseconds,sampledAtEpochMilliseconds,aggregateResidentSetBytes,"
                "liveProcessCount,rssAvailableProcessCount,systemFreeMemoryBytes,systemCpuLoad,"
                "workerIndex,processId,processResidentSetBytes\n"
                "1,1000000,1000,,0,0,1000,0.4,,,,\n",
                encoding="utf-8",
            )
            with self.assertRaisesRegex(ValueError, "not contiguous"):
                ANALYZER.resource_sample_summary(report)

    def test_rejects_incomplete_aggregate_rss_claim(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            directory = Path(temporary_directory)
            report_path = directory / "baseline.json"
            resource_path = directory / "resources.csv"
            resource_path.write_text(
                "sampleIndex,elapsedNanoseconds,sampledAtEpochMilliseconds,aggregateResidentSetBytes,"
                "liveProcessCount,rssAvailableProcessCount,systemFreeMemoryBytes,systemCpuLoad,"
                "workerIndex,processId,processResidentSetBytes\n"
                "0,1000000,1000,100,2,1,1000,0.4,0,100,100\n"
                "0,1000000,1000,100,2,1,1000,0.4,1,101,\n",
                encoding="utf-8",
            )
            report = {
                "schemaVersion": 6,
                "_path": str(report_path),
                "resourceSamplesCsvFile": "resources.csv",
            }
            with self.assertRaisesRegex(ValueError, "aggregate RSS is incomplete or incorrect"):
                ANALYZER.resource_sample_summary(report)


if __name__ == "__main__":
    unittest.main()
