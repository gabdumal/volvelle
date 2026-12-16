from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
import unittest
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
        "outcome": "committed" if event_type == "persistence_completed" else None,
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
        snapshot = {"effectiveMemoryAvailableBytes": 100_000}

        one_slot = validation.planned_resource_budget(config, 1, snapshot)
        four_slots = validation.planned_resource_budget(config, 4, snapshot)

        self.assertEqual(one_slot["plannedTotalBytes"], 1024 + 512 + 256)
        self.assertEqual(four_slots["perAdditionalTrialSlotBytes"], 1024 + 512)
        self.assertEqual(four_slots["plannedAdditionalTrialMemoryBytes"], 3 * 1536)
        self.assertEqual(four_slots["plannedTotalBytes"], 4 * 1536 + 256)

    def test_planned_memory_budget_refuses_oversubscribed_slot_count(self) -> None:
        config = {
            "runtime": {"heapBytes": 1024},
            "resources": {
                "nativeOverheadPerJvmBytes": 512,
                "applicationReserveBytes": 256,
                "minimumAvailableMemoryBytes": 128,
                "requireKnownEffectiveMemoryLimit": True,
            },
        }
        with self.assertRaisesRegex(
            validation.ValidationError, "one-JVM point with 8 Trial slot"
        ):
            validation.planned_resource_budget(
                config, 8, {"effectiveMemoryAvailableBytes": 10_000}
            )

    @mock.patch.object(validation.os, "sched_getaffinity", return_value=set(range(10)))
    @mock.patch.object(validation.os, "cpu_count", return_value=16)
    def test_estimated_cpu_parallelism_uses_affinity_and_visible_cgroup_quota(
        self, _cpu_count: object, _affinity: object
    ) -> None:
        self.assertEqual(
            validation.estimated_cpu_parallelism_cores({"cpuQuotaCores": 8.0}),
            8.0,
        )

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

        self.assertEqual(len(errors), 3)
        self.assertTrue(any("--max-aggregate-rss" in error for error in errors))
        self.assertTrue(
            any("--max-cpu-throttled-usec-delta" in error for error in errors)
        )
        self.assertTrue(any("finite memory limit" in error for error in errors))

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
            {"cgroup": {"status": "readable", "memoryLimitBytes": 6 * 1024**3}},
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
            {"cgroup": {"status": "readable", "memoryLimitBytes": 6 * 1024**3}},
        )

        self.assertTrue(
            any("exceeds the finite cgroup memory limit" in error for error in errors)
        )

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
                report_path, summary, {"runtime": {"profilingMode": "unprofiled"}}
            )
            with csv_path.open("r", encoding="utf-8", newline="") as stream:
                csv_rows = list(__import__("csv").DictReader(stream))
            report = report_path.read_text(encoding="utf-8")

        self.assertEqual(len(csv_rows), 1)
        self.assertEqual(csv_rows[0]["saturationThroughputSpeedupMedian"], "1.8")
        self.assertEqual(csv_rows[0]["schemaVersion"], "1")
        self.assertEqual(csv_rows[0]["runtimeProcessCount"], "1")
        self.assertEqual(csv_rows[0]["saturationScalingEfficiencyMedian"], "0.9")
        self.assertIn("schemaVersion: 1", report)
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
        self.assertEqual(config["matrix"]["trialSlotCounts"], [1, 2, 4, 8])
        points = validation.expand_matrix(config)
        self.assertEqual(len(points), 180)
        slot_counts_by_workload = {
            workload_id: {
                point["trialSlotCount"]
                for point in points
                if point["workloadId"] == workload_id
            }
            for workload_id in workloads
        }
        self.assertEqual(
            slot_counts_by_workload["tic-tac-toe-random-random"], {1, 2, 4, 8}
        )
        for workload_id, slot_counts in slot_counts_by_workload.items():
            if workload_id != "tic-tac-toe-random-random":
                self.assertEqual(slot_counts, {1, 2})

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
        for workload_id, workload in workloads.items():
            self.assertEqual(workload["status"], "verified")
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

        self.assertTrue(
            all(item["status"] == "verified" for item in workloads.values())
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
            report = validation.validate_coordinator_trace(path, errors)
        self.assertEqual(errors, [])
        self.assertEqual(report["trialCount"], 1)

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


class TestCgroupSampling(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
