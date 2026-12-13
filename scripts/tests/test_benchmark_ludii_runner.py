"""Tests for the resumable Phase 0 benchmark runner."""

from __future__ import annotations

import importlib.util
import tempfile
import unittest
import re
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[1] / "benchmark_ludii.py"
SPEC = importlib.util.spec_from_file_location("benchmark_ludii", MODULE_PATH)
assert SPEC is not None and SPEC.loader is not None
BENCHMARK = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BENCHMARK)


class TestConfigurationFingerprint(unittest.TestCase):
    def test_fingerprint_is_independent_of_mapping_key_order(self) -> None:
        first = {"workers": [1, 2, 4], "seed": 20261213}
        second = {"seed": 20261213, "workers": [1, 2, 4]}
        self.assertEqual(
            BENCHMARK.configuration_fingerprint(first),
            BENCHMARK.configuration_fingerprint(second),
        )

    def test_fingerprint_changes_when_benchmark_parameters_change(self) -> None:
        first = {"workers": [1, 2, 4], "seed": 20261213}
        second = {"workers": [1, 2, 4], "seed": 20261214}
        self.assertNotEqual(
            BENCHMARK.configuration_fingerprint(first),
            BENCHMARK.configuration_fingerprint(second),
        )


class TestManifestPersistence(unittest.TestCase):
    def test_manifest_is_persisted_and_reloaded(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            state_directory = Path(temporary_directory)
            configuration = {"seed": 20261213, "workers": [1, 2, 4]}
            fingerprint = BENCHMARK.configuration_fingerprint(configuration)
            manifest = BENCHMARK.load_or_create_manifest(state_directory, fingerprint, configuration)
            manifest["jobs"]["fixture__saturation__1workers__rep-001"] = {"status": "completed"}
            BENCHMARK.persist_manifest(state_directory, manifest)

            restored = BENCHMARK.load_or_create_manifest(state_directory, fingerprint, configuration)

            self.assertEqual(
                restored["jobs"]["fixture__saturation__1workers__rep-001"]["status"],
                "completed",
            )

    def test_manifest_rejects_a_different_configuration(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            state_directory = Path(temporary_directory)
            original = {"seed": 20261213}
            BENCHMARK.persist_manifest(
                state_directory,
                {
                    "schemaVersion": BENCHMARK.MANIFEST_SCHEMA_VERSION,
                    "fingerprint": BENCHMARK.configuration_fingerprint(original),
                    "configuration": original,
                    "jobs": {},
                },
            )
            with self.assertRaisesRegex(ValueError, "does not match"):
                BENCHMARK.load_or_create_manifest(
                    state_directory,
                    BENCHMARK.configuration_fingerprint({"seed": 20261214}),
                    {"seed": 20261214},
                )


class TestBenchmarkMatrix(unittest.TestCase):
    def test_matrix_rotates_worker_order_between_repetitions(self) -> None:
        class Arguments:
            workloads = ["fixture"]
            worker_counts = (1, 2, 4)
            repetitions = 3
            distribution = "saturation"

        jobs = BENCHMARK.build_jobs(Arguments())
        self.assertEqual([job["workers"] for job in jobs], [1, 2, 4, 2, 4, 1, 4, 1, 2])
        self.assertEqual([job["repetition"] for job in jobs], [1, 1, 1, 2, 2, 2, 3, 3, 3])

    def test_job_identity_is_stable(self) -> None:
        job = {"workload": "hex-uct", "distribution": "fixed-work", "workers": 4, "repetition": 2}
        self.assertEqual(
            BENCHMARK.job_identifier(job),
            "hex-uct__fixed-work__4workers__rep-002",
        )


class TestWorkloadRegistry(unittest.TestCase):
    def test_default_workloads_match_the_kotlin_registry(self) -> None:
        repository_root = Path(__file__).resolve().parents[2]
        kotlin_source = (
            repository_root
            / "ludii-service/modules/diagnostics/src/main/kotlin/com/gabdumal/volvelle/diagnostics/ludii/BenchmarkOfLudiiBaseline.kt"
        ).read_text(encoding="utf-8")
        registered_workloads = set(
            re.findall(r'WorkloadOfLudiiBaseline\(\s*id\s*=\s*"([^"]+)"', kotlin_source)
        )

        self.assertEqual(set(BENCHMARK.DEFAULT_WORKLOADS), registered_workloads)


class TestLegacyReportAdoption(unittest.TestCase):
    def test_adopts_only_a_complete_report_with_matching_parameters(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            directory = Path(temporary_directory)
            report_path = directory / "baseline-fixture-1workers-saturation-20261213-000000.json"
            trials_path = directory / "trials-fixture-1workers-saturation-20261213-000000.csv"
            trials_path.write_text("globalTrialIndex,seedOfGame\n0,10\n1,20\n", encoding="utf-8")
            (directory / "resources.csv").write_text(
                "sampleIndex,elapsedNanoseconds,sampledAtEpochMilliseconds,aggregateResidentSetBytes,"
                "liveProcessCount,rssAvailableProcessCount,systemFreeMemoryBytes,systemCpuLoad,"
                "workerIndex,processId,processResidentSetBytes\n"
                "0,1000,1000,,0,0,1000,0.2,,,\n",
                encoding="utf-8",
            )
            report = {
                "schemaVersion": 6,
                "workload": "fixture",
                "workerCount": 1,
                "trialDistribution": "saturation",
                "repetitionNumber": 1,
                "seedBase": 42,
                "warmupTrialsPerWorker": 1,
                "trialsPerWorker": 2,
                "requestedTotalTrialCount": None,
                "threadAllocationMeasurementEnabled": False,
                "gitCommit": None,
                "gitWorkingTreeDirty": None,
                "runLabel": None,
                "powerProfile": None,
                "powerSource": None,
                "hostNotes": None,
                "javaVersion": "25",
                "ludiiJarSha256": "jar-hash",
                "jvmMemoryAndProfilingArguments": [],
                "resourceSamplesCsvFile": "resources.csv",
                "workerProcesses": [{"summary": {"trials": [
                    {"globalTrialIndex": 0, "seedOfGame": 10, "seedOfPlayout": 11, "seedsOfAgents": [12]},
                    {"globalTrialIndex": 1, "seedOfGame": 20, "seedOfPlayout": 21, "seedsOfAgents": [22]},
                ]}}],
            }
            report_path.write_text(__import__("json").dumps(report), encoding="utf-8")
            job = {"workload": "fixture", "distribution": "saturation", "workers": 1, "repetition": 1}
            configuration = {
                "seedBase": 42,
                "warmupTrials": 1,
                "threadAllocation": False,
                "gitCommit": None,
                "gitWorkingTreeDirty": None,
                "runLabel": None,
                "powerProfile": None,
                "powerSource": None,
                "hostNotes": None,
                "javaVersion": "25",
                "ludiiJarSha256": "jar-hash",
                "trialsPerWorker": 2,
                "totalTrials": None,
                "jfr": False,
            }

            adopted = BENCHMARK.find_existing_report(directory, job, configuration)

            self.assertEqual(adopted, report_path)

    def test_does_not_adopt_report_with_different_trial_count(self) -> None:
        job = {"workload": "fixture", "distribution": "saturation", "workers": 1, "repetition": 1}
        configuration = {
            "seedBase": 42, "warmupTrials": 1, "threadAllocation": False,
            "gitCommit": None, "gitWorkingTreeDirty": None, "runLabel": None,
            "powerProfile": None, "powerSource": None, "hostNotes": None,
            "javaVersion": "25", "ludiiJarSha256": "jar-hash",
            "trialsPerWorker": 3, "totalTrials": None, "jfr": False,
        }
        with tempfile.TemporaryDirectory() as temporary_directory:
            directory = Path(temporary_directory)
            report_path = directory / "baseline-fixture-1workers-saturation-20261213-000000.json"
            report_path.write_text("{}", encoding="utf-8")
            rejected_reports: list[str] = []
            self.assertIsNone(
                BENCHMARK.find_existing_report(
                    directory,
                    job,
                    configuration,
                    rejected_reports,
                ),
            )
            self.assertTrue(rejected_reports)


if __name__ == "__main__":
    unittest.main()
