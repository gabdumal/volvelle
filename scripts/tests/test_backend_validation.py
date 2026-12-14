from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

SCRIPT_DIRECTORY = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIRECTORY))

import run_backend_validation as validation  # noqa: E402


def worker_event(sequence: int, event_type: str, *, slot: int | None = 0, phase: str | None = None) -> dict[str, object]:
    return {
        "seq": sequence,
        "processId": 41,
        "shardId": "jvm-41",
        "slotId": slot,
        "requestId": "trial-1",
        "trialId": "trial-1",
        "trialIndex": 1,
        "eventType": event_type,
        "phase": phase,
        "outcome": None,
        "durationNanoseconds": 10 if event_type == "phase_finished" else None,
        "monotonicNanoseconds": sequence * 100,
        "wallClockUnixMilliseconds": 1_700_000_000_000 + sequence,
    }


def coordinator_event(sequence: int, event_type: str) -> dict[str, object]:
    return {
        "seq": sequence,
        "processId": 7,
        "shardId": "coordinator",
        "slotId": 0,
        "requestId": "trial-1",
        "trialId": "trial-1",
        "trialIndex": 1,
        "eventType": event_type,
        "phase": None,
        "outcome": "committed" if event_type == "persistence_completed" else None,
        "simulationId": "simulation-1",
        "attemptId": "attempt-1",
        "workerInstanceId": "worker-1",
        "monotonicNanoseconds": sequence * 100,
        "wallClockUnixMilliseconds": 1_700_000_000_000 + sequence,
    }



def coordinator_measurement_event(sequence: int, event_type: str) -> dict[str, object]:
    return {
        **coordinator_event(sequence, event_type),
        "slotId": None,
        "requestId": None,
        "trialId": None,
        "trialIndex": None,
        "attemptId": None,
        "workerInstanceId": None,
    }


class TestBackendValidationStatistics(unittest.TestCase):
    def test_trial_seed_matches_rust_seed_derivation(self) -> None:
        self.assertEqual(validation.derive_trial_game_seed(42, 1), -904118214436853041)

    def test_percentile_interpolates_between_observations(self) -> None:
        self.assertEqual(validation.percentile([10, 20, 30, 40], 0.5), 25.0)
        self.assertEqual(validation.percentile([10, 20, 30, 40], 0.95), 38.5)

    def test_repetition_statistics_use_repetitions_as_samples(self) -> None:
        result = validation.repetition_statistics([10, 12, 14, 16, 18])
        self.assertEqual(result["count"], 5)
        self.assertEqual(result["median"], 14)
        self.assertEqual(result["minimum"], 10)
        self.assertEqual(result["maximum"], 18)
        self.assertAlmostEqual(result["medianAbsoluteDeviation"], 2)
        self.assertIsNotNone(result["coefficientOfVariation"])

    def test_gc_pause_parser_accepts_decimal_comma_and_decimal_point(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            log_directory = Path(directory)
            (log_directory / "gc-shard-1-123.log").write_text(
                "\n".join([
                    "[info][gc] GC(0) Pause Young 51M->6M(258M) 2,386ms",
                    "[info][gc] GC(1) Pause Young 52M->7M(258M) 2.386ms",
                    "[info][gc] GC(2) Pause Full 52M->5M(258M) 0,461s",
                    "[info][gc] GC(3) Pause Young 53M->8M(258M) 1250us",
                ]),
                encoding="utf-8",
            )

            report = validation.parse_gc_logs(log_directory)

        self.assertEqual(report["logCount"], 1)
        self.assertEqual(report["pauseCount"], 4)
        self.assertAlmostEqual(report["totalPauseMilliseconds"], 467.022)
        self.assertAlmostEqual(report["maximumPauseMilliseconds"], 461.0)

    def test_jvm_runtime_summary_uses_per_process_gc_counter_deltas(self) -> None:
        samples = [
            {
                "processId": 41,
                "monotonicNanoseconds": 10,
                "heap": {"usedBytes": 100, "committedBytes": 200, "maxBytes": 500},
                "nonHeap": {"usedBytes": 30, "committedBytes": 60, "maxBytes": -1},
                "liveThreadCount": 4,
                "peakThreadCount": 5,
                "totalStartedThreadCount": 8,
                "loadedClassCount": 100,
                "totalLoadedClassCount": 120,
                "unloadedClassCount": 20,
                "memoryPools": [{"name": "eden", "usage": {"usedBytes": 70}, "peakUsage": {"usedBytes": 90}}],
                "garbageCollectors": [{"name": "young", "collectionCount": 2, "collectionTimeMilliseconds": 5}],
            },
            {
                "processId": 41,
                "monotonicNanoseconds": 20,
                "heap": {"usedBytes": 150, "committedBytes": 250, "maxBytes": 500},
                "nonHeap": {"usedBytes": 40, "committedBytes": 70, "maxBytes": -1},
                "liveThreadCount": 6,
                "peakThreadCount": 7,
                "totalStartedThreadCount": 12,
                "loadedClassCount": 110,
                "totalLoadedClassCount": 135,
                "unloadedClassCount": 25,
                "memoryPools": [{"name": "eden", "usage": {"usedBytes": 80}, "peakUsage": {"usedBytes": 110}}],
                "garbageCollectors": [{"name": "young", "collectionCount": 5, "collectionTimeMilliseconds": 17}],
            },
            {
                "processId": 42,
                "monotonicNanoseconds": 15,
                "heap": {"usedBytes": 90, "committedBytes": 180, "maxBytes": 400},
                "nonHeap": {"usedBytes": 20, "committedBytes": 50, "maxBytes": -1},
                "liveThreadCount": 3,
                "peakThreadCount": 4,
                "totalStartedThreadCount": 6,
                "loadedClassCount": 80,
                "totalLoadedClassCount": 90,
                "unloadedClassCount": 10,
                "memoryPools": [{"name": "eden", "usage": {"usedBytes": 50}, "peakUsage": {"usedBytes": 60}}],
                "garbageCollectors": [{"name": "young", "collectionCount": 1, "collectionTimeMilliseconds": 2}],
            },
        ]

        result = validation.summarize_jvm_runtime_metrics(samples)

        self.assertEqual(result["processCount"], 2)
        self.assertEqual(result["peakHeapUsedBytes"], 150)
        self.assertEqual(result["peakHeapCommittedBytes"], 250)
        self.assertEqual(result["peakLiveThreadCount"], 6)
        self.assertEqual(result["peakThreadCount"], 7)
        self.assertEqual(result["memoryPoolPeakUsageBytes"], {"eden": 80})
        self.assertEqual(result["memoryPoolReportedPeakUsageBytes"], {"eden": 110})
        self.assertEqual(result["garbageCollectorDeltas"]["young"], {
            "collectionCount": 3,
            "collectionTimeMilliseconds": 12,
        })
        self.assertEqual(result["classLoadDeltas"], {
            "totalLoadedClassCount": 15,
            "unloadedClassCount": 5,
        })


class TestCampaignOutputSafety(unittest.TestCase):
    def test_repository_output_must_be_git_ignored(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".gitignore").write_text("/artifacts/backend-validation/\n", encoding="utf-8")
            subprocess.run(["git", "init", "-q"], cwd=root, check=True)
            validation.ensure_campaign_output_is_ignored(root, root / "artifacts" / "backend-validation")

    def test_repository_output_rejects_unignored_directory(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".gitignore").write_text("/other-output/\n", encoding="utf-8")
            subprocess.run(["git", "init", "-q"], cwd=root, check=True)
            with self.assertRaisesRegex(validation.ValidationError, "must be ignored"):
                validation.ensure_campaign_output_is_ignored(root, root / "artifacts" / "backend-validation")

    def test_external_campaign_output_does_not_need_git_ignore(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "repository"
            external = Path(directory) / "campaign-output"
            root.mkdir()
            validation.ensure_campaign_output_is_ignored(root, external)

    def test_matrix_keeps_fixed_work_constant_and_saturation_scaled(self) -> None:
        config = {
            "matrix": {
                "modes": ["fixed-work", "saturation"],
                "repetitions": 2,
                "fixedTrialCount": 17,
                "trialsPerSlot": 5,
                "warmupTrialCount": 3,
                "seedBase": 100,
                "topologies": [
                    {"id": "one", "processCapacity": 1, "slotsPerProcess": 1, "globalExecutionSlots": 1},
                    {"id": "two", "processCapacity": 1, "slotsPerProcess": 2, "globalExecutionSlots": 2},
                ],
            },
            "workloads": [{"id": "workload-a"}],
        }
        points = validation.expand_matrix(config)
        fixed = [point for point in points if point["mode"] == "fixed-work"]
        saturation = [point for point in points if point["mode"] == "saturation"]
        self.assertTrue(all(point["measuredTrialCount"] == 17 for point in fixed))
        self.assertEqual(sorted(point["measuredTrialCount"] for point in saturation), [5, 5, 10, 10])
        self.assertEqual({point["masterSeed"] for point in fixed if point["repetition"] == 1}, {100})


class TestArchitectureFreezeGate(unittest.TestCase):
    def test_pending_freeze_marker_blocks_campaigns(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            marker = root / "scripts" / "backend-validation" / "architecture-freeze.json"
            marker.parent.mkdir(parents=True)
            marker.write_text(json.dumps({"status": "pending"}), encoding="utf-8")
            with self.assertRaisesRegex(validation.ValidationError, "Phase 5 architecture freeze"):
                validation.ensure_architecture_freeze(root)

    def test_frozen_marker_requires_passed_gates_without_git_checks(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            marker = root / "scripts" / "backend-validation" / "architecture-freeze.json"
            marker.parent.mkdir(parents=True)
            marker.write_text(json.dumps({
                "status": "frozen",
                "architectureCommit": None,
                "validation": {name: "passed" for name in validation.PHASE5_VALIDATION_GATES},
            }), encoding="utf-8")
            with mock.patch.object(
                validation,
                "command_output",
                side_effect=AssertionError("Git must not be queried by the architecture-freeze gate"),
            ):
                result = validation.ensure_architecture_freeze(root)
        self.assertIsNone(result["architectureCommit"])
        self.assertEqual(result["validation"], {name: "passed" for name in validation.PHASE5_VALIDATION_GATES})
        self.assertNotIn("workingTreeClean", result)

    def test_frozen_marker_ignores_git_history_and_worktree_state(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            marker = root / "scripts" / "backend-validation" / "architecture-freeze.json"
            marker.parent.mkdir(parents=True)
            marker.write_text(json.dumps({
                "status": "frozen",
                "architectureCommit": "b" * 40,
                "validation": {name: "passed" for name in validation.PHASE5_VALIDATION_GATES},
            }), encoding="utf-8")
            with mock.patch.object(
                validation,
                "command_output",
                side_effect=AssertionError("Git must not be queried by the architecture-freeze gate"),
            ):
                result = validation.ensure_architecture_freeze(root)
        self.assertEqual(result["architectureCommit"], "b" * 40)
        self.assertEqual(result["validation"], {name: "passed" for name in validation.PHASE5_VALIDATION_GATES})


class TestBackendValidationTrace(unittest.TestCase):
    def test_valid_worker_lifecycle_passes(self) -> None:
        events = [
            worker_event(1, "request_received", slot=None),
            worker_event(2, "admission_accepted"),
            worker_event(3, "execution_started"),
            worker_event(4, "phase_started", phase="playback"),
            worker_event(5, "phase_finished", phase="playback"),
            {**worker_event(6, "game_seed_applied"), "outcome": "12345"},
            worker_event(7, "execution_completed"),
            worker_event(8, "slot_released"),
            worker_event(9, "response_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "jvm-41.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            report = validation.validate_worker_trace(path, 1, errors)
        self.assertEqual(errors, [])
        self.assertEqual(report["maximumActiveSlots"], 1)
        self.assertEqual(report["phasePairs"], 1)

    def test_worker_trace_rejects_slot_release_before_terminal(self) -> None:
        events = [
            worker_event(1, "request_received", slot=None),
            worker_event(2, "admission_accepted"),
            worker_event(3, "execution_started"),
            worker_event(4, "slot_released"),
            worker_event(5, "execution_completed"),
            worker_event(6, "response_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "jvm-41.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            validation.validate_worker_trace(path, 1, errors)
        self.assertTrue(any("released its slot before execution became terminal" in error for error in errors))

    def test_worker_trace_rejects_cancelled_request_without_cancellation_event(self) -> None:
        events = [
            worker_event(1, "request_received", slot=None),
            worker_event(2, "admission_accepted"),
            worker_event(3, "execution_started"),
            worker_event(4, "execution_cancelled"),
            worker_event(5, "slot_released"),
            worker_event(6, "response_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "jvm-41.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            validation.validate_worker_trace(path, 1, errors)
        self.assertTrue(any("has no cancellation_requested event" in error for error in errors))

    def test_worker_trace_rejects_unknown_event_types(self) -> None:
        events = [
            worker_event(1, "request_received", slot=None),
            worker_event(2, "admission_accepted"),
            worker_event(3, "execution_started"),
            worker_event(4, "execution_completed"),
            worker_event(5, "slot_released"),
            worker_event(6, "response_completed"),
            worker_event(7, "legacy_worker_finished"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "jvm-41.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            validation.validate_worker_trace(path, 1, errors)
        self.assertTrue(any("unknown worker event type 'legacy_worker_finished'" in error for error in errors))

    def test_worker_trace_rejects_same_slot_overbooking(self) -> None:
        events = [
            worker_event(1, "request_received", slot=None),
            worker_event(2, "admission_accepted"),
            {**worker_event(3, "request_received", slot=None), "requestId": "trial-2", "trialId": "trial-2"},
            {**worker_event(4, "admission_accepted"), "requestId": "trial-2", "trialId": "trial-2"},
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "jvm-41.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            validation.validate_worker_trace(path, 1, errors)
        self.assertTrue(any("overlapping requests" in error for error in errors))
        self.assertTrue(any("ended with occupied slots" in error for error in errors))

    def test_coordinator_trace_requires_persistence_before_release(self) -> None:
        events = [
            coordinator_measurement_event(1, "measurement_started"),
            coordinator_event(2, "request_dispatched"),
            coordinator_event(3, "response_received"),
            coordinator_event(4, "persistence_started"),
            coordinator_event(5, "persistence_completed"),
            coordinator_event(6, "slot_released"),
            coordinator_measurement_event(7, "measurement_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            report = validation.validate_coordinator_trace(path, errors)
        self.assertEqual(errors, [])
        self.assertEqual(report["trialCount"], 1)

    def test_coordinator_trace_rejects_release_before_persistence(self) -> None:
        ordered = ["request_dispatched", "response_received", "persistence_started", "slot_released", "persistence_completed"]
        events = [coordinator_measurement_event(1, "measurement_started")]
        events.extend(coordinator_event(index + 1, event_type) for index, event_type in enumerate(ordered, 1))
        events.append(coordinator_measurement_event(len(events) + 1, "measurement_completed"))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            validation.validate_coordinator_trace(path, errors)
        self.assertTrue(any("coordinator lifecycle order is invalid" in error for error in errors))

    def test_incomplete_run_is_not_eligible_for_analysis(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            run_directory = Path(directory)
            run = {"status": "running", "globalExecutionSlots": 1, "slotsPerProcess": 1}
            report = validation.validate_run_artifacts(run_directory, run)
        self.assertFalse(report["eligibleForAnalysis"])
        self.assertGreater(len(report["missingArtifacts"]), 0)


class TestCgroupSampling(unittest.TestCase):
    def test_parses_unified_and_controller_memberships(self) -> None:
        unified = validation.parse_cgroup_memberships("0::/tenant/workload\n")
        self.assertEqual(unified["unifiedPath"], "/tenant/workload")
        legacy = validation.parse_cgroup_memberships(
            "5:memory:/tenant/memory\n7:cpu,cpuacct:/tenant/cpu\n"
        )
        self.assertEqual(legacy["controllers"]["memory"], "/tenant/memory")
        self.assertEqual(legacy["controllers"]["cpu"], "/tenant/cpu")
        self.assertEqual(legacy["controllers"]["cpuacct"], "/tenant/cpu")

    def test_reads_nested_cgroup_v2_limits_and_throttling(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            leaf = root / "tenant" / "workload"
            leaf.mkdir(parents=True)
            (leaf / "memory.max").write_text("1073741824\n", encoding="utf-8")
            (leaf / "memory.current").write_text("268435456\n", encoding="utf-8")
            (leaf / "cpu.max").write_text("150000 100000\n", encoding="utf-8")
            (leaf / "cpu.stat").write_text("usage_usec 900\nthrottled_usec 120\n", encoding="utf-8")
            (leaf / "memory.events").write_text("oom 0\noom_kill 0\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/workload\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "readable")
        self.assertEqual(result["version"], 2)
        self.assertEqual(result["memoryAvailableBytes"], 805306368)
        self.assertEqual(result["cpuQuotaCores"], 1.5)
        self.assertEqual(result["cpuStats"]["throttled_usec"], 120)

    def test_reads_nested_cgroup_v1_and_normalizes_throttled_time(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            memory = root / "memory" / "tenant" / "job"
            cpu = root / "cpu,cpuacct" / "tenant" / "job"
            memory.mkdir(parents=True)
            cpu.mkdir(parents=True)
            (memory / "memory.limit_in_bytes").write_text("2097152\n", encoding="utf-8")
            (memory / "memory.usage_in_bytes").write_text("524288\n", encoding="utf-8")
            (memory / "memory.failcnt").write_text("2\n", encoding="utf-8")
            (cpu / "cpu.cfs_quota_us").write_text("50000\n", encoding="utf-8")
            (cpu / "cpu.cfs_period_us").write_text("100000\n", encoding="utf-8")
            (cpu / "cpu.stat").write_text("nr_periods 10\nthrottled_time 2500000\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text(
                "5:memory:/tenant/job\n7:cpu,cpuacct:/tenant/job\n", encoding="utf-8"
            )

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "readable")
        self.assertEqual(result["version"], 1)
        self.assertEqual(result["memoryAvailableBytes"], 1572864)
        self.assertEqual(result["cpuQuotaCores"], 0.5)
        self.assertEqual(result["cpuStats"]["throttled_usec"], 2500)

    def test_does_not_fall_back_to_looser_parent_when_leaf_is_unreadable(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root
            (parent / "memory.max").write_text("max\n", encoding="utf-8")
            (parent / "memory.current").write_text("0\n", encoding="utf-8")
            leaf = root / "nested" / "leaf"
            leaf.mkdir(parents=True)
            membership = root / "proc-cgroup"
            membership.write_text("0::/nested/leaf\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "unreadable")
        self.assertIn("process cgroup", result["reason"])


class TestTraceSampling(unittest.TestCase):
    def test_runtime_sample_registers_worker_before_first_trial(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            events = Path(directory)
            trace = events / "jvm-41.jsonl"
            trace.write_text(
                json.dumps({
                    "processId": 41,
                    "trialId": None,
                    "eventType": "runtime_sample",
                }) + "\n",
                encoding="utf-8",
            )
            monitor = validation.TraceMonitor(events)
            active, coordinator_active, _ = monitor.sample()
            self.assertEqual(active, {41: 0})
            self.assertEqual(coordinator_active, 0)

            with trace.open("a", encoding="utf-8") as stream:
                stream.write(json.dumps({
                    "processId": 41,
                    "trialId": "trial-1",
                    "eventType": "execution_started",
                }) + "\n")
            active, _, _ = monitor.sample()
            self.assertEqual(active, {41: 1})

    def test_trace_monitor_phase_follows_event_order_not_wall_clock(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            events = Path(directory)
            trace = events / "coordinator-7.jsonl"
            trace.write_text(
                "".join(
                    json.dumps(event) + "\n"
                    for event in (
                        {
                            **coordinator_measurement_event(1, "measurement_started"),
                            "wallClockUnixMilliseconds": 2_000,
                        },
                        {
                            **coordinator_measurement_event(2, "measurement_completed"),
                            "wallClockUnixMilliseconds": 1_000,
                        },
                    )
                ),
                encoding="utf-8",
            )

            monitor = validation.TraceMonitor(events)
            _, _, phase = monitor.sample()

        self.assertEqual(phase, "post-measurement")

    def test_measured_worker_overlap_excludes_warmup_trials(self) -> None:
        events = []
        seq = 0
        for trial_id, slot in (("warmup-1", 0), ("warmup-2", 1)):
            seq += 1
            events.append({**worker_event(seq, "request_received", slot=None), "requestId": trial_id, "trialId": trial_id})
            seq += 1
            events.append({**worker_event(seq, "admission_accepted", slot=slot), "requestId": trial_id, "trialId": trial_id})
        # End both warm-up Trials before the measured Trial begins.
        for trial_id, slot in (("warmup-1", 0), ("warmup-2", 1)):
            for event_type in ("execution_started", "game_seed_applied", "execution_completed", "slot_released", "response_completed"):
                seq += 1
                event = {**worker_event(seq, event_type, slot=slot), "requestId": trial_id, "trialId": trial_id}
                if event_type == "game_seed_applied":
                    event["outcome"] = "100"
                events.append(event)
        measured_id = "measured-1"
        for event_type, slot in (("request_received", None), ("admission_accepted", 0), ("execution_started", 0), ("game_seed_applied", 0), ("execution_completed", 0), ("slot_released", 0), ("response_completed", 0)):
            seq += 1
            event = {**worker_event(seq, event_type, slot=slot), "requestId": measured_id, "trialId": measured_id}
            if event_type == "game_seed_applied":
                event["outcome"] = "200"
            events.append(event)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "jvm-41.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            report = validation.validate_worker_trace(path, 2, errors, {measured_id})
        self.assertEqual(errors, [])
        self.assertEqual(report["maximumActiveSlots"], 2)
        self.assertEqual(report["maximumMeasuredActiveSlots"], 1)

    def test_measured_coordinator_overlap_excludes_warmup_trials(self) -> None:
        events = []
        seq = 0
        warmup_trials = (("warmup-1", 0), ("warmup-2", 1))
        for trial_id, slot in warmup_trials:
            seq += 1
            events.append({**coordinator_event(seq, "request_dispatched"), "trialId": trial_id, "requestId": trial_id, "slotId": slot})
        for trial_id, slot in warmup_trials:
            for event_type in ("response_received", "persistence_started", "persistence_completed", "slot_released"):
                seq += 1
                events.append({**coordinator_event(seq, event_type), "trialId": trial_id, "requestId": trial_id, "slotId": slot})
        seq += 1
        events.append(coordinator_measurement_event(seq, "measurement_started"))
        trial_id = "measured-1"
        for event_type in ("request_dispatched", "response_received", "persistence_started", "persistence_completed", "slot_released"):
            seq += 1
            events.append({**coordinator_event(seq, event_type), "trialId": trial_id, "requestId": trial_id})
        seq += 1
        events.append(coordinator_measurement_event(seq, "measurement_completed"))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            report = validation.validate_coordinator_trace(path, errors, 2, {trial_id})
        self.assertEqual(errors, [])
        self.assertEqual(report["maximumConcurrentTrials"], 2)
        self.assertEqual(report["maximumMeasuredConcurrentTrials"], 1)
        self.assertIsNotNone(report["meanMeasuredConcurrentTrials"])
        self.assertGreater(report["meanMeasuredConcurrentTrials"], 0)

    def test_coordinator_metrics_capture_trials_shorter_than_resource_sample_interval(self) -> None:
        events = [
            coordinator_measurement_event(1, "measurement_started"),
            {**coordinator_event(2, "request_dispatched"), "monotonicNanoseconds": 110},
            {**coordinator_event(3, "response_received"), "monotonicNanoseconds": 115},
            {**coordinator_event(4, "persistence_started"), "monotonicNanoseconds": 116},
            {**coordinator_event(5, "persistence_completed"), "monotonicNanoseconds": 139},
            {**coordinator_event(6, "slot_released"), "monotonicNanoseconds": 140},
            {**coordinator_measurement_event(7, "measurement_completed"), "monotonicNanoseconds": 200},
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            report = validation.validate_coordinator_trace(path, errors, 1, {"trial-1"})

        self.assertEqual(errors, [])
        self.assertEqual(report["maximumMeasuredConcurrentTrials"], 1)
        self.assertAlmostEqual(report["meanMeasuredConcurrentTrials"], 0.3)
        self.assertEqual(report["measurementDurationNanoseconds"], 100)
        self.assertEqual(report["activeTrialNanosecondsDuringMeasurement"], 30)

    def test_coordinator_concurrency_clips_trial_leases_to_measurement_window(self) -> None:
        events = [
            {**coordinator_event(1, "request_dispatched"), "monotonicNanoseconds": 80},
            {**coordinator_measurement_event(2, "measurement_started"), "monotonicNanoseconds": 100},
            {**coordinator_event(3, "response_received"), "monotonicNanoseconds": 150},
            {**coordinator_event(4, "persistence_started"), "monotonicNanoseconds": 160},
            {**coordinator_measurement_event(5, "measurement_completed"), "monotonicNanoseconds": 200},
            {**coordinator_event(6, "persistence_completed"), "monotonicNanoseconds": 210},
            {**coordinator_event(7, "slot_released"), "monotonicNanoseconds": 220},
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
            errors: list[str] = []
            report = validation.validate_coordinator_trace(path, errors, 1, {"trial-1"})

        self.assertEqual(errors, [])
        self.assertEqual(report["activeTrialNanosecondsDuringMeasurement"], 100)
        self.assertEqual(report["maximumMeasuredConcurrentTrials"], 1)
        self.assertEqual(report["meanMeasuredConcurrentTrials"], 1.0)


if __name__ == "__main__":
    unittest.main()
