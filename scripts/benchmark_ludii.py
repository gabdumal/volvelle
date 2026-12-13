#!/usr/bin/env python3
"""Run, resume, and analyze the Volvelle Ludii Phase 0 benchmark."""

from __future__ import annotations

import argparse
import csv
import glob
import hashlib
import json
import math
import os
import re
import shlex
import statistics
import subprocess
import sys
import time
from datetime import datetime, timezone
from collections import defaultdict
from pathlib import Path
from typing import Any

SCHEMA_VERSIONS_SUPPORTED = {2, 3, 4, 5, 6}
GIBIBYTE = 1_073_741_824

NUMERIC_FIELDS = (
    "executedTrialCount",
    "wallDurationMilliseconds",
    "throughputTrialsPerSecond",
    "endToEndThroughputTrialsPerSecond",
    "measuredExecutionWallDurationMilliseconds",
    "peakAggregateResidentSetBytesSampled",
    "sumOfWorkerResidentSetHighWaterBytes",
    "averageCpuCoresUsedDuringMeasurement",
    "p50TrialWallDurationMilliseconds",
    "p95TrialWallDurationMilliseconds",
    "p99TrialWallDurationMilliseconds",
    "averageSystemCpuLoadDuringRun",
    "peakSystemCpuLoadDuringRun",
    "minimumSystemFreeMemoryBytesDuringRun",
)

TRIAL_METRIC_FIELDS = (
    "wallDurationNanoseconds",
    "processCpuDurationNanoseconds",
    "benchmarkThreadCpuDurationNanoseconds",
    "threadAllocatedBytesDelta",
    "heapUsedBeforeBytes",
    "heapUsedAfterBytes",
    "peakHeapUsedBytesDuringTrial",
    "garbageCollectionCountDelta",
    "garbageCollectionTimeMillisecondsDelta",
    "totalLoadedClassCountDelta",
    "unloadedClassCountDelta",
    "totalStartedThreadCountDelta",
    "liveThreadCountBefore",
    "liveThreadCountAfter",
    "processResidentSetBytesBefore",
    "processResidentSetBytesAfter",
)

GROUP_FIELDS = (
    "workload",
    "trialDistribution",
    "topology",
    "workerCount",
    "jvmShardCount",
    "executionSlotsPerJvm",
    "globalExecutionSlots",
    "seedBase",
    "gameSourceSha256",
    "benchmarkConfigurationSha256",
    "ludiiJarSha256",
    "javaVersion",
    "javaVendor",
    "javaVmName",
    "kotlinVersion",
    "ludiiVersion",
    "operatingSystem",
    "operatingSystemVersion",
    "architecture",
    "hostName",
    "cpuModel",
    "cpuGovernor",
    "runLabel",
    "powerProfile",
    "powerSource",
    "availableProcessors",
    "cgroupMemoryLimitBytes",
    "cgroupCpuQuotaCores",
    "jvmMemoryAndProfilingArguments",
    "threadAllocationMeasurementEnabled",
)

SCALING_FIELDS = (
    "workload",
    "trialDistribution",
    "topology",
    "seedBase",
    "gameSourceSha256",
    "benchmarkConfigurationSha256",
    "ludiiJarSha256",
    "javaVersion",
    "javaVendor",
    "javaVmName",
    "kotlinVersion",
    "ludiiVersion",
    "operatingSystem",
    "operatingSystemVersion",
    "architecture",
    "hostName",
    "cpuModel",
    "cpuGovernor",
    "runLabel",
    "powerProfile",
    "powerSource",
    "availableProcessors",
    "cgroupMemoryLimitBytes",
    "cgroupCpuQuotaCores",
    "jvmMemoryAndProfilingArguments",
    "threadAllocationMeasurementEnabled",
)


def parse_analyze_args(values: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Analyze saved Volvelle Ludii benchmark reports.")
    parser.add_argument(
        "reports",
        nargs="*",
        help="Baseline JSON report paths or shell/glob patterns. Defaults to reports in the standard output directory.",
    )
    parser.add_argument("--output", type=Path, help="Write summary CSV to this path instead of stdout.")
    parser.add_argument(
        "--require-repetitions",
        type=int,
        default=0,
        help="Fail when a comparable group has fewer than this many repetitions.",
    )
    parser.add_argument(
        "--require-trials",
        type=int,
        default=0,
        help="Fail when a comparable group has fewer measured Trials than this count per repetition.",
    )
    return parser.parse_args(values)


def resolve_paths(patterns: list[str]) -> list[Path]:
    paths = sorted({Path(match).resolve() for pattern in patterns for match in glob.glob(pattern)})
    if not paths:
        paths = sorted({Path(pattern).resolve() for pattern in patterns if Path(pattern).is_file()})
    return paths


def read_report(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as report_file:
        report = json.load(report_file)
    schema_version = report.get("schemaVersion")
    if schema_version not in SCHEMA_VERSIONS_SUPPORTED:
        raise ValueError(
            f"{path}: unsupported report schemaVersion {schema_version!r}; "
            f"supported: {sorted(SCHEMA_VERSIONS_SUPPORTED)}"
        )

    workers = report.get("workerProcesses", [])
    first_summary = workers[0].get("summary", {}) if workers else {}
    report.setdefault("topology", "process-per-worker")
    report.setdefault("jvmShardCount", report.get("workerCount"))
    report.setdefault("executionSlotsPerJvm", 1)
    report.setdefault("globalExecutionSlots", report.get("workerCount"))
    report.setdefault("seedBase", None)
    report.setdefault("gameSourceSha256", first_summary.get("sourceSha256", "unknown"))
    report.setdefault(
        "benchmarkConfigurationSha256",
        first_summary.get("benchmarkConfigurationSha256", "unknown-v2"),
    )
    report.setdefault("jvmMemoryAndProfilingArguments", [])
    report.setdefault("threadAllocationMeasurementEnabled", False)
    for field in ("hostName", "cpuModel", "cpuGovernor", "runLabel", "powerProfile", "powerSource"):
        report.setdefault(field, None)
    report.setdefault("repetitionNumber", None)
    report["_path"] = str(path)
    return report


def normalize_group_value(field: str, value: Any) -> Any:
    if field == "jvmMemoryAndProfilingArguments":
        return tuple(sorted(value or []))
    return value


def key_for(report: dict[str, Any], fields: tuple[str, ...]) -> tuple[Any, ...]:
    return tuple(normalize_group_value(field, report.get(field)) for field in fields)


def numeric_values(reports: list[dict[str, Any]], field: str) -> list[float]:
    return [float(value) for report in reports if (value := report.get(field)) is not None]


def percentile(values: list[float], fraction: float) -> float | str:
    if not values:
        return ""
    ordered = sorted(values)
    index = max(0, min(len(ordered) - 1, math.ceil(fraction * len(ordered)) - 1))
    return ordered[index]


def median_absolute_deviation(values: list[float]) -> float | str:
    if not values:
        return ""
    center = statistics.median(values)
    return statistics.median(abs(value - center) for value in values)


def flatten_trials(reports: list[dict[str, Any]]) -> list[dict[str, Any]]:
    trials: list[dict[str, Any]] = []
    for report in reports:
        for worker in report.get("workerProcesses", []):
            summary = worker.get("summary", {})
            for trial in summary.get("trials", []):
                trials.append(trial)
    return trials


def trial_identity_by_index(report: dict[str, Any]) -> dict[int, tuple[Any, ...]]:
    """Return stable Trial identity and seed data, rejecting malformed report contents."""
    identities: dict[int, tuple[Any, ...]] = {}
    seen_game_seeds: set[int] = set()

    for trial in flatten_trials([report]):
        global_index = trial.get("globalTrialIndex")
        game_seed = trial.get("seedOfGame")
        if not isinstance(global_index, int) or not isinstance(game_seed, int):
            raise ValueError(
                f"{report['_path']}: Trial is missing an integer globalTrialIndex or seedOfGame."
            )
        if global_index in identities:
            raise ValueError(f"{report['_path']}: duplicate global Trial index {global_index}.")
        if game_seed in seen_game_seeds:
            raise ValueError(f"{report['_path']}: game seed {game_seed} is assigned to more than one Trial.")

        seen_game_seeds.add(game_seed)
        identities[global_index] = (
            game_seed,
            trial.get("seedOfPlayout"),
            tuple(trial.get("seedsOfAgents") or []),
        )

    expected_count = report.get("requestedTotalTrialCount")
    if report.get("trialDistribution") == "saturation":
        trials_per_worker = report.get("trialsPerWorker")
        worker_count = report.get("workerCount")
        if isinstance(trials_per_worker, int) and isinstance(worker_count, int):
            expected_count = trials_per_worker * worker_count

    if isinstance(expected_count, int):
        expected_indexes = set(range(expected_count))
        actual_indexes = set(identities)
        if actual_indexes != expected_indexes:
            missing = sorted(expected_indexes - actual_indexes)
            unexpected = sorted(actual_indexes - expected_indexes)
            raise ValueError(
                f"{report['_path']}: Trial indexes are incomplete or unexpected; "
                f"missing={missing[:10]}, unexpected={unexpected[:10]}."
            )

    return identities


def validate_report_trial_integrity(reports: list[dict[str, Any]]) -> None:
    """Validate index/seed uniqueness and the declared Trial count for schema 6 reports."""
    for report in reports:
        if report.get("schemaVersion", 0) >= 6:
            trial_identity_by_index(report)


def resource_sample_summary(report: dict[str, Any]) -> dict[str, float | int | None]:
    """Validate and summarize the per-process resource timeline for one report."""
    if report.get("schemaVersion", 0) < 6:
        return {}

    filename = report.get("resourceSamplesCsvFile")
    if not isinstance(filename, str) or not filename:
        raise ValueError(f"{report['_path']}: schema 6 report is missing resourceSamplesCsvFile.")
    relative_path = Path(filename)
    if relative_path.name != filename:
        raise ValueError(f"{report['_path']}: resourceSamplesCsvFile must be a file name, not a path.")

    resource_path = Path(report["_path"]).resolve().parent / relative_path
    if not resource_path.is_file():
        raise ValueError(f"{report['_path']}: resource timeline CSV does not exist: {resource_path}.")

    required_columns = {
        "sampleIndex",
        "elapsedNanoseconds",
        "sampledAtEpochMilliseconds",
        "aggregateResidentSetBytes",
        "liveProcessCount",
        "rssAvailableProcessCount",
        "systemFreeMemoryBytes",
        "systemCpuLoad",
        "workerIndex",
        "processResidentSetBytes",
    }
    samples: dict[int, dict[str, Any]] = {}
    with resource_path.open(newline="", encoding="utf-8") as resource_file:
        reader = csv.DictReader(resource_file)
        missing_columns = required_columns - set(reader.fieldnames or [])
        if missing_columns:
            raise ValueError(
                f"{resource_path}: resource timeline is missing columns {sorted(missing_columns)}."
            )
        for row in reader:
            sample_index = int(row["sampleIndex"])
            sample = samples.setdefault(
                sample_index,
                {
                    "elapsedNanoseconds": int(row["elapsedNanoseconds"]),
                    "aggregateResidentSetBytes": int(row["aggregateResidentSetBytes"])
                    if row["aggregateResidentSetBytes"]
                    else None,
                    "liveProcessCount": int(row["liveProcessCount"]),
                    "rssAvailableProcessCount": int(row["rssAvailableProcessCount"]),
                    "systemFreeMemoryBytes": int(row["systemFreeMemoryBytes"])
                    if row["systemFreeMemoryBytes"]
                    else None,
                    "systemCpuLoad": float(row["systemCpuLoad"]) if row["systemCpuLoad"] else None,
                    "processes": {},
                },
            )

            comparable_fields = (
                "elapsedNanoseconds",
                "aggregateResidentSetBytes",
                "liveProcessCount",
                "rssAvailableProcessCount",
                "systemFreeMemoryBytes",
                "systemCpuLoad",
            )
            current_values = (
                int(row["elapsedNanoseconds"]),
                int(row["aggregateResidentSetBytes"]) if row["aggregateResidentSetBytes"] else None,
                int(row["liveProcessCount"]),
                int(row["rssAvailableProcessCount"]),
                int(row["systemFreeMemoryBytes"]) if row["systemFreeMemoryBytes"] else None,
                float(row["systemCpuLoad"]) if row["systemCpuLoad"] else None,
            )
            if tuple(sample[field] for field in comparable_fields) != current_values:
                raise ValueError(f"{resource_path}: inconsistent duplicated metrics for sample {sample_index}.")

            worker_index = row["workerIndex"]
            if worker_index:
                if worker_index in sample["processes"]:
                    raise ValueError(
                        f"{resource_path}: duplicate worker {worker_index} in sample {sample_index}."
                    )
                sample["processes"][worker_index] = (
                    int(row["processResidentSetBytes"]) if row["processResidentSetBytes"] else None
                )

    if not samples:
        raise ValueError(f"{resource_path}: resource timeline contains no samples.")
    if sorted(samples) != list(range(len(samples))):
        raise ValueError(f"{resource_path}: resource sample indexes are not contiguous from zero.")

    ordered_samples = [samples[index] for index in sorted(samples)]
    previous_elapsed = -1
    for sample_index, sample in sorted(samples.items()):
        if sample["elapsedNanoseconds"] <= previous_elapsed:
            raise ValueError(f"{resource_path}: sample elapsed times are not strictly increasing at {sample_index}.")
        previous_elapsed = sample["elapsedNanoseconds"]

        processes = sample["processes"]
        if len(processes) != sample["liveProcessCount"]:
            raise ValueError(
                f"{resource_path}: live process count does not match worker rows in sample {sample_index}."
            )
        available_rss = [value for value in processes.values() if value is not None]
        if len(available_rss) != sample["rssAvailableProcessCount"]:
            raise ValueError(
                f"{resource_path}: RSS availability count does not match worker rows in sample {sample_index}."
            )
        complete_aggregate = (
            sum(available_rss)
            if processes and len(available_rss) == len(processes)
            else None
        )
        if complete_aggregate != sample["aggregateResidentSetBytes"]:
            raise ValueError(
                f"{resource_path}: aggregate RSS is incomplete or incorrect in sample {sample_index}."
            )

    elapsed_milliseconds = ordered_samples[-1]["elapsedNanoseconds"] / 1_000_000
    sample_intervals = [
        (current["elapsedNanoseconds"] - previous["elapsedNanoseconds"]) / 1_000_000
        for previous, current in zip(ordered_samples, ordered_samples[1:])
    ]
    aggregate_values = [
        sample["aggregateResidentSetBytes"]
        for sample in ordered_samples
        if sample["aggregateResidentSetBytes"] is not None
    ]
    cpu_values = [sample["systemCpuLoad"] for sample in ordered_samples if sample["systemCpuLoad"] is not None]
    free_memory_values = [
        sample["systemFreeMemoryBytes"]
        for sample in ordered_samples
        if sample["systemFreeMemoryBytes"] is not None
    ]
    active_process_counts = [sample["liveProcessCount"] for sample in ordered_samples]

    return {
        "resourceSampleCount": len(ordered_samples),
        "resourceSampleDurationMilliseconds": elapsed_milliseconds,
        "medianResourceSampleIntervalMilliseconds": statistics.median(sample_intervals)
        if sample_intervals
        else None,
        "maximumResourceSampleIntervalMilliseconds": max(sample_intervals) if sample_intervals else None,
        "meanSampledAggregateResidentSetBytes": statistics.mean(aggregate_values) if aggregate_values else None,
        "medianSampledAggregateResidentSetBytes": statistics.median(aggregate_values) if aggregate_values else None,
        "peakSampledAggregateResidentSetBytesFromTimeline": max(aggregate_values) if aggregate_values else None,
        "meanSampledSystemCpuLoad": statistics.mean(cpu_values) if cpu_values else None,
        "peakSampledSystemCpuLoad": max(cpu_values) if cpu_values else None,
        "minimumSampledSystemFreeMemoryBytes": min(free_memory_values) if free_memory_values else None,
        "maximumLiveWorkerProcessCount": max(active_process_counts),
        "meanLiveWorkerProcessCount": statistics.mean(active_process_counts),
        "completeAggregateRssSampleCount": len(aggregate_values),
    }


def validate_report_resource_samples(reports: list[dict[str, Any]]) -> None:
    """Validate timeline references and sample integrity for schema 6 reports."""
    for report in reports:
        if report.get("schemaVersion", 0) >= 6:
            resource_sample_summary(report)


def validate_fixed_work_equivalence(reports: list[dict[str, Any]]) -> None:
    """Ensure fixed-work repetitions use the same Trial identities at every process count."""
    comparable_runs: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
    for report in reports:
        if report.get("schemaVersion", 0) < 6 or report.get("trialDistribution") != "fixed-work":
            continue
        repetition_key = key_for(report, SCALING_FIELDS) + (report.get("repetitionNumber"),)
        comparable_runs[repetition_key].append(report)

    for run_reports in comparable_runs.values():
        if len({report.get("globalExecutionSlots") for report in run_reports}) < 2:
            continue
        reference_report = run_reports[0]
        reference_identity = trial_identity_by_index(reference_report)
        for report in run_reports[1:]:
            actual_identity = trial_identity_by_index(report)
            if actual_identity != reference_identity:
                raise ValueError(
                    "Fixed-work Trial identities/seeds differ across worker counts for "
                    f"repetition {report.get('repetitionNumber')}: "
                    f"{reference_report['_path']} != {report['_path']}."
                )


def summarize_trials(reports: list[dict[str, Any]]) -> dict[str, Any]:
    trials = flatten_trials(reports)
    summary: dict[str, Any] = {"trialSamples": len(trials)}
    for field in TRIAL_METRIC_FIELDS:
        values = [float(trial[field]) for trial in trials if trial.get(field) is not None]
        summary[f"medianTrial_{field}"] = statistics.median(values) if values else ""
        summary[f"p95Trial_{field}"] = percentile(values, 0.95)
        summary[f"maximumTrial_{field}"] = max(values) if values else ""

    process_cpu_to_wall = [
        float(trial["processCpuDurationNanoseconds"]) / float(trial["wallDurationNanoseconds"])
        for trial in trials
        if trial.get("processCpuDurationNanoseconds") is not None
        and trial.get("wallDurationNanoseconds", 0) > 0
    ]
    summary["medianProcessCpuCoresPerTrial"] = (
        statistics.median(process_cpu_to_wall) if process_cpu_to_wall else ""
    )
    summary["medianHeapDeltaBytesPerTrial"] = (
        statistics.median(
            float(trial["heapUsedAfterBytes"]) - float(trial["heapUsedBeforeBytes"])
            for trial in trials
            if trial.get("heapUsedBeforeBytes") is not None and trial.get("heapUsedAfterBytes") is not None
        )
        if trials
        and any(trial.get("heapUsedBeforeBytes") is not None and trial.get("heapUsedAfterBytes") is not None for trial in trials)
        else ""
    )
    return summary


def summarize_repetitions(reports: list[dict[str, Any]]) -> dict[str, Any]:
    summary: dict[str, Any] = {
        "repetitions": len(reports),
        "repetitionNumbers": ";".join(
            str(value)
            for value in sorted(
                {report["repetitionNumber"] for report in reports if report.get("repetitionNumber") is not None}
            )
        ),
        "reportFiles": ";".join(report["_path"] for report in reports),
    }
    for field in NUMERIC_FIELDS:
        values = numeric_values(reports, field)
        summary[f"median_{field}"] = statistics.median(values) if values else ""
        summary[f"minimum_{field}"] = min(values) if values else ""
        summary[f"maximum_{field}"] = max(values) if values else ""
        summary[f"sampleStdev_{field}"] = statistics.stdev(values) if len(values) > 1 else ""
        summary[f"medianAbsoluteDeviation_{field}"] = median_absolute_deviation(values)
        if field in {"throughputTrialsPerSecond", "endToEndThroughputTrialsPerSecond"} and len(values) > 1:
            median = statistics.median(values)
            summary[f"coefficientOfVariation_{field}"] = statistics.stdev(values) / median if median else ""
        elif field in {"throughputTrialsPerSecond", "endToEndThroughputTrialsPerSecond"}:
            summary[f"coefficientOfVariation_{field}"] = ""

    phase_totals: dict[str, list[float]] = defaultdict(list)
    for report in reports:
        phases = report.get("phaseDurationsNanoseconds", {}) or {}
        count = report.get("executedTrialCount") or 0
        if count > 0:
            for phase, total_duration in phases.items():
                phase_totals[phase].append(float(total_duration) / count)
    summary["medianPhaseNanosecondsPerTrial"] = json.dumps(
        {phase: statistics.median(values) for phase, values in sorted(phase_totals.items())},
        sort_keys=True,
    )
    rss = summary["median_peakAggregateResidentSetBytesSampled"]
    throughput = summary["median_throughputTrialsPerSecond"]
    summary["medianTrialsPerSecondPerGiB"] = (
        throughput / (rss / GIBIBYTE)
        if isinstance(rss, (int, float)) and rss > 0 and isinstance(throughput, (int, float))
        else ""
    )
    resource_metrics = [resource_sample_summary(report) for report in reports if report.get("schemaVersion", 0) >= 6]
    for field in (
        "resourceSampleCount",
        "resourceSampleDurationMilliseconds",
        "medianResourceSampleIntervalMilliseconds",
        "maximumResourceSampleIntervalMilliseconds",
        "meanSampledAggregateResidentSetBytes",
        "medianSampledAggregateResidentSetBytes",
        "peakSampledAggregateResidentSetBytesFromTimeline",
        "meanSampledSystemCpuLoad",
        "peakSampledSystemCpuLoad",
        "minimumSampledSystemFreeMemoryBytes",
        "maximumLiveWorkerProcessCount",
        "meanLiveWorkerProcessCount",
        "completeAggregateRssSampleCount",
    ):
        values = [
            float(metrics[field])
            for metrics in resource_metrics
            if metrics.get(field) is not None
        ]
        summary[f"medianRun_{field}"] = statistics.median(values) if values else ""
        summary[f"maximumRun_{field}"] = max(values) if values else ""
    summary.update(summarize_trials(reports))

    worker_metrics = [
        worker.get("summary", {}).get("metrics", {})
        for report in reports
        for worker in report.get("workerProcesses", [])
    ]
    worker_metric_fields = (
        "heapUsedBytesAfterRun",
        "heapCommittedBytesAfterRun",
        "heapMaximumBytes",
        "peakHeapUsedBytes",
        "garbageCollectionCount",
        "garbageCollectionTimeMilliseconds",
        "peakThreadCount",
        "processResidentSetBytes",
        "processResidentSetHighWaterBytes",
        "averageCpuCoresUsedDuringMeasurement",
    )
    for field in worker_metric_fields:
        values = [float(metrics[field]) for metrics in worker_metrics if metrics.get(field) is not None]
        summary[f"medianWorker_{field}"] = statistics.median(values) if values else ""
        summary[f"maximumWorker_{field}"] = max(values) if values else ""

    worker_durations = {
        "processStartupToReadyMilliseconds": [
            float(worker["processStartupToReadyMilliseconds"])
            for report in reports
            for worker in report.get("workerProcesses", [])
            if worker.get("processStartupToReadyMilliseconds") is not None
        ],
        "startupAndPreflightMilliseconds": [
            float(worker["summary"]["startupAndPreflightMilliseconds"])
            for report in reports
            for worker in report.get("workerProcesses", [])
            if worker.get("summary", {}).get("startupAndPreflightMilliseconds") is not None
        ],
        "configuredGamePreparationMilliseconds": [
            float(worker["summary"]["configuredGamePreparationMilliseconds"])
            for report in reports
            for worker in report.get("workerProcesses", [])
            if worker.get("summary", {}).get("configuredGamePreparationMilliseconds") is not None
        ],
        "warmupDurationMilliseconds": [
            float(worker["summary"]["warmupDurationMilliseconds"])
            for report in reports
            for worker in report.get("workerProcesses", [])
            if worker.get("summary", {}).get("warmupDurationMilliseconds") is not None
        ],
    }
    for field, values in worker_durations.items():
        summary[f"median_{field}"] = statistics.median(values) if values else ""
        summary[f"maximum_{field}"] = max(values) if values else ""

    return summary


def build_rows(reports: list[dict[str, Any]]) -> list[dict[str, Any]]:
    grouped: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
    for report in reports:
        grouped[key_for(report, GROUP_FIELDS)].append(report)

    rows: list[dict[str, Any]] = []
    for key, group in sorted(grouped.items(), key=lambda item: tuple(str(value) for value in item[0])):
        row = {
            field: (";".join(value) if isinstance(value, tuple) else value)
            for field, value in zip(GROUP_FIELDS, key, strict=True)
        }
        row.update(summarize_repetitions(group))
        row["medianGlobalExecutionSlots"] = statistics.median(
            float(report.get("globalExecutionSlots") or report.get("workerCount") or 1) for report in group
        )
        rows.append(row)

    scaling_groups: dict[tuple[Any, ...], list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        scaling_key = tuple(row.get(field) for field in SCALING_FIELDS)
        scaling_groups[scaling_key].append(row)

    for group in scaling_groups.values():
        baseline = next((row for row in group if row.get("medianGlobalExecutionSlots") == 1), None)
        for row in group:
            baseline_throughput = baseline.get("median_throughputTrialsPerSecond") if baseline else None
            current_throughput = row.get("median_throughputTrialsPerSecond")
            slots = row.get("medianGlobalExecutionSlots") or 0
            speedup = (
                current_throughput / baseline_throughput
                if isinstance(current_throughput, (int, float))
                and isinstance(baseline_throughput, (int, float))
                and baseline_throughput > 0
                else ""
            )
            row["speedupVersusOneSlot"] = speedup
            row["parallelEfficiency"] = speedup / slots if isinstance(speedup, (int, float)) and slots > 0 else ""

    return rows



# ---------------------------------------------------------------------------
# Resumable benchmark orchestration
# ---------------------------------------------------------------------------

DEFAULT_WORKLOADS = (
    "tic-tac-toe-random",
    "gavalata-random",
    "hex-random",
    "hex-uct",
    "minesweeper-random",
    "tic-tac-toe-uct",
    "rock-paper-scissors-simultaneous",
    "bajr-default",
    "fox-and-geese-default",
)
DEFAULT_WORKER_COUNTS = (1, 2, 4)
DEFAULT_OUTPUT_DIRECTORY = Path("ludii-service/build/reports/ludii-baseline")
MANIFEST_SCHEMA_VERSION = 1
REPORT_LINE_PREFIX = "Ludii baseline report: "
TRIALS_LINE_PREFIX = "Trial measurements: "
RESOURCES_LINE_PREFIX = "Resource samples: "
WORKLOAD_VALIDATION_MARKERS = (
    "but allowed Items are",
    "is not registered for",
    "overrides unknown Options",
)


def utc_timestamp() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sha256_file(path: Path) -> str | None:
    if not path.is_file():
        return None
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def git_metadata(repository_root: Path) -> tuple[str | None, bool | None]:
    commit_process = subprocess.run(
        ["git", "-C", str(repository_root), "rev-parse", "HEAD"],
        check=False,
        capture_output=True,
        text=True,
    )
    commit = commit_process.stdout.strip() if commit_process.returncode == 0 else None
    status_process = subprocess.run(
        ["git", "-C", str(repository_root), "status", "--porcelain"],
        check=False,
        capture_output=True,
        text=True,
    )
    dirty = status_process.stdout.strip() != "" if status_process.returncode == 0 else None
    return commit, dirty


def java_runtime_version() -> str | None:
    java_home = os.environ.get("JAVA_HOME")
    java_executable = Path(java_home) / "bin" / "java" if java_home else Path("java")
    process = subprocess.run(
        [str(java_executable), "-version"],
        check=False,
        capture_output=True,
        text=True,
    )
    output = process.stderr or process.stdout
    match = re.search(r'version "([^"]+)"', output)
    return match.group(1) if match else None


def parse_integer_list(values: list[str], option_name: str) -> tuple[int, ...]:
    parsed: list[int] = []
    for value in values:
        for part in value.replace(",", " ").split():
            try:
                number = int(part)
            except ValueError as failure:
                raise ValueError(f"{option_name} contains a non-integer value: {part!r}.") from failure
            if number <= 0:
                raise ValueError(f"{option_name} values must be positive integers.")
            parsed.append(number)
    if not parsed:
        raise ValueError(f"{option_name} must contain at least one value.")
    return tuple(dict.fromkeys(parsed))


def parse_run_args(values: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Run or resume the Volvelle Ludii Phase 0 benchmark. Completed configurations "
            "are discovered from saved reports and skipped automatically."
        ),
    )
    parser.add_argument("--workloads", nargs="+", default=list(DEFAULT_WORKLOADS))
    parser.add_argument("--worker-counts", nargs="+", default=[str(value) for value in DEFAULT_WORKER_COUNTS])
    parser.add_argument("--distribution", choices=("saturation", "fixed-work"), default="saturation")
    parser.add_argument("--trials-per-worker", type=int, default=50)
    parser.add_argument("--total-trials", type=int, default=120)
    parser.add_argument("--warmup-trials", type=int, default=5)
    parser.add_argument("--repetitions", type=int, default=5)
    parser.add_argument("--seed", type=int, default=20261213)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIRECTORY)
    parser.add_argument("--jfr", action="store_true", help="Record JFR per worker; analyze separately from unprofiled runs.")
    parser.add_argument(
        "--thread-allocation",
        action="store_true",
        help="Measure allocations on the Trial-executing thread; analyze separately.",
    )
    parser.add_argument("--allow-high-concurrency", action="store_true")
    parser.add_argument("--no-resume", action="store_true", help="Ignore prior reports and rerun every matrix point.")
    parser.add_argument("--stop-on-error", action="store_true", help="Stop after the first failed matrix point.")
    return parser.parse_args(values)


def run_configuration(
    arguments: argparse.Namespace,
    repository_root: Path,
    service_root: Path,
) -> dict[str, Any]:
    git_commit, git_dirty = git_metadata(repository_root)
    output_directory = arguments.output_dir
    if not output_directory.is_absolute():
        output_directory = (repository_root / output_directory).resolve()
    ludii_jar = service_root / "modules/service/libs/Ludii-1.3.14.jar"
    benchmark_sources = (
        service_root / "modules/diagnostics/src/main/kotlin/com/gabdumal/volvelle/diagnostics/ludii/BenchmarkOfLudiiBaseline.kt",
        service_root / "modules/service/src/main/kotlin/com/gabdumal/volvelle/service/simulations/ExecutorOfLudiiTrial.kt",
        service_root / "modules/service/src/main/kotlin/com/gabdumal/volvelle/service/ludii/loading/LoaderOfLudiiGame.kt",
        Path(__file__).resolve(),
    )
    source_hashes = {
        str(path.relative_to(repository_root)) if path.is_relative_to(repository_root) else path.name: sha256_file(path)
        for path in benchmark_sources
    }
    return {
        "workloads": list(arguments.workloads),
        "workerCounts": list(arguments.worker_counts),
        "distribution": arguments.distribution,
        "trialsPerWorker": arguments.trials_per_worker if arguments.distribution == "saturation" else None,
        "totalTrials": arguments.total_trials if arguments.distribution == "fixed-work" else None,
        "warmupTrials": arguments.warmup_trials,
        "repetitions": arguments.repetitions,
        "seedBase": arguments.seed,
        "jfr": arguments.jfr,
        "threadAllocation": arguments.thread_allocation,
        "allowHighConcurrency": arguments.allow_high_concurrency,
        "outputDirectory": str(output_directory),
        "gitCommit": git_commit,
        "gitWorkingTreeDirty": git_dirty,
        "javaVersion": java_runtime_version(),
        "ludiiJarSha256": sha256_file(ludii_jar),
        "sourceSha256": source_hashes,
        "runLabel": os.environ.get("VOLVELLE_BENCHMARK_RUN_LABEL"),
        "powerProfile": os.environ.get("VOLVELLE_BENCHMARK_POWER_PROFILE"),
        "powerSource": os.environ.get("VOLVELLE_BENCHMARK_POWER_SOURCE"),
        "hostNotes": os.environ.get("VOLVELLE_BENCHMARK_HOST_NOTES"),
    }


def configuration_fingerprint(configuration: dict[str, Any]) -> str:
    canonical = json.dumps(configuration, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def write_json_atomically(path: Path, value: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_suffix(path.suffix + ".tmp")
    temporary_path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    temporary_path.replace(path)


def load_or_create_manifest(state_directory: Path, fingerprint: str, configuration: dict[str, Any]) -> dict[str, Any]:
    manifest_path = state_directory / "manifest.json"
    if manifest_path.is_file():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest.get("schemaVersion") != MANIFEST_SCHEMA_VERSION or manifest.get("fingerprint") != fingerprint:
            raise ValueError(f"Benchmark manifest does not match the requested configuration: {manifest_path}")
        return manifest
    return {
        "schemaVersion": MANIFEST_SCHEMA_VERSION,
        "fingerprint": fingerprint,
        "createdAt": utc_timestamp(),
        "updatedAt": utc_timestamp(),
        "configuration": configuration,
        "jobs": {},
    }


def persist_manifest(state_directory: Path, manifest: dict[str, Any]) -> None:
    manifest["updatedAt"] = utc_timestamp()
    write_json_atomically(state_directory / "manifest.json", manifest)


def build_jobs(arguments: argparse.Namespace) -> list[dict[str, Any]]:
    jobs: list[dict[str, Any]] = []
    workers = list(arguments.worker_counts)
    for workload in arguments.workloads:
        for repetition in range(1, arguments.repetitions + 1):
            for worker_offset in range(len(workers)):
                worker_index = (repetition - 1 + worker_offset) % len(workers)
                jobs.append(
                    {
                        "workload": workload,
                        "distribution": arguments.distribution,
                        "workers": workers[worker_index],
                        "repetition": repetition,
                    },
                )
    return jobs


def job_identifier(job: dict[str, Any]) -> str:
    return f"{job['workload']}__{job['distribution']}__{job['workers']}workers__rep-{job['repetition']:03d}"


def expected_job_report_fields(job: dict[str, Any], configuration: dict[str, Any]) -> dict[str, Any]:
    expected: dict[str, Any] = {
        "workload": job["workload"],
        "workerCount": job["workers"],
        "trialDistribution": job["distribution"],
        "repetitionNumber": job["repetition"],
        "seedBase": configuration["seedBase"],
        "warmupTrialsPerWorker": configuration["warmupTrials"],
        "threadAllocationMeasurementEnabled": configuration["threadAllocation"],
        "gitCommit": configuration["gitCommit"],
        "gitWorkingTreeDirty": configuration["gitWorkingTreeDirty"],
        "runLabel": configuration["runLabel"],
        "powerProfile": configuration["powerProfile"],
        "powerSource": configuration["powerSource"],
        "hostNotes": configuration["hostNotes"],
        "javaVersion": configuration["javaVersion"],
        "ludiiJarSha256": configuration["ludiiJarSha256"],
    }
    if job["distribution"] == "saturation":
        expected["trialsPerWorker"] = configuration["trialsPerWorker"]
        expected["requestedTotalTrialCount"] = None
    else:
        expected["requestedTotalTrialCount"] = configuration["totalTrials"]
        expected["trialsPerWorker"] = None
    return expected


def report_artifacts(report_path: Path) -> tuple[dict[str, Any], Path, Path]:
    report = read_report(report_path)
    trials_path = report_path.with_name(report_path.name.replace("baseline-", "trials-", 1)).with_suffix(".csv")
    resources_name = report.get("resourceSamplesCsvFile")
    resources_path = report_path.parent / resources_name if isinstance(resources_name, str) else None
    if not trials_path.is_file():
        raise ValueError(f"Trial measurements CSV does not exist: {trials_path}")
    if resources_path is None or not resources_path.is_file():
        raise ValueError(f"Resource timeline CSV does not exist for report: {report_path}")
    validate_report_trial_integrity([report])
    validate_report_resource_samples([report])
    return report, trials_path, resources_path


def report_matches_job(
    report_path: Path,
    job: dict[str, Any],
    configuration: dict[str, Any],
) -> tuple[bool, str | None]:
    try:
        report, _, _ = report_artifacts(report_path)
    except (OSError, json.JSONDecodeError, ValueError) as failure:
        return False, str(failure)

    expected = expected_job_report_fields(job, configuration)
    for field, expected_value in expected.items():
        if report.get(field) != expected_value:
            return False, f"{field} differs (report={report.get(field)!r}, expected={expected_value!r})"

    profiling_arguments = report.get("jvmMemoryAndProfilingArguments") or []
    has_jfr = any("StartFlightRecording" in str(value) for value in profiling_arguments)
    if has_jfr != configuration["jfr"]:
        return False, "JFR profiling mode differs"
    return True, None


def find_existing_report(
    output_directory: Path,
    job: dict[str, Any],
    configuration: dict[str, Any],
    rejected_reports: list[str] | None = None,
) -> Path | None:
    candidates = sorted(
        output_directory.glob(f"baseline-{job['workload']}-{job['workers']}workers-*.json"),
        key=lambda path: path.stat().st_mtime_ns,
        reverse=True,
    )
    for candidate in candidates:
        matches, reason = report_matches_job(candidate, job, configuration)
        if matches:
            return candidate
        if rejected_reports is not None and reason is not None:
            rejected_reports.append(f"{candidate.name}: {reason}")
    return None


def validate_report_path(report_path: Path, job: dict[str, Any], configuration: dict[str, Any]) -> tuple[Path, Path]:
    matches, reason = report_matches_job(report_path, job, configuration)
    if not matches:
        raise ValueError(f"The generated report does not match its benchmark job: {reason}")
    _, trials_path, resources_path = report_artifacts(report_path)
    return trials_path, resources_path


def gradle_arguments(job: dict[str, Any], arguments: argparse.Namespace, output_directory: Path) -> list[str]:
    kotlin_arguments = [
        "--workload",
        job["workload"],
        "--workers",
        str(job["workers"]),
        "--warmup-trials",
        str(arguments.warmup_trials),
        "--seed",
        str(arguments.seed),
        "--output-dir",
        str(output_directory),
    ]
    if arguments.distribution == "saturation":
        kotlin_arguments.extend(["--trials-per-worker", str(arguments.trials_per_worker)])
    else:
        kotlin_arguments.extend(["--total-trials", str(arguments.total_trials)])
    if arguments.allow_high_concurrency:
        kotlin_arguments.append("--allow-high-concurrency")
    if arguments.jfr:
        kotlin_arguments.append("--jfr")
    if arguments.thread_allocation:
        kotlin_arguments.append("--thread-allocation")
    return ["./gradlew", ":diagnostics:run", f"--args={shlex.join(kotlin_arguments)}"]


def run_gradle_job(
    command: list[str],
    service_root: Path,
    environment: dict[str, str],
    log_path: Path,
) -> tuple[int, dict[str, str]]:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    discovered: dict[str, str] = {}
    prefixes = {
        "report": REPORT_LINE_PREFIX,
        "trials": TRIALS_LINE_PREFIX,
        "resources": RESOURCES_LINE_PREFIX,
    }
    with log_path.open("w", encoding="utf-8") as log_file:
        process = subprocess.Popen(
            command,
            cwd=service_root,
            env=environment,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        assert process.stdout is not None
        try:
            for line in process.stdout:
                sys.stdout.write(line)
                sys.stdout.flush()
                log_file.write(line)
                log_file.flush()
                for key, prefix in prefixes.items():
                    if line.startswith(prefix):
                        discovered[key] = line[len(prefix):].strip()
            return_code = process.wait()
        except KeyboardInterrupt:
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            raise
    return return_code, discovered


def create_or_resume_benchmark(arguments: argparse.Namespace) -> int:
    repository_root = Path(__file__).resolve().parents[1]
    service_root = repository_root / "ludii-service"
    if not (service_root / "gradlew").is_file():
        raise FileNotFoundError(f"Gradle wrapper not found under {service_root}")
    if arguments.repetitions <= 0 or arguments.warmup_trials < 0:
        raise ValueError("Repetitions must be positive and warm-up Trials cannot be negative.")
    if arguments.trials_per_worker <= 0 or arguments.total_trials <= 0:
        raise ValueError("Trial counts must be positive.")

    arguments.worker_counts = parse_integer_list(arguments.worker_counts, "--worker-counts")
    if not arguments.allow_high_concurrency and any(value > 4 for value in arguments.worker_counts):
        raise ValueError("Worker counts above 4 require --allow-high-concurrency.")
    if arguments.distribution == "fixed-work" and arguments.total_trials < max(arguments.worker_counts):
        raise ValueError("--total-trials must be at least the largest worker count.")

    known_workloads = set(DEFAULT_WORKLOADS)
    unknown_workloads = sorted(set(arguments.workloads) - known_workloads)
    if unknown_workloads:
        raise ValueError(f"Unknown workloads: {', '.join(unknown_workloads)}. Available: {', '.join(DEFAULT_WORKLOADS)}")

    configuration = run_configuration(arguments, repository_root, service_root)
    fingerprint = configuration_fingerprint(configuration)
    output_directory = Path(configuration["outputDirectory"])
    state_directory = output_directory / ".benchmark-runs" / fingerprint[:16]
    state_directory.mkdir(parents=True, exist_ok=True)
    manifest = load_or_create_manifest(state_directory, fingerprint, configuration)
    manifest_path = state_directory / "manifest.json"
    state_logs = state_directory / "logs"
    output_directory.mkdir(parents=True, exist_ok=True)

    environment = os.environ.copy()
    if configuration["gitCommit"] is not None:
        environment["VOLVELLE_GIT_COMMIT"] = configuration["gitCommit"]
    if configuration["gitWorkingTreeDirty"] is not None:
        environment["VOLVELLE_GIT_DIRTY"] = str(configuration["gitWorkingTreeDirty"]).lower()

    jobs = build_jobs(arguments)
    completed = 0
    skipped = 0
    failed = 0
    blocked_workloads: set[str] = set()

    print(f"Benchmark output: {output_directory}")
    print(f"Checkpoint manifest: {manifest_path}")
    print(f"Resume: {'disabled' if arguments.no_resume else 'enabled'}")

    for job in jobs:
        identifier = job_identifier(job)
        existing_state = manifest["jobs"].get(identifier, {})
        if job["workload"] in blocked_workloads:
            manifest["jobs"][identifier] = {
                **existing_state,
                "status": "blocked",
                "reason": "Another configuration for this workload failed during workload preflight.",
            }
            persist_manifest(state_directory, manifest)
            skipped += 1
            continue

        if not arguments.no_resume:
            if existing_state.get("status") == "completed":
                report_value = existing_state.get("report")
                report_path = Path(report_value) if isinstance(report_value, str) else None
                if report_path is not None and report_path.is_file():
                    try:
                        validate_report_path(report_path, job, configuration)
                        print(f"SKIP completed: {identifier}")
                        skipped += 1
                        continue
                    except (OSError, ValueError, json.JSONDecodeError):
                        pass
            rejected_reports: list[str] = []
            report_path = find_existing_report(
                output_directory,
                job,
                configuration,
                rejected_reports,
            )
            if report_path is None:
                for rejection in rejected_reports[:3]:
                    print(f"NOT ADOPT existing report: {rejection}")
            if report_path is not None:
                trials_path, resources_path = validate_report_path(report_path, job, configuration)
                manifest["jobs"][identifier] = {
                    "status": "completed",
                    "report": str(report_path),
                    "trialsCsv": str(trials_path),
                    "resourcesCsv": str(resources_path),
                    "adoptedExistingReport": True,
                    "completedAt": utc_timestamp(),
                }
                persist_manifest(state_directory, manifest)
                print(f"ADOPT existing report: {identifier} -> {report_path.name}")
                skipped += 1
                continue

        attempts = int(existing_state.get("attempts", 0)) + 1
        log_path = state_logs / f"{identifier}.attempt-{attempts:02d}.log"
        manifest["jobs"][identifier] = {
            **existing_state,
            "status": "running",
            "attempts": attempts,
            "startedAt": utc_timestamp(),
            "log": str(log_path),
        }
        persist_manifest(state_directory, manifest)

        environment["VOLVELLE_BENCHMARK_REPETITION"] = str(job["repetition"])
        command = gradle_arguments(job, arguments, output_directory)
        print(
            f"\n=== {identifier} | attempt {attempts} | "
            f"{jobs.index(job) + 1}/{len(jobs)} ===",
            flush=True,
        )
        try:
            return_code, discovered = run_gradle_job(command, service_root, environment, log_path)
        except KeyboardInterrupt:
            manifest["jobs"][identifier].update({"status": "interrupted", "finishedAt": utc_timestamp()})
            persist_manifest(state_directory, manifest)
            print("\nBenchmark interrupted. Completed reports and the checkpoint manifest have been preserved.", file=sys.stderr)
            return 130

        if return_code == 0:
            discovered_report = discovered.get("report")
            if discovered_report is None:
                failure_reason = "Gradle succeeded but did not print a baseline report path."
            else:
                report_path = Path(discovered_report)
                if not report_path.is_absolute():
                    report_path = (service_root / report_path).resolve()
                try:
                    trials_path, resources_path = validate_report_path(report_path, job, configuration)
                    manifest["jobs"][identifier] = {
                        **manifest["jobs"][identifier],
                        "status": "completed",
                        "report": str(report_path),
                        "trialsCsv": str(trials_path),
                        "resourcesCsv": str(resources_path),
                        "completedAt": utc_timestamp(),
                    }
                    persist_manifest(state_directory, manifest)
                    completed += 1
                    print(f"SAVED checkpoint: {identifier}")
                    continue
                except (OSError, ValueError, json.JSONDecodeError) as failure:
                    failure_reason = f"Generated benchmark artifacts failed validation: {failure}"
        else:
            failure_reason = f"Gradle exited with status {return_code}."

        log_text = log_path.read_text(encoding="utf-8", errors="replace") if log_path.is_file() else ""
        manifest["jobs"][identifier].update(
            {
                "status": "failed",
                "exitCode": return_code,
                "failure": failure_reason,
                "finishedAt": utc_timestamp(),
            },
        )
        persist_manifest(state_directory, manifest)
        failed += 1
        print(f"FAILED: {identifier}: {failure_reason}", file=sys.stderr)

        if any(marker in log_text for marker in WORKLOAD_VALIDATION_MARKERS):
            blocked_workloads.add(job["workload"])
            print(
                f"Skipping remaining configurations for {job['workload']}: workload validation failed.",
                file=sys.stderr,
            )
        if arguments.stop_on_error:
            break

    report_paths = sorted(
        {
            Path(job_state["report"])
            for job_state in manifest["jobs"].values()
            if job_state.get("status") == "completed" and isinstance(job_state.get("report"), str)
        },
    )
    if report_paths:
        try:
            reports = [read_report(path) for path in report_paths]
            validate_report_trial_integrity(reports)
            validate_report_resource_samples(reports)
            validate_fixed_work_equivalence(reports)
            rows = build_rows(reports)
            summary_path = state_directory / "summary.csv"
            with summary_path.open("w", newline="", encoding="utf-8") as output:
                writer = csv.DictWriter(output, fieldnames=list(rows[0].keys()))
                writer.writeheader()
                writer.writerows(rows)
            print(f"\nSaved summary: {summary_path}")
        except (OSError, json.JSONDecodeError, ValueError) as failure:
            print(f"Could not aggregate saved reports: {failure}", file=sys.stderr)

    print(
        f"\nBenchmark matrix finished: {completed} newly completed, {skipped} skipped/adopted, "
        f"{failed} failed, {len(jobs)} total points.",
    )
    print(f"Checkpoint: {manifest_path}")
    if failed:
        print("Run the same Python command again to retry failed/incomplete points; completed points will be skipped.")
        return 1
    return 0


def analyze_main(values: list[str]) -> int:
    arguments = parse_analyze_args(values)
    if arguments.require_repetitions < 0 or arguments.require_trials < 0:
        print("--require-repetitions and --require-trials cannot be negative.", file=sys.stderr)
        return 2
    repository_root = Path(__file__).resolve().parents[1]
    default_directory = repository_root / DEFAULT_OUTPUT_DIRECTORY
    patterns = arguments.reports or [str(default_directory / "baseline-*.json")]
    paths = resolve_paths(patterns)
    if not paths:
        print("No baseline report files matched the supplied paths.", file=sys.stderr)
        return 2
    try:
        reports = [read_report(path) for path in paths]
        validate_report_trial_integrity(reports)
        validate_report_resource_samples(reports)
        validate_fixed_work_equivalence(reports)
    except (OSError, json.JSONDecodeError, ValueError) as failure:
        print(f"Could not read benchmark reports: {failure}", file=sys.stderr)
        return 2

    rows = build_rows(reports)
    insufficient = []
    for row in rows:
        measured_trials = row.get("median_executedTrialCount")
        if row["repetitions"] < arguments.require_repetitions or (
            arguments.require_trials > 0
            and (not isinstance(measured_trials, (int, float)) or measured_trials < arguments.require_trials)
        ):
            insufficient.append(row)
    if insufficient:
        for row in insufficient:
            print(
                f"error: {row['workload']} / {row['trialDistribution']} / {row['topology']} "
                f"has {row['repetitions']} repetitions and median "
                f"{row['median_executedTrialCount']} Trials/repetition; requirements are "
                f"{arguments.require_repetitions} repetitions and {arguments.require_trials} Trials.",
                file=sys.stderr,
            )
        return 3

    fieldnames = list(rows[0].keys())
    output = arguments.output.open("w", newline="", encoding="utf-8") if arguments.output else sys.stdout
    try:
        writer = csv.DictWriter(output, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)
    finally:
        if arguments.output:
            output.close()
    print(f"Aggregated {len(reports)} report(s) into {len(rows)} comparable group(s).", file=sys.stderr)
    return 0


def main(values: list[str] | None = None) -> int:
    arguments = list(sys.argv[1:] if values is None else values)
    if not arguments or arguments[0].startswith("-"):
        arguments.insert(0, "run")
    command, *remaining = arguments
    if command == "run":
        return create_or_resume_benchmark(parse_run_args(remaining))
    if command == "analyze":
        return analyze_main(remaining)
    if command in {"-h", "--help", "help"}:
        print(
            "Usage:\n"
            "  python3 scripts/benchmark_ludii.py [run] [options]\n"
            "  python3 scripts/benchmark_ludii.py analyze [options] [report-patterns...]\n\n"
            "The default command runs/resumes the benchmark. Completed configurations are skipped.\n"
            "Use 'analyze' to regenerate a summary from saved reports without running Gradle.\n",
        )
        return 0
    print(f"Unknown command: {command!r}. Use --help.", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
