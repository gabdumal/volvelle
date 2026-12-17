from __future__ import annotations

import argparse
import csv
import json
import subprocess
import sys
import tempfile
import unittest
import warnings
import zipfile
from pathlib import Path
from unittest import mock

SCRIPT_DIRECTORY = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIRECTORY))

import run_backend_validation as validation


def runtime_event(
    sequence: int, event_type: str, *, slot: int | None = 0, phase: str | None = None
) -> dict[str, object]:
    return {
        "seq": sequence,
        "processId": 41,
        "runtimeInstanceId": "41",
        "slotIndex": slot,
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
        "slotIndex": 0,
        "requestId": "trial-1",
        "trialId": "trial-1",
        "trialIndex": 1,
        "eventType": event_type,
        "phase": None,
        "outcome": (
            "committed"
            if event_type == "persistence_completed"
            else "completed"
            if event_type == "response_received"
            else None
        ),
        "simulationId": "simulation-1",
        "attemptId": "attempt-1",
        "runtimeInstanceId": "41",
        "monotonicNanoseconds": sequence * 100,
        "wallClockUnixMilliseconds": 1_700_000_000_000 + sequence,
    }


def coordinator_measurement_event(sequence: int, event_type: str) -> dict[str, object]:
    return {
        **coordinator_event(sequence, event_type),
        "slotIndex": None,
        "requestId": None,
        "trialId": None,
        "trialIndex": None,
        "attemptId": None,
        "runtimeInstanceId": None,
    }


class TestBackendValidationStatistics(unittest.TestCase):
    def test_saturation_requires_a_trial_that_was_never_dispatched(self) -> None:
        self.assertTrue(
            validation.saturation_queue_has_unattempted_backlog(
                {"trialIds": ["trial-1", "trial-2"], "attemptedTrialIds": ["trial-1"]}
            )
        )
        self.assertFalse(
            validation.saturation_queue_has_unattempted_backlog(
                {
                    "trialIds": ["trial-1", "trial-2"],
                    "attemptedTrialIds": ["trial-1", "trial-2"],
                }
            )
        )

    def test_trial_seeds_are_fresh_signed_64_bit_values_and_unique_within_a_simulation(
        self,
    ) -> None:
        with mock.patch.object(
            validation.secrets, "randbits", side_effect=[0, 0, (1 << 64) - 1, 1]
        ):
            self.assertEqual(validation.generate_unique_game_seeds(3), [0, -1, 1])

    def test_campaign_manifest_uses_v1_for_the_gameplay_metrics_contract(self) -> None:
        current = {
            "schemaVersion": 1,
            "seedPolicy": {
                "representation": "signed 64-bit integer persisted on each Trial",
            },
            "points": [
                {
                    "runtimeProcessCount": 1,
                    "trialSlotCount": 1,
                    "trialSeeds": [11, 12],
                    "warmupTrialSeeds": [10],
                }
            ],
        }
        self.assertEqual(validation.SCHEMA_VERSION, 1)
        self.assertEqual(validation.validate_campaign_manifest_schema(current), current)

    def test_campaign_manifest_requires_per_trial_seed_plan(self) -> None:
        manifest_without_trial_seeds = {
            "schemaVersion": 1,
            "points": [{}],
        }
        with self.assertRaisesRegex(
            validation.ValidationError, "persisted per-Trial and warmup seeds"
        ):
            validation.validate_campaign_manifest_schema(manifest_without_trial_seeds)

    def test_campaign_manifest_validation_does_not_gate_on_schema_label(self) -> None:
        manifest = {
            "schemaVersion": 999,
            "seedPolicy": {
                "representation": "signed 64-bit integer persisted on each Trial"
            },
            "points": [
                {
                    "runtimeProcessCount": 1,
                    "trialSlotCount": 1,
                    "trialSeeds": [11],
                    "warmupTrialSeeds": [],
                }
            ],
        }
        self.assertIs(validation.validate_campaign_manifest_schema(manifest), manifest)

    def test_campaign_manifest_rejects_multiple_runtime_processes(self) -> None:
        manifest = {
            "schemaVersion": 1,
            "seedPolicy": {
                "representation": "signed 64-bit integer persisted on each Trial"
            },
            "points": [
                {
                    "runtimeProcessCount": 2,
                    "trialSlotCount": 2,
                    "trialSeeds": [11],
                    "warmupTrialSeeds": [],
                }
            ],
        }
        with self.assertRaisesRegex(
            validation.ValidationError, "runtimeProcessCount = 1"
        ):
            validation.validate_campaign_manifest_schema(manifest)

    def test_campaign_manifest_rejects_boolean_runtime_process_count(self) -> None:
        manifest = {
            "schemaVersion": 1,
            "seedPolicy": {
                "representation": "signed 64-bit integer persisted on each Trial"
            },
            "points": [
                {
                    "runtimeProcessCount": True,
                    "trialSlotCount": 1,
                    "trialSeeds": [11],
                    "warmupTrialSeeds": [],
                }
            ],
        }
        with self.assertRaisesRegex(
            validation.ValidationError, "runtimeProcessCount = 1"
        ):
            validation.validate_campaign_manifest_schema(manifest)

    def test_campaign_config_validation_does_not_gate_on_schema_label(self) -> None:
        configuration = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8")
        )
        configuration["schemaVersion"] = 999
        validation.ensure_campaign_config(configuration)

    def test_historical_campaigns_infer_profile_ceiling_from_their_slot_ladder(
        self,
    ) -> None:
        configuration = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8")
        )
        configuration["matrix"]["modes"] = ["fixed-work"]
        configuration["matrix"]["trialSlotCounts"] = [1, 2]
        for workload in configuration["workloads"]:
            workload.pop("maximumConcurrentTrials", None)

        validation.ensure_campaign_config(configuration)
        points = validation.expand_matrix(configuration)
        self.assertEqual(len(points), 8 * 2 * 5)
        self.assertEqual({point["trialSlotCount"] for point in points}, {1, 2})
        self.assertEqual(
            validation.maximum_concurrent_trials_for(
                configuration["workloads"][0], configuration["matrix"]
            ),
            2,
        )

    def test_historical_campaigns_can_validate_without_the_new_host_capacity_guard(
        self,
    ) -> None:
        configuration = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8")
        )
        configuration["resources"].pop("minimumCpuParallelismCores")
        validation.ensure_campaign_config(
            configuration, require_complete_workload_matrix=False
        )
        with self.assertRaisesRegex(
            validation.ValidationError, "minimumCpuParallelismCores"
        ):
            validation.ensure_campaign_config(configuration)

    def test_campaign_config_rejects_non_positive_abort_thresholds(self) -> None:
        configuration = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8")
        )
        configuration["resources"]["maxAggregateRssBytes"] = 0
        with self.assertRaisesRegex(validation.ValidationError, "maxAggregateRssBytes"):
            validation.ensure_campaign_config(configuration)

        configuration["resources"]["maxAggregateRssBytes"] = None
        configuration["resources"]["maxCpuThrottledUsecDelta"] = -1
        with self.assertRaisesRegex(
            validation.ValidationError, "maxCpuThrottledUsecDelta"
        ):
            validation.ensure_campaign_config(configuration)

    def test_canonical_campaign_configuration_uses_schema_v1(self) -> None:
        configuration = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8")
        )
        self.assertEqual(configuration["schemaVersion"], 1)

    def test_resource_policy_is_shared_and_defines_the_canonical_capacity_model(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        admission = policy["trialSlotAdmission"]
        capacity_model = policy["capacityModel"]
        calibration = policy["memoryCalibration"]
        self.assertEqual(admission["unknownMemoryLimitFallbackCapacity"], 1)
        self.assertEqual(
            admission["calibratedMemoryBudgetEnvironmentVariable"],
            "VOLVELLE_TRIAL_SLOT_MEMORY_MIB",
        )
        self.assertEqual(capacity_model["optimizationWorkload"], "uct-uct")
        self.assertEqual(
            capacity_model["capacityOperation"],
            "minimum-of-resource-and-operator-policy-constraints",
        )
        self.assertEqual(
            capacity_model["constraints"],
            [
                "cpu-capacity",
                "memory-capacity",
                "operator-preference-ceiling",
                "runtime-representation-limit",
            ],
        )
        self.assertEqual(
            capacity_model["workloadCorrectnessCeiling"],
            "benchmark-catalogue-only-not-applied-to-application-runtime-admission",
        )
        self.assertEqual(
            capacity_model["operatorPreference"],
            "saved-global-trial-slot-preference-is-a-ceiling",
        )
        self.assertEqual(
            capacity_model["runtimeRepresentation"]["maximumSlotCapacity"],
            (1 << 31) - 1,
        )
        for case in capacity_model["memory"]["capacityConformanceCases"]:
            self.assertEqual(
                validation.memory_capacity_admitted_by_budget(
                    case["usableMemoryBytes"],
                    case["sharedRuntimeBytes"],
                    case["marginalAdditionalSlotBytes"],
                ),
                case["expectedCapacity"],
                case["name"],
            )
        self.assertEqual(calibration["slotCounts"], [1, 2, 4])
        self.assertEqual(calibration["requiredSlotCounts"], [1, 2, 4])
        self.assertEqual(
            set(calibration["requiredWorkloadKinds"]),
            {"random-only", "uct-containing"},
        )
        self.assertEqual(
            calibration["agentKindMap"],
            {"Random": "random-only", "UCT": "uct-containing"},
        )
        self.assertEqual(
            calibration["workloadKindPrecedence"],
            ["uct-containing", "random-only"],
        )
        self.assertEqual(calibration["minimumRepetitions"], 5)
        self.assertEqual(calibration["percentileMethod"], "nearest-rank")
        self.assertEqual(calibration["comparisonAggregation"], "maximum-per-repetition")
        evidence = calibration["evidence"]
        self.assertEqual(
            evidence["reviewStatus"],
            "ready_for_operator_review_not_automatically_approved",
        )
        self.assertEqual(
            evidence["campaignId"], "random-uct-workload-matrix-memory-calibration-v3"
        )
        self.assertEqual(evidence["campaignValidation"]["validatedPointCount"], 120)
        self.assertEqual(
            evidence["workloadClassEstimates"][1]["marginalP95BytesPerAdditionalSlot"],
            178_970_624,
        )
        self.assertEqual(
            evidence["recommendedPerAdditionalSlotBudgetBytes"], 223_713_280
        )
        self.assertEqual(evidence["recommendedPerAdditionalSlotBudgetMiB"], 214)
        self.assertEqual(
            policy["memoryEnvelope"],
            {
                "nativeOverheadDivisor": 2,
                "minimumNativeOverheadMiB": 512,
                "systemApplicationReserveDivisor": 20,
                "minimumSystemApplicationReserveMiB": 1536,
            },
        )
        mebibyte = validation.BYTES_PER_MEBIBYTE
        gibibyte = 1024**3
        self.assertEqual(
            validation.native_overhead_budget_bytes(
                1536 * mebibyte, resource_policy=policy
            ),
            768 * mebibyte,
        )
        self.assertEqual(
            validation.system_application_reserve_bytes(
                64 * gibibyte, resource_policy=policy
            ),
            (64 * gibibyte) // 20,
        )

    def test_resource_policy_rejects_boolean_schema_versions(self) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["schemaVersion"] = True
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(validation.ValidationError, "schemaVersion 1"):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_unknown_memory_fallback_outside_platform_usize(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["trialSlotAdmission"]["unknownMemoryLimitFallbackCapacity"] = (
                validation.sys.maxsize + 1
            )
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(
                validation.ValidationError, "positive platform-sized integer"
            ):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_unknown_memory_fallback_above_runtime_limit(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["trialSlotAdmission"]["unknownMemoryLimitFallbackCapacity"] = (
                policy["capacityModel"]["runtimeRepresentation"]["maximumSlotCapacity"]
                + 1
            )
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(validation.ValidationError, "capacityModel"):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_capacity_model_drift(self) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["capacityModel"]["optimizationWorkload"] = "random-only"
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(validation.ValidationError, "capacityModel"):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_capacity_formula_conformance_drift(self) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["capacityModel"]["memory"]["capacityConformanceCases"][2][
                "expectedCapacity"
            ] = 99
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(
                validation.ValidationError, "capacity conformance cases"
            ):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_calibration_evidence_that_is_not_reviewable(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["memoryCalibration"]["evidence"]["reviewStatus"] = "approved"
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(
                validation.ValidationError, "operator-review-required"
            ):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_memory_envelope_values_that_overflow_rust_u64(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["memoryEnvelope"]["minimumNativeOverheadMiB"] = (1 << 64) - 1
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(validation.ValidationError, "overflows u64"):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_calibration_without_both_workload_classes(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["memoryCalibration"]["requiredWorkloadKinds"] = ["random-only"]
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(
                validation.ValidationError, "Random-only and UCT-containing"
            ):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_non_string_workload_classes_cleanly(self) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["memoryCalibration"]["requiredWorkloadKinds"] = [
                "random-only",
                {"kind": "uct-containing"},
            ]
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(
                validation.ValidationError, "Random-only and UCT-containing"
            ):
                validation.load_resource_policy(path)

    def test_resource_policy_rejects_incomplete_agent_kind_mapping(self) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["memoryCalibration"]["agentKindMap"] = {"Random": "random-only"}
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(validation.ValidationError, "agentKindMap"):
                validation.load_resource_policy(path)

    def test_campaign_config_rejects_memory_calibration_kind_drift(self) -> None:
        configuration = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8")
        )
        configuration["workloads"][0]["memoryCalibrationKinds"] = ["uct-containing"]
        with self.assertRaisesRegex(
            validation.ValidationError, "memoryCalibrationKinds must match"
        ):
            validation.ensure_campaign_config(configuration)

    def test_resource_policy_rejects_missing_required_calibration_slot_counts(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            for required_slots in ([1, 2], [1, 2, 8]):
                policy["memoryCalibration"]["requiredSlotCounts"] = required_slots
                path.write_text(json.dumps(policy), encoding="utf-8")
                with self.assertRaisesRegex(
                    validation.ValidationError, "requiredSlotCounts"
                ):
                    validation.load_resource_policy(path)

    def test_resource_policy_accepts_environment_variable_names_allowed_by_rust(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resource-policy.json"
            policy["trialSlotAdmission"][
                "calibratedMemoryBudgetEnvironmentVariable"
            ] = "_VOLVELLE_TRIAL_SLOT_MEMORY_MIB"
            path.write_text(json.dumps(policy), encoding="utf-8")
            self.assertEqual(
                validation.load_resource_policy(path)["trialSlotAdmission"][
                    "calibratedMemoryBudgetEnvironmentVariable"
                ],
                "_VOLVELLE_TRIAL_SLOT_MEMORY_MIB",
            )
            policy["trialSlotAdmission"][
                "calibratedMemoryBudgetEnvironmentVariable"
            ] = "volvelle_trial_slot_memory_mib"
            path.write_text(json.dumps(policy), encoding="utf-8")
            with self.assertRaisesRegex(
                validation.ValidationError, "environment variable"
            ):
                validation.load_resource_policy(path)

    def test_memory_measurement_uses_only_measured_interval_runtime_and_rss_samples(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            run_directory = Path(directory)
            events_directory = run_directory / "events"
            events_directory.mkdir()
            events = [
                {
                    "eventType": "runtime_sample",
                    "wallClockUnixMilliseconds": 999,
                    "runtimeMetrics": {
                        "heap": {"usedBytes": 9000},
                        "nonHeap": {"usedBytes": 9000},
                    },
                },
                {
                    "eventType": "runtime_sample",
                    "wallClockUnixMilliseconds": 1500,
                    "runtimeMetrics": {
                        "heap": {"usedBytes": 1000},
                        "nonHeap": {"usedBytes": 200},
                    },
                },
                {
                    "eventType": "runtime_sample",
                    "wallClockUnixMilliseconds": 2001,
                    "runtimeMetrics": {
                        "heap": {"usedBytes": 8000},
                        "nonHeap": {"usedBytes": 8000},
                    },
                },
            ]
            (events_directory / "runtime-1.jsonl").write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            with (run_directory / "resources-50ms.csv").open(
                "w", encoding="utf-8", newline=""
            ) as stream:
                writer = csv.DictWriter(
                    stream,
                    fieldnames=[
                        "sampleId",
                        "phase",
                        "processTreeRssSampleComplete",
                        "simulationRuntimeRssBytes",
                    ],
                )
                writer.writeheader()
                writer.writerows(
                    [
                        {
                            "sampleId": "1",
                            "phase": "warmup",
                            "processTreeRssSampleComplete": "True",
                            "simulationRuntimeRssBytes": "9000",
                        },
                        {
                            "sampleId": "2",
                            "phase": "measured",
                            "processTreeRssSampleComplete": "True",
                            "simulationRuntimeRssBytes": "1800",
                        },
                        {
                            "sampleId": "3",
                            "phase": "measured",
                            "processTreeRssSampleComplete": "False",
                            "simulationRuntimeRssBytes": "9900",
                        },
                        {
                            "sampleId": "4",
                            "phase": "measured",
                            "processTreeRssSampleComplete": "True",
                            "simulationRuntimeRssBytes": "2200",
                        },
                    ]
                )
            observed = validation.collect_memory_measurement(
                run_directory,
                {
                    "driverResult": {
                        "measurementStartedAtUnixMilliseconds": 1000,
                        "measurementFinishedAtUnixMilliseconds": 2000,
                    }
                },
            )
        self.assertEqual(observed["peakHeapUsedBytes"], 1000)
        self.assertEqual(observed["peakNonHeapUsedBytes"], 200)
        self.assertEqual(observed["peakHeapPlusNonHeapUsedBytes"], 1200)
        self.assertEqual(observed["peakRuntimeRssBytes"], 2200)
        self.assertEqual(observed["jvmSampleCount"], 1)
        self.assertEqual(observed["runtimeRssSampleCount"], 2)

    def test_marginal_memory_budget_uses_paired_heap_rss_and_safety_factor(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        measurements = {}
        for workload_id, kinds in (
            ("random", ["random-only"]),
            ("uct", ["uct-containing"]),
        ):
            runs = {}
            for repetition in range(1, 6):
                runs[repetition] = {
                    1: {
                        "peakHeapPlusNonHeapUsedBytes": 1_000,
                        "peakRuntimeRssBytes": 1_500,
                    },
                    2: {
                        "peakHeapPlusNonHeapUsedBytes": 1_120,
                        "peakRuntimeRssBytes": 1_630,
                    },
                    4: {
                        "peakHeapPlusNonHeapUsedBytes": 1_420,
                        "peakRuntimeRssBytes": 1_890,
                    },
                }
            measurements[workload_id] = {"memoryCalibrationKinds": kinds, "runs": runs}

        report = validation.derive_marginal_memory_budget(measurements, policy)
        self.assertEqual(report["worstWorkloadMarginalP95BytesPerSlot"], 150)
        self.assertEqual(report["recommendedPerTrialSlotBudgetBytes"], 188)
        self.assertEqual(report["recommendedPerTrialSlotBudgetMiB"], 1)
        self.assertEqual(
            report["environmentVariable"], "VOLVELLE_TRIAL_SLOT_MEMORY_MIB"
        )
        self.assertEqual(len(report["workloads"]), 2)
        self.assertEqual(
            report["status"], "ready_for_operator_review_not_automatically_approved"
        )
        self.assertEqual(report["percentileMethod"], "nearest-rank")
        self.assertEqual(report["comparisonAggregation"], "maximum-per-repetition")

    def test_marginal_memory_budget_uses_repetitions_as_samples_not_correlated_pairwise_slopes(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        measurements = {}
        for workload_id, kind in (
            ("random", "random-only"),
            ("uct", "uct-containing"),
        ):
            runs = {}
            for repetition in range(1, 6):
                runs[repetition] = {
                    1: {
                        "peakHeapPlusNonHeapUsedBytes": 1_000,
                        "peakRuntimeRssBytes": 1_500,
                    },
                    2: {
                        "peakHeapPlusNonHeapUsedBytes": 1_100,
                        "peakRuntimeRssBytes": 1_600,
                    },
                    4: {
                        "peakHeapPlusNonHeapUsedBytes": 1_300,
                        "peakRuntimeRssBytes": 1_800,
                    },
                }
            measurements[workload_id] = {"memoryCalibrationKinds": [kind], "runs": runs}

        # A single high marginal slope is one independent repetition, not one
        # observation among three correlated slot-pair comparisons.
        measurements["uct"]["runs"][1][4] = {
            "peakHeapPlusNonHeapUsedBytes": 3_000,
            "peakRuntimeRssBytes": 1_800,
        }

        report = validation.derive_marginal_memory_budget(measurements, policy)
        uct = next(
            workload
            for workload in report["workloads"]
            if workload["workloadId"] == "uct"
        )

        self.assertEqual(uct["marginalSampleCount"], 5)
        self.assertEqual(uct["pairwiseComparisonCount"], 15)
        self.assertEqual(uct["marginalP95BytesPerSlot"], 950)
        self.assertEqual(
            uct["marginalSamplesByRepetition"][0][
                "worstMarginalBytesPerAdditionalSlot"
            ],
            950,
        )
        self.assertEqual(report["worstWorkloadMarginalP95BytesPerSlot"], 950)
        self.assertEqual(report["recommendedPerTrialSlotBudgetBytes"], 1_188)

    def test_marginal_memory_budget_requires_random_and_uct_representatives(
        self,
    ) -> None:
        policy = validation.load_resource_policy()
        measurements = {
            "random": {
                "memoryCalibrationKinds": ["random-only"],
                "runs": {
                    repetition: {
                        1: {
                            "peakHeapPlusNonHeapUsedBytes": 1_000,
                            "peakRuntimeRssBytes": 1_500,
                        },
                        2: {
                            "peakHeapPlusNonHeapUsedBytes": 1_100,
                            "peakRuntimeRssBytes": 1_600,
                        },
                        4: {
                            "peakHeapPlusNonHeapUsedBytes": 1_300,
                            "peakRuntimeRssBytes": 1_800,
                        },
                    }
                    for repetition in range(1, 6)
                },
            }
        }
        with self.assertRaisesRegex(validation.ValidationError, "uct-containing"):
            validation.derive_marginal_memory_budget(measurements, policy)

    def test_marginal_memory_budget_rejects_zero_growth(self) -> None:
        policy = validation.load_resource_policy()
        measurements = {
            workload_id: {
                "memoryCalibrationKinds": [kind],
                "runs": {
                    repetition: {
                        slot_count: {
                            "peakHeapPlusNonHeapUsedBytes": 1_000,
                            "peakRuntimeRssBytes": 1_500,
                        }
                        for slot_count in policy["memoryCalibration"]["slotCounts"]
                    }
                    for repetition in range(1, 6)
                },
            }
            for workload_id, kind in (
                ("random", "random-only"),
                ("uct", "uct-containing"),
            )
        }
        with self.assertRaisesRegex(
            validation.ValidationError,
            "did not observe positive marginal memory growth",
        ):
            validation.derive_marginal_memory_budget(measurements, policy)

    def test_marginal_memory_budget_rejects_missing_slot_measurements(self) -> None:
        policy = validation.load_resource_policy()
        measurements = {
            kind: {
                "memoryCalibrationKinds": [kind],
                "runs": {
                    repetition: {
                        1: {
                            "peakHeapPlusNonHeapUsedBytes": 1_000,
                            "peakRuntimeRssBytes": 1_500,
                        },
                        2: {
                            "peakHeapPlusNonHeapUsedBytes": 1_100,
                            "peakRuntimeRssBytes": 1_600,
                        },
                    }
                    for repetition in range(1, 6)
                },
            }
            for kind in ("random-only", "uct-containing")
        }
        with self.assertRaisesRegex(
            validation.ValidationError, r"missing calibration slot counts \[4\]"
        ):
            validation.derive_marginal_memory_budget(measurements, policy)

    def test_seed_plan_rejects_duplicate_or_out_of_range_values(self) -> None:
        with self.assertRaisesRegex(validation.ValidationError, "duplicate seeds"):
            validation.validate_seed_plan([7, 7], 2, "test plan")
        with self.assertRaisesRegex(validation.ValidationError, "signed 64-bit"):
            validation.validate_seed_plan([1 << 63], 1, "test plan")

    def test_seed_plans_pair_slot_counts_but_are_unique_within_each_simulation(
        self,
    ) -> None:
        points = [
            {
                "workloadId": "game",
                "mode": "fixed-work",
                "repetition": 1,
                "runtimeProcessCount": 1,
                "trialSlotCount": slot_count,
                "measuredTrialCount": 3,
                "warmupTrialCount": 2,
            }
            for slot_count in (1, 2)
        ]
        points += [
            {
                "workloadId": "game",
                "mode": "saturation",
                "repetition": 1,
                "runtimeProcessCount": 1,
                "trialSlotCount": 1,
                "measuredTrialCount": 2,
                "warmupTrialCount": 2,
            },
            {
                "workloadId": "game",
                "mode": "saturation",
                "repetition": 1,
                "runtimeProcessCount": 1,
                "trialSlotCount": 2,
                "measuredTrialCount": 4,
                "warmupTrialCount": 2,
            },
        ]
        validation.attach_trial_seed_plans(points)
        fixed = points[:2]
        self.assertEqual(fixed[0]["trialSeeds"], fixed[1]["trialSeeds"])
        self.assertEqual(fixed[0]["warmupTrialSeeds"], fixed[1]["warmupTrialSeeds"])
        saturation = points[2:]
        self.assertEqual(saturation[0]["trialSeeds"], saturation[1]["trialSeeds"][:2])
        self.assertTrue(
            set(fixed[0]["warmupTrialSeeds"]).isdisjoint(fixed[0]["trialSeeds"])
        )
        for point in points:
            self.assertEqual(len(point["trialSeeds"]), point["measuredTrialCount"])
            self.assertEqual(len(set(point["trialSeeds"])), len(point["trialSeeds"]))
            self.assertEqual(len(point["warmupTrialSeeds"]), point["warmupTrialCount"])
            self.assertEqual(
                len(set(point["warmupTrialSeeds"])), len(point["warmupTrialSeeds"])
            )
            self.assertTrue(
                all(-(1 << 63) <= seed < (1 << 63) for seed in point["trialSeeds"])
            )

    def test_seed_plan_pair_validation_rejects_slot_count_seed_drift(self) -> None:
        points = [
            {
                "workloadId": "game",
                "mode": "fixed-work",
                "repetition": 1,
                "runtimeProcessCount": 1,
                "trialSlotCount": slot_count,
                "measuredTrialCount": 2,
                "warmupTrialCount": 1,
                "trialSeeds": [11, 12],
                "warmupTrialSeeds": [10],
            }
            for slot_count in (1, 2)
        ]
        validation.validate_paired_seed_plans(points)
        points[1]["trialSeeds"] = [11, 13]
        with self.assertRaisesRegex(
            validation.ValidationError, "paired measured seed plan"
        ):
            validation.validate_paired_seed_plans(points)

    def test_trial_csv_validates_persisted_seeds_and_gameplay_metrics(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "trials.csv"
            header = (
                "trialId,trialIndex,gameSeed,agent1Name,agent2Name,status,attemptId,runtimeInstanceId,slotIndex,"
                "runtimeExecutionDurationNanoseconds,playbackDurationMilliseconds,terminationReason,"
                "winnerPlayer,endType,player1Rank,player2Rank,countOfSetupMoves,countOfPlayoutMoves,"
                "player1Turns,player2Turns,agent1DecisionCount,agent1ThinkingTimeMilliseconds,"
                "agent2DecisionCount,agent2ThinkingTimeMilliseconds,totalAgentDecisionCount,"
                "totalAgentThinkingTimeMilliseconds,sourceSha256,optionConfigurationSha256,"
                "agentConfigurationSha256,ludiiJarSha256\n"
            )
            metrics = "gameEnded,1,Win,1.0,2.0,0,5,3,2,3,10,2,9,5,19"
            hashes = ",".join(("a" * 64, "b" * 64, "c" * 64, "d" * 64))
            path.write_text(
                header
                + f"trial-1,1,-17,Random,UCT,completed,attempt-1,41,0,1234567,0,{metrics},{hashes}\n"
                + f"trial-2,2,9223372036854775807,Random,UCT,completed,attempt-2,41,1,2345678,1,{metrics},{hashes}\n",
                encoding="utf-8",
            )
            run = {
                "trialSeeds": [-17, (1 << 63) - 1],
                "configuration": {
                    "trialSeeds": [-17, (1 << 63) - 1],
                    "workload": {
                        "maxPossibleMoves": 42,
                        "maxTurnsPerPlayer": 21,
                        "assignments": [
                            {"numberOfPlayer": 1, "registeredAgentName": "Random"},
                            {"numberOfPlayer": 2, "registeredAgentName": "UCT"},
                        ],
                    },
                },
                "runtimeProcessCount": 1,
                "trialSlotCount": 2,
            }
            result = {
                "requestedTrials": 2,
                "abortRequested": False,
                "sourceSha256": "a" * 64,
                "optionConfigurationSha256": "b" * 64,
                "agentConfigurationSha256": "c" * 64,
                "ludiiJarSha256": "d" * 64,
                "runtimeInstanceId": "41",
                "runtimeProcessCount": 1,
            }
            errors = []
            report = validation.validate_trial_csv(path, result, run, errors)
        self.assertEqual(report["gameSeeds"], ["-17", str((1 << 63) - 1)])
        self.assertEqual(
            report["runtimeExecutionDurationsNanoseconds"],
            {"trial-1": 1234567, "trial-2": 2345678},
        )
        self.assertEqual(errors, [])

    def test_trial_csv_rejects_agent_seat_drift_and_gameplay_metric_overruns(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "trials.csv"
            header = (
                "trialId,trialIndex,gameSeed,agent1Name,agent2Name,status,attemptId,runtimeInstanceId,slotIndex,"
                "runtimeExecutionDurationNanoseconds,playbackDurationMilliseconds,terminationReason,"
                "winnerPlayer,endType,player1Rank,player2Rank,countOfSetupMoves,countOfPlayoutMoves,"
                "player1Turns,player2Turns,agent1DecisionCount,agent1ThinkingTimeMilliseconds,"
                "agent2DecisionCount,agent2ThinkingTimeMilliseconds,totalAgentDecisionCount,"
                "totalAgentThinkingTimeMilliseconds,sourceSha256,optionConfigurationSha256,"
                "agentConfigurationSha256,ludiiJarSha256\n"
            )
            metrics = "gameEnded,1,Win,1.0,2.0,0,43,22,21,9,2,5,19,14,21"
            hashes = ",".join(("a" * 64, "b" * 64, "c" * 64, "d" * 64))
            path.write_text(
                header
                + f"trial-1,1,17,UCT,Random,completed,attempt-1,41,0,1234567,0,{metrics},{hashes}\n",
                encoding="utf-8",
            )
            run = {
                "trialSeeds": [17],
                "configuration": {
                    "trialSeeds": [17],
                    "workload": {
                        "maxPossibleMoves": 42,
                        "maxTurnsPerPlayer": 21,
                        "assignments": [
                            {"numberOfPlayer": 1, "registeredAgentName": "Random"},
                            {"numberOfPlayer": 2, "registeredAgentName": "UCT"},
                        ],
                    },
                },
                "runtimeProcessCount": 1,
                "trialSlotCount": 1,
            }
            result = {
                "requestedTrials": 1,
                "abortRequested": False,
                "sourceSha256": "a" * 64,
                "optionConfigurationSha256": "b" * 64,
                "agentConfigurationSha256": "c" * 64,
                "ludiiJarSha256": "d" * 64,
                "runtimeInstanceId": "41",
                "runtimeProcessCount": 1,
            }
            errors = []
            validation.validate_trial_csv(path, result, run, errors)
        self.assertTrue(any("agent names differ" in error for error in errors))
        self.assertTrue(any("maxPossibleMoves bound" in error for error in errors))
        self.assertTrue(any("maxTurnsPerPlayer bound" in error for error in errors))

    def test_gameplay_summary_attributes_outcomes_and_decision_cost_to_agents(
        self,
    ) -> None:
        summary = validation.summarize_gameplay_trials(
            [
                {
                    "status": "completed",
                    "terminationReason": "gameEnded",
                    "winnerPlayer": 1,
                    "agent1Name": "UCT",
                    "agent2Name": "Random",
                    "endType": "Win",
                    "player1Rank": 1.0,
                    "player2Rank": 2.0,
                    "agent1DecisionCount": 8,
                    "agent1ThinkingTimeMilliseconds": 80,
                    "agent2DecisionCount": 4,
                    "agent2ThinkingTimeMilliseconds": 4,
                    "totalAgentDecisionCount": 12,
                    "totalAgentThinkingTimeMilliseconds": 84,
                    "player1Turns": 4,
                    "player2Turns": 3,
                    "countOfPlayoutMoves": 7,
                },
                {
                    "status": "truncated",
                    "terminationReason": "maxTurnLimitReached",
                    "winnerPlayer": None,
                    "agent1Name": "Random",
                    "agent2Name": "UCT",
                    "endType": None,
                    "player1Rank": 1.0,
                    "player2Rank": 1.0,
                    "agent1DecisionCount": 5,
                    "agent1ThinkingTimeMilliseconds": 5,
                    "agent2DecisionCount": 5,
                    "agent2ThinkingTimeMilliseconds": 50,
                    "totalAgentDecisionCount": 10,
                    "totalAgentThinkingTimeMilliseconds": 55,
                    "player1Turns": 5,
                    "player2Turns": 5,
                    "countOfPlayoutMoves": 10,
                },
                {
                    "status": "completed",
                    "terminationReason": "gameEnded",
                    "winnerPlayer": None,
                    "agent1Name": "Random",
                    "agent2Name": "Random",
                    "endType": "Draw",
                    "player1Rank": 1.0,
                    "player2Rank": 1.0,
                    "agent1DecisionCount": 5,
                    "agent1ThinkingTimeMilliseconds": 5,
                    "agent2DecisionCount": 5,
                    "agent2ThinkingTimeMilliseconds": 5,
                    "totalAgentDecisionCount": 10,
                    "totalAgentThinkingTimeMilliseconds": 10,
                    "player1Turns": 5,
                    "player2Turns": 5,
                    "countOfPlayoutMoves": 9,
                },
                {
                    "status": "failed",
                    "terminationReason": "executionFailure",
                    "winnerPlayer": 1,
                    "agent1Name": "UCT",
                    "agent2Name": "Random",
                    "agent1DecisionCount": None,
                    "agent1ThinkingTimeMilliseconds": None,
                    "agent2DecisionCount": None,
                    "agent2ThinkingTimeMilliseconds": None,
                },
            ]
        )
        self.assertEqual(summary["winsByAgent"], {"UCT": 1})
        self.assertEqual(summary["trialCount"], 4)
        self.assertEqual(summary["resultTrialCount"], 3)
        self.assertEqual(summary["naturallyEndedTrialCount"], 2)
        self.assertEqual(summary["agentAppearances"], {"Random": 3, "UCT": 1})
        self.assertAlmostEqual(summary["winRateByAgent"]["UCT"], 1.0)
        self.assertAlmostEqual(summary["winRateByAgent"]["Random"], 0.0)
        self.assertEqual(summary["rankByPlayer"]["player1"]["count"], 2)
        self.assertEqual(summary["naturalEndsWithoutWinner"], 1)
        self.assertEqual(summary["truncatedTrialsWithoutWinner"], 1)
        self.assertEqual(
            summary["statusCounts"], {"completed": 2, "failed": 1, "truncated": 1}
        )
        self.assertEqual(summary["agentDecisionCountByAgent"]["UCT"]["count"], 2)
        self.assertEqual(
            summary["agentThinkingTimeMillisecondsByAgent"]["Random"]["count"], 4
        )
        self.assertAlmostEqual(
            summary["agentMeanThinkingTimeMillisecondsPerDecision"]["UCT"], 130 / 13
        )

    def test_process_resource_totals_separate_runtime_gradle_and_other_java_processes(
        self,
    ) -> None:
        processes = [
            {"pid": 10, "name": "cargo", "rssBytes": 100, "cpuTimeNanoseconds": 10},
            {"pid": 11, "name": "rust-lld", "rssBytes": 600, "cpuTimeNanoseconds": 20},
            {"pid": 12, "name": "cc1plus", "rssBytes": 200, "cpuTimeNanoseconds": 30},
            {"pid": 41, "name": "java", "rssBytes": 300, "cpuTimeNanoseconds": 40},
            {
                "pid": 42,
                "name": "java",
                "commandLine": "java org.gradle.launcher.daemon.bootstrap.GradleDaemon",
                "rssBytes": 120,
                "cpuTimeNanoseconds": 25,
            },
            {
                "pid": 43,
                "name": "java",
                "commandLine": "java -jar unrelated-tool.jar",
                "rssBytes": 30,
                "cpuTimeNanoseconds": 5,
            },
            {
                "pid": 13,
                "name": "volvelle_lib",
                "rssBytes": 80,
                "cpuTimeNanoseconds": 50,
            },
        ]

        totals = validation.process_resource_totals(processes, {41})

        self.assertEqual(totals["aggregateProcessTreeRssBytes"], 1430)
        self.assertEqual(totals["simulationRuntimeRssBytes"], 300)
        self.assertEqual(totals["buildToolRssBytes"], 1020)
        self.assertEqual(totals["validationHarnessRssBytes"], 80)
        self.assertEqual(totals["otherProcessRssBytes"], 30)
        self.assertEqual(totals["simulationRuntimeCpuTimeNanoseconds"], 40)
        self.assertEqual(totals["buildToolCpuTimeNanoseconds"], 85)
        self.assertEqual(totals["otherProcessCpuTimeNanoseconds"], 5)

    def test_java_runtime_is_identified_by_its_entry_point_before_trace_arrives(
        self,
    ) -> None:
        process = {
            "pid": 77,
            "name": "java",
            "commandLine": "java -cp runtime.jar com.gabdumal.volvelle.runtime.MainKt",
        }

        self.assertEqual(validation.process_role(process, set()), "simulation-runtime")

    def test_process_resource_summary_excludes_linker_peak_from_runtime_rss(
        self,
    ) -> None:
        rows = [
            {
                "sampleId": "1",
                "phase": "warmup-or-preflight",
                "aggregateProcessTreeRssBytes": "1900",
                "simulationRuntimeRssBytes": "0",
                "buildToolRssBytes": "1500",
                "validationHarnessRssBytes": "400",
                "otherProcessRssBytes": "0",
                "processTreeRssSampleComplete": "True",
                "processTreeCpuSampleComplete": "True",
                "aggregateProcessTreeCpuTimeNanoseconds": "100",
                "simulationRuntimeCpuTimeNanoseconds": "0",
                "buildToolCpuTimeNanoseconds": "90",
                "validationHarnessCpuTimeNanoseconds": "10",
                "otherProcessCpuTimeNanoseconds": "0",
                "cgroupMemoryCurrentBytes": "2100",
                "cgroupMemoryLimitBytes": "5000",
                "cgroupCpuThrottledUsec": "100",
            },
            {
                "sampleId": "2",
                "phase": "measured",
                "aggregateProcessTreeRssBytes": "900",
                "simulationRuntimeRssBytes": "550",
                "buildToolRssBytes": "0",
                "validationHarnessRssBytes": "350",
                "otherProcessRssBytes": "0",
                "processTreeRssSampleComplete": "True",
                "processTreeCpuSampleComplete": "True",
                "aggregateProcessTreeCpuTimeNanoseconds": "300",
                "simulationRuntimeCpuTimeNanoseconds": "200",
                "buildToolCpuTimeNanoseconds": "0",
                "validationHarnessCpuTimeNanoseconds": "100",
                "otherProcessCpuTimeNanoseconds": "0",
                "cgroupMemoryCurrentBytes": "1200",
                "cgroupMemoryLimitBytes": "5000",
                "cgroupMemoryGuardEvents": "2",
                "cgroupMemoryPressureAvg10Percent": "0.5",
                "hostSwapInBytes": "1000",
                "hostSwapOutBytes": "2000",
                "cgroupCpuThrottledUsec": "250",
            },
            {
                "sampleId": "3",
                "phase": "measured",
                "aggregateProcessTreeRssBytes": "2500",
                "simulationRuntimeRssBytes": "1800",
                "buildToolRssBytes": "0",
                "validationHarnessRssBytes": "700",
                "otherProcessRssBytes": "0",
                "processTreeRssSampleComplete": "False",
                "processTreeCpuSampleComplete": "False",
                "aggregateProcessTreeCpuTimeNanoseconds": "900",
                "simulationRuntimeCpuTimeNanoseconds": "600",
                "buildToolCpuTimeNanoseconds": "0",
                "validationHarnessCpuTimeNanoseconds": "300",
                "otherProcessCpuTimeNanoseconds": "0",
                "cgroupMemoryCurrentBytes": "2600",
                "cgroupMemoryLimitBytes": "5000",
                "cgroupMemoryGuardEvents": "2",
                "cgroupMemoryPressureAvg10Percent": "1.5",
                "hostSwapInBytes": "1500",
                "hostSwapOutBytes": "3500",
                "cgroupCpuThrottledUsec": "400",
            },
        ]

        summary = validation.summarize_process_resources(rows)

        self.assertEqual(summary["peakSimulationRuntimeRssBytesDuringMeasurement"], 550)
        self.assertEqual(summary["peakBuildToolRssBytesBeforeMeasurement"], 1500)
        self.assertEqual(summary["peakAggregateProcessTreeRssBytes"], 1900)
        self.assertEqual(
            summary["peakAggregateProcessTreeRssBytesDuringMeasurement"], 900
        )
        self.assertEqual(summary["incompleteProcessTreeRssSampleCount"], 1)
        self.assertEqual(summary["incompleteProcessTreeCpuSampleCount"], 1)
        self.assertEqual(summary["peakCgroupMemoryCurrentBytesDuringMeasurement"], 2600)
        self.assertEqual(summary["cgroupCpuThrottledUsecDeltaDuringMeasurement"], 150)
        self.assertEqual(summary["cgroupMemoryGuardEventDeltaDuringMeasurement"], 0)
        self.assertEqual(
            summary["cgroupMemoryPressureAvg10PercentDuringMeasurement"], 1.0
        )
        self.assertEqual(summary["hostSwapInBytesDeltaDuringMeasurement"], 500)
        self.assertEqual(summary["hostSwapOutBytesDeltaDuringMeasurement"], 1500)

    def test_vmstat_swap_counters_are_reported_as_host_byte_deltas(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            vmstat = Path(directory) / "vmstat"
            vmstat.write_text("pswpin 12\npswpout 34\npgfault 999\n", encoding="utf-8")
            with mock.patch.object(validation.os, "sysconf", return_value=4096):
                self.assertEqual(
                    validation.read_vmstat_swap_counters(vmstat),
                    {"swapInBytes": 49_152, "swapOutBytes": 139_264},
                )

    def test_process_cpu_cores_use_nanosecond_elapsed_time(self) -> None:
        rows = [
            {
                "sampleId": "1",
                "phase": "measured",
                "elapsedNanoseconds": "100000000",
                "aggregateProcessTreeCpuTimeNanoseconds": "50000000",
                "simulationRuntimeCpuTimeNanoseconds": "25000000",
                "processTreeCpuSampleComplete": "True",
            },
            {
                "sampleId": "2",
                "phase": "measured",
                "elapsedNanoseconds": "200000000",
                "aggregateProcessTreeCpuTimeNanoseconds": "225000000",
                "simulationRuntimeCpuTimeNanoseconds": "125000000",
                "processTreeCpuSampleComplete": "True",
            },
        ]

        self.assertAlmostEqual(
            validation.process_cpu_cores_during_measurement(rows), 1.75
        )
        self.assertAlmostEqual(
            validation.process_cpu_cores_during_measurement(
                rows, "simulationRuntimeCpuTimeNanoseconds"
            ),
            1.0,
        )

    def test_memory_envelope_uses_the_shared_rust_divisors_and_minimums(self) -> None:
        policy = validation.load_resource_policy()
        minimum_native = policy["memoryEnvelope"]["minimumNativeOverheadMiB"] * 1024**2
        self.assertEqual(validation.native_overhead_budget_bytes(1024), minimum_native)
        self.assertEqual(
            validation.native_overhead_budget_bytes(4 * 1024**3),
            2 * 1024**3,
        )
        minimum_reserve = (
            policy["memoryEnvelope"]["minimumSystemApplicationReserveMiB"] * 1024**2
        )
        self.assertEqual(
            validation.system_application_reserve_bytes(16 * 1024**3),
            minimum_reserve,
        )
        self.assertEqual(
            validation.system_application_reserve_bytes(64 * 1024**3),
            (64 * 1024**3) // 20,
        )

    def test_memory_snapshot_uses_the_stricter_host_and_cgroup_memory_limit(
        self,
    ) -> None:
        with (
            mock.patch.object(
                validation,
                "read_meminfo",
                return_value={"MemTotal": 32 * 1024**3, "MemAvailable": 20 * 1024**3},
            ),
            mock.patch.object(
                validation,
                "read_cgroup_metrics",
                return_value={
                    "memoryLimitBytes": 16 * 1024**3,
                    "memoryAvailableBytes": 12 * 1024**3,
                },
            ),
            mock.patch.object(
                validation, "estimated_cpu_parallelism_cores", return_value=8.0
            ),
            mock.patch.object(validation, "read_load_average", return_value=None),
        ):
            snapshot = validation.current_resource_snapshot()
        self.assertEqual(snapshot["effectiveMemoryLimitBytes"], 16 * 1024**3)
        self.assertEqual(snapshot["effectiveMemoryAvailableBytes"], 12 * 1024**3)

    def test_planned_memory_budget_scales_with_additional_trial_slots(self) -> None:
        config = {
            "runtime": {"heapBytes": 1024, "jvmArguments": []},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": True,
            },
        }
        snapshot = {
            "effectiveMemoryLimitBytes": 16 * 1024**3,
            "effectiveMemoryAvailableBytes": 10 * 1024**3,
        }

        one_slot = validation.planned_resource_budget(config, 1, snapshot)
        four_slots = validation.planned_resource_budget(config, 4, snapshot)

        expected_runtime_envelope = 1024 + 512 * 1024**2
        expected_reserve = 1536 * 1024**2
        self.assertEqual(one_slot["nativeOverheadBytes"], 512 * 1024**2)
        self.assertEqual(one_slot["applicationReserveBytes"], expected_reserve)
        self.assertEqual(
            one_slot["plannedTotalBytes"], expected_runtime_envelope + expected_reserve
        )
        self.assertEqual(
            four_slots["perAdditionalTrialSlotBytes"], expected_runtime_envelope
        )
        self.assertEqual(
            four_slots["plannedAdditionalTrialMemoryBytes"],
            3 * expected_runtime_envelope,
        )
        self.assertEqual(
            four_slots["plannedTotalBytes"],
            4 * expected_runtime_envelope + expected_reserve,
        )

    @mock.patch.dict(validation.os.environ, {"VOLVELLE_TRIAL_SLOT_MEMORY_MIB": "128"})
    def test_planned_memory_budget_uses_the_operator_calibration_for_additional_slots(
        self,
    ) -> None:
        config = {
            "runtime": {"heapBytes": 1024},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": True,
            },
        }
        budget = validation.planned_resource_budget(
            config,
            4,
            {
                "effectiveMemoryLimitBytes": 16 * 1024**3,
                "effectiveMemoryAvailableBytes": 8 * 1024**3,
            },
        )
        self.assertEqual(budget["perAdditionalTrialSlotBytes"], 128 * 1024 * 1024)
        self.assertEqual(
            budget["perAdditionalTrialSlotBudgetSource"], "campaign_calibration"
        )

    @mock.patch.dict(validation.os.environ, {"VOLVELLE_TRIAL_SLOT_MEMORY_MIB": "214"})
    def test_saturation_memory_budget_ignores_unrelated_fixed_work_calibration(
        self,
    ) -> None:
        config = {
            "runtime": {"heapBytes": 1024},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": True,
            },
        }
        snapshot = {
            "effectiveMemoryLimitBytes": 16 * 1024**3,
            "effectiveMemoryAvailableBytes": 8 * 1024**3,
        }
        budget = validation.planned_resource_budget(
            config, 4, snapshot, allow_calibrated_override=False
        )
        self.assertEqual(
            budget["perAdditionalTrialSlotBudgetSource"],
            "conservative_runtime_envelope",
        )
        self.assertEqual(
            budget["perAdditionalTrialSlotBytes"], budget["plannedRuntimeMemoryBytes"]
        )

    def test_unknown_available_memory_uses_the_shared_conservative_fallback(
        self,
    ) -> None:
        config = {
            "runtime": {"heapBytes": 1024},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": False,
            },
        }
        snapshot = {
            "effectiveMemoryLimitBytes": 16 * 1024**3,
            "effectiveMemoryAvailableBytes": None,
        }
        one_slot = validation.planned_resource_budget(config, 1, snapshot)
        self.assertEqual(one_slot["memorySupportedSlotCapacity"], 1)
        with self.assertRaisesRegex(validation.ValidationError, "admits at most 1"):
            validation.planned_resource_budget(config, 2, snapshot)

    def test_planned_memory_budget_rejects_invalid_available_memory_samples(
        self,
    ) -> None:
        config = {
            "runtime": {"heapBytes": 1024},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": False,
            },
        }
        for available in (-1, True, "unknown", (1 << 64)):
            with (
                self.subTest(available=available),
                self.assertRaisesRegex(validation.ValidationError, "non-negative u64"),
            ):
                validation.planned_resource_budget(
                    config,
                    1,
                    {
                        "effectiveMemoryLimitBytes": 16 * 1024**3,
                        "effectiveMemoryAvailableBytes": available,
                    },
                )

    def test_planned_memory_budget_uses_resource_headroom_without_a_global_slot_cap(
        self,
    ) -> None:
        config = {
            "runtime": {"heapBytes": 1024},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": True,
            },
        }
        budget = validation.planned_resource_budget(
            config,
            8,
            {
                "effectiveMemoryLimitBytes": 16 * 1024**3,
                "effectiveMemoryAvailableBytes": 10 * 1024**3,
            },
        )
        self.assertEqual(budget["trialSlotCount"], 8)
        self.assertEqual(
            budget["perAdditionalTrialSlotBudgetSource"],
            "conservative_runtime_envelope",
        )

    def test_python_memory_preflight_uses_the_same_strict_calibration_value_contract(
        self,
    ) -> None:
        config = {
            "runtime": {"heapBytes": 1024},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": True,
            },
        }
        environment_name = validation.load_resource_policy()["trialSlotAdmission"][
            "calibratedMemoryBudgetEnvironmentVariable"
        ]
        for invalid_value in ("", " 128", "128 ", "+128", "0", "18446744073709551615"):
            with (
                self.subTest(invalid_value=invalid_value),
                mock.patch.dict(
                    validation.os.environ, {environment_name: invalid_value}
                ),
            ):
                budget = validation.planned_resource_budget(
                    config,
                    8,
                    {
                        "effectiveMemoryLimitBytes": 16 * 1024**3,
                        "effectiveMemoryAvailableBytes": 10_000_000_000,
                    },
                )
                self.assertEqual(
                    budget["perAdditionalTrialSlotBudgetSource"],
                    "conservative_runtime_envelope",
                )

    def test_planned_memory_budget_allows_eight_slots_after_calibration_opt_in(
        self,
    ) -> None:
        config = {
            "runtime": {"heapBytes": 1024},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": True,
            },
        }
        policy = validation.load_resource_policy()
        environment_name = policy["trialSlotAdmission"][
            "calibratedMemoryBudgetEnvironmentVariable"
        ]
        with mock.patch.dict(validation.os.environ, {environment_name: "128"}):
            budget = validation.planned_resource_budget(
                config,
                8,
                {
                    "effectiveMemoryLimitBytes": 16 * 1024**3,
                    "effectiveMemoryAvailableBytes": 8 * 1024**3,
                },
            )
        self.assertEqual(
            budget["perAdditionalTrialSlotBudgetSource"], "campaign_calibration"
        )
        self.assertEqual(budget["trialSlotCount"], 8)

    @mock.patch.object(validation.os, "sched_getaffinity", return_value=set(range(10)))
    @mock.patch.object(validation, "online_logical_processor_count", return_value=16)
    def test_estimated_cpu_parallelism_uses_affinity_and_visible_cgroup_quota(
        self, _online_processors: object, _affinity: object
    ) -> None:
        self.assertEqual(
            validation.estimated_cpu_parallelism_cores({"cpuQuotaCores": 8.0}),
            8.0,
        )

    @mock.patch.object(validation.os, "sched_getaffinity", return_value=set())
    def test_process_parallelism_uses_one_slot_when_affinity_is_empty(
        self, _affinity: object
    ) -> None:
        self.assertEqual(validation.process_available_parallelism_count(), 1)

    def test_campaign_requires_declared_cpu_parallelism_capacity(self) -> None:
        config = {"resources": {"minimumCpuParallelismCores": 8}}

        self.assertEqual(
            validation.cpu_parallelism_policy_errors(
                config, {"estimatedCpuParallelismCores": 8.0}
            ),
            [],
        )
        catalogue = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8")
        )
        catalogue["resources"]["minimumCpuParallelismCores"] = 0
        with self.assertRaisesRegex(
            validation.ValidationError, "minimumCpuParallelismCores"
        ):
            validation.ensure_campaign_config(catalogue)
        self.assertTrue(
            validation.cpu_parallelism_policy_errors(
                config, {"estimatedCpuParallelismCores": 4.0}
            )
        )
        self.assertTrue(validation.cpu_parallelism_policy_errors(config, {}))

    def test_saturation_execution_requires_explicit_abort_limits_and_finite_cgroup(
        self,
    ) -> None:
        config = {
            "matrix": {"modes": ["saturation"]},
            "resources": {
                "maxAggregateRssBytes": None,
                "maxCpuThrottledUsecDelta": None,
                "applicationReserveBytes": 1024,
            },
        }

        errors = validation.saturation_execution_policy_errors(
            config, {"cgroup": {"status": "not-mounted", "memoryLimitBytes": None}}
        )

        self.assertEqual(len(errors), 5)
        self.assertTrue(any("--max-aggregate-rss" in error for error in errors))
        self.assertTrue(
            any("--max-cpu-throttled-usec-delta" in error for error in errors)
        )
        self.assertTrue(any("finite memory limit" in error for error in errors))
        self.assertTrue(
            any("memory OOM/limit-event counters" in error for error in errors)
        )
        self.assertTrue(any("cpu.stat throttled_usec" in error for error in errors))

    def test_saturation_execution_policy_accepts_safe_finite_cgroup_budget(
        self,
    ) -> None:
        config = {
            "matrix": {"modes": ["saturation"]},
            "resources": {
                "maxAggregateRssBytes": 4 * 1024**3,
                "maxCpuThrottledUsecDelta": 5_000_000,
                "applicationReserveBytes": 1024**3,
            },
        }

        errors = validation.saturation_execution_policy_errors(
            config,
            {
                "cgroup": {
                    "status": "readable",
                    "memoryLimitBytes": 6 * 1024**3,
                    "memoryEvents": {"oom": 0, "oom_kill": 0},
                    "cpuStats": {"throttled_usec": 10},
                }
            },
        )

        self.assertEqual(errors, [])

    def test_saturation_execution_policy_rejects_budget_larger_than_cgroup(
        self,
    ) -> None:
        config = {
            "matrix": {"modes": ["saturation"]},
            "resources": {
                "maxAggregateRssBytes": 5 * 1024**3,
                "maxCpuThrottledUsecDelta": 5_000_000,
                "applicationReserveBytes": 2 * 1024**3,
            },
        }

        errors = validation.saturation_execution_policy_errors(
            config,
            {
                "cgroup": {
                    "status": "readable",
                    "memoryLimitBytes": 6 * 1024**3,
                    "cpuStats": {"throttled_usec": 10},
                }
            },
        )

        self.assertTrue(
            any("exceeds the finite cgroup memory limit" in error for error in errors)
        )

    def test_saturation_abort_baselines_must_be_readable(self) -> None:
        self.assertIsNone(validation.saturation_abort_baseline_error(0, 0))
        self.assertIn(
            "memory OOM/limit-event baseline",
            validation.saturation_abort_baseline_error(None, 0) or "",
        )
        self.assertIn(
            "CPU throttling baseline",
            validation.saturation_abort_baseline_error(0, None) or "",
        )

    def test_memory_guard_event_total_includes_cgroup_v2_max_and_v1_failcnt(
        self,
    ) -> None:
        self.assertEqual(
            validation.cgroup_memory_guard_event_total(
                {"high": 12, "max": 3, "oom": 1, "oom_kill": 2}
            ),
            6,
        )
        self.assertEqual(
            validation.cgroup_memory_guard_event_total({"failcnt": 4}),
            4,
        )
        self.assertIsNone(validation.cgroup_memory_guard_event_total({"high": 12}))

    def test_saturation_execution_requires_readable_cpu_throttling_counter(
        self,
    ) -> None:
        config = {
            "matrix": {"modes": ["saturation"]},
            "resources": {
                "maxAggregateRssBytes": 4 * 1024**3,
                "maxCpuThrottledUsecDelta": 5_000_000,
                "applicationReserveBytes": 1024**3,
            },
        }
        errors = validation.saturation_execution_policy_errors(
            config,
            {
                "cgroup": {
                    "status": "readable",
                    "memoryLimitBytes": 6 * 1024**3,
                    "cpuStats": {},
                }
            },
        )
        self.assertTrue(any("cpu.stat throttled_usec" in error for error in errors))

    def test_fixed_work_does_not_require_saturation_abort_policy(self) -> None:
        config = {
            "matrix": {"modes": ["fixed-work"]},
            "resources": {},
        }

        self.assertEqual(
            validation.saturation_execution_policy_errors(
                config, {"cgroup": {"status": "not-mounted"}}
            ),
            [],
        )

    def test_incomplete_process_tree_rss_cannot_trigger_rss_abort_threshold(
        self,
    ) -> None:
        config = {"maxAggregateRssBytes": 1000}

        self.assertIsNone(
            validation.evaluate_abort_thresholds(
                {
                    "aggregateProcessTreeRssBytes": 10_000,
                    "processTreeRssSampleComplete": False,
                    "effectiveAvailableMemoryBytes": None,
                    "cgroupMemoryEvents": {},
                    "cgroupCpuThrottledUsec": None,
                },
                config,
                baseline_oom=None,
                baseline_throttled=None,
            )
        )

    def test_complete_process_tree_rss_triggers_rss_abort_threshold(self) -> None:
        reason = validation.evaluate_abort_thresholds(
            {
                "aggregateProcessTreeRssBytes": 10_000,
                "processTreeRssSampleComplete": True,
                "effectiveAvailableMemoryBytes": None,
                "cgroupMemoryEvents": {},
                "cgroupCpuThrottledUsec": None,
            },
            {"maxAggregateRssBytes": 1000},
            baseline_oom=None,
            baseline_throttled=None,
        )

        self.assertIn("Complete aggregate campaign process-tree RSS", reason or "")

    def test_cpu_throttling_delta_aborts_and_missing_telemetry_fails_closed(
        self,
    ) -> None:
        config = {
            "maxCpuThrottledUsecDelta": 100,
            "minimumAvailableMemoryBytes": 0,
        }
        exceeded = validation.evaluate_abort_thresholds(
            {
                "processTreeRssSampleComplete": False,
                "effectiveAvailableMemoryBytes": None,
                "cgroupMemoryEvents": {},
                "cgroupCpuThrottledUsec": 250,
            },
            config,
            baseline_oom=None,
            baseline_throttled=100,
        )
        self.assertIn("CPU throttling exceeded", exceeded or "")

        missing = validation.evaluate_abort_thresholds(
            {
                "processTreeRssSampleComplete": False,
                "effectiveAvailableMemoryBytes": None,
                "cgroupMemoryEvents": {},
                "cgroupCpuThrottledUsec": None,
            },
            config,
            baseline_oom=None,
            baseline_throttled=100,
        )
        self.assertIn("telemetry became unavailable", missing or "")

    def test_saturation_slot_count_comparison_reports_throughput_scaling_efficiency(
        self,
    ) -> None:
        rows = [
            {
                "workloadId": "game",
                "mode": "saturation",
                "runtimeProcessCount": 1,
                "trialSlotCount": 1,
                "repetition": 1,
                "measurementElapsedSeconds": 10.0,
                "endToEndElapsedSeconds": 12.0,
                "throughputTrialsPerSecond": 50.0,
            },
            {
                "workloadId": "game",
                "mode": "saturation",
                "runtimeProcessCount": 1,
                "trialSlotCount": 2,
                "repetition": 1,
                "measurementElapsedSeconds": 12.0,
                "endToEndElapsedSeconds": 14.0,
                "throughputTrialsPerSecond": 83.3333333333,
            },
        ]

        fixed_work, saturation, geometric = validation.calculate_slot_count_comparisons(
            rows
        )

        self.assertEqual(fixed_work, [])
        self.assertEqual(len(saturation), 1)
        self.assertAlmostEqual(saturation[0]["throughputSpeedup"], 83.3333333333 / 50.0)
        self.assertAlmostEqual(saturation[0]["slotScalingFactor"], 2.0)
        self.assertAlmostEqual(saturation[0]["scalingEfficiency"], 0.833333333333)
        self.assertEqual(geometric, [])

    def test_saturation_reports_separate_scaling_metrics_and_resource_attribution(
        self,
    ) -> None:
        statistic = lambda value: {
            "median": value,
            "minimum": value,
            "maximum": value,
            "sampleStandardDeviation": 0.0,
            "medianAbsoluteDeviation": 0.0,
            "coefficientOfVariation": 0.0,
        }
        point = {
            "workloadId": "tic-tac-toe-random",
            "mode": "saturation",
            "runtimeProcessCount": 1,
            "trialSlotCount": 2,
            "repetitions": 5,
            "targetMeasurementDurationSeconds": statistic(180.0),
            "completedTrialCount": statistic(120),
            "completedTrialsDuringMeasurement": statistic(110),
            "queuedTrialCount": statistic(988),
            "measurementElapsedSeconds": statistic(10.0),
            "throughputTrialsPerSecond": statistic(100.0),
            "endToEndElapsedSeconds": statistic(12.0),
            "meanCoordinatorActiveTrialCountDuringMeasurement": statistic(1.6),
            "maximumCoordinatorActiveTrialCountDuringMeasurement": statistic(2),
            "peakSimulationRuntimeRssBytesDuringMeasurement": statistic(500),
            "meanSimulationRuntimeRssBytesDuringMeasurement": statistic(400),
            "peakBuildToolRssBytes": statistic(1500),
            "peakBuildToolRssBytesBeforeMeasurement": statistic(1200),
            "peakValidationHarnessRssBytesDuringMeasurement": statistic(200),
            "peakOtherProcessRssBytesDuringMeasurement": statistic(100),
            "resourceSampleCount": statistic(20),
            "completeProcessTreeRssSampleCount": statistic(18),
            "incompleteProcessTreeRssSampleCount": statistic(2),
            "completeProcessTreeCpuSampleCount": statistic(19),
            "incompleteProcessTreeCpuSampleCount": statistic(1),
            "peakAggregateProcessTreeRssBytes": statistic(2000),
            "peakAggregateProcessTreeRssBytesDuringMeasurement": statistic(1800),
            "peakCgroupMemoryCurrentBytesDuringMeasurement": statistic(2500),
            "cgroupMemoryLimitBytesDuringMeasurement": statistic(8000),
            "cgroupCpuThrottledUsecDeltaDuringMeasurement": statistic(123456),
            "cgroupMemoryGuardEventDeltaDuringMeasurement": statistic(0),
            "cgroupMemoryPressureAvg10PercentDuringMeasurement": statistic(1.25),
            "hostSwapInBytesDeltaDuringMeasurement": statistic(1048576),
            "hostSwapOutBytesDeltaDuringMeasurement": statistic(2097152),
            "peakHeapUsedBytes": statistic(300),
            "peakHeapCommittedBytes": statistic(600),
            "peakNonHeapUsedBytes": statistic(100),
            "peakLiveThreadCount": statistic(12),
            "totalGarbageCollectionCount": statistic(3),
            "totalGarbageCollectionTimeMilliseconds": statistic(5),
            "processCpuCoresDuringMeasurement": statistic(1.5),
            "simulationRuntimeCpuCoresDuringMeasurement": statistic(1.2),
            "runtimeExecutionDurationNanoseconds": {
                "p50AcrossRepetitions": 1_000_000,
                "p95AcrossRepetitions": 2_000_000,
                "p99AcrossRepetitions": 3_000_000,
            },
            "queueWaitDurationNanoseconds": {
                "p50AcrossRepetitions": 100_000,
                "p95AcrossRepetitions": 200_000,
                "p99AcrossRepetitions": 300_000,
            },
            "playbackDurationMilliseconds": {
                "p50AcrossRepetitions": 1,
                "p95AcrossRepetitions": 2,
                "p99AcrossRepetitions": 3,
            },
            "comparison": {
                "fixedWorkMeasurementCompletionTimeSpeedup": statistic(None),
                "fixedWorkEndToEndCompletionTimeSpeedup": statistic(None),
                "saturationThroughputSpeedup": statistic(1.8),
                "saturationScalingEfficiency": statistic(0.9),
            },
        }
        summary = {
            "campaignId": "report-fixture",
            "analyzedAt": "2026-12-14T00:00:00Z",
            "pointSummaries": [point],
            "fixedWorkPairedSpeedups": [],
            "saturationScaling": [
                {
                    "workloadId": "tic-tac-toe-random",
                    "runtimeProcessCount": 1,
                    "trialSlotCount": 2,
                    "repetition": 1,
                    "slotScalingFactor": 2.0,
                    "throughputSpeedup": 1.8,
                    "scalingEfficiency": 0.9,
                }
            ],
            "workloadCoverage": {
                "verifiedWorkloadCount": 1,
                "workloads": ["tic-tac-toe-random"],
                "scope": "Single-workload screening only.",
            },
        }
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            csv_path = root / "summary.csv"
            report_path = root / "architecture-decision.md"
            validation.write_summary_csv(csv_path, summary)
            validation.write_architecture_decision_report(
                report_path,
                summary,
                {
                    "runtime": {"profilingMode": "unprofiled"},
                    "saturationPlan": {
                        "measurementDurationSeconds": 180,
                        "preloadedTrialCount": 8192,
                        "minimumDurationFraction": 0.98,
                        "candidateSlotCounts": [1, 2, 4, 8, 12, 16],
                        "eligibleSaturationSlotCounts": [1, 2, 4, 8],
                        "concurrencyCertification": {"status": "pending"},
                    },
                    "saturationSearchProfile": {
                        "profileId": "production-uct",
                        "sourceDescription": "Exported from approved production settings.",
                        "sourceFileName": "production-uct.json",
                        "sourceSha256": "a" * 64,
                        "settingsByWorkload": {
                            "connect-four-1d-uct-uct": {
                                "maxIterationsPerMove": 256,
                                "maxSecondsPerMove": 8.0,
                                "maxSearchDepthPerMove": None,
                                "catalogueSearchConfiguration": {
                                    "implementationClass": "search.mcts.MCTS",
                                    "numThreads": 1,
                                    "selection": "UCB1",
                                    "explorationConstant": 1.414,
                                    "playout": "RandomPlayout",
                                    "maximumRandomPlayoutMoves": 200,
                                    "backpropagation": "MonteCarloBackprop",
                                    "moveSelection": "RobustChild",
                                    "treeReuse": True,
                                },
                            }
                        },
                    },
                },
            )
            with csv_path.open("r", encoding="utf-8", newline="") as stream:
                csv_rows = list(__import__("csv").DictReader(stream))
            report = report_path.read_text(encoding="utf-8")

        self.assertEqual(len(csv_rows), 1)
        self.assertEqual(csv_rows[0]["saturationThroughputSpeedupMedian"], "1.8")
        self.assertEqual(csv_rows[0]["schemaVersion"], "1")
        self.assertEqual(csv_rows[0]["runtimeProcessCount"], "1")
        self.assertEqual(csv_rows[0]["saturationScalingEfficiencyMedian"], "0.9")
        self.assertEqual(csv_rows[0]["completedTrialCountMedian"], "120")
        self.assertEqual(csv_rows[0]["completedTrialsDuringMeasurementMedian"], "110")
        self.assertEqual(csv_rows[0]["queuedTrialCountMedian"], "988")
        self.assertEqual(csv_rows[0]["targetMeasurementDurationSecondsMedian"], "180.0")
        self.assertEqual(csv_rows[0]["queueWaitP50Nanoseconds"], "100000")
        self.assertEqual(
            csv_rows[0]["cgroupMemoryGuardEventDeltaMedianDuringMeasurement"], "0"
        )
        self.assertEqual(
            csv_rows[0]["cgroupMemoryPressureAvg10PercentMedianDuringMeasurement"],
            "1.25",
        )
        self.assertEqual(
            csv_rows[0]["hostSwapInBytesDeltaMedianDuringMeasurement"], "1048576"
        )
        self.assertEqual(
            csv_rows[0]["hostSwapOutBytesDeltaMedianDuringMeasurement"], "2097152"
        )
        self.assertIn("Host swap-in / swap-out (MiB)", report)
        self.assertIn("Queue wait p50/p95/p99 (ms)", report)
        self.assertIn("Cgroup memory PSI avg10 (%)", report)
        self.assertIn("schemaVersion: 1", report)
        self.assertIn("production-uct", report)
        self.assertIn("Eligible saturation slots in this campaign: 1, 2, 4, 8", report)
        self.assertIn("Sustained UCT/UCT memory curve", report)
        self.assertIn("Runtime processes", report)
        self.assertIn("exactly one runtime process", report)
        self.assertEqual(
            csv_rows[0]["peakOtherProcessRssMedianBytesDuringMeasurement"], "100"
        )
        self.assertEqual(csv_rows[0]["incompleteProcessTreeRssSamplesMedian"], "2")
        self.assertIn("Saturation throughput scaling", report)
        self.assertIn("throughput multiplier", report)
        self.assertIn("Other-process peak RSS during measurement", report)
        self.assertIn(
            "Unclassified child processes remain in an explicit other-process category",
            report,
        )

    def test_fixed_work_slot_count_comparison_reports_completion_time_speedups_only(
        self,
    ) -> None:
        rows = [
            {
                "workloadId": "game",
                "mode": "fixed-work",
                "runtimeProcessCount": 1,
                "trialSlotCount": 1,
                "repetition": 1,
                "measurementElapsedSeconds": 10.0,
                "endToEndElapsedSeconds": 12.0,
                "throughputTrialsPerSecond": 50.0,
            },
            {
                "workloadId": "game",
                "mode": "fixed-work",
                "runtimeProcessCount": 1,
                "trialSlotCount": 2,
                "repetition": 1,
                "measurementElapsedSeconds": 5.0,
                "endToEndElapsedSeconds": 7.0,
                "throughputTrialsPerSecond": 100.0,
            },
        ]

        fixed_work, saturation, geometric = validation.calculate_slot_count_comparisons(
            rows
        )

        self.assertEqual(saturation, [])
        self.assertEqual(len(fixed_work), 1)
        self.assertAlmostEqual(fixed_work[0]["measurementCompletionTimeSpeedup"], 2.0)
        self.assertAlmostEqual(
            fixed_work[0]["endToEndCompletionTimeSpeedup"], 12.0 / 7.0
        )
        self.assertEqual(geometric[0]["trialSlotCount"], 2)
        self.assertAlmostEqual(
            geometric[0]["geometricMeanOfPerWorkloadMedianSpeedup"], 2.0
        )

    def test_campaign_rejects_mixed_profiling_modes(self) -> None:
        errors = validation.validate_profiling_mode_consistency(
            "unprofiled", ["unprofiled", "jfr", "unprofiled"]
        )

        self.assertEqual(len(errors), 2)
        self.assertTrue(any("cannot mix profiling modes" in error for error in errors))

    def test_campaign_accepts_a_single_consistent_profiling_mode(self) -> None:
        self.assertEqual(
            validation.validate_profiling_mode_consistency("jfr", ["jfr", "jfr"]),
            [],
        )

    def test_resource_samples_require_role_and_nanosecond_fields(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resources-50ms.csv"
            fields = [
                "sampleId",
                "elapsedNanoseconds",
                "pid",
                "processCount",
                "rssBytes",
                "cpuTimeNanoseconds",
                "processRole",
                "aggregateProcessTreeRssBytes",
                "simulationRuntimeRssBytes",
                "buildToolRssBytes",
                "validationHarnessRssBytes",
                "otherProcessRssBytes",
                "aggregateProcessTreeCpuTimeNanoseconds",
                "simulationRuntimeCpuTimeNanoseconds",
                "buildToolCpuTimeNanoseconds",
                "validationHarnessCpuTimeNanoseconds",
                "otherProcessCpuTimeNanoseconds",
                "processTreeRssSampleComplete",
                "processTreeCpuSampleComplete",
                "cgroupMemoryCurrentBytes",
                "cgroupMemoryLimitBytes",
                "phase",
            ]
            values = [
                "1",
                "1000000",
                "41",
                "1",
                "100",
                "1000",
                "simulation-runtime",
                "100",
                "100",
                "0",
                "0",
                "0",
                "1000",
                "1000",
                "0",
                "0",
                "0",
                "True",
                "True",
                "1000",
                "2000",
                "measured",
            ]
            path.write_text(
                ",".join(fields) + "\n" + ",".join(values) + "\n",
                encoding="utf-8",
            )
            errors: list[str] = []
            validation.validate_resource_sample_csv(path, errors)

        self.assertEqual(errors, [])

    def test_incomplete_process_tree_samples_do_not_validate_as_complete(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "resources-50ms.csv"
            fields = [
                "sampleId",
                "elapsedNanoseconds",
                "pid",
                "processCount",
                "rssBytes",
                "cpuTimeNanoseconds",
                "processRole",
                "aggregateProcessTreeRssBytes",
                "simulationRuntimeRssBytes",
                "buildToolRssBytes",
                "validationHarnessRssBytes",
                "otherProcessRssBytes",
                "aggregateProcessTreeCpuTimeNanoseconds",
                "simulationRuntimeCpuTimeNanoseconds",
                "buildToolCpuTimeNanoseconds",
                "validationHarnessCpuTimeNanoseconds",
                "otherProcessCpuTimeNanoseconds",
                "processTreeRssSampleComplete",
                "processTreeCpuSampleComplete",
                "cgroupMemoryCurrentBytes",
                "cgroupMemoryLimitBytes",
                "phase",
            ]
            values = [
                "1",
                "1000000",
                "41",
                "1",
                "",
                "",
                "simulation-runtime",
                "100",
                "100",
                "0",
                "0",
                "0",
                "1000",
                "1000",
                "0",
                "0",
                "0",
                "False",
                "False",
                "1000",
                "2000",
                "measured",
            ]
            path.write_text(
                ",".join(fields) + "\n" + ",".join(values) + "\n",
                encoding="utf-8",
            )
            errors: list[str] = []
            validation.validate_resource_sample_csv(path, errors)

        self.assertEqual(errors, [])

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
            (log_directory / "gc-runtime-123.log").write_text(
                "[info][gc] GC(0) Pause Young 51M->6M(258M) 2,386ms\n[info][gc] GC(1) Pause Young 52M->7M(258M) 2.386ms\n[info][gc] GC(2) Pause Full 52M->5M(258M) 0,461s\n[info][gc] GC(3) Pause Young 53M->8M(258M) 1250us",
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
                "memoryPools": [
                    {
                        "name": "eden",
                        "usage": {"usedBytes": 70},
                        "peakUsage": {"usedBytes": 90},
                    }
                ],
                "garbageCollectors": [
                    {
                        "name": "young",
                        "collectionCount": 2,
                        "collectionTimeMilliseconds": 5,
                    }
                ],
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
                "memoryPools": [
                    {
                        "name": "eden",
                        "usage": {"usedBytes": 80},
                        "peakUsage": {"usedBytes": 110},
                    }
                ],
                "garbageCollectors": [
                    {
                        "name": "young",
                        "collectionCount": 5,
                        "collectionTimeMilliseconds": 17,
                    }
                ],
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
                "memoryPools": [
                    {
                        "name": "eden",
                        "usage": {"usedBytes": 50},
                        "peakUsage": {"usedBytes": 60},
                    }
                ],
                "garbageCollectors": [
                    {
                        "name": "young",
                        "collectionCount": 1,
                        "collectionTimeMilliseconds": 2,
                    }
                ],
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
        self.assertEqual(
            result["garbageCollectorDeltas"]["young"],
            {
                "collectionCount": 3,
                "collectionTimeMilliseconds": 12,
            },
        )
        self.assertEqual(
            result["classLoadDeltas"],
            {
                "totalLoadedClassCount": 15,
                "unloadedClassCount": 5,
            },
        )


class TestRuntimeIdentityDiagnostics(unittest.TestCase):
    def test_runtime_identity_differences_report_nested_packaged_jar_hash(self) -> None:
        baseline = {
            "javaVersion": "25.0.5.1",
            "workloadCatalogue": {
                "sourceSha256": "source-hash",
                "packagedJarSha256": {"service-0.1.0.jar": "baseline-jar-hash"},
            },
        }
        current = {
            "javaVersion": "25.0.5.1",
            "workloadCatalogue": {
                "sourceSha256": "source-hash",
                "packagedJarSha256": {"service-0.1.0.jar": "current-jar-hash"},
            },
        }

        differences = validation.runtime_identity_differences(baseline, current)

        self.assertEqual(
            differences,
            [
                (
                    "workloadCatalogue.packagedJarSha256.service-0.1.0.jar",
                    "baseline-jar-hash",
                    "current-jar-hash",
                )
            ],
        )
        message = validation.format_runtime_identity_differences(differences)
        self.assertIn("workloadCatalogue.packagedJarSha256.service-0.1.0.jar", message)
        self.assertIn("baseline-jar-hash", message)
        self.assertIn("current-jar-hash", message)

    def test_runtime_identity_diagnostics_report_added_and_removed_fields(self) -> None:
        differences = validation.runtime_identity_differences(
            {"profilingMode": "unprofiled", "jvmArguments": ["-Xmx1536m"]},
            {"profilingMode": "jfr", "newField": True},
        )
        self.assertEqual(
            [item[0] for item in differences],
            ["jvmArguments", "newField", "profilingMode"],
        )
        message = validation.format_runtime_identity_differences(differences)
        self.assertIn(
            'jvmArguments: baseline=["-Xmx1536m"], current="<missing>"', message
        )
        self.assertIn('newField: baseline="<missing>", current=true', message)
        self.assertIn('profilingMode: baseline="unprofiled", current="jfr"', message)


class TestCampaignExtension(unittest.TestCase):
    def setUp(self) -> None:
        self.config_path = (
            SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
        )
        self.repository_root = SCRIPT_DIRECTORY.parent

    def parse_extension_config(self, campaign_directory: Path) -> dict[str, object]:
        campaign_id = campaign_directory.name
        validation.atomic_write_json(
            campaign_directory / "campaign-manifest.json",
            {
                "campaignId": campaign_id,
                "seedPolicy": {
                    "representation": "signed 64-bit integer persisted on each Trial"
                },
                "points": [
                    {
                        "runtimeProcessCount": 1,
                        "trialSlotCount": 1,
                        "trialSeeds": [11],
                        "warmupTrialSeeds": [],
                    }
                ],
            },
        )
        args = validation.build_parser().parse_args(
            [
                "run",
                "--config",
                str(self.config_path),
                "--extend-campaign",
                str(campaign_directory),
                "--slots",
                "8",
                "--modes",
                "fixed-work",
            ]
        )
        config, _ = validation.load_and_resolve_config(
            self.config_path, self.repository_root, args
        )
        # Keep this extension test focused on the reviewed eight-slot append.
        # The canonical ladder also contains 12/16 candidates, gated on explicit
        # Milestone C certification evidence.
        config["matrix"]["trialSlotCounts"] = [1, 2, 4, 8]
        self.assertEqual(args.extension_slot_counts, [8])
        return config

    def test_extension_retains_full_ladder_and_uses_campaign_identity(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            campaign_directory = Path(temporary) / "existing-calibration"
            campaign_directory.mkdir()
            config = self.parse_extension_config(campaign_directory)
            self.assertEqual(config["campaign"]["id"], "existing-calibration")
            self.assertEqual(config["campaign"]["outputDirectory"], temporary)
            self.assertEqual(config["matrix"]["trialSlotCounts"], [1, 2, 4, 8])
            self.assertEqual(config["matrix"]["modes"], ["fixed-work"])

    def test_extension_appends_only_eight_slot_points_with_baseline_seeds(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            campaign_directory = Path(temporary) / "paired-calibration"
            campaign_directory.mkdir()
            extension_config = self.parse_extension_config(campaign_directory)
            baseline_config = json.loads(json.dumps(extension_config))
            baseline_config["matrix"]["trialSlotCounts"] = [1, 2, 4]
            baseline_points = validation.expand_matrix(baseline_config)
            validation.attach_trial_seed_plans(baseline_points)
            manifest = validation.make_campaign_manifest(
                baseline_config,
                validation.sha256_bytes(
                    validation.canonical_json_bytes(baseline_config)
                ),
                baseline_points,
            )
            for entry in manifest["points"]:
                entry["status"] = "completed"
                entry["attempts"] = 1
                entry["runDirectory"] = "runs/already-completed"
                entry["configurationFingerprint"] = "baseline-fingerprint"
            manifest["status"] = "completed"
            validation.atomic_write_json(
                campaign_directory / "configuration.json", baseline_config
            )
            validation.atomic_write_json(
                campaign_directory / "campaign-manifest.json", manifest
            )

            with (
                mock.patch.object(
                    validation,
                    "validate_campaign",
                    return_value={"eligibleForAnalysis": True},
                ),
                mock.patch.object(validation, "validate_completed_extension_points"),
            ):
                extension_points, extended_manifest, is_first = (
                    validation.prepare_campaign_extension(
                        extension_config, campaign_directory, [8]
                    )
                )

            self.assertTrue(is_first)
            self.assertEqual(len(extension_points), 40)
            self.assertEqual(len(extended_manifest["points"]), 160)
            self.assertEqual(extended_manifest["expectedPointCount"], 160)
            self.assertEqual(
                {point["trialSlotCount"] for point in extension_points}, {8}
            )
            self.assertEqual(
                sum(
                    point["trialSlotCount"] == 8
                    for point in extended_manifest["points"]
                ),
                40,
            )
            baseline_by_group = {
                (point["workloadId"], point["mode"], point["repetition"]): point
                for point in extended_manifest["points"]
                if point["trialSlotCount"] == 1
            }
            for point in extension_points:
                baseline = baseline_by_group[
                    (point["workloadId"], point["mode"], point["repetition"])
                ]
                self.assertEqual(point["trialSeeds"], baseline["trialSeeds"])
                self.assertEqual(
                    point["warmupTrialSeeds"], baseline["warmupTrialSeeds"]
                )
            validation.validate_paired_seed_plans(extended_manifest["points"])
            self.assertEqual(
                extended_manifest["extensionHistory"][0]["seedSourceSlotCount"], 1
            )

            # Persisting the expanded manifest and rerunning the same command resumes
            # the original eight-slot points rather than generating a new seed plan.
            validation.atomic_write_json(
                campaign_directory / "configuration.json", extension_config
            )
            validation.atomic_write_json(
                campaign_directory / "campaign-manifest.json", extended_manifest
            )
            with mock.patch.object(validation, "validate_completed_extension_points"):
                resumed_points, resumed_manifest, is_first = (
                    validation.prepare_campaign_extension(
                        extension_config, campaign_directory, [8]
                    )
                )
            self.assertFalse(is_first)
            self.assertEqual(len(resumed_points), 40)
            self.assertEqual(
                [point["trialSeeds"] for point in resumed_points],
                [point["trialSeeds"] for point in extension_points],
            )
            self.assertEqual(len(resumed_manifest["extensionHistory"]), 1)

    def test_extension_preserves_baseline_reports_with_copy_and_accurate_path(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            campaign_directory = Path(temporary) / "campaign"
            campaign_directory.mkdir()
            report_contents = {
                "validation.json": b"baseline validation",
                "summary.json": b"baseline summary",
                "summary.csv": b"baseline,csv\n",
                "architecture-decision.md": b"baseline decision",
                "memory-calibration.json": b"baseline memory report",
            }
            for filename, content in report_contents.items():
                (campaign_directory / filename).write_bytes(content)
            history_entry = {
                "baselineSnapshotDirectory": "baseline-snapshot/extension-01"
            }

            preserved = validation.preserve_baseline_campaign_reports(
                campaign_directory, history_entry
            )

            snapshot = campaign_directory / "baseline-snapshot" / "extension-01"
            self.assertEqual(set(preserved), set(report_contents))
            self.assertEqual(history_entry["preservedBaselineReports"], preserved)
            self.assertEqual(
                history_entry["baselineSnapshotDirectory"],
                "baseline-snapshot/extension-01",
            )
            for filename, content in report_contents.items():
                self.assertEqual((campaign_directory / filename).read_bytes(), content)
                self.assertEqual((snapshot / filename).read_bytes(), content)

    def test_extension_rejects_non_slot_configuration_drift(self) -> None:
        existing = {
            "campaign": {"id": "test"},
            "matrix": {"trialSlotCounts": [1, 2, 4], "repetitions": 5},
        }
        candidate = json.loads(json.dumps(existing))
        candidate["matrix"]["trialSlotCounts"] = [1, 2, 4, 8]
        candidate["matrix"]["repetitions"] = 6
        with self.assertRaisesRegex(
            validation.ValidationError, "differs from the existing campaign"
        ):
            validation.validate_extension_config_compatibility(existing, candidate)

    def test_extension_rejects_saturation_seed_plan_growth(self) -> None:
        existing = {
            "campaign": {"id": "test"},
            "matrix": {"trialSlotCounts": [1, 2, 4], "modes": ["saturation"]},
        }
        candidate = json.loads(json.dumps(existing))
        candidate["matrix"]["trialSlotCounts"] = [1, 2, 4, 8]
        with self.assertRaisesRegex(validation.ValidationError, "fixed-work only"):
            validation.validate_extension_config_compatibility(existing, candidate)

    def test_extension_memory_admission_signature_pins_reviewed_slot_budget(
        self,
    ) -> None:
        budget = {
            "status": "approved",
            "effectiveMemoryLimitBytes": 24 * 1024**3,
            "heapBytes": 1536 * 1024**2,
            "nativeOverheadBytes": 768 * 1024**2,
            "perAdditionalTrialSlotBytes": 214 * 1024**2,
            "perAdditionalTrialSlotBudgetSource": "campaign_calibration",
            "applicationReserveBytes": 2 * 1024**3,
            "minimumAvailableMemoryBytes": 1024**3,
            "requireKnownEffectiveMemoryLimit": True,
            # These are expected to vary between attempts and must not become
            # part of the immutable campaign admission contract.
            "effectiveAvailableMemoryBytes": 20 * 1024**3,
            "plannedTotalBytes": 8 * 1024**3,
        }
        signature = validation.extension_memory_admission_signature({8: budget}, [8])
        self.assertEqual(
            signature,
            {
                "schemaVersion": 1,
                "slotBudgets": [
                    {
                        "trialSlotCount": 8,
                        "effectiveMemoryLimitBytes": 24 * 1024**3,
                        "heapBytes": 1536 * 1024**2,
                        "nativeOverheadBytes": 768 * 1024**2,
                        "perAdditionalTrialSlotBytes": 214 * 1024**2,
                        "perAdditionalTrialSlotBudgetSource": "campaign_calibration",
                        "applicationReserveBytes": 2 * 1024**3,
                        "minimumAvailableMemoryBytes": 1024**3,
                        "requireKnownEffectiveMemoryLimit": True,
                    }
                ],
            },
        )

    def test_extension_memory_admission_signature_is_absent_when_preflight_refuses(
        self,
    ) -> None:
        self.assertIsNone(
            validation.extension_memory_admission_signature(
                {8: {"status": "refused", "reason": "not calibrated"}}, [8]
            )
        )


class TestCampaignOutputSafety(unittest.TestCase):
    def test_repository_output_must_be_git_ignored(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".gitignore").write_text(
                "/artifacts/backend-validation/\n", encoding="utf-8"
            )
            subprocess.run(["git", "init", "-q"], cwd=root, check=True)
            validation.ensure_campaign_output_is_ignored(
                root, root / "artifacts" / "backend-validation"
            )

    def test_repository_output_rejects_unignored_directory(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".gitignore").write_text("/other-output/\n", encoding="utf-8")
            subprocess.run(["git", "init", "-q"], cwd=root, check=True)
            with self.assertRaisesRegex(validation.ValidationError, "must be ignored"):
                validation.ensure_campaign_output_is_ignored(
                    root, root / "artifacts" / "backend-validation"
                )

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
                "trialSlotCounts": [1, 2, 4, 8],
            },
            "workloads": [
                {"id": "workload-a", "concurrencyPolicy": "bounded-concurrent"}
            ],
        }
        points = validation.expand_matrix(config)
        fixed = [point for point in points if point["mode"] == "fixed-work"]
        saturation = [point for point in points if point["mode"] == "saturation"]
        self.assertTrue(all(point["measuredTrialCount"] == 17 for point in fixed))
        self.assertEqual(
            sorted(point["measuredTrialCount"] for point in saturation),
            [5, 5, 10, 10, 20, 20, 40, 40],
        )
        self.assertTrue(all(point["runtimeProcessCount"] == 1 for point in points))
        self.assertEqual({point["trialSlotCount"] for point in points}, {1, 2, 4, 8})
        validation.attach_trial_seed_plans(points)
        fixed_repetition = [point for point in fixed if point["repetition"] == 1]
        self.assertEqual(
            fixed_repetition[0]["trialSeeds"], fixed_repetition[1]["trialSeeds"]
        )
        self.assertEqual(
            fixed_repetition[0]["warmupTrialSeeds"],
            fixed_repetition[1]["warmupTrialSeeds"],
        )

    def test_slot_filter_retains_paired_single_slot_baseline(self) -> None:
        config_path = (
            SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
        )
        overrides = argparse.Namespace(
            repetitions=None,
            trials=None,
            slots="1,4",
            workloads=None,
            output_dir=None,
            run_label=None,
            heap=None,
            profiling_mode=None,
            jvm_arg=[],
            application_reserve=None,
            native_overhead_per_jvm=None,
            minimum_available_memory=None,
            max_aggregate_rss=None,
            max_cpu_throttled_usec_delta=None,
            modes=None,
        )
        config, _ = validation.load_and_resolve_config(
            config_path, SCRIPT_DIRECTORY.parent, overrides
        )
        self.assertEqual(config["matrix"]["trialSlotCounts"], [1, 4])

    def test_campaign_id_override_selects_a_fresh_output_identity(self) -> None:
        config_path = (
            SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
        )
        overrides = argparse.Namespace(
            campaign_id="random-uct-workload-matrix-memory-calibration-v2",
            repetitions=None,
            trials=None,
            slots="1,2,4",
            workloads=None,
            output_dir=None,
            run_label=None,
            heap=None,
            profiling_mode=None,
            jvm_arg=[],
            application_reserve=None,
            native_overhead_per_jvm=None,
            minimum_available_memory=None,
            max_aggregate_rss=None,
            max_cpu_throttled_usec_delta=None,
            modes="fixed-work",
        )
        config, _ = validation.load_and_resolve_config(
            config_path, SCRIPT_DIRECTORY.parent, overrides
        )
        self.assertEqual(
            config["campaign"]["id"],
            "random-uct-workload-matrix-memory-calibration-v2",
        )
        self.assertTrue(
            config["campaign"]["outputDirectory"].endswith(
                "artifacts/backend-validation"
            )
        )

    def test_campaign_id_override_rejects_path_components(self) -> None:
        config_path = (
            SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
        )
        overrides = argparse.Namespace(
            campaign_id="../overwrite-existing",
            repetitions=None,
            trials=None,
            slots="1,2,4",
            workloads=None,
            output_dir=None,
            run_label=None,
            heap=None,
            profiling_mode=None,
            jvm_arg=[],
            application_reserve=None,
            native_overhead_per_jvm=None,
            minimum_available_memory=None,
            max_aggregate_rss=None,
            max_cpu_throttled_usec_delta=None,
            modes="fixed-work",
        )
        with self.assertRaisesRegex(
            validation.ValidationError,
            "--campaign-id must be a 1-80 character identifier",
        ):
            validation.load_and_resolve_config(
                config_path, SCRIPT_DIRECTORY.parent, overrides
            )

    def test_slot_filter_rejects_multi_slot_points_without_baseline(self) -> None:
        config_path = (
            SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
        )
        overrides = argparse.Namespace(
            repetitions=None,
            trials=None,
            slots="4,8",
            workloads=None,
            output_dir=None,
            run_label=None,
            heap=None,
            profiling_mode=None,
            jvm_arg=[],
            application_reserve=None,
            native_overhead_per_jvm=None,
            minimum_available_memory=None,
            max_aggregate_rss=None,
            max_cpu_throttled_usec_delta=None,
            modes=None,
        )
        with self.assertRaisesRegex(
            validation.ValidationError, "include 1.*paired baseline"
        ):
            validation.load_and_resolve_config(
                config_path, SCRIPT_DIRECTORY.parent, overrides
            )

    def test_bounded_workload_points_are_filtered_by_declared_profile_ceiling(
        self,
    ) -> None:
        config = {
            "matrix": {
                "modes": ["fixed-work"],
                "repetitions": 1,
                "fixedTrialCount": 12,
                "trialsPerSlot": 3,
                "trialSlotCounts": [1, 2, 4, 8, 16],
            },
            "workloads": [
                {
                    "id": "eight-way-profile",
                    "concurrencyPolicy": "bounded-concurrent",
                    "maximumConcurrentTrials": 8,
                },
                {
                    "id": "two-way-profile",
                    "concurrencyPolicy": "bounded-concurrent",
                    "maximumConcurrentTrials": 2,
                },
            ],
        }

        points = validation.expand_matrix(config)
        self.assertEqual(
            {
                point["trialSlotCount"]
                for point in points
                if point["workloadId"] == "eight-way-profile"
            },
            {1, 2, 4, 8},
        )
        self.assertEqual(
            {
                point["trialSlotCount"]
                for point in points
                if point["workloadId"] == "two-way-profile"
            },
            {1, 2},
        )

    def test_campaign_slot_ladder_accepts_scalable_positive_counts(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        config["matrix"]["trialSlotCounts"] = [1, 3, 6, 12]
        validation.ensure_campaign_config(config)

    def test_exclusive_workload_matrix_is_pinned_to_one_slot(self) -> None:
        config = {
            "matrix": {
                "modes": ["fixed-work", "saturation"],
                "repetitions": 2,
                "fixedTrialCount": 17,
                "trialsPerSlot": 5,
                "warmupTrialCount": 1,
                "trialSlotCounts": [1, 2, 4, 8],
            },
            "workloads": [
                {"id": "exclusive-workload", "concurrencyPolicy": "exclusive"}
            ],
        }

        points = validation.expand_matrix(config)

        self.assertEqual(len(points), 4)
        self.assertEqual({point["trialSlotCount"] for point in points}, {1})
        self.assertEqual({point["runtimeProcessCount"] for point in points}, {1})

    def test_exclusive_workload_requires_single_slot_in_configured_ladder(self) -> None:
        config = {
            "matrix": {
                "modes": ["fixed-work"],
                "repetitions": 1,
                "fixedTrialCount": 1,
                "trialsPerSlot": 1,
                "trialSlotCounts": [2, 4, 8],
            },
            "workloads": [
                {"id": "exclusive-workload", "concurrencyPolicy": "exclusive"}
            ],
        }

        with self.assertRaisesRegex(
            validation.ValidationError, "requires trialSlotCounts to include 1"
        ):
            validation.expand_matrix(config)

    def test_benchmark_workload_matrix_covers_both_games_and_all_random_uct_seatings(
        self,
    ) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(
                encoding="utf-8",
            ),
        )
        validation.ensure_campaign_config(config)
        workloads = {item["id"]: item for item in config["workloads"]}
        expected_ids = {
            f"{game}-{first}-{second}"
            for game in ("tic-tac-toe", "connect-four-1d")
            for first in ("random", "uct")
            for second in ("random", "uct")
        }
        self.assertEqual(set(workloads), expected_ids)
        self.assertEqual(config["matrix"]["trialSlotCounts"], [1, 2, 4, 8, 12, 16])
        points = validation.expand_matrix(config)
        self.assertEqual(len(points), 200)
        slot_counts_by_workload = {
            workload_id: {
                point["trialSlotCount"]
                for point in points
                if point["workloadId"] == workload_id
            }
            for workload_id in workloads
        }
        for slot_counts in slot_counts_by_workload.values():
            self.assertEqual(slot_counts, {1, 2, 4, 8})
        saturation_points = [point for point in points if point["mode"] == "saturation"]
        self.assertEqual(
            {point["workloadId"] for point in saturation_points},
            {"tic-tac-toe-uct-uct", "connect-four-1d-uct-uct"},
        )
        self.assertEqual(len(saturation_points), 40)
        self.assertEqual(
            {point["targetMeasurementDurationSeconds"] for point in saturation_points},
            {180},
        )
        self.assertEqual(
            {
                point["trialSlotCount"]: point["measuredTrialCount"]
                for point in saturation_points
                if point["workloadId"] == "tic-tac-toe-uct-uct"
                and point["repetition"] == 1
            },
            {1: 16_384, 2: 32_768, 4: 65_536, 8: 131_072},
        )
        self.assertTrue(
            all(point["trialSlotCount"] <= 8 for point in saturation_points),
            "12/16 saturation points require recorded Milestone C certification evidence",
        )

        fixtures = {
            "tic-tac-toe": (
                SCRIPT_DIRECTORY.parent
                / "ludii-service"
                / "modules"
                / "test-fixtures"
                / "src"
                / "main"
                / "resources"
                / "games"
                / "Tic-Tac-Toe.lud",
                "1f830055ae5e7b15205c10a8224202046c2b7c9c7a69023cf7bfc18e2cac30ab",
            ),
            "connect-four-1d": (
                SCRIPT_DIRECTORY.parent
                / "ludii-service"
                / "modules"
                / "test-fixtures"
                / "src"
                / "main"
                / "resources"
                / "games"
                / "Connect Four.lud",
                "669e3f30ad650e5e60b8d7008f73c5f4f9200f77f176de9ab67d281104af2d72",
            ),
        }
        verified_profiles = expected_ids
        for workload_id, workload in workloads.items():
            expected_status = (
                "verified" if workload_id in verified_profiles else "prepared"
            )
            self.assertEqual(workload["status"], expected_status)
            self.assertEqual(workload["maximumConcurrentTrials"], 8)
            self.assertEqual(workload["certificationMaximumConcurrentTrials"], 16)
            self.assertEqual(workload["concurrencyPolicy"], "bounded-concurrent")
            self.assertTrue(workload["roles"])
            self.assertTrue(workload["review"])
            self.assertEqual(workload["ludiiVersion"], "1.3.14")
            self.assertEqual(
                workload["ludiiJarSha256"],
                "248a8bde801f347bc380a4957fdb48012b4bdf234a5591c9bf7479913d73068e",
            )
            fixture_key = (
                "connect-four-1d"
                if workload["gameName"] == "Connect Four"
                else "tic-tac-toe"
            )
            fixture, expected_sha = fixtures[fixture_key]
            self.assertEqual(validation.sha256_file(fixture), expected_sha)
            self.assertEqual(workload["sourceSha256"], expected_sha)
            if fixture_key == "connect-four-1d":
                self.assertEqual(
                    workload["optionSelections"],
                    [{"nameOfOption": "Modelisation", "nameOfItem": "1D"}],
                )
                self.assertEqual(workload["maxTurnsPerPlayer"], 21)
            else:
                self.assertEqual(workload["optionSelections"], [])
                self.assertEqual(workload["maxTurnsPerPlayer"], 5)
                # A full non-winning board can admit one forced Pass before the per-player cap.
                self.assertEqual(workload["maxPossibleMoves"], 10)
            self.assertEqual(
                [
                    assignment["numberOfPlayer"]
                    for assignment in workload["assignments"]
                ],
                [1, 2],
            )
            self.assertEqual(
                [
                    assignment["registeredAgentName"].lower()
                    for assignment in workload["assignments"]
                ],
                workload_id.split("-")[-2:],
            )
            for assignment in workload["assignments"]:
                self.assertEqual(assignment["seedability"], "notGuaranteed")
                if assignment["registeredAgentName"] == "UCT":
                    self.assertIsNotNone(
                        assignment["configuration"]["maxIterationsPerMove"]
                    )
                    self.assertEqual(
                        workload["uctSearchConfiguration"]["numThreads"], 1
                    )
                else:
                    self.assertEqual(
                        assignment["configuration"],
                        {
                            "maxSecondsPerMove": None,
                            "maxIterationsPerMove": None,
                            "maxSearchDepthPerMove": None,
                            "leniency": None,
                        },
                    )

        self.assertEqual(
            {
                workload_id
                for workload_id, item in workloads.items()
                if item["status"] == "verified"
            },
            verified_profiles,
        )
        self.assertEqual(
            {
                workload_id
                for workload_id, item in workloads.items()
                if item["status"] == "prepared"
            },
            expected_ids - verified_profiles,
        )

    def test_benchmark_rejects_connect_four_two_dimensional_configuration(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        connect_four = next(
            item for item in config["workloads"] if item["gameName"] == "Connect Four"
        )
        connect_four["optionSelections"] = [
            {"nameOfOption": "Modelisation", "nameOfItem": "2D"}
        ]
        with self.assertRaisesRegex(
            validation.ValidationError, "Modelisation/1D exactly"
        ):
            validation.ensure_campaign_config(config)

    def test_benchmark_profile_owns_its_single_concurrency_policy(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        config["workloads"][0]["concurrencyPolicy"] = "exclusive"
        config["workloads"][0]["maximumConcurrentTrials"] = 1
        validation.ensure_campaign_config(config)
        self.assertEqual(config["workloads"][0]["concurrencyPolicy"], "exclusive")

    def test_benchmark_requires_every_ordered_agent_pair_once_per_game(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        config["workloads"].pop()
        with self.assertRaisesRegex(
            validation.ValidationError, "every ordered Random/UCT seating"
        ):
            validation.ensure_campaign_config(config)

    def test_selected_workload_config_is_valid_for_campaign_validation(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        config["workloads"] = [config["workloads"][0]]

        with self.assertRaisesRegex(
            validation.ValidationError, "every ordered Random/UCT seating"
        ):
            validation.ensure_campaign_config(config)

        validation.ensure_campaign_config(
            config, require_complete_workload_matrix=False
        )

    def test_campaign_validation_accepts_fingerprinted_workload_subset(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        config["workloads"] = [config["workloads"][0]]
        fingerprint = validation.sha256_bytes(validation.canonical_json_bytes(config))
        manifest = {
            "campaignId": "selected-workload-campaign",
            "status": "running",
            "configurationFingerprint": fingerprint,
            "expectedPointCount": 1,
            "runtime": {"profilingMode": "unprofiled"},
            "seedPolicy": {
                "representation": "signed 64-bit integer persisted on each Trial",
            },
            "points": [
                {
                    "workloadId": config["workloads"][0]["id"],
                    "runtimeProcessCount": 1,
                    "trialSlotCount": 1,
                    "trialSeeds": [11],
                    "warmupTrialSeeds": [],
                }
            ],
        }

        with tempfile.TemporaryDirectory() as directory:
            campaign_directory = Path(directory)
            (campaign_directory / "configuration.json").write_text(
                json.dumps(config), encoding="utf-8"
            )
            (campaign_directory / "campaign-manifest.json").write_text(
                json.dumps(manifest), encoding="utf-8"
            )

            result = validation.validate_campaign(campaign_directory)

        self.assertFalse(result["eligibleForAnalysis"])
        self.assertFalse(
            any(
                "every ordered Random/UCT seating" in error
                for error in result["errors"]
            )
        )
        self.assertFalse(
            any("fingerprint does not match" in error for error in result["errors"])
        )
        self.assertTrue(result["missingOrPartialArtifacts"])

    def test_campaign_validation_rejects_modified_campaign_configuration(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        config["workloads"] = [config["workloads"][0]]
        fingerprint = validation.sha256_bytes(validation.canonical_json_bytes(config))
        config["campaign"]["label"] = "tampered after fingerprinting"
        manifest = {
            "campaignId": "selected-workload-campaign",
            "status": "running",
            "configurationFingerprint": fingerprint,
            "expectedPointCount": 0,
            "runtime": {"profilingMode": "unprofiled"},
            "seedPolicy": {
                "representation": "signed 64-bit integer persisted on each Trial",
            },
            "points": [],
        }

        with tempfile.TemporaryDirectory() as directory:
            campaign_directory = Path(directory)
            (campaign_directory / "configuration.json").write_text(
                json.dumps(config), encoding="utf-8"
            )
            (campaign_directory / "campaign-manifest.json").write_text(
                json.dumps(manifest), encoding="utf-8"
            )

            result = validation.validate_campaign(campaign_directory)

        self.assertFalse(result["eligibleForAnalysis"])
        self.assertTrue(
            any("fingerprint does not match" in error for error in result["errors"])
        )

    def test_invalid_workload_concurrency_capacity_is_rejected(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        config["workloads"][0]["maximumConcurrentTrials"] = 0

        with self.assertRaisesRegex(
            validation.ValidationError,
            "maximumConcurrentTrials must be a positive integer",
        ):
            validation.ensure_campaign_config(config)

    def test_exclusive_workload_requires_one_concurrent_trial(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8"),
        )
        config["workloads"][0]["concurrencyPolicy"] = "exclusive"

        with self.assertRaisesRegex(
            validation.ValidationError,
            "must be one for exclusive workloads",
        ):
            validation.ensure_campaign_config(config)

    def test_invalid_workload_concurrency_policy_is_rejected(self) -> None:
        config = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(
                encoding="utf-8",
            ),
        )
        config["workloads"][0]["concurrencyPolicy"] = "multi-process"

        with self.assertRaisesRegex(
            validation.ValidationError,
            "concurrencyPolicy must be exclusive or bounded-concurrent",
        ):
            validation.ensure_campaign_config(config)


class TestSustainedSaturationCampaign(unittest.TestCase):
    def test_queue_exhaustion_failure_reports_the_actual_backlog_problem(self) -> None:
        reason = validation.saturation_incomplete_run_reason(
            {"completedTrials": 8192, "requestedTrials": 8192},
            117.6,
            176.4,
        )
        self.assertIn("exhausted its preloaded Trial queue", reason)
        self.assertIn("117.6 seconds", reason)
        self.assertIn("176.4 seconds", reason)
        self.assertIn("saturationQueuedTrialsPerSlot", reason)

    def test_early_saturation_exit_without_queue_exhaustion_is_distinguished(self) -> None:
        reason = validation.saturation_incomplete_run_reason(
            {"completedTrials": 100, "requestedTrials": 8192},
            117.6,
            176.4,
        )
        self.assertIn("early terminal state", reason)
        self.assertNotIn("exhausted its preloaded Trial queue", reason)

    def test_manifest_fingerprint_projection_retains_measurement_duration(self) -> None:
        point = {
            "workloadId": "connect-four-1d-uct-uct",
            "mode": "saturation",
            "runtimeProcessCount": 1,
            "trialSlotCount": 8,
            "repetition": 2,
            "measuredTrialCount": 8192,
            "warmupTrialCount": 5,
            "targetMeasurementDurationSeconds": 180,
            "trialSeeds": [11, 12],
            "warmupTrialSeeds": [21, 22],
        }

        self.assertEqual(validation.campaign_point_for_fingerprint(point), point)

    def setUp(self) -> None:
        self.catalogue = json.loads(
            (
                SCRIPT_DIRECTORY / "backend-validation" / "workload-catalogue.json"
            ).read_text(encoding="utf-8")
        )
        self.workload = next(
            item
            for item in self.catalogue["workloads"]
            if item["id"] == "connect-four-1d-uct-uct"
        )

    def test_saturation_points_are_long_running_and_preloaded(self) -> None:
        matrix = json.loads(json.dumps(self.catalogue["matrix"]))
        matrix["modes"] = ["saturation"]
        config = {
            "matrix": matrix,
            "workloads": [json.loads(json.dumps(self.workload))],
        }
        points = validation.expand_matrix(config)
        self.assertEqual({point["trialSlotCount"] for point in points}, {1, 2, 4, 8})
        self.assertEqual(len(points), 20)
        self.assertEqual(
            {
                point["trialSlotCount"]: point["measuredTrialCount"]
                for point in points
                if point["repetition"] == 1
            },
            {1: 16_384, 2: 32_768, 4: 65_536, 8: 131_072},
        )
        self.assertTrue(all(point["warmupTrialCount"] == 5 for point in points))
        self.assertTrue(
            all(point["targetMeasurementDurationSeconds"] == 180 for point in points)
        )

    def test_saturation_campaign_requires_jvm_warmup_trials(self) -> None:
        config = json.loads(json.dumps(self.catalogue))
        config["matrix"].pop("saturationWarmupTrialCount")
        config["matrix"]["warmupTrialCount"] = 0
        with self.assertRaisesRegex(
            validation.ValidationError, "saturationWarmupTrialCount"
        ):
            validation.ensure_campaign_config(config)

    def test_12_and_16_saturation_points_require_recorded_milestone_c_evidence(
        self,
    ) -> None:
        matrix = json.loads(json.dumps(self.catalogue["matrix"]))
        self.assertEqual(
            validation.saturation_maximum_concurrent_trials_for(self.workload, matrix),
            8,
        )
        unapproved_implicit_ceiling = json.loads(json.dumps(self.workload))
        unapproved_implicit_ceiling.pop("maximumConcurrentTrials")
        self.assertIsNone(
            validation.saturation_maximum_concurrent_trials_for(
                unapproved_implicit_ceiling, matrix
            )
        )
        matrix["concurrencyCertification"].update(
            {
                "status": "passed",
                "evidenceDescription": "Kotlin and Rust 12/16 Trial correctness suites passed.",
                "testedAt": "2026-12-16T20:00:00-03:00",
            }
        )
        self.assertEqual(
            validation.saturation_maximum_concurrent_trials_for(self.workload, matrix),
            8,
        )
        promoted_workload = json.loads(json.dumps(self.workload))
        promoted_workload["maximumConcurrentTrials"] = 16
        self.assertEqual(
            validation.saturation_maximum_concurrent_trials_for(
                promoted_workload, matrix
            ),
            16,
        )
        points = validation.expand_matrix(
            {"matrix": matrix, "workloads": [promoted_workload]}
        )
        self.assertEqual(
            {point["trialSlotCount"] for point in points},
            {1, 2, 4, 8, 12, 16},
        )

    def test_profile_loader_requires_real_production_budget_and_fingerprints_it(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "production-uct.json"
            profile = {
                "schemaVersion": 1,
                "profileId": "production-deep-uct",
                "sourceDescription": "Exported from approved production Simulation settings.",
                "settingsByWorkload": {
                    self.workload["id"]: {
                        "maxSecondsPerMove": 8.0,
                        "maxIterationsPerMove": 256,
                        "maxSearchDepthPerMove": None,
                    }
                },
            }
            validation.atomic_write_json(path, profile)
            with self.assertRaisesRegex(
                validation.ValidationError, "not explicitly registered"
            ):
                validation.load_saturation_search_profile(
                    path, Path(temporary), [self.workload]
                )
            candidate_only_workload = json.loads(json.dumps(self.workload))
            candidate_only_workload["approvedUctSearchProfiles"] = []
            candidate_only_workload["candidateUctSearchProfiles"] = [
                {
                    "profileId": "production-deep-uct",
                    "settings": profile["settingsByWorkload"][self.workload["id"]],
                }
            ]
            with self.assertRaisesRegex(
                validation.ValidationError, "approvedUctSearchProfiles"
            ):
                validation.load_saturation_search_profile(
                    path, Path(temporary), [candidate_only_workload]
                )
            approved_workload = json.loads(json.dumps(self.workload))
            approved_workload["approvedUctSearchProfiles"] = [
                {
                    "profileId": "production-deep-uct",
                    "settings": profile["settingsByWorkload"][self.workload["id"]],
                }
            ]
            loaded = validation.load_saturation_search_profile(
                path, Path(temporary), [approved_workload]
            )
            self.assertEqual(loaded["profileId"], "production-deep-uct")
            self.assertEqual(
                loaded["settingsByWorkload"][self.workload["id"]],
                {
                    "maxSecondsPerMove": 8.0,
                    "maxIterationsPerMove": 256,
                    "maxSearchDepthPerMove": None,
                    "catalogueSearchConfiguration": {
                        "implementationClass": "search.mcts.MCTS",
                        "numThreads": 1,
                        "selection": "UCB1",
                        "explorationConstant": 1.4142135623730951,
                        "playout": "RandomPlayout",
                        "maximumRandomPlayoutMoves": 200,
                        "backpropagation": "MonteCarloBackprop",
                        "moveSelection": "RobustChild",
                        "treeReuse": True,
                    },
                },
            )
            self.assertEqual(loaded["sourceSha256"], validation.sha256_file(path))

    def test_experimental_profile_is_explicitly_classified_and_fingerprinted(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "experimental-uct.json"
            settings = {
                "maxSecondsPerMove": 8.0,
                "maxIterationsPerMove": 256,
                "maxSearchDepthPerMove": None,
            }
            profile = {
                "schemaVersion": 1,
                "profileId": "experimental-uct-8s-256",
                "profileKind": "experimental",
                "sourceDescription": (
                    "Experimental workload profile derived from the repository UCT test candidate; "
                    "not an assertion about deployed production settings."
                ),
                "settingsByWorkload": {self.workload["id"]: settings},
            }
            validation.atomic_write_json(path, profile)
            approved_workload = json.loads(json.dumps(self.workload))
            approved_workload["candidateUctSearchProfiles"] = [
                {"profileId": profile["profileId"], "settings": settings}
            ]
            approved_workload["approvedUctSearchProfiles"] = []

            loaded = validation.load_saturation_search_profile(
                path, Path(temporary), [approved_workload]
            )

            self.assertEqual(loaded["profileKind"], "experimental")
            self.assertEqual(loaded["profileId"], profile["profileId"])
            self.assertEqual(loaded["sourceSha256"], validation.sha256_file(path))
            self.assertEqual(
                loaded["settingsByWorkload"][self.workload["id"]]["maxIterationsPerMove"],
                256,
            )

    def test_catalogue_approved_uct_search_limits_fit_runtime_integer_fields(
        self,
    ) -> None:
        config = json.loads(json.dumps(self.catalogue))
        workload = next(
            item
            for item in config["workloads"]
            if item["id"] == "connect-four-1d-uct-uct"
        )
        workload["approvedUctSearchProfiles"] = [
            {
                "profileId": "overflowing-uct",
                "settings": {
                    "maxSecondsPerMove": 10.0,
                    "maxIterationsPerMove": (1 << 31),
                    "maxSearchDepthPerMove": None,
                },
            }
        ]
        with self.assertRaisesRegex(validation.ValidationError, "integer range"):
            validation.ensure_campaign_config(config)

    def test_profile_overrides_only_saturation_workload_and_updates_search_fingerprint(
        self,
    ) -> None:
        config = {
            "saturationSearchProfile": {
                "profileId": "production-deep-uct",
                "settingsByWorkload": {
                    self.workload["id"]: {
                        "maxSecondsPerMove": 8.0,
                        "maxIterationsPerMove": 256,
                        "maxSearchDepthPerMove": None,
                    }
                },
            }
        }
        saturation_point = {"mode": "saturation"}
        fixed_point = {"mode": "fixed-work"}
        adjusted = validation.workload_for_point(
            config, self.workload, saturation_point
        )
        unchanged = validation.workload_for_point(config, self.workload, fixed_point)
        for assignment in adjusted["assignments"]:
            if assignment["registeredAgentName"] == "UCT":
                self.assertEqual(assignment["configuration"]["maxSecondsPerMove"], 8.0)
                self.assertEqual(
                    assignment["configuration"]["maxIterationsPerMove"], 256
                )
        self.assertIn(
            "256 completed iterations or 8 seconds",
            adjusted["uctSearchConfiguration"]["stopCondition"],
        )
        self.assertIsNone(adjusted["uctSearchConfiguration"]["maxSearchDepthPerMove"])
        self.assertEqual(
            unchanged["uctSearchConfiguration"]["maxIterationsPerMove"],
            self.workload["uctSearchConfiguration"]["maxIterationsPerMove"],
        )

    def test_saturation_preflight_requires_an_explicit_search_profile(self) -> None:
        config = {"matrix": {"modes": ["saturation"]}, "workloads": []}
        self.assertTrue(validation.saturation_search_profile_errors(config))
        config["saturationSearchProfile"] = {
            "settingsByWorkload": {"selected-uct-uct": {}}
        }
        config["workloads"] = [
            {
                "id": "selected-uct-uct",
                "assignments": [
                    {"numberOfPlayer": 1, "registeredAgentName": "UCT"},
                    {"numberOfPlayer": 2, "registeredAgentName": "UCT"},
                ],
            }
        ]
        self.assertEqual(validation.saturation_search_profile_errors(config), [])


class TestCommandRunWorkloadApproval(unittest.TestCase):
    def test_prepared_profiles_allow_dry_run_but_not_execution(self) -> None:
        config = {"workloads": [{"id": "prepared-profile", "status": "prepared"}]}
        arguments = argparse.Namespace(
            config="scripts/backend-validation/workload-catalogue.json",
            dry_run=True,
            no_resume=False,
            stop_on_error=False,
        )
        with (
            mock.patch.object(
                validation, "load_and_resolve_config", return_value=(config, None)
            ),
            mock.patch.object(
                validation, "run_campaign", return_value=None
            ) as run_campaign,
        ):
            self.assertEqual(validation.command_run(arguments), 0)
        self.assertTrue(run_campaign.called)

        arguments.dry_run = False
        with (
            mock.patch.object(
                validation, "load_and_resolve_config", return_value=(config, None)
            ),
            mock.patch.object(validation, "run_campaign") as run_campaign,
            self.assertRaisesRegex(validation.ValidationError, "prepared-profile"),
        ):
            validation.command_run(arguments)
        run_campaign.assert_not_called()


class TestRuntimeFingerprint(unittest.TestCase):
    def test_packaged_runtime_catalogue_and_jar_hashes_change_run_identity(
        self,
    ) -> None:
        config = {
            "campaign": {"id": "runtime-fingerprint-test"},
            "runtime": {"ludiiVersion": "1.3.14", "jvmArguments": ["-Xmx1g"]},
            "resources": {},
        }
        workload = {"id": "workload"}
        point = {"trialSlotCount": 2, "trialSeeds": [17]}

        before_rebuild = validation.run_fingerprint(
            config, workload, point, "25.0.5", "ludii-jar-hash", "runtime-artifact-a"
        )
        after_rebuild = validation.run_fingerprint(
            config, workload, point, "25.0.5", "ludii-jar-hash", "runtime-artifact-b"
        )

        self.assertNotEqual(before_rebuild, after_rebuild)


class TestPackagedWorkloadCatalogue(unittest.TestCase):
    def test_matching_packaged_catalogue_is_accepted_and_fingerprinted(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            library = root / "runtime" / "lib"
            library.mkdir(parents=True)
            catalogue = root / "workload-catalogue.json"
            expected = b'{"schemaVersion":1,"workloads":[]}\n'
            catalogue.write_bytes(expected)
            service_jar = library / "service.jar"
            with zipfile.ZipFile(service_jar, "w") as archive:
                archive.writestr("workload-catalogue.json", expected)

            result = validation.verify_packaged_workload_catalogue(library, catalogue)

            self.assertEqual(result["sourceSha256"], validation.sha256_bytes(expected))
            self.assertEqual(result["packagedJars"], ["service.jar"])
            self.assertEqual(
                result["packagedJarSha256"],
                {"service.jar": validation.sha256_file(service_jar)},
            )
            self.assertEqual(result["runtimeClasspathJarCount"], 1)
            self.assertEqual(result["resourceCount"], 1)
            self.assertTrue(result["inSync"])

    def test_stale_packaged_catalogue_fails_before_campaign_launch(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            library = root / "runtime" / "lib"
            library.mkdir(parents=True)
            catalogue = root / "workload-catalogue.json"
            catalogue.write_text(
                '{"workloads":[{"status":"verified"}]}\n', encoding="utf-8"
            )
            service_jar = library / "service.jar"
            with zipfile.ZipFile(service_jar, "w") as archive:
                archive.writestr(
                    "workload-catalogue.json",
                    '{"workloads":[{"status":"prepared"}]}\n',
                )

            with self.assertRaisesRegex(
                validation.ValidationError,
                "packaged Ludii runtime workload catalogue is stale.*prepare-ludii-service.sh",
            ):
                validation.verify_packaged_workload_catalogue(library, catalogue)

    def test_runtime_without_catalogue_resource_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            library = root / "runtime" / "lib"
            library.mkdir(parents=True)
            catalogue = root / "workload-catalogue.json"
            catalogue.write_text('{"workloads":[]}\n', encoding="utf-8")
            with zipfile.ZipFile(library / "runtime.jar", "w") as archive:
                archive.writestr("com/example/Main.class", b"class")

            with self.assertRaisesRegex(
                validation.ValidationError,
                "no JAR containing `workload-catalogue.json`",
            ):
                validation.verify_packaged_workload_catalogue(library, catalogue)

    def test_unreadable_runtime_classpath_jar_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            library = root / "runtime" / "lib"
            library.mkdir(parents=True)
            catalogue = root / "workload-catalogue.json"
            expected = b'{"workloads":[]}\n'
            catalogue.write_bytes(expected)
            with zipfile.ZipFile(library / "service.jar", "w") as archive:
                archive.writestr("workload-catalogue.json", expected)
            (library / "broken-dependency.jar").write_bytes(b"not a jar")

            with self.assertRaisesRegex(
                validation.ValidationError,
                "runtime classpath JAR could not be inspected",
            ):
                validation.verify_packaged_workload_catalogue(library, catalogue)

    def test_duplicate_catalogue_entries_in_one_jar_are_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            library = root / "runtime" / "lib"
            library.mkdir(parents=True)
            catalogue = root / "workload-catalogue.json"
            expected = b'{"workloads":[]}\n'
            catalogue.write_bytes(expected)
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", UserWarning)
                with zipfile.ZipFile(library / "service.jar", "w") as archive:
                    archive.writestr("workload-catalogue.json", expected)
                    archive.writestr("workload-catalogue.json", b'{"workloads":[]}\n ')

            with self.assertRaisesRegex(
                validation.ValidationError, "ambiguous workload catalogue"
            ):
                validation.verify_packaged_workload_catalogue(library, catalogue)

    def test_every_catalogue_copy_on_runtime_classpath_must_match(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            library = root / "runtime" / "lib"
            library.mkdir(parents=True)
            catalogue = root / "workload-catalogue.json"
            expected = b'{"workloads":[]}\n'
            catalogue.write_bytes(expected)
            for name, contents in (
                ("service.jar", expected),
                ("stale-service-copy.jar", b'{"workloads":[{"status":"prepared"}]}\n'),
            ):
                with zipfile.ZipFile(library / name, "w") as archive:
                    archive.writestr("workload-catalogue.json", contents)

            with self.assertRaisesRegex(
                validation.ValidationError, "stale or inconsistent"
            ):
                validation.verify_packaged_workload_catalogue(library, catalogue)


class TestArchitectureApprovalGate(unittest.TestCase):
    def test_unapproved_architecture_blocks_campaigns(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            marker = (
                root / "scripts" / "backend-validation" / "architecture-approval.json"
            )
            marker.parent.mkdir(parents=True)
            marker.write_text(json.dumps({"status": "pending"}), encoding="utf-8")
            with self.assertRaisesRegex(
                validation.ValidationError, "approved runtime architecture"
            ):
                validation.ensure_architecture_approval(root)

    def test_approved_marker_is_returned_with_timestamp(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            marker = (
                root / "scripts" / "backend-validation" / "architecture-approval.json"
            )
            marker.parent.mkdir(parents=True)
            marker.write_text(
                json.dumps(
                    {
                        "status": "approved",
                        "architectureCommit": "b" * 40,
                    }
                ),
                encoding="utf-8",
            )
            result = validation.ensure_architecture_approval(root)
        self.assertEqual(result["architectureCommit"], "b" * 40)
        self.assertIn("approvedAt", result)


class TestRuntimeGameSeedApplicationValidation(unittest.TestCase):
    def test_pending_backlog_does_not_require_runtime_seed_events(self) -> None:
        reports = [
            {
                "trialIds": ["completed-trial", "queued-trial"],
                "gameSeeds": ["123", "456"],
                "attemptedTrialIds": ["completed-trial"],
                "successfulTrialIds": ["completed-trial"],
            }
        ]
        warnings: list[str] = []

        diagnostics = validation.validate_game_seed_applications(
            reports, {"completed-trial": "123"}, warnings
        )

        self.assertEqual(warnings, [])
        self.assertEqual(diagnostics["missingSuccessfulSeedApplicationCount"], 0)
        self.assertEqual(diagnostics["persistedTrialCount"], 2)

    def test_seed_mismatch_is_reported_but_does_not_block_performance_analysis(self) -> None:
        reports = [
            {
                "trialIds": ["completed-trial", "queued-trial"],
                "gameSeeds": ["123", "456"],
                "attemptedTrialIds": ["completed-trial"],
                "successfulTrialIds": ["completed-trial"],
            }
        ]
        warnings: list[str] = []

        diagnostics = validation.validate_game_seed_applications(
            reports, {"completed-trial": "999"}, warnings
        )

        self.assertEqual(diagnostics["seedValueMismatchCount"], 1)
        self.assertEqual(diagnostics["sampleMismatchedTrialIds"], ["completed-trial"])
        self.assertEqual(len(warnings), 1)
        self.assertIn("do not invalidate performance measurements", warnings[0])

    def test_missing_or_unexpected_seed_events_are_diagnostics_not_acceptance_failures(self) -> None:
        reports = [
            {
                "trialIds": ["completed-trial", "queued-trial"],
                "gameSeeds": ["123", "456"],
                "attemptedTrialIds": ["completed-trial"],
                "successfulTrialIds": ["completed-trial"],
            }
        ]
        warnings: list[str] = []

        diagnostics = validation.validate_game_seed_applications(
            reports, {"queued-trial": "456", "unknown-trial": "789"}, warnings
        )

        self.assertEqual(diagnostics["missingSuccessfulSeedApplicationCount"], 1)
        self.assertEqual(diagnostics["neverAttemptedSeedApplicationCount"], 2)
        self.assertEqual(diagnostics["unknownRuntimeSeedApplicationCount"], 1)
        self.assertEqual(len(warnings), 1)


class TestBackendValidationTrace(unittest.TestCase):
    def test_valid_runtime_lifecycle_passes(self) -> None:
        events = [
            runtime_event(1, "request_received", slot=None),
            runtime_event(2, "admission_accepted"),
            runtime_event(3, "execution_started"),
            runtime_event(4, "phase_started", phase="playback"),
            runtime_event(5, "phase_finished", phase="playback"),
            {**runtime_event(6, "game_seed_applied"), "outcome": "12345"},
            runtime_event(7, "execution_completed"),
            runtime_event(8, "slot_released"),
            runtime_event(9, "response_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "runtime-41.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            report = validation.validate_runtime_trace(path, 1, errors)
        self.assertEqual(errors, [])
        self.assertEqual(report["executionDurationsNanoseconds"], {"trial-1": 400})
        self.assertEqual(report["maximumActiveSlots"], 1)
        self.assertEqual(report["phasePairs"], 1)

    def test_runtime_trace_reconciles_delayed_release_after_terminal_before_slot_reuse(
        self,
    ) -> None:
        def second_event(
            sequence: int, event_type: str, *, slot: int | None = None
        ) -> dict[str, object]:
            return {
                **runtime_event(sequence, event_type, slot=slot),
                "requestId": "trial-2",
                "trialId": "trial-2",
            }
        events = [
            runtime_event(1, "request_received", slot=None),
            runtime_event(2, "admission_accepted"),
            runtime_event(3, "execution_started"),
            {**runtime_event(4, "game_seed_applied"), "outcome": "123"},
            runtime_event(5, "execution_completed"),
            second_event(6, "request_received"),
            second_event(7, "admission_accepted", slot=0),
            second_event(8, "execution_started"),
            {**second_event(9, "game_seed_applied"), "outcome": "456"},
            runtime_event(10, "slot_released"),
            runtime_event(11, "response_completed"),
            second_event(12, "execution_completed"),
            second_event(13, "slot_released", slot=0),
            second_event(14, "response_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "runtime-41.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events),
                encoding="utf-8",
            )
            errors: list[str] = []
            report = validation.validate_runtime_trace(path, 1, errors)

        self.assertEqual(errors, [])
        self.assertEqual(report["maximumActiveSlots"], 1)

    def test_runtime_trace_rejects_multiple_runtime_generations(self) -> None:
        events = [
            {
                **runtime_event(1, "runtime_sample", slot=None),
                "requestId": None,
                "trialId": None,
            },
            {
                **runtime_event(2, "runtime_sample", slot=None),
                "runtimeInstanceId": "42",
                "requestId": None,
                "trialId": None,
            },
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "runtime-41.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            validation.validate_runtime_trace(path, 1, errors)
        self.assertTrue(
            any("exactly one runtime generation" in error for error in errors)
        )

    def test_runtime_trace_rejects_slot_release_before_terminal(self) -> None:
        events = [
            runtime_event(1, "request_received", slot=None),
            runtime_event(2, "admission_accepted"),
            runtime_event(3, "execution_started"),
            runtime_event(4, "slot_released"),
            runtime_event(5, "execution_completed"),
            runtime_event(6, "response_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "runtime-41.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            validation.validate_runtime_trace(path, 1, errors)
        self.assertTrue(
            any(
                "released its slot before execution became terminal" in error
                for error in errors
            )
        )

    def test_runtime_trace_rejects_cancelled_request_without_cancellation_event(
        self,
    ) -> None:
        events = [
            runtime_event(1, "request_received", slot=None),
            runtime_event(2, "admission_accepted"),
            runtime_event(3, "execution_started"),
            runtime_event(4, "execution_cancelled"),
            runtime_event(5, "slot_released"),
            runtime_event(6, "response_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "runtime-41.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            validation.validate_runtime_trace(path, 1, errors)
        self.assertTrue(
            any("has no cancellation_requested event" in error for error in errors)
        )

    def test_runtime_trace_rejects_unknown_event_types(self) -> None:
        events = [
            runtime_event(1, "request_received", slot=None),
            runtime_event(2, "admission_accepted"),
            runtime_event(3, "execution_started"),
            runtime_event(4, "execution_completed"),
            runtime_event(5, "slot_released"),
            runtime_event(6, "response_completed"),
            runtime_event(7, "unrecognized_event_type"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "runtime-41.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            validation.validate_runtime_trace(path, 1, errors)
        self.assertTrue(
            any(
                "unknown runtime event type 'unrecognized_event_type'" in error
                for error in errors
            )
        )

    def test_runtime_trace_rejects_same_slot_overbooking(self) -> None:
        events = [
            runtime_event(1, "request_received", slot=None),
            runtime_event(2, "admission_accepted"),
            {
                **runtime_event(3, "request_received", slot=None),
                "requestId": "trial-2",
                "trialId": "trial-2",
            },
            {
                **runtime_event(4, "admission_accepted"),
                "requestId": "trial-2",
                "trialId": "trial-2",
            },
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "runtime-41.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            validation.validate_runtime_trace(path, 1, errors)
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
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            report = validation.validate_coordinator_trace(
                path, errors, global_slots=1, measured_trial_ids={"trial-1"}
            )
        self.assertEqual(errors, [])
        self.assertEqual(report["trialCount"], 1)
        self.assertEqual(report["completedTrialsDuringMeasurement"], 1)

    def test_coordinator_trace_does_not_count_failed_trials_as_saturation_throughput(
        self,
    ) -> None:
        events = [
            coordinator_measurement_event(1, "measurement_started"),
            coordinator_event(2, "request_dispatched"),
            {**coordinator_event(3, "response_received"), "outcome": "failed"},
            coordinator_event(4, "persistence_started"),
            coordinator_event(5, "persistence_completed"),
            coordinator_event(6, "slot_released"),
            coordinator_measurement_event(7, "measurement_completed"),
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            report = validation.validate_coordinator_trace(
                path, errors, global_slots=1, measured_trial_ids={"trial-1"}
            )
        self.assertEqual(report["completedTrialsDuringMeasurement"], 0)
        self.assertEqual(report["completedTrialIdsDuringMeasurement"], [])
        self.assertTrue(
            any(
                "non-successful execution outcome 'failed'" in error for error in errors
            )
        )

    def test_coordinator_trace_rejects_multiple_runtime_generations(self) -> None:
        events = [coordinator_measurement_event(1, "measurement_started")]
        sequence = 2
        for trial_id, slot_index, runtime_instance_id in (
            ("trial-1", 0, "41"),
            ("trial-2", 1, "42"),
        ):
            events.append(
                {
                    **coordinator_event(sequence, "request_dispatched"),
                    "requestId": trial_id,
                    "trialId": trial_id,
                    "slotIndex": slot_index,
                    "runtimeInstanceId": runtime_instance_id,
                }
            )
            sequence += 1
            for event_type in (
                "response_received",
                "persistence_started",
                "persistence_completed",
                "slot_released",
            ):
                events.append(
                    {
                        **coordinator_event(sequence, event_type),
                        "requestId": trial_id,
                        "trialId": trial_id,
                        "slotIndex": slot_index,
                        "runtimeInstanceId": runtime_instance_id,
                    }
                )
                sequence += 1
        events.append(
            coordinator_measurement_event(len(events) + 1, "measurement_completed")
        )
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            validation.validate_coordinator_trace(path, errors, global_slots=2)
        self.assertTrue(
            any("multiple runtime generations" in error for error in errors)
        )

    def test_coordinator_trace_rejects_release_before_persistence(self) -> None:
        ordered = [
            "request_dispatched",
            "response_received",
            "persistence_started",
            "slot_released",
            "persistence_completed",
        ]
        events = [coordinator_measurement_event(1, "measurement_started")]
        events.extend(
            coordinator_event(index + 1, event_type)
            for index, event_type in enumerate(ordered, 1)
        )
        events.append(
            coordinator_measurement_event(len(events) + 1, "measurement_completed")
        )
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            validation.validate_coordinator_trace(path, errors)
        self.assertTrue(
            any("coordinator lifecycle order is invalid" in error for error in errors)
        )

    def test_incomplete_run_rejects_boolean_runtime_process_count_before_missing_artifact_return(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            run_directory = Path(directory)
            run = {
                "status": "running",
                "runtimeProcessCount": True,
                "trialSlotCount": 1,
                "configuration": {
                    "runtimeProcessCount": True,
                    "runtimeLibraryDirectory": "/runtime",
                },
            }
            report = validation.validate_run_artifacts(run_directory, run)
        self.assertFalse(report["eligibleForAnalysis"])
        self.assertTrue(
            any("runtimeProcessCount = 1" in error for error in report["errors"])
        )

    def test_analysis_revalidates_raw_campaign_artifacts_instead_of_trusting_cached_report(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            campaign_directory = Path(directory)
            (campaign_directory / "validation.json").write_text(
                json.dumps({"schemaVersion": 1, "eligibleForAnalysis": True}),
                encoding="utf-8",
            )
            with self.assertRaisesRegex(
                validation.ValidationError, "Campaign manifest not found"
            ):
                validation.analyze_campaign(campaign_directory)

    def test_analysis_does_not_gate_on_cached_validation_report_schema_label(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            campaign_directory = Path(directory)
            (campaign_directory / "validation.json").write_text(
                json.dumps({"schemaVersion": 999, "eligibleForAnalysis": True}),
                encoding="utf-8",
            )
            with self.assertRaisesRegex(
                validation.ValidationError, "Campaign manifest not found"
            ):
                validation.analyze_campaign(campaign_directory)

    def test_incomplete_run_is_not_eligible_for_analysis(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            run_directory = Path(directory)
            run = {"status": "running", "runtimeProcessCount": 1, "trialSlotCount": 1}
            report = validation.validate_run_artifacts(run_directory, run)
        self.assertFalse(report["eligibleForAnalysis"])
        self.assertGreater(len(report["missingArtifacts"]), 0)


class TestPartialCampaignAnalysisSelection(unittest.TestCase):
    def test_partial_analysis_includes_only_individually_valid_points(self) -> None:
        points = [
            {"workloadId": "game-a", "mode": "saturation", "trialSlotCount": 1, "repetition": 1, "runDirectory": "runs/a"},
            {"workloadId": "game-a", "mode": "saturation", "trialSlotCount": 2, "repetition": 1, "runDirectory": "runs/b"},
        ]
        validation_report = {
            "eligibleForAnalysis": False,
            "points": [
                {"point": points[0], "eligibleForAnalysis": True, "errors": [], "missingArtifacts": []},
                {"point": points[1], "eligibleForAnalysis": False, "errors": ["slot overlap"], "missingArtifacts": []},
            ],
        }

        selected, excluded = validation.select_points_for_analysis(
            points, validation_report, allow_partial=True
        )

        self.assertEqual(selected, [points[0]])
        self.assertEqual(len(excluded), 1)
        self.assertEqual(excluded[0]["errors"], ["slot overlap"])

    def test_partial_analysis_does_not_bypass_campaign_level_integrity_errors(self) -> None:
        points = [{"runDirectory": "runs/a"}]
        invalid_report = {
            "eligibleForAnalysis": False,
            "errors": ["configuration.json: fingerprint mismatch"],
            "missingOrPartialArtifacts": [],
            "points": [{"point": points[0], "eligibleForAnalysis": True, "errors": [], "missingArtifacts": []}],
        }
        with self.assertRaisesRegex(validation.ValidationError, "Campaign-level integrity checks failed"):
            validation.select_points_for_analysis(points, invalid_report, allow_partial=True)

    def test_partial_analysis_is_opt_in_and_never_accepts_zero_valid_points(self) -> None:
        points = [{"runDirectory": "runs/a"}]
        invalid_report = {
            "eligibleForAnalysis": False,
            "points": [{"point": points[0], "eligibleForAnalysis": False, "errors": ["slot overlap"]}],
        }
        with self.assertRaisesRegex(validation.ValidationError, "use --allow-partial"):
            validation.select_points_for_analysis(points, invalid_report, allow_partial=False)
        with self.assertRaisesRegex(validation.ValidationError, "no individually valid points"):
            validation.select_points_for_analysis(points, invalid_report, allow_partial=True)


class TestCgroupSampling(unittest.TestCase):
    def test_physical_core_probe_counts_socket_and_core_pairs(self) -> None:
        cpuinfo = "processor : 0\nphysical id : 0\ncore id : 0\n\nprocessor : 1\nphysical id : 0\ncore id : 0\n\nprocessor : 2\nphysical id : 0\ncore id : 1\n\nprocessor : 3\nphysical id : 1\ncore id : 0"
        self.assertEqual(validation.parse_linux_physical_core_count(cpuinfo), 3)
        self.assertIsNone(
            validation.parse_linux_physical_core_count("processor : 0\ncore id : 0")
        )

    def test_linux_cpu_list_parser_counts_ranges_and_rejects_invalid_values(
        self,
    ) -> None:
        self.assertEqual(validation.parse_linux_cpu_list("0-3,5,8-9\n"), 7)
        self.assertEqual(validation.parse_linux_cpu_list("2"), 1)
        self.assertIsNone(validation.parse_linux_cpu_list(""))
        self.assertIsNone(validation.parse_linux_cpu_list("0-2,4-"))
        self.assertIsNone(validation.parse_linux_cpu_list("4-2"))
        self.assertIsNone(validation.parse_linux_cpu_list("0-x"))

    def test_online_logical_cpu_probe_uses_sysfs_and_falls_back_when_unavailable(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            online = Path(directory) / "online"
            online.write_text("0-3,6\n", encoding="utf-8")
            self.assertEqual(validation.online_logical_processor_count(online, 2), 5)
            self.assertEqual(
                validation.online_logical_processor_count(
                    Path(directory) / "missing", 2
                ),
                2,
            )

    def test_cgroup_directory_rejects_parent_traversal(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "cgroup"
            root.mkdir()
            with self.assertRaisesRegex(ValueError, "parent-directory"):
                validation.safe_cgroup_directory(root, "/../../etc")
            self.assertEqual(
                validation.safe_cgroup_directory(root, "/tenant/job"),
                root / "tenant" / "job",
            )

    def test_parses_unified_and_controller_memberships(self) -> None:
        unified = validation.parse_cgroup_memberships("0::/tenant/workload\n")
        self.assertEqual(unified["unifiedPath"], "/tenant/workload")
        controller_memberships = validation.parse_cgroup_memberships(
            "5:memory:/tenant/memory\n7:cpu,cpuacct:/tenant/cpu\n"
        )
        self.assertEqual(
            controller_memberships["controllers"]["memory"], "/tenant/memory"
        )
        self.assertEqual(controller_memberships["controllers"]["cpu"], "/tenant/cpu")
        self.assertEqual(
            controller_memberships["controllers"]["cpuacct"], "/tenant/cpu"
        )

    def test_reads_nested_cgroup_v2_limits_and_throttling(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            leaf = root / "tenant" / "workload"
            leaf.mkdir(parents=True)
            (leaf / "memory.max").write_text("1073741824\n", encoding="utf-8")
            (leaf / "memory.current").write_text("268435456\n", encoding="utf-8")
            (leaf / "cpu.max").write_text("150000 100000\n", encoding="utf-8")
            (leaf / "cpu.stat").write_text(
                "usage_usec 900\nthrottled_usec 120\n", encoding="utf-8"
            )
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
            (cpu / "cpu.stat").write_text(
                "nr_periods 10\nthrottled_time 2500000\n", encoding="utf-8"
            )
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

    def test_v2_cgroup_capacity_uses_strictest_memory_and_cpu_ancestor(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root / "tenant"
            leaf = parent / "job"
            leaf.mkdir(parents=True)
            (parent / "memory.max").write_text("8192\n", encoding="utf-8")
            (parent / "memory.current").write_text("7168\n", encoding="utf-8")
            (parent / "cpu.max").write_text("200000 100000\n", encoding="utf-8")
            (leaf / "memory.max").write_text("16384\n", encoding="utf-8")
            (leaf / "memory.current").write_text("1024\n", encoding="utf-8")
            (leaf / "cpu.max").write_text("max 100000\n", encoding="utf-8")
            (leaf / "memory.events").write_text(
                "high 3\nmax 2\noom 1\noom_kill 1\n", encoding="utf-8"
            )
            (leaf / "cpu.stat").write_text(
                "nr_throttled 7\nthrottled_usec 900\n", encoding="utf-8"
            )
            (leaf / "memory.pressure").write_text(
                "some avg10=1.25 avg60=0.50 avg300=0.10 total=500\n",
                encoding="utf-8",
            )
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["memoryLimitBytes"], 8192)
        self.assertEqual(result["memoryAvailableBytes"], 1024)
        self.assertEqual(result["memoryCurrentBytes"], 1024)
        self.assertEqual(result["cpuQuotaCores"], 2.0)
        self.assertEqual(result["memoryEvents"]["oom_kill"], 1)
        self.assertEqual(result["cpuStats"]["throttled_usec"], 900)
        self.assertEqual(result["memoryPressureAvg10Percent"], 1.25)

    def test_v2_parent_only_pressure_counters_are_visible_without_double_counting(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root / "tenant"
            leaf = parent / "job"
            leaf.mkdir(parents=True)
            (parent / "memory.max").write_text("8192\n", encoding="utf-8")
            (parent / "memory.current").write_text("4096\n", encoding="utf-8")
            (parent / "memory.events").write_text(
                "high 9\nmax 6\noom 2\noom_kill 1\n", encoding="utf-8"
            )
            (parent / "memory.events.local").write_text(
                "high 6\nmax 4\noom 1\noom_kill 1\n", encoding="utf-8"
            )
            (parent / "memory.pressure").write_text(
                "some avg10=4.50 avg60=2.00 avg300=1.00 total=900\n",
                encoding="utf-8",
            )
            (parent / "cpu.stat").write_text(
                "nr_periods 20\nnr_throttled 8\nthrottled_usec 3000\n",
                encoding="utf-8",
            )
            (leaf / "memory.events").write_text(
                "high 3\nmax 1\noom 0\noom_kill 0\n", encoding="utf-8"
            )
            (leaf / "memory.events.local").write_text(
                "high 3\nmax 2\noom 1\noom_kill 0\n", encoding="utf-8"
            )
            (leaf / "memory.pressure").write_text(
                "some avg10=1.25 avg60=0.50 avg300=0.10 total=100\n",
                encoding="utf-8",
            )
            (leaf / "cpu.stat").write_text(
                "nr_periods 7\nnr_throttled 2\nthrottled_usec 500\n",
                encoding="utf-8",
            )
            (leaf / "cpu.stat.local").write_text(
                "throttled_usec 3500\n", encoding="utf-8"
            )
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["memoryEvents"]["high"], 9)
        self.assertEqual(result["memoryEvents"]["max"], 6)
        self.assertEqual(result["memoryEvents"]["oom"], 2)
        self.assertEqual(result["memoryEvents"]["oom_kill"], 1)
        self.assertEqual(result["cpuStats"]["nr_throttled"], 10)
        self.assertEqual(result["cpuStats"]["throttled_usec"], 3500)
        self.assertEqual(result["memoryPressureAvg10Percent"], 4.5)

    def test_v2_legacy_hierarchical_events_and_cpu_stats_use_safe_fallbacks(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root / "tenant"
            leaf = parent / "job"
            leaf.mkdir(parents=True)
            (parent / "memory.max").write_text("8192\n", encoding="utf-8")
            (parent / "memory.current").write_text("4096\n", encoding="utf-8")
            (parent / "memory.events").write_text(
                "high 9\nmax 6\noom 2\noom_kill 1\n", encoding="utf-8"
            )
            (leaf / "memory.events").write_text(
                "high 3\nmax 2\noom 1\noom_kill 0\n", encoding="utf-8"
            )
            (parent / "cpu.stat").write_text(
                "nr_periods 20\nnr_throttled 8\nthrottled_usec 3000\n",
                encoding="utf-8",
            )
            (leaf / "cpu.stat").write_text(
                "nr_periods 7\nnr_throttled 2\nthrottled_usec 500\n",
                encoding="utf-8",
            )
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        # Legacy memory.events is already hierarchical; CFS throttle counters
        # are per-cgroup local and must be summed across visible ancestors.
        self.assertEqual(result["memoryEvents"]["high"], 9)
        self.assertEqual(result["memoryEvents"]["max"], 6)
        self.assertEqual(result["memoryEvents"]["oom"], 2)
        self.assertEqual(result["memoryEvents"]["oom_kill"], 1)
        self.assertEqual(result["cpuStats"]["nr_throttled"], 10)
        self.assertEqual(result["cpuStats"]["throttled_usec"], 3500)

    def test_v1_parent_only_pressure_counters_are_visible_without_double_counting(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            memory_parent = root / "memory" / "tenant"
            memory_leaf = memory_parent / "job"
            cpu_parent = root / "cpu,cpuacct" / "tenant"
            cpu_leaf = cpu_parent / "job"
            memory_leaf.mkdir(parents=True)
            cpu_leaf.mkdir(parents=True)
            (memory_parent / "memory.limit_in_bytes").write_text(
                "8192\n", encoding="utf-8"
            )
            (memory_parent / "memory.usage_in_bytes").write_text(
                "4096\n", encoding="utf-8"
            )
            (memory_parent / "memory.failcnt").write_text("12\n", encoding="utf-8")
            (memory_parent / "memory.oom_control").write_text(
                "under_oom 1\noom_kill 5\n", encoding="utf-8"
            )
            (memory_leaf / "memory.failcnt").write_text("3\n", encoding="utf-8")
            (memory_leaf / "memory.oom_control").write_text(
                "under_oom 0\noom_kill 1\n", encoding="utf-8"
            )
            (cpu_parent / "cpu.stat").write_text(
                "nr_periods 20\nnr_throttled 8\nthrottled_time 6000000\n",
                encoding="utf-8",
            )
            (cpu_leaf / "cpu.stat").write_text(
                "nr_periods 7\nnr_throttled 2\nthrottled_time 500000\n",
                encoding="utf-8",
            )
            membership = root / "proc-cgroup"
            membership.write_text(
                "5:memory:/tenant/job\n7:cpu,cpuacct:/tenant/job\n",
                encoding="utf-8",
            )

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["memoryEvents"]["failcnt"], 15)
        self.assertEqual(result["memoryEvents"]["oom_kill"], 6)
        self.assertEqual(result["memoryEvents"]["under_oom"], 1)
        self.assertEqual(result["cpuStats"]["nr_throttled"], 10)
        self.assertEqual(result["cpuStats"]["throttled_usec"], 6500)

    def test_v2_unlimited_cgroup_memory_and_cpu_do_not_become_finite_limits(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            leaf = root / "tenant"
            leaf.mkdir()
            (leaf / "memory.max").write_text("max\n", encoding="utf-8")
            (leaf / "memory.current").write_text("1234\n", encoding="utf-8")
            (leaf / "cpu.max").write_text("max 100000\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "readable")
        self.assertIsNone(result["memoryLimitBytes"])
        self.assertIsNone(result["memoryAvailableBytes"])
        self.assertIsNone(result["cpuQuotaCores"])
        self.assertEqual(result["memoryCurrentBytes"], 1234)

    def test_v2_unlimited_memory_does_not_require_an_unneeded_usage_sample(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            leaf = root / "tenant" / "job"
            leaf.mkdir(parents=True)
            (leaf / "memory.max").write_text("max\n", encoding="utf-8")
            (leaf / "cpu.max").write_text("max 100000\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "readable")
        self.assertIsNone(result["memoryCurrentBytes"])
        self.assertIsNone(result["memoryLimitBytes"])
        self.assertIsNone(result["memoryAvailableBytes"])

    def test_v2_finite_memory_limit_requires_a_readable_usage_sample(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            leaf = root / "tenant" / "job"
            leaf.mkdir(parents=True)
            (leaf / "memory.max").write_text("8192\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "unreadable")

    def test_v2_finite_ancestor_limit_is_used_when_leaf_has_no_memory_limit(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root / "tenant"
            leaf = parent / "job"
            leaf.mkdir(parents=True)
            (parent / "memory.max").write_text("8192\n", encoding="utf-8")
            (parent / "memory.current").write_text("6144\n", encoding="utf-8")
            (leaf / "cpu.max").write_text("max 100000\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "readable")
        self.assertEqual(result["memoryLimitBytes"], 8192)
        self.assertEqual(result["memoryAvailableBytes"], 2048)
        self.assertIsNone(result["memoryCurrentBytes"])

    def test_v2_cpu_only_cgroup_is_readable_without_memory_controller_files(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            leaf = root / "tenant" / "job"
            leaf.mkdir(parents=True)
            (leaf / "cpu.max").write_text("150000 100000\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "readable")
        self.assertIsNone(result["memoryLimitBytes"])
        self.assertEqual(result["cpuQuotaCores"], 1.5)

    def test_v1_cpu_only_cgroup_preserves_the_ancestor_quota(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root / "cpu" / "tenant"
            leaf = parent / "job"
            leaf.mkdir(parents=True)
            (parent / "cpu.cfs_quota_us").write_text("200000\n", encoding="utf-8")
            (parent / "cpu.cfs_period_us").write_text("100000\n", encoding="utf-8")
            (leaf / "cpu.cfs_quota_us").write_text("-1\n", encoding="utf-8")
            (leaf / "cpu.cfs_period_us").write_text("100000\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("7:cpu:/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "readable")
        self.assertIsNone(result["memoryLimitBytes"])
        self.assertEqual(result["cpuQuotaCores"], 2.0)

    def test_unreadable_membership_or_missing_cgroup_directory_fails_closed(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            missing_membership = validation.read_cgroup_metrics(
                root / "missing-cgroup-file", root
            )
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")
            missing_directory = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(missing_membership["status"], "unreadable")
        self.assertEqual(missing_directory["status"], "unreadable")

    def test_v1_ancestor_limits_and_cpu_quota_are_the_strictest_bounds(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            memory_parent = root / "memory" / "tenant"
            memory_leaf = memory_parent / "job"
            cpu_parent = root / "cpu,cpuacct" / "tenant"
            cpu_leaf = cpu_parent / "job"
            memory_leaf.mkdir(parents=True)
            cpu_leaf.mkdir(parents=True)
            (memory_parent / "memory.limit_in_bytes").write_text(
                "8192\n", encoding="utf-8"
            )
            (memory_parent / "memory.usage_in_bytes").write_text(
                "7168\n", encoding="utf-8"
            )
            (memory_leaf / "memory.limit_in_bytes").write_text(
                "16384\n", encoding="utf-8"
            )
            (memory_leaf / "memory.usage_in_bytes").write_text(
                "1024\n", encoding="utf-8"
            )
            (cpu_parent / "cpu.cfs_quota_us").write_text("200000\n", encoding="utf-8")
            (cpu_parent / "cpu.cfs_period_us").write_text("100000\n", encoding="utf-8")
            (cpu_leaf / "cpu.cfs_quota_us").write_text("-1\n", encoding="utf-8")
            (cpu_leaf / "cpu.cfs_period_us").write_text("100000\n", encoding="utf-8")
            (cpu_leaf / "cpu.stat").write_text(
                "nr_periods 10\nthrottled_time 2500000\n", encoding="utf-8"
            )
            membership = root / "proc-cgroup"
            membership.write_text(
                "5:memory:/tenant/job\n7:cpu,cpuacct:/tenant/job\n",
                encoding="utf-8",
            )

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["memoryLimitBytes"], 8192)
        self.assertEqual(result["memoryAvailableBytes"], 1024)
        self.assertEqual(result["cpuQuotaCores"], 2.0)
        self.assertEqual(result["cpuStats"]["throttled_usec"], 2500)

    def test_v1_finite_ancestor_limit_requires_its_own_usage_sample(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root / "memory" / "tenant"
            leaf = parent / "job"
            leaf.mkdir(parents=True)
            (parent / "memory.limit_in_bytes").write_text("8192\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("5:memory:/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "unreadable")
        self.assertIn("usage sample", result["reason"])

    def test_v1_finite_ancestor_limit_is_used_when_leaf_has_no_memory_files(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root / "memory" / "tenant"
            leaf = parent / "job"
            leaf.mkdir(parents=True)
            (parent / "memory.limit_in_bytes").write_text("8192\n", encoding="utf-8")
            (parent / "memory.usage_in_bytes").write_text("6144\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("5:memory:/tenant/job\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "readable")
        self.assertEqual(result["memoryLimitBytes"], 8192)
        self.assertEqual(result["memoryAvailableBytes"], 2048)
        self.assertIsNone(result["memoryCurrentBytes"])

    def test_memory_pressure_parser_validates_psi_some_avg10(self) -> None:
        self.assertEqual(
            validation.parse_pressure_avg10(
                "some avg10=0.75 avg60=0.50 avg300=0.25 total=100\n"
                "full avg10=0.01 avg60=0.01 avg300=0.01 total=2\n"
            ),
            0.75,
        )
        self.assertIsNone(validation.parse_pressure_avg10("full avg10=1.0 total=1\n"))
        self.assertIsNone(validation.parse_pressure_avg10("some avg10=101.0 total=1\n"))

    @mock.patch.object(validation.os, "sched_getaffinity", return_value=set(range(6)))
    def test_affinity_processor_count_reports_the_allowed_cpu_set(
        self, _affinity: object
    ) -> None:
        self.assertEqual(validation.affinity_processor_count(), 6)

    def test_cgroup_headroom_tracks_changes_in_current_memory_usage(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            leaf = root / "tenant" / "job"
            leaf.mkdir(parents=True)
            (leaf / "memory.max").write_text("8192\n", encoding="utf-8")
            current_path = leaf / "memory.current"
            current_path.write_text("1024\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/tenant/job\n", encoding="utf-8")

            first = validation.read_cgroup_metrics(membership, root)
            current_path.write_text("6144\n", encoding="utf-8")
            second = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(first["memoryAvailableBytes"], 7168)
        self.assertEqual(second["memoryAvailableBytes"], 2048)

    def test_resource_snapshot_uses_minimum_host_and_cgroup_memory_limit_and_headroom(
        self,
    ) -> None:
        with (
            mock.patch.object(
                validation,
                "read_meminfo",
                return_value={
                    "MemTotal": 16 * 1024**3,
                    "MemAvailable": 2 * 1024**3,
                    "SwapTotal": 4 * 1024**3,
                    "SwapFree": 3 * 1024**3,
                },
            ),
            mock.patch.object(
                validation,
                "read_cgroup_metrics",
                return_value={
                    "status": "readable",
                    "memoryLimitBytes": 8 * 1024**3,
                    "memoryAvailableBytes": 3 * 1024**3,
                    "memoryPressureAvg10Percent": 0.75,
                },
            ),
            mock.patch.object(
                validation, "estimated_cpu_parallelism_cores", return_value=4.0
            ),
            mock.patch.object(validation, "physical_core_count", return_value=6),
            mock.patch.object(validation, "read_load_average", return_value=None),
        ):
            snapshot = validation.current_resource_snapshot()

        self.assertEqual(snapshot["physicalCoreCount"], 6)
        self.assertEqual(snapshot["effectiveMemoryLimitBytes"], 8 * 1024**3)
        self.assertEqual(snapshot["effectiveMemoryAvailableBytes"], 2 * 1024**3)
        self.assertEqual(snapshot["swapTotalBytes"], 4 * 1024**3)
        self.assertEqual(snapshot["swapFreeBytes"], 3 * 1024**3)
        self.assertEqual(snapshot["memoryPressureAvg10Percent"], 0.75)

    def test_unreadable_cgroup_does_not_fall_back_to_host_available_memory(
        self,
    ) -> None:
        with (
            mock.patch.object(
                validation,
                "read_meminfo",
                return_value={"MemTotal": 16 * 1024**3, "MemAvailable": 12 * 1024**3},
            ),
            mock.patch.object(
                validation,
                "read_cgroup_metrics",
                return_value={"status": "unreadable", "memoryAvailableBytes": None},
            ),
            mock.patch.object(
                validation, "estimated_cpu_parallelism_cores", return_value=4.0
            ),
            mock.patch.object(validation, "read_load_average", return_value=None),
        ):
            snapshot = validation.current_resource_snapshot()

        self.assertIsNone(snapshot["effectiveMemoryAvailableBytes"])

    def test_resource_snapshot_preserves_a_zero_finite_cgroup_memory_limit(
        self,
    ) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            leaf = root / "leaf"
            leaf.mkdir()
            (leaf / "memory.max").write_text("0\n", encoding="utf-8")
            (leaf / "memory.current").write_text("0\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/leaf\n", encoding="utf-8")
            cgroup = validation.read_cgroup_metrics(membership, root)
            with (
                mock.patch.object(
                    validation,
                    "read_meminfo",
                    return_value={"MemTotal": 16_384, "MemAvailable": 12_288},
                ),
                mock.patch.object(
                    validation, "read_cgroup_metrics", return_value=cgroup
                ),
                mock.patch.object(
                    validation, "read_memory_pressure_avg10", return_value=None
                ),
            ):
                snapshot = validation.current_resource_snapshot()

        self.assertEqual(cgroup["memoryLimitBytes"], 0)
        self.assertEqual(snapshot["effectiveMemoryLimitBytes"], 0)
        self.assertEqual(snapshot["effectiveMemoryAvailableBytes"], 0)

    def test_resource_snapshot_reports_swap_and_host_memory_pressure(self) -> None:
        with (
            mock.patch.object(
                validation,
                "read_meminfo",
                return_value={
                    "MemTotal": 16 * 1024**3,
                    "MemAvailable": 8 * 1024**3,
                    "SwapTotal": 2 * 1024**3,
                    "SwapFree": 1536 * 1024**2,
                },
            ),
            mock.patch.object(
                validation,
                "read_cgroup_metrics",
                return_value={"status": "not-mounted", "memoryAvailableBytes": None},
            ),
            mock.patch.object(
                validation, "read_memory_pressure_avg10", return_value=2.5
            ),
            mock.patch.object(
                validation, "estimated_cpu_parallelism_cores", return_value=4.0
            ),
            mock.patch.object(validation, "read_load_average", return_value=None),
        ):
            snapshot = validation.current_resource_snapshot()

        self.assertEqual(snapshot["swapTotalBytes"], 2 * 1024**3)
        self.assertEqual(snapshot["swapFreeBytes"], 1536 * 1024**2)
        self.assertEqual(snapshot["memoryPressureAvg10Percent"], 2.5)

    def test_does_not_fall_back_to_looser_parent_when_leaf_is_unreadable(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            parent = root
            (parent / "memory.max").write_text("max\n", encoding="utf-8")
            (parent / "memory.current").write_text("0\n", encoding="utf-8")
            leaf = root / "nested" / "leaf"
            leaf.mkdir(parents=True)
            (leaf / "memory.max").write_text("4096\n", encoding="utf-8")
            membership = root / "proc-cgroup"
            membership.write_text("0::/nested/leaf\n", encoding="utf-8")

            result = validation.read_cgroup_metrics(membership, root)

        self.assertEqual(result["status"], "unreadable")
        self.assertIn("usage sample", result["reason"])


class TestTraceSampling(unittest.TestCase):
    def test_runtime_sample_registers_runtime_before_first_trial(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            events = Path(directory)
            trace = events / "runtime-41.jsonl"
            trace.write_text(
                json.dumps(
                    {
                        "processId": 41,
                        "trialId": None,
                        "eventType": "runtime_sample",
                    }
                )
                + "\n",
                encoding="utf-8",
            )
            monitor = validation.TraceMonitor(events)
            active, coordinator_active, _ = monitor.sample()
            self.assertEqual(active, {41: 0})
            self.assertEqual(coordinator_active, 0)

            with trace.open("a", encoding="utf-8") as stream:
                stream.write(
                    json.dumps(
                        {
                            "processId": 41,
                            "trialId": "trial-1",
                            "eventType": "execution_started",
                        }
                    )
                    + "\n"
                )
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

    def test_measured_runtime_overlap_excludes_warmup_trials(self) -> None:
        events = []
        seq = 0
        for trial_id, slot in (("warmup-1", 0), ("warmup-2", 1)):
            seq += 1
            events.append(
                {
                    **runtime_event(seq, "request_received", slot=None),
                    "requestId": trial_id,
                    "trialId": trial_id,
                }
            )
            seq += 1
            events.append(
                {
                    **runtime_event(seq, "admission_accepted", slot=slot),
                    "requestId": trial_id,
                    "trialId": trial_id,
                }
            )
        # End both warm-up Trials before the measured Trial begins.
        for trial_id, slot in (("warmup-1", 0), ("warmup-2", 1)):
            for event_type in (
                "execution_started",
                "game_seed_applied",
                "execution_completed",
                "slot_released",
                "response_completed",
            ):
                seq += 1
                event = {
                    **runtime_event(seq, event_type, slot=slot),
                    "requestId": trial_id,
                    "trialId": trial_id,
                }
                if event_type == "game_seed_applied":
                    event["outcome"] = "100"
                events.append(event)
        measured_id = "measured-1"
        for event_type, slot in (
            ("request_received", None),
            ("admission_accepted", 0),
            ("execution_started", 0),
            ("game_seed_applied", 0),
            ("execution_completed", 0),
            ("slot_released", 0),
            ("response_completed", 0),
        ):
            seq += 1
            event = {
                **runtime_event(seq, event_type, slot=slot),
                "requestId": measured_id,
                "trialId": measured_id,
            }
            if event_type == "game_seed_applied":
                event["outcome"] = "200"
            events.append(event)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "runtime-41.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            report = validation.validate_runtime_trace(path, 2, errors, {measured_id})
        self.assertEqual(errors, [])
        self.assertEqual(report["maximumActiveSlots"], 2)
        self.assertEqual(report["maximumMeasuredActiveSlots"], 1)

    def test_measured_coordinator_overlap_excludes_warmup_trials(self) -> None:
        events = []
        seq = 0
        warmup_trials = (("warmup-1", 0), ("warmup-2", 1))
        for trial_id, slot in warmup_trials:
            seq += 1
            events.append(
                {
                    **coordinator_event(seq, "request_dispatched"),
                    "trialId": trial_id,
                    "requestId": trial_id,
                    "slotIndex": slot,
                }
            )
        for trial_id, slot in warmup_trials:
            for event_type in (
                "response_received",
                "persistence_started",
                "persistence_completed",
                "slot_released",
            ):
                seq += 1
                events.append(
                    {
                        **coordinator_event(seq, event_type),
                        "trialId": trial_id,
                        "requestId": trial_id,
                        "slotIndex": slot,
                    }
                )
        seq += 1
        events.append(coordinator_measurement_event(seq, "measurement_started"))
        trial_id = "measured-1"
        for event_type in (
            "request_dispatched",
            "response_received",
            "persistence_started",
            "persistence_completed",
            "slot_released",
        ):
            seq += 1
            events.append(
                {
                    **coordinator_event(seq, event_type),
                    "trialId": trial_id,
                    "requestId": trial_id,
                }
            )
        seq += 1
        events.append(coordinator_measurement_event(seq, "measurement_completed"))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            report = validation.validate_coordinator_trace(path, errors, 2, {trial_id})
        self.assertEqual(errors, [])
        self.assertEqual(report["maximumConcurrentTrials"], 2)
        self.assertEqual(report["maximumMeasuredConcurrentTrials"], 1)
        self.assertIsNotNone(report["meanMeasuredConcurrentTrials"])
        self.assertGreater(report["meanMeasuredConcurrentTrials"], 0)

    def test_coordinator_metrics_capture_trials_shorter_than_resource_sample_interval(
        self,
    ) -> None:
        events = [
            coordinator_measurement_event(1, "measurement_started"),
            {**coordinator_event(2, "request_dispatched"), "monotonicNanoseconds": 110},
            {**coordinator_event(3, "response_received"), "monotonicNanoseconds": 115},
            {
                **coordinator_event(4, "persistence_started"),
                "monotonicNanoseconds": 116,
            },
            {
                **coordinator_event(5, "persistence_completed"),
                "monotonicNanoseconds": 139,
            },
            {**coordinator_event(6, "slot_released"), "monotonicNanoseconds": 140},
            {
                **coordinator_measurement_event(7, "measurement_completed"),
                "monotonicNanoseconds": 200,
            },
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            report = validation.validate_coordinator_trace(path, errors, 1, {"trial-1"})

        self.assertEqual(errors, [])
        self.assertEqual(report["maximumMeasuredConcurrentTrials"], 1)
        self.assertAlmostEqual(report["meanMeasuredConcurrentTrials"], 0.3)
        self.assertEqual(report["measurementDurationNanoseconds"], 100)
        self.assertEqual(report["activeTrialNanosecondsDuringMeasurement"], 30)
        self.assertEqual(report["queueWaitNanosecondsByTrial"], {"trial-1": 10})

    def test_coordinator_concurrency_clips_trial_leases_to_measurement_window(
        self,
    ) -> None:
        events = [
            {**coordinator_event(1, "request_dispatched"), "monotonicNanoseconds": 80},
            {
                **coordinator_measurement_event(2, "measurement_started"),
                "monotonicNanoseconds": 100,
            },
            {**coordinator_event(3, "response_received"), "monotonicNanoseconds": 150},
            {
                **coordinator_event(4, "persistence_started"),
                "monotonicNanoseconds": 160,
            },
            {
                **coordinator_measurement_event(5, "measurement_completed"),
                "monotonicNanoseconds": 200,
            },
            {
                **coordinator_event(6, "persistence_completed"),
                "monotonicNanoseconds": 210,
            },
            {**coordinator_event(7, "slot_released"), "monotonicNanoseconds": 220},
        ]
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "coordinator-7.jsonl"
            path.write_text(
                "".join(json.dumps(event) + "\n" for event in events), encoding="utf-8"
            )
            errors: list[str] = []
            report = validation.validate_coordinator_trace(path, errors, 1, {"trial-1"})

        self.assertEqual(errors, [])
        self.assertEqual(report["activeTrialNanosecondsDuringMeasurement"], 100)
        self.assertEqual(report["maximumMeasuredConcurrentTrials"], 1)
        self.assertEqual(report["meanMeasuredConcurrentTrials"], 1.0)
        self.assertEqual(report["completedTrialsDuringMeasurement"], 0)
        self.assertEqual(report["queueWaitNanosecondsByTrial"], {"trial-1": 0})


if __name__ == "__main__":
    unittest.main()
