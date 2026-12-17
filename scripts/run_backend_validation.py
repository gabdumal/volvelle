#!/usr/bin/env python3
"""Run, validate, and analyze Volvelle's production-path backend validation campaigns.

This runner intentionally uses only the Python standard library. It drives the ignored Rust
integration test, which in turn owns the real Rust coordinator, SQLite store, JSON-RPC client,
and Kotlin/Ludii runtime processes. The campaign artifact schema remains v1 during active development.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import platform
import re
import secrets
import shutil
import signal
import statistics
import subprocess
import sys
import time
import zipfile
from collections import Counter, defaultdict
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 1
SAMPLE_INTERVAL_SECONDS = 0.05
TERMINAL_RUNTIME_EVENTS = {
    "execution_completed",
    "execution_failed",
    "execution_cancelled",
}
REQUIRED_RUNTIME_EVENTS = {
    "request_received",
    "admission_accepted",
    "admission_rejected",
    "execution_started",
    "phase_started",
    "phase_finished",
    "cancellation_requested",
    "execution_completed",
    "execution_failed",
    "execution_cancelled",
    "response_completed",
    "slot_released",
}
BUILD_TOOL_PROCESS_NAMES = {
    "cargo",
    "cargo.exe",
    "rustc",
    "rust-lld",
    "ld.lld",
    "ld",
    "cc",
    "gcc",
    "g++",
    "clang",
    "cc1",
    "cc1plus",
    "as",
    "collect2",
    "ar",
    "ranlib",
    "cmake",
    "make",
    "ninja",
    "rustdoc",
}
BUILD_TOOL_COMMAND_MARKERS = (
    "org.gradle.launcher.daemon.bootstrap.gradledaemon",
    "org.gradle.wrapper.gradlewrappermain",
    "org.gradle.process.internal.worker.gradleworkermain",
    "org.jetbrains.kotlin.daemon.kotlindaemon",
    "org.jetbrains.kotlin.daemon.kotlinkompiledaemon",
)
RUNTIME_PROCESS_COMMAND_MARKERS = (
    "com.gabdumal.volvelle.runtime.mainkt",
    "ludii-runtime",
)


class ValidationError(RuntimeError):
    """A campaign or run artifact violates the canonical validation contract."""


def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds")


def optional_trial_int(trial: dict[str, str], field: str) -> int | None:
    value = trial.get(field, "")
    return int(value) if value.isdigit() else None


def optional_trial_float(trial: dict[str, str], field: str) -> float | None:
    value = trial.get(field, "")
    return float(value) if value else None


def canonical_json_bytes(value: Any) -> bytes:
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=False
    ).encode("utf-8")


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_packaged_workload_catalogue(
    runtime_library_directory: Path, canonical_catalogue_path: Path
) -> dict[str, Any]:
    """Require every runtime JAR copy of the allowlist to match the source catalogue.

    Kotlin loads `/workload-catalogue.json` from its classpath at runtime, while Rust and
    the Python runner read the repository copy. A stale installDist can therefore make
    Rust dispatch concurrent requests that the JVM still classifies as exclusive.
    """
    if not runtime_library_directory.is_dir():
        raise ValidationError(
            f"Runtime distribution is missing: {runtime_library_directory}. Build it first with "
            "`./client/prepare-ludii-service.sh`."
        )
    if not canonical_catalogue_path.is_file():
        raise ValidationError(
            f"Canonical workload catalogue is missing: {canonical_catalogue_path}."
        )

    expected_bytes = canonical_catalogue_path.read_bytes()
    expected_hash = sha256_bytes(expected_bytes)
    packaged_resources: list[tuple[Path, bytes]] = []
    packaged_jars: list[Path] = []
    for jar_path in sorted(runtime_library_directory.glob("*.jar")):
        try:
            with zipfile.ZipFile(jar_path) as archive:
                packaged_jars.append(jar_path)
                resource_count = archive.namelist().count("workload-catalogue.json")
                if resource_count > 1:
                    raise ValidationError(
                        "The runtime classpath contains an ambiguous workload catalogue: "
                        f"{jar_path.name} embeds workload-catalogue.json {resource_count} times. "
                        "Rebuild and stage the runtime with `./client/prepare-ludii-service.sh`."
                    )
                if resource_count == 1:
                    packaged_resources.append(
                        (jar_path, archive.read("workload-catalogue.json"))
                    )
        except ValidationError:
            raise
        except (OSError, RuntimeError, zipfile.BadZipFile) as error:
            raise ValidationError(
                f"The runtime classpath JAR could not be inspected: {jar_path.name} ({error}). "
                "Rebuild and stage the runtime with `./client/prepare-ludii-service.sh`."
            ) from error

    if not packaged_resources:
        raise ValidationError(
            "The installed Ludii runtime has no JAR containing "
            "`workload-catalogue.json`; rebuild and stage it with "
            "`./client/prepare-ludii-service.sh`."
        )

    stale_resources = [
        (jar_path, sha256_bytes(resource_bytes))
        for jar_path, resource_bytes in packaged_resources
        if resource_bytes != expected_bytes
    ]
    if stale_resources:
        stale_summary = "; ".join(
            f"{jar_path.name} embeds {embedded_hash}"
            for jar_path, embedded_hash in stale_resources
        )
        raise ValidationError(
            "The packaged Ludii runtime workload catalogue is stale or inconsistent. "
            f"Source {canonical_catalogue_path} has SHA-256 {expected_hash}; "
            f"{stale_summary}. The JVM would apply a different concurrency allowlist "
            "than Rust and the campaign runner. Rebuild and stage the runtime with "
            "`./client/prepare-ludii-service.sh`, then rerun the campaign. No benchmark "
            "points were launched."
        )

    return {
        "sourceSha256": expected_hash,
        "packagedJars": [jar_path.name for jar_path, _ in packaged_resources],
        "packagedJarSha256": {
            jar_path.name: sha256_file(jar_path) for jar_path, _ in packaged_resources
        },
        "runtimeClasspathJarCount": len(packaged_jars),
        "resourceCount": len(packaged_resources),
        "inSync": True,
    }


def generate_unique_game_seeds(count: int) -> list[int]:
    """Generate distinct signed 64-bit game seeds directly from the OS CSPRNG."""
    if count < 0:
        raise ValidationError("The requested Trial seed count cannot be negative.")
    seeds: list[int] = []
    seen: set[int] = set()
    while len(seeds) < count:
        value = secrets.randbits(64)
        seed = value if value < (1 << 63) else value - (1 << 64)
        if seed not in seen:
            seen.add(seed)
            seeds.append(seed)
    return seeds


def validate_campaign_manifest_schema(manifest: Any) -> dict[str, Any]:
    if not isinstance(manifest, dict):
        raise ValidationError("Campaign manifest must be an object.")

    points = manifest.get("points")
    if not isinstance(points, list):
        raise ValidationError("Campaign manifest must contain the current point list.")
    for index, point in enumerate(points):
        if not isinstance(point, dict):
            raise ValidationError(f"Campaign point {index} must be an object.")
        if "trialSeeds" not in point or "warmupTrialSeeds" not in point:
            raise ValidationError(
                f"Campaign point {index} must declare persisted per-Trial and warmup seeds."
            )
        slot_count = point.get("trialSlotCount")
        runtime_count = point.get("runtimeProcessCount")
        if (
            not isinstance(slot_count, int)
            or isinstance(slot_count, bool)
            or slot_count < 1
        ):
            raise ValidationError(
                f"Campaign point {index} must declare a positive trialSlotCount."
            )
        if runtime_count != 1 or isinstance(runtime_count, bool):
            raise ValidationError(
                f"Campaign point {index} must declare runtimeProcessCount = 1."
            )

    runtime = manifest.get("runtime", {})
    if not isinstance(runtime, dict):
        raise ValidationError("Campaign manifest runtime metadata must be an object.")

    seed_policy = manifest.get("seedPolicy")
    if not isinstance(seed_policy, dict) or seed_policy.get("representation") != (
        "signed 64-bit integer persisted on each Trial"
    ):
        raise ValidationError(
            "Existing campaign manifest does not declare the current per-Trial seed policy; "
            "start a new campaign."
        )
    return manifest


def validate_seed_plan(seeds: Any, expected_count: int, description: str) -> list[int]:
    if not isinstance(seeds, list) or len(seeds) != expected_count:
        raise ValidationError(
            f"{description} must contain exactly {expected_count} per-Trial game seeds."
        )
    if any(
        not isinstance(seed, int)
        or isinstance(seed, bool)
        or seed < -(1 << 63)
        or seed >= (1 << 63)
        for seed in seeds
    ):
        raise ValidationError(
            f"{description} contains a seed outside the signed 64-bit range."
        )
    if len(set(seeds)) != len(seeds):
        raise ValidationError(
            f"{description} contains duplicate seeds within one Simulation."
        )
    return list(seeds)


def attach_trial_seed_plans(points: list[dict[str, Any]]) -> None:
    """Pair slot-count comparisons with fresh random seeds, while keeping each Simulation unique."""
    grouped: dict[tuple[str, str, int], list[dict[str, Any]]] = defaultdict(list)
    for point in points:
        key = (point["workloadId"], point["mode"], int(point["repetition"]))
        grouped[key].append(point)

    for key, related_points in grouped.items():
        warmup_counts = {int(point["warmupTrialCount"]) for point in related_points}
        if len(warmup_counts) != 1:
            raise ValidationError(
                f"Slot counts in seed-plan group {key} disagree on warm-up count."
            )
        warmup_count = next(iter(warmup_counts))
        maximum_measured_count = max(
            int(point["measuredTrialCount"]) for point in related_points
        )
        generated = generate_unique_game_seeds(warmup_count + maximum_measured_count)
        warmup_seeds = generated[:warmup_count]
        measured_seeds = generated[warmup_count:]
        for point in related_points:
            measured_count = int(point["measuredTrialCount"])
            point["warmupTrialSeeds"] = list(warmup_seeds)
            point["trialSeeds"] = list(measured_seeds[:measured_count])

    validate_paired_seed_plans(points)


def validate_paired_seed_plans(points: list[dict[str, Any]]) -> None:
    """Require comparable slot counts to consume the same random Trial-seed plan."""
    grouped: dict[tuple[str, str, int], list[dict[str, Any]]] = defaultdict(list)
    for point in points:
        key = (point["workloadId"], point["mode"], int(point["repetition"]))
        grouped[key].append(point)

    for key, related_points in grouped.items():
        warmup_counts = {int(point["warmupTrialCount"]) for point in related_points}
        if len(warmup_counts) != 1:
            raise ValidationError(
                f"Slot counts in seed-plan group {key} disagree on warm-up count."
            )
        warmup_count = next(iter(warmup_counts))
        reference_warmup_seeds = validate_seed_plan(
            related_points[0].get("warmupTrialSeeds"),
            warmup_count,
            f"{key} warm-up seed plan",
        )
        maximum_measured_count = max(
            int(point["measuredTrialCount"]) for point in related_points
        )
        reference_measured_seeds = validate_seed_plan(
            max(related_points, key=lambda point: int(point["measuredTrialCount"])).get(
                "trialSeeds"
            ),
            maximum_measured_count,
            f"{key} measured seed plan",
        )
        if set(reference_warmup_seeds).intersection(reference_measured_seeds):
            raise ValidationError(
                f"Seed plans in {key} reuse a seed between warm-up and measured Trials."
            )

        for point in related_points:
            measured_count = int(point["measuredTrialCount"])
            warmup_seeds = validate_seed_plan(
                point.get("warmupTrialSeeds"), warmup_count, f"{key} warm-up seed plan"
            )
            measured_seeds = validate_seed_plan(
                point.get("trialSeeds"), measured_count, f"{key} measured seed plan"
            )
            if warmup_seeds != reference_warmup_seeds:
                raise ValidationError(
                    f"Slot counts in {key} do not share the same warm-up seed plan."
                )
            if measured_seeds != reference_measured_seeds[:measured_count]:
                raise ValidationError(
                    f"Slot counts in {key} do not share the same paired measured seed plan."
                )


def campaign_point_for_fingerprint(entry: dict[str, Any]) -> dict[str, Any]:
    """Reconstruct the complete run-point payload persisted in a campaign manifest."""
    return {
        **{
            field: entry.get(field)
            for field in (
                "workloadId",
                "mode",
                "runtimeProcessCount",
                "trialSlotCount",
                "repetition",
                "measuredTrialCount",
                "warmupTrialCount",
                "targetMeasurementDurationSeconds",
            )
        },
        "trialSeeds": entry["trialSeeds"],
        "warmupTrialSeeds": entry["warmupTrialSeeds"],
    }


def campaign_point_identity(point: dict[str, Any]) -> tuple[Any, ...]:
    """Return the stable matrix identity, excluding seeds and mutable run metadata."""
    return tuple(
        point.get(field)
        for field in (
            "workloadId",
            "mode",
            "runtimeProcessCount",
            "trialSlotCount",
            "repetition",
            "measuredTrialCount",
            "warmupTrialCount",
            "targetMeasurementDurationSeconds",
        )
    )


def saturation_maximum_concurrent_trials_for(
    workload: dict[str, Any], matrix: dict[str, Any]
) -> int | None:
    """Use the candidate ceiling only after explicit profile and Milestone C approval."""
    # Saturation is a production-capacity experiment. Unlike legacy fixed-work
    # controls, it must never infer a correctness ceiling from the benchmark ladder.
    baseline = workload.get("maximumConcurrentTrials")
    if not isinstance(baseline, int) or isinstance(baseline, bool) or baseline < 1:
        return None
    certification = matrix.get("concurrencyCertification")
    if not isinstance(certification, dict) or certification.get("status") != "passed":
        return baseline
    if (
        not isinstance(certification.get("evidenceDescription"), str)
        or not certification["evidenceDescription"].strip()
    ):
        return baseline
    if (
        not isinstance(certification.get("testedAt"), str)
        or not certification["testedAt"].strip()
    ):
        return baseline
    candidate = workload.get("certificationMaximumConcurrentTrials")
    configured_candidate = certification.get("maximumConcurrentTrials")
    if (
        not isinstance(candidate, int)
        or isinstance(candidate, bool)
        or candidate < 1
        or not isinstance(configured_candidate, int)
        or isinstance(configured_candidate, bool)
        or configured_candidate < 1
    ):
        return baseline
    # A certification record alone is not an admission grant: the exact canonical
    # workload profile must also have been explicitly promoted and repackaged.
    return min(baseline, candidate, configured_candidate)


def campaign_config_without_slot_ladder(config: dict[str, Any]) -> dict[str, Any]:
    """Copy a campaign config while removing the only field an extension may change."""
    copied = json.loads(json.dumps(config))
    copied.get("matrix", {}).pop("trialSlotCounts", None)
    return copied


def validate_extension_config_compatibility(
    existing_config: dict[str, Any], candidate_config: dict[str, Any]
) -> list[int]:
    """Require an extension config to differ only by adding Trial-slot counts."""
    try:
        existing_slots = existing_config["matrix"]["trialSlotCounts"]
        candidate_slots = candidate_config["matrix"]["trialSlotCounts"]
    except (KeyError, TypeError) as error:
        raise ValidationError(
            "Campaign extension requires slot ladders in both stored and requested configurations."
        ) from error
    if (
        not isinstance(existing_slots, list)
        or not isinstance(candidate_slots, list)
        or not set(existing_slots).issubset(set(candidate_slots))
        or candidate_slots != sorted(set(candidate_slots))
    ):
        raise ValidationError(
            "Campaign extension may only add slot counts; it cannot remove, duplicate, "
            "or reorder the existing ladder."
        )
    if canonical_json_bytes(campaign_config_without_slot_ladder(existing_config)) != (
        canonical_json_bytes(campaign_config_without_slot_ladder(candidate_config))
    ):
        raise ValidationError(
            "Campaign extension configuration differs from the existing campaign beyond "
            "matrix.trialSlotCounts. Keep workloads, modes, repetitions, Trial counts, "
            "runtime, JVM arguments, resources, and campaign identity unchanged."
        )
    if candidate_config.get("matrix", {}).get("modes") != ["fixed-work"]:
        raise ValidationError(
            "Paired campaign extension currently supports fixed-work only. "
            "Saturation extension requires a longer persisted measured-seed plan."
        )
    return list(existing_slots)


def validate_completed_extension_points(
    campaign_directory: Path,
    points: list[dict[str, Any]],
    *,
    allow_incomplete: bool,
) -> None:
    """Verify immutable completed baseline runs before appending or resuming work."""
    for point in points:
        status = point.get("status")
        if status != "completed":
            if allow_incomplete:
                continue
            raise ValidationError(
                "Campaign extension requires every baseline point to be completed; "
                f"{campaign_point_identity(point)} is {status!r}."
            )
        relative = point.get("runDirectory")
        if not isinstance(relative, str) or not relative:
            raise ValidationError(
                f"Completed point {campaign_point_identity(point)} has no run directory."
            )
        run_directory = campaign_directory / relative
        run_path = run_directory / "run.json"
        if not run_path.is_file():
            raise ValidationError(f"Completed campaign point is missing {run_path}.")
        run = load_json(run_path)
        if (
            not isinstance(run, dict)
            or run.get("status") != "completed"
            or run.get("configurationFingerprint")
            != point.get("configurationFingerprint")
        ):
            raise ValidationError(
                f"Completed campaign point has a mismatched run record: {run_path}."
            )
        result = validate_run_artifacts(run_directory, run)
        if not result.get("eligibleForAnalysis"):
            details = (
                "; ".join(result.get("errors", [])) or "artifact validation failed"
            )
            raise ValidationError(
                f"Existing campaign point {relative} is not valid for extension: {details}."
            )
        if run.get("artifactHashes") != hash_run_artifacts(run_directory):
            raise ValidationError(
                f"Existing campaign point artifacts have changed since completion: {relative}."
            )


def preserve_baseline_campaign_reports(
    campaign_directory: Path, extension_history_entry: dict[str, Any]
) -> list[str]:
    """Copy baseline reports before the combined campaign overwrites them.

    Copies are intentional: if the process stops while preparing the extension,
    the original reports remain available for a safe retry.
    """
    relative_directory = extension_history_entry.get("baselineSnapshotDirectory")
    if not isinstance(relative_directory, str) or not relative_directory:
        raise ValidationError(
            "Campaign extension has no baseline report snapshot directory."
        )
    snapshot_directory = campaign_directory / relative_directory
    snapshot_directory.mkdir(parents=True, exist_ok=True)
    preserved: list[str] = []
    for filename in (
        "validation.json",
        "summary.json",
        "summary.csv",
        "architecture-decision.md",
        "memory-calibration.json",
    ):
        source = campaign_directory / filename
        if source.is_file():
            shutil.copy2(source, snapshot_directory / filename)
            preserved.append(filename)
    extension_history_entry["preservedBaselineReports"] = preserved
    return preserved


def prepare_campaign_extension(
    config: dict[str, Any],
    campaign_directory: Path,
    requested_slot_counts: list[int],
) -> tuple[list[dict[str, Any]], dict[str, Any], bool]:
    """Append/resume fixed-work points using the persisted one-slot seed plans.

    Returns points_to_run, the updated manifest, and whether this is the first extension.
    Existing baseline artifacts and seed plans are kept unchanged.
    """
    manifest_path = campaign_directory / "campaign-manifest.json"
    configuration_path = campaign_directory / "configuration.json"
    if not manifest_path.is_file() or not configuration_path.is_file():
        raise ValidationError(
            "Campaign extension requires an existing campaign-manifest.json and configuration.json."
        )
    manifest = validate_campaign_manifest_schema(load_json(manifest_path))
    existing_config = load_json(configuration_path)
    ensure_campaign_config(existing_config, require_complete_workload_matrix=False)
    if manifest.get("campaignId") != config.get("campaign", {}).get("id"):
        raise ValidationError(
            "The requested campaign identity does not match the extension target directory."
        )
    if manifest.get("configurationFingerprint") != sha256_bytes(
        canonical_json_bytes(existing_config)
    ):
        raise ValidationError(
            "The existing campaign configuration fingerprint is invalid; refusing to extend it."
        )

    existing_slots = validate_extension_config_compatibility(existing_config, config)
    candidate_slots = list(config["matrix"]["trialSlotCounts"])
    requested = sorted(set(requested_slot_counts))
    if not requested or any(
        slot <= 1 or slot not in candidate_slots for slot in requested
    ):
        raise ValidationError(
            "Campaign extension --slots must select configured multi-slot counts (for example, 8)."
        )
    newly_configured_slots = set(candidate_slots) - set(existing_slots)
    if existing_slots != candidate_slots and set(requested) != newly_configured_slots:
        raise ValidationError(
            "--slots must select exactly the slot counts newly added to the campaign ladder. "
            f"Newly configured counts are {sorted(newly_configured_slots)}."
        )
    if 1 not in existing_slots:
        raise ValidationError(
            "Campaign extension requires an existing one-slot baseline for every "
            "workload and repetition."
        )

    stored_points = manifest.get("points", [])
    expected_stored_points = expand_matrix(existing_config)
    stored_by_identity = {
        campaign_point_identity(point): point for point in stored_points
    }
    expected_stored_identities = {
        campaign_point_identity(point) for point in expected_stored_points
    }
    if (
        len(stored_by_identity) != len(stored_points)
        or set(stored_by_identity) != expected_stored_identities
        or manifest.get("expectedPointCount") != len(expected_stored_points)
    ):
        raise ValidationError(
            "The existing campaign point matrix does not match its stored configuration; "
            "refusing to extend it."
        )

    candidate_points = expand_matrix(config)
    candidate_by_identity = {
        campaign_point_identity(point): point for point in candidate_points
    }
    if not set(stored_by_identity).issubset(candidate_by_identity):
        raise ValidationError(
            "The requested campaign matrix does not contain every existing campaign point."
        )

    extension_history = manifest.get("extensionHistory", [])
    if not isinstance(extension_history, list):
        raise ValidationError("Existing campaign extensionHistory must be a list.")
    first_extension = existing_slots != candidate_slots
    if not first_extension and not any(
        isinstance(item, dict)
        and set(requested).issubset(set(item.get("slotCounts", [])))
        for item in extension_history
    ):
        raise ValidationError(
            "The requested slot counts are already configured but have no recorded extension. "
            "Use the normal campaign resume command instead."
        )

    if first_extension:
        baseline_validation = validate_campaign(campaign_directory)
        if not baseline_validation.get("eligibleForAnalysis"):
            raise ValidationError(
                "Cannot extend an invalid or incomplete campaign. Validate and resolve "
                "all baseline errors first."
            )
        validate_completed_extension_points(
            campaign_directory, stored_points, allow_incomplete=False
        )
    else:
        validate_completed_extension_points(
            campaign_directory,
            [
                point
                for point in stored_points
                if point.get("trialSlotCount") not in requested
            ],
            allow_incomplete=False,
        )
        validate_completed_extension_points(
            campaign_directory,
            [
                point
                for point in stored_points
                if point.get("trialSlotCount") in requested
            ],
            allow_incomplete=True,
        )

    validate_paired_seed_plans([dict(point) for point in stored_points])
    baseline_by_group = {
        (point["workloadId"], point["mode"], int(point["repetition"])): point
        for point in stored_points
        if point.get("trialSlotCount") == 1
    }
    if not baseline_by_group:
        raise ValidationError(
            "The existing campaign contains no one-slot seed baselines."
        )

    manifest_points = list(stored_points)
    points_to_run: list[dict[str, Any]] = []
    appended_count = 0
    for candidate in candidate_points:
        if candidate["trialSlotCount"] not in requested:
            continue
        identity = campaign_point_identity(candidate)
        existing = stored_by_identity.get(identity)
        if existing is not None:
            candidate["trialSeeds"] = validate_seed_plan(
                existing.get("trialSeeds"),
                int(candidate["measuredTrialCount"]),
                "Persisted extension measured seed plan",
            )
            candidate["warmupTrialSeeds"] = validate_seed_plan(
                existing.get("warmupTrialSeeds"),
                int(candidate["warmupTrialCount"]),
                "Persisted extension warm-up seed plan",
            )
            points_to_run.append(candidate)
            continue

        baseline = baseline_by_group.get(
            (candidate["workloadId"], candidate["mode"], int(candidate["repetition"]))
        )
        if baseline is None:
            raise ValidationError(
                f"No one-slot baseline exists for extension point {identity}."
            )
        candidate["trialSeeds"] = validate_seed_plan(
            baseline.get("trialSeeds"),
            int(candidate["measuredTrialCount"]),
            "One-slot baseline measured seed plan",
        )
        candidate["warmupTrialSeeds"] = validate_seed_plan(
            baseline.get("warmupTrialSeeds"),
            int(candidate["warmupTrialCount"]),
            "One-slot baseline warm-up seed plan",
        )
        entry = {
            **candidate,
            "status": "pending",
            "attempts": 0,
            "runDirectory": None,
            "configurationFingerprint": None,
            "artifactHashes": {},
            "failure": None,
        }
        manifest_points.append(entry)
        stored_by_identity[identity] = entry
        points_to_run.append(candidate)
        appended_count += 1

    validate_paired_seed_plans([dict(point) for point in manifest_points])
    if first_extension:
        history = list(extension_history)
        history.append(
            {
                "at": utc_now(),
                "slotCounts": requested,
                "baseConfigurationFingerprint": manifest["configurationFingerprint"],
                "basePointCount": len(stored_points),
                "appendedPointCount": appended_count,
                "seedSourceSlotCount": 1,
                "mode": "fixed-work",
                "baselineSnapshotDirectory": f"baseline-snapshot/extension-{len(history) + 1:02d}",
            }
        )
        manifest["extensionHistory"] = history
    else:
        manifest.setdefault("resumeHistory", []).append(
            {
                "at": utc_now(),
                "reason": f"resumed paired campaign extension for slots {requested}",
            }
        )
    manifest["points"] = manifest_points
    manifest["expectedPointCount"] = len(manifest_points)
    manifest["configurationFingerprint"] = sha256_bytes(canonical_json_bytes(config))
    manifest["status"] = "incomplete"
    manifest["updatedAt"] = utc_now()
    return points_to_run, manifest, first_extension


def extension_memory_admission_signature(
    budgets: dict[int, dict[str, Any]], slot_counts: list[int]
) -> dict[str, Any] | None:
    """Capture the stable memory-admission envelope used by an extension.

    Available-memory observations are intentionally excluded because they are
    transient. The conservative or calibrated marginal slot budget and configured
    runtime envelope must remain identical when an interrupted extension is resumed.
    """
    selected = []
    for slot_count in sorted(set(slot_counts)):
        budget = budgets.get(slot_count)
        if not isinstance(budget, dict) or budget.get("status") != "approved":
            return None
        selected.append(
            {
                "trialSlotCount": slot_count,
                "effectiveMemoryLimitBytes": budget["effectiveMemoryLimitBytes"],
                "heapBytes": budget["heapBytes"],
                "nativeOverheadBytes": budget["nativeOverheadBytes"],
                "perAdditionalTrialSlotBytes": budget["perAdditionalTrialSlotBytes"],
                "perAdditionalTrialSlotBudgetSource": budget[
                    "perAdditionalTrialSlotBudgetSource"
                ],
                "applicationReserveBytes": budget["applicationReserveBytes"],
                "minimumAvailableMemoryBytes": budget["minimumAvailableMemoryBytes"],
                "requireKnownEffectiveMemoryLimit": budget[
                    "requireKnownEffectiveMemoryLimit"
                ],
            }
        )
    if not selected:
        return None
    return {"schemaVersion": 1, "slotBudgets": selected}


def atomic_write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    with temporary.open("wb") as stream:
        stream.write(
            json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False).encode(
                "utf-8"
            )
        )
        stream.write(b"\n")
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, path)


def atomic_write_text(path: Path, value: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    with temporary.open("w", encoding="utf-8", newline="") as stream:
        stream.write(value)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, path)


def load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        raise ValidationError(
            f"Could not read valid JSON from {path}: {error}"
        ) from error


RESOURCE_POLICY_PATH = (
    Path(__file__).resolve().parent / "backend-validation" / "resource-policy.json"
)
BYTES_PER_MEBIBYTE = 1024 * 1024


def load_resource_policy(path: Path = RESOURCE_POLICY_PATH) -> dict[str, Any]:
    policy = load_json(path)
    if (
        not isinstance(policy, dict)
        or isinstance(policy.get("schemaVersion"), bool)
        or policy.get("schemaVersion") != SCHEMA_VERSION
    ):
        raise ValidationError("Resource policy must be a schemaVersion 1 object.")

    admission = policy.get("trialSlotAdmission")
    calibration = policy.get("memoryCalibration")
    memory_envelope = policy.get("memoryEnvelope")
    capacity_model = policy.get("capacityModel")
    if any(
        not isinstance(value, dict)
        for value in (admission, calibration, memory_envelope, capacity_model)
    ):
        raise ValidationError(
            "Resource policy must declare trialSlotAdmission, capacityModel, memoryEnvelope, and memoryCalibration."
        )

    unknown_memory_fallback = admission.get("unknownMemoryLimitFallbackCapacity")
    if (
        not isinstance(unknown_memory_fallback, int)
        or isinstance(unknown_memory_fallback, bool)
        or unknown_memory_fallback < 1
        or unknown_memory_fallback > sys.maxsize
    ):
        raise ValidationError(
            "Resource policy unknownMemoryLimitFallbackCapacity must be a positive platform-sized integer."
        )
    environment_name = admission.get("calibratedMemoryBudgetEnvironmentVariable")
    if not isinstance(environment_name, str) or not re.fullmatch(
        r"[A-Z_][A-Z0-9_]*", environment_name
    ):
        raise ValidationError(
            "Resource policy must declare a valid calibrated memory-budget environment variable."
        )

    expected_constraints = [
        "cpu-capacity",
        "memory-capacity",
        "operator-preference-ceiling",
        "runtime-representation-limit",
    ]
    runtime_representation = capacity_model.get("runtimeRepresentation")
    cpu_model = capacity_model.get("cpu")
    memory_model = capacity_model.get("memory")
    if (
        capacity_model.get("optimizationWorkload") != "uct-uct"
        or capacity_model.get("capacityOperation")
        != "minimum-of-resource-and-operator-policy-constraints"
        or capacity_model.get("constraints") != expected_constraints
        or not isinstance(cpu_model, dict)
        or cpu_model.get("currentParallelismSource")
        != "strictest-of-process-parallelism-affinity-online-logical-count-and-finite-cgroup-quota"
        or cpu_model.get("effectiveSlotCapacityRule")
        != "floor-finite-quota-to-whole-slots;positive-subcore-quota-admits-one-throttled-slot"
        or cpu_model.get("effectiveLimitSource")
        != "minimum-of-process-affinity-online-logical-cpus-and-finite-cgroup-quota"
        or cpu_model.get("onlineLogicalCountSource")
        != "linux-sysfs-online;sysinfo-online-cpu-topology-fallback"
        or cpu_model.get("physicalCoreCountSource")
        != "sysinfo-topology-rust;proc-cpuinfo-socket-core-pairs-python;unknown-when-not-exposed"
        or cpu_model.get("processAffinitySource")
        != "linux-proc-self-status-cpus_allowed_list;python-sched_getaffinity"
        or cpu_model.get("cgroupQuotaSource")
        != "strictest-finite-v1-v2-cpu-quota-across-process-cgroup-ancestors"
        or cpu_model.get("physicalCoreRole")
        != "record-when-detectable; do-not-substitute-for-logical-parallelism"
        or cpu_model.get("oversubscriptionPolicy")
        != "requires-sustained-benchmark-evidence"
        or not isinstance(memory_model, dict)
        or memory_model.get("effectiveLimitSource")
        != "minimum-of-host-visible-total-and-finite-cgroup-limit"
        or memory_model.get("availableHeadroomSource")
        != "minimum-of-host-available-and-finite-cgroup-headroom"
        or memory_model.get("sharedRuntimeCost")
        != "configured-maximum-heap-plus-native-jvm-overhead"
        or memory_model.get("uncalibratedMarginalSlotCost") != "shared-runtime-cost"
        or memory_model.get("calibratedMarginalSlotCost")
        != "operator-reviewed-workload-class-calibration"
        or not isinstance(memory_model.get("marginalSlotsStartAt"), int)
        or isinstance(memory_model.get("marginalSlotsStartAt"), bool)
        or memory_model.get("marginalSlotsStartAt") != 2
        or memory_model.get("totalCapacityFormula")
        != "1+floor((usable-memory-shared-runtime-cost)/marginal-additional-slot-cost)"
        or memory_model.get("liveAdmissionAccounting")
        != "live-free-headroom-already-includes-shared-runtime; subtract-reserve-and-marginal-cost-for-new-slots-only"
        or capacity_model.get("workloadCorrectnessCeiling")
        != "benchmark-catalogue-only-not-applied-to-application-runtime-admission"
        or capacity_model.get("operatorPreference")
        != "saved-global-trial-slot-preference-is-a-ceiling"
        or not isinstance(runtime_representation, dict)
        or not isinstance(runtime_representation.get("maximumSlotCapacity"), int)
        or isinstance(runtime_representation.get("maximumSlotCapacity"), bool)
        or runtime_representation.get("maximumSlotCapacity") != (1 << 31) - 1
        or runtime_representation.get("representation") != "signed-32-bit"
        or unknown_memory_fallback
        > runtime_representation.get("maximumSlotCapacity", 0)
    ):
        raise ValidationError(
            "Resource policy capacityModel must define the canonical UCT/UCT minimum-constraint resource model."
        )

    expected_diagnostics = {
        "memoryPressureSource": "host-and-cgroup-psi-memory-some-avg10",
        "swapSource": "host-proc-meminfo-swap-total-and-swap-free",
        "memoryEventsSource": "cgroup-memory-events-high-max-oom-oom_kill;v1-failcnt-and-oom-control",
        "cpuThrottlingSource": "cgroup-cpu-stat-nr_throttled-and-throttled_usec;v1-throttled_time-normalized-to-microseconds",
    }
    if capacity_model.get("diagnostics") != expected_diagnostics:
        raise ValidationError("Resource policy diagnostic signal contract is invalid.")

    capacity_cases = memory_model.get("capacityConformanceCases")
    if (
        not isinstance(capacity_cases, list)
        or len(capacity_cases) < 4
        or any(not isinstance(case, dict) for case in capacity_cases)
    ):
        raise ValidationError(
            "Resource policy must include shared memory-capacity conformance cases."
        )
    capacity_case_names: set[str] = set()
    for case in capacity_cases:
        name = case.get("name")
        usable_bytes = case.get("usableMemoryBytes")
        shared_bytes = case.get("sharedRuntimeBytes")
        marginal_bytes = case.get("marginalAdditionalSlotBytes")
        expected_capacity = case.get("expectedCapacity")
        if (
            not isinstance(name, str)
            or not name.strip()
            or name in capacity_case_names
            or any(
                not isinstance(value, int)
                or isinstance(value, bool)
                or value < 0
                or value > (1 << 64) - 1
                for value in (usable_bytes, shared_bytes, marginal_bytes)
            )
            or not isinstance(expected_capacity, int)
            or isinstance(expected_capacity, bool)
            or expected_capacity < 0
            or expected_capacity > runtime_representation["maximumSlotCapacity"]
            or memory_capacity_admitted_by_budget(
                usable_bytes, shared_bytes, marginal_bytes
            )
            != expected_capacity
        ):
            raise ValidationError(
                "Resource policy memory-capacity conformance cases are invalid or inconsistent with the declared formula."
            )
        capacity_case_names.add(name)

    for field in (
        "nativeOverheadDivisor",
        "minimumNativeOverheadMiB",
        "systemApplicationReserveDivisor",
        "minimumSystemApplicationReserveMiB",
    ):
        value = memory_envelope.get(field)
        if (
            not isinstance(value, int)
            or isinstance(value, bool)
            or value < 1
            or value > (1 << 64) - 1
        ):
            raise ValidationError(
                f"Resource policy memoryEnvelope.{field} must be a positive u64 integer."
            )
    for field in ("minimumNativeOverheadMiB", "minimumSystemApplicationReserveMiB"):
        if memory_envelope[field] > ((1 << 64) - 1) // BYTES_PER_MEBIBYTE:
            raise ValidationError(
                f"Resource policy memoryEnvelope.{field} overflows u64 bytes."
            )

    slots = calibration.get("slotCounts")
    if (
        not isinstance(slots, list)
        or len(slots) < 2
        or any(
            not isinstance(value, int)
            or isinstance(value, bool)
            or value < 1
            or value > sys.maxsize
            for value in slots
        )
        or slots != sorted(set(slots))
        or slots[0] != 1
    ):
        raise ValidationError(
            "Memory calibration slotCounts must be sorted unique positive integers beginning at one."
        )
    required_slots = calibration.get("requiredSlotCounts")
    if (
        not isinstance(required_slots, list)
        or not required_slots
        or any(
            not isinstance(value, int)
            or isinstance(value, bool)
            or value < 1
            or value > sys.maxsize
            for value in required_slots
        )
        or required_slots != sorted(set(required_slots))
        or required_slots != slots
    ):
        raise ValidationError(
            "Memory calibration requiredSlotCounts must exactly match the configured slotCounts."
        )
    repetitions = calibration.get("minimumRepetitions")
    if (
        not isinstance(repetitions, int)
        or isinstance(repetitions, bool)
        or repetitions < 2
        or repetitions > sys.maxsize
    ):
        raise ValidationError(
            "Memory calibration minimumRepetitions must be at least two."
        )
    quantile = calibration.get("percentile")
    safety_factor = calibration.get("safetyFactor")
    if (
        isinstance(quantile, bool)
        or not isinstance(quantile, (int, float))
        or not 0 < quantile <= 1
    ):
        raise ValidationError("Memory calibration percentile must be in (0, 1].")
    if (
        isinstance(safety_factor, bool)
        or not isinstance(safety_factor, (int, float))
        or not math.isfinite(float(safety_factor))
        or safety_factor < 1
    ):
        raise ValidationError("Memory calibration safetyFactor must be at least one.")
    if calibration.get("percentileMethod") != "nearest-rank":
        raise ValidationError(
            "Memory calibration percentileMethod must be 'nearest-rank'."
        )
    if calibration.get("comparisonAggregation") != "maximum-per-repetition":
        raise ValidationError(
            "Memory calibration comparisonAggregation must be 'maximum-per-repetition'."
        )
    required_kinds = calibration.get("requiredWorkloadKinds")
    supported_kinds = {"random-only", "uct-containing"}
    if (
        not isinstance(required_kinds, list)
        or any(not isinstance(kind, str) for kind in required_kinds)
        or required_kinds != ["random-only", "uct-containing"]
    ):
        raise ValidationError(
            "Memory calibration requiredWorkloadKinds must include Random-only and UCT-containing workloads exactly once."
        )
    agent_kind_map = calibration.get("agentKindMap")
    if not isinstance(agent_kind_map, dict) or agent_kind_map != {
        "Random": "random-only",
        "UCT": "uct-containing",
    }:
        raise ValidationError(
            "Memory calibration agentKindMap must map registered agents to every required workload kind."
        )
    workload_kind_precedence = calibration.get("workloadKindPrecedence")
    if (
        not isinstance(workload_kind_precedence, list)
        or any(not isinstance(kind, str) for kind in workload_kind_precedence)
        or workload_kind_precedence != ["uct-containing", "random-only"]
    ):
        raise ValidationError(
            "Memory calibration workloadKindPrecedence must order every required workload kind exactly once."
        )

    evidence = calibration.get("evidence")
    if not isinstance(evidence, dict):
        raise ValidationError(
            "Memory calibration must include calibration evidence provenance."
        )
    if calibration.get("profilingMode") != "unprofiled":
        raise ValidationError("Memory calibration profilingMode must be unprofiled.")
    if (
        evidence.get("reviewStatus")
        != "ready_for_operator_review_not_automatically_approved"
    ):
        raise ValidationError(
            "Memory calibration evidence must preserve its operator-review-required status."
        )
    if (
        not isinstance(evidence.get("campaignId"), str)
        or not evidence["campaignId"].strip()
        or not isinstance(evidence.get("sourceResourcePolicySha256"), str)
        or not re.fullmatch(r"[0-9a-f]{64}", evidence["sourceResourcePolicySha256"])
        or not isinstance(evidence.get("campaignConfigurationFingerprint"), str)
        or not re.fullmatch(
            r"[0-9a-f]{64}", evidence["campaignConfigurationFingerprint"]
        )
    ):
        raise ValidationError(
            "Memory calibration evidence must identify its campaign and source fingerprints."
        )
    campaign_validation = evidence.get("campaignValidation")
    if not isinstance(campaign_validation, dict):
        raise ValidationError(
            "Memory calibration evidence must include campaign validation counts."
        )
    expected_point_count = campaign_validation.get("expectedPointCount")
    completed_point_count = campaign_validation.get("completedPointCount")
    validated_point_count = campaign_validation.get("validatedPointCount")
    validation_error_count = campaign_validation.get("validationErrorCount")
    missing_artifact_count = campaign_validation.get("missingArtifactCount")
    runtime_process_count = evidence.get("runtimeProcessCount")
    if (
        any(
            not isinstance(value, int) or isinstance(value, bool) or value < 1
            for value in (
                expected_point_count,
                completed_point_count,
                validated_point_count,
            )
        )
        or completed_point_count != expected_point_count
        or validated_point_count != expected_point_count
        or not isinstance(validation_error_count, int)
        or isinstance(validation_error_count, bool)
        or validation_error_count != 0
        or not isinstance(missing_artifact_count, int)
        or isinstance(missing_artifact_count, bool)
        or missing_artifact_count != 0
        or not isinstance(runtime_process_count, int)
        or isinstance(runtime_process_count, bool)
        or runtime_process_count != 1
    ):
        raise ValidationError(
            "Memory calibration evidence must describe a complete unprofiled single-JVM campaign."
        )
    class_estimates = evidence.get("workloadClassEstimates")
    if (
        not isinstance(class_estimates, list)
        or len(class_estimates) != len(supported_kinds)
        or any(
            not isinstance(item, dict) or not isinstance(item.get("workloadKind"), str)
            for item in class_estimates
        )
        or {item["workloadKind"] for item in class_estimates} != supported_kinds
    ):
        raise ValidationError(
            "Memory calibration evidence must include each workload class exactly once."
        )
    class_marginals: list[int] = []
    for estimate in class_estimates:
        marginal_bytes = estimate.get("marginalP95BytesPerAdditionalSlot")
        sample_count = estimate.get("independentRepetitionSampleCount")
        if (
            not isinstance(estimate.get("worstWorkloadId"), str)
            or not estimate["worstWorkloadId"].strip()
            or not isinstance(marginal_bytes, int)
            or isinstance(marginal_bytes, bool)
            or marginal_bytes < 1
            or marginal_bytes > (1 << 64) - 1
            or not isinstance(sample_count, int)
            or isinstance(sample_count, bool)
            or sample_count != repetitions
        ):
            raise ValidationError(
                "Memory calibration workload-class evidence is incomplete or invalid."
            )
        class_marginals.append(marginal_bytes)
    evidence_percentile = evidence.get("percentile")
    evidence_safety_factor = evidence.get("safetyFactor")
    recommended_bytes = evidence.get("recommendedPerAdditionalSlotBudgetBytes")
    recommended_mib = evidence.get("recommendedPerAdditionalSlotBudgetMiB")
    recommended_budget_float = max(class_marginals) * float(safety_factor)
    if (
        not math.isfinite(recommended_budget_float)
        or recommended_budget_float > (1 << 64) - 1
    ):
        raise ValidationError(
            "Memory calibration recommendation overflows the shared u64 policy representation."
        )
    expected_recommended_bytes = math.ceil(recommended_budget_float)
    if (
        isinstance(evidence_percentile, bool)
        or not isinstance(evidence_percentile, (int, float))
        or not math.isfinite(float(evidence_percentile))
        or evidence_percentile != quantile
        or evidence.get("percentileMethod") != calibration["percentileMethod"]
        or isinstance(evidence_safety_factor, bool)
        or not isinstance(evidence_safety_factor, (int, float))
        or not math.isfinite(float(evidence_safety_factor))
        or evidence_safety_factor != safety_factor
        or not isinstance(recommended_bytes, int)
        or isinstance(recommended_bytes, bool)
        or recommended_bytes != expected_recommended_bytes
        or not isinstance(recommended_mib, int)
        or isinstance(recommended_mib, bool)
        or recommended_mib != math.ceil(expected_recommended_bytes / BYTES_PER_MEBIBYTE)
    ):
        raise ValidationError(
            "Memory calibration evidence does not match the policy percentile, safety factor, and class estimates."
        )
    runtime_identity = evidence.get("runtimeIdentity")
    if (
        not isinstance(runtime_identity, dict)
        or not isinstance(runtime_identity.get("javaVersion"), str)
        or not runtime_identity["javaVersion"].strip()
        or runtime_identity.get("ludiiVersion") != "1.3.14"
        or not isinstance(runtime_identity.get("ludiiJarSha256"), str)
        or not re.fullmatch(r"[0-9a-f]{64}", runtime_identity["ludiiJarSha256"])
        or not isinstance(runtime_identity.get("serviceArtifactSha256"), str)
        or not re.fullmatch(r"[0-9a-f]{64}", runtime_identity["serviceArtifactSha256"])
    ):
        raise ValidationError(
            "Memory calibration evidence must fingerprint its Java, Ludii, and service runtime."
        )
    return policy


def command_output(
    arguments: list[str], cwd: Path | None = None, timeout: int = 5
) -> dict[str, Any]:
    try:
        completed = subprocess.run(
            arguments,
            cwd=cwd,
            check=False,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            timeout=timeout,
        )
        return {
            "command": arguments,
            "exitCode": completed.returncode,
            "output": completed.stdout.strip(),
            "available": completed.returncode == 0,
        }
    except (OSError, subprocess.TimeoutExpired) as error:
        return {
            "command": arguments,
            "exitCode": None,
            "output": None,
            "available": False,
            "reason": str(error),
        }


def ensure_architecture_approval(root: Path) -> dict[str, Any]:
    """Require the selected runtime architecture to be approved before a campaign."""
    marker_path = root / "scripts" / "backend-validation" / "architecture-approval.json"
    marker = load_json(marker_path)
    if not isinstance(marker, dict) or marker.get("status") != "approved":
        raise ValidationError(
            "benchmark campaigns require an approved runtime architecture recorded in "
            f"{marker_path.relative_to(root)}. Dry-runs remain available."
        )
    return {
        # The commit records the reviewed source state for campaign provenance.
        "architectureCommit": marker.get("architectureCommit"),
        "approvedAt": utc_now(),
    }


def parse_linux_physical_core_count(cpuinfo: str) -> int | None:
    """Count distinct physical socket/core pairs without guessing missing topology."""
    physical_cores: set[tuple[int, int]] = set()
    for processor in re.split(r"\n\s*\n", cpuinfo.strip()):
        fields: dict[str, int] = {}
        for line in processor.splitlines():
            key, separator, value = line.partition(":")
            if not separator:
                continue
            normalized_key = key.strip().lower()
            if normalized_key in {"physical id", "core id"}:
                try:
                    fields[normalized_key] = int(value.strip())
                except ValueError:
                    fields.pop(normalized_key, None)
        if "physical id" in fields and "core id" in fields:
            physical_cores.add((fields["physical id"], fields["core id"]))
    return len(physical_cores) if physical_cores else None


def physical_core_count() -> int | None:
    """Detect physical cores on Linux; return unknown when topology is not exposed."""
    try:
        cpuinfo = Path("/proc/cpuinfo").read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    return parse_linux_physical_core_count(cpuinfo)


def parse_linux_cpu_list(value: str) -> int | None:
    """Count Linux CPU-list ranges such as ``0-3,5,8-9`` safely."""
    count = 0
    found = False
    for part in value.strip().split(","):
        if not part:
            return None
        start_text, separator, end_text = part.partition("-")
        try:
            start = int(start_text)
            end = int(end_text) if separator else start
        except ValueError:
            return None
        if start < 0 or end < start:
            return None
        count += end - start + 1
        if count > sys.maxsize:
            return None
        found = True
    return count if found and count > 0 else None


def online_logical_processor_count(
    online_path: Path = Path("/sys/devices/system/cpu/online"),
    fallback: int | None = None,
) -> int | None:
    """Read online logical CPUs, falling back only when sysfs is unavailable."""
    try:
        count = parse_linux_cpu_list(online_path.read_text(encoding="utf-8"))
    except OSError:
        count = None
    if count is not None:
        return count
    if isinstance(fallback, int) and not isinstance(fallback, bool) and fallback > 0:
        return fallback
    configured = os.cpu_count()
    return configured if isinstance(configured, int) and configured > 0 else None


def read_meminfo() -> dict[str, int]:
    values: dict[str, int] = {}
    path = Path("/proc/meminfo")
    if not path.is_file():
        return values
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        match = re.match(r"^(\w+):\s+(\d+)\s+kB$", line)
        if match:
            values[match.group(1)] = int(match.group(2)) * 1024
    return values


def parse_cgroup_memberships(contents: str) -> dict[str, Any]:
    """Parse /proc/self/cgroup without assuming the process is at a mount root."""
    unified_path: str | None = None
    controllers: dict[str, str] = {}
    for line in contents.splitlines():
        hierarchy, controller_list, relative_path = line.split(":", 2)
        if hierarchy == "0" and not controller_list:
            unified_path = relative_path
            continue
        for controller in controller_list.split(","):
            controllers[controller] = relative_path
    return {"unifiedPath": unified_path, "controllers": controllers}


def parse_key_value_file(path: Path) -> dict[str, int]:
    values: dict[str, int] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if len(parts) == 2 and parts[1].isdigit():
            values[parts[0]] = int(parts[1])
    return values


def safe_cgroup_directory(mount_root: Path, group_path: str) -> Path:
    """Resolve a proc cgroup path without allowing traversal outside its mount."""
    relative = Path(group_path.lstrip("/"))
    if any(part == ".." for part in relative.parts):
        raise ValueError(
            "The process cgroup path contains a parent-directory component."
        )
    directory = mount_root / relative
    if not directory.is_relative_to(mount_root):
        raise ValueError("The process cgroup path escapes its controller mount.")
    return directory


def cgroup_directories_from_leaf_to_root(leaf: Path, mount_root: Path) -> list[Path]:
    directories: list[Path] = []
    current = leaf
    while True:
        directories.append(current)
        if current == mount_root or not current.is_relative_to(mount_root):
            break
        current = current.parent
    return directories


def parse_pressure_avg10(contents: str) -> float | None:
    for line in contents.splitlines():
        if not line.startswith("some "):
            continue
        for field in line.split():
            if field.startswith("avg10="):
                try:
                    value = float(field.partition("=")[2])
                except ValueError:
                    return None
                return value if math.isfinite(value) and 0 <= value <= 100 else None
    return None


def read_memory_pressure_avg10(
    path: Path = Path("/proc/pressure/memory"),
) -> float | None:
    try:
        return parse_pressure_avg10(path.read_text(encoding="utf-8"))
    except OSError:
        return None


def maximum_hierarchical_counters(
    directories: Iterable[Path], file_name: str
) -> dict[str, int]:
    """Select the largest cumulative value for counters known to be hierarchical."""
    counters: dict[str, int] = {}
    for directory in directories:
        path = directory / file_name
        if not path.is_file():
            continue
        for key, value in parse_key_value_file(path).items():
            counters[key] = max(counters.get(key, value), value)
    return counters


def sum_local_counters(directories: Iterable[Path], file_name: str) -> dict[str, int]:
    """Sum disjoint per-cgroup counters; callers choose only non-hierarchical files."""
    counters: dict[str, int] = {}
    for directory in directories:
        path = directory / file_name
        if not path.is_file():
            continue
        for key, value in parse_key_value_file(path).items():
            counters[key] = counters.get(key, 0) + value
    return counters


def memory_events_v2(directories: Iterable[Path]) -> dict[str, int]:
    """Prefer per-cgroup local events; fall back to legacy hierarchical events."""
    directories = list(directories)
    local_events = sum_local_counters(directories, "memory.events.local")
    return (
        local_events
        if local_events
        else maximum_hierarchical_counters(directories, "memory.events")
    )


def cpu_stats_for_hierarchy(
    directories: Iterable[Path], leaf: Path, version: int
) -> dict[str, int]:
    """Combine hierarchical usage and per-cgroup throttling without double counting.

    In v2, cpu.stat usage values include descendants but CFS bandwidth fields are
    local to each cgroup's own limit. cpu.stat.local on the leaf gives its actual
    runqueue throttling, including ancestor throttling. V1 cpu.stat fields are local.
    """
    directories = list(directories)
    stats = maximum_hierarchical_counters(directories, "cpu.stat")
    local_stats = sum_local_counters(directories, "cpu.stat")
    local_keys = (
        {"nr_periods", "nr_throttled", "throttled_usec", "nr_bursts", "burst_usec"}
        if version == 2
        else {"nr_periods", "nr_throttled", "throttled_time"}
    )
    for key in local_keys:
        if key in local_stats:
            stats[key] = local_stats[key]

    if version == 2:
        local_stats_path = leaf / "cpu.stat.local"
        if local_stats_path.is_file():
            local_leaf_stats = parse_key_value_file(local_stats_path)
            if "throttled_usec" in local_leaf_stats:
                stats["throttled_usec"] = local_leaf_stats["throttled_usec"]
    elif "throttled_time" in stats:
        stats["throttled_usec"] = stats["throttled_time"] // 1_000
    return stats


def maximum_hierarchical_pressure_avg10(directories: Iterable[Path]) -> float | None:
    """Return the most conservative cgroup PSI some avg10 across the hierarchy."""
    values: list[float] = []
    for directory in directories:
        pressure_path = directory / "memory.pressure"
        if pressure_path.is_file():
            value = read_memory_pressure_avg10(pressure_path)
            if value is not None:
                values.append(value)
    return max(values) if values else None


def read_cgroup_v2(root: Path, mount_root: Path) -> dict[str, Any]:
    if not root.is_dir():
        return {
            "status": "unreadable",
            "reason": "The process cgroup v2 directory is unavailable.",
        }

    directories = cgroup_directories_from_leaf_to_root(root, mount_root)
    leaf_current_path = root / "memory.current"
    leaf_current: int | None = None
    if leaf_current_path.is_file():
        leaf_current = int(leaf_current_path.read_text(encoding="utf-8").strip())

    finite_limits: list[int] = []
    available_headrooms: list[int] = []
    for ancestor in directories:
        ancestor_limit_path = ancestor / "memory.max"
        if not ancestor_limit_path.is_file():
            continue
        raw_limit = ancestor_limit_path.read_text(encoding="utf-8").strip()
        if raw_limit == "max":
            continue
        limit = int(raw_limit)
        if limit < 0:
            raise ValueError("A cgroup v2 memory limit cannot be negative.")
        usage_path = ancestor / "memory.current"
        if not usage_path.is_file():
            raise ValueError(
                "A finite cgroup memory limit has no readable usage sample."
            )
        usage = int(usage_path.read_text(encoding="utf-8").strip())
        finite_limits.append(limit)
        available_headrooms.append(max(0, limit - usage))

    cpu_quotas: list[float] = []
    for ancestor in directories:
        cpu_path = ancestor / "cpu.max"
        if not cpu_path.is_file():
            continue
        parts = cpu_path.read_text(encoding="utf-8").split()
        if len(parts) != 2:
            raise ValueError(
                "A cgroup v2 CPU quota must contain exactly quota and period."
            )
        quota_text, period_text = parts
        period = int(period_text)
        if period <= 0:
            raise ValueError("A cgroup v2 CPU quota period must be positive.")
        if quota_text == "max":
            continue
        quota = int(quota_text)
        if quota <= 0:
            raise ValueError("A finite cgroup v2 CPU quota must be positive.")
        cpu_quotas.append(quota / period)

    memory_events = memory_events_v2(directories)
    cpu_stats = cpu_stats_for_hierarchy(directories, root, version=2)
    pressure = maximum_hierarchical_pressure_avg10(directories)
    return {
        "version": 2,
        "source": str(root),
        "memoryLimitBytes": min(finite_limits) if finite_limits else None,
        "memoryCurrentBytes": leaf_current,
        "memoryAvailableBytes": min(available_headrooms)
        if available_headrooms
        else None,
        "cpuQuotaCores": min(cpu_quotas) if cpu_quotas else None,
        "memoryPressureAvg10Percent": pressure,
        "memoryEvents": memory_events,
        "cpuStats": cpu_stats,
        "status": "readable",
    }


def read_cgroup_v1(
    memory_root: Path,
    cpu_root: Path | None,
    memory_mount_root: Path,
    cpu_mount_root: Path | None,
) -> dict[str, Any]:
    current_path = memory_root / "memory.usage_in_bytes"
    leaf_current: int | None = None
    memory_controller_is_present = False
    if current_path.is_file():
        leaf_current = int(current_path.read_text(encoding="utf-8").strip())
        memory_controller_is_present = True

    finite_limits: list[int] = []
    available_headrooms: list[int] = []
    for ancestor in cgroup_directories_from_leaf_to_root(
        memory_root, memory_mount_root
    ):
        ancestor_limit_path = ancestor / "memory.limit_in_bytes"
        if not ancestor_limit_path.is_file():
            continue
        memory_controller_is_present = True
        limit = int(ancestor_limit_path.read_text(encoding="utf-8").strip())
        if limit < 0:
            raise ValueError("A cgroup v1 memory limit cannot be negative.")
        if limit < (1 << 60):
            usage_path = ancestor / "memory.usage_in_bytes"
            if not usage_path.is_file():
                raise ValueError(
                    "A finite cgroup v1 memory limit has no readable usage sample."
                )
            usage = int(usage_path.read_text(encoding="utf-8").strip())
            finite_limits.append(limit)
            available_headrooms.append(max(0, limit - usage))
    if not memory_controller_is_present:
        raise ValueError(
            "The process cgroup has no readable v1 memory controller files."
        )

    cpu_quotas: list[float] = []
    cpu_stats: dict[str, int] = {}
    if cpu_root is not None:
        for ancestor in cgroup_directories_from_leaf_to_root(
            cpu_root, cpu_mount_root or cpu_root
        ):
            quota_path = ancestor / "cpu.cfs_quota_us"
            period_path = ancestor / "cpu.cfs_period_us"
            if quota_path.is_file() or period_path.is_file():
                if not quota_path.is_file() or not period_path.is_file():
                    raise ValueError(
                        "A v1 CPU quota has an incomplete quota/period pair."
                    )
                quota = int(quota_path.read_text(encoding="utf-8").strip())
                period = int(period_path.read_text(encoding="utf-8").strip())
                if quota == -1 and period > 0:
                    continue
                if quota <= 0 or period <= 0:
                    raise ValueError("A v1 CPU quota or period is invalid.")
                cpu_quotas.append(quota / period)
        cpu_directories = cgroup_directories_from_leaf_to_root(
            cpu_root, cpu_mount_root or cpu_root
        )
        cpu_stats = cpu_stats_for_hierarchy(cpu_directories, cpu_root, version=1)

    memory_directories = cgroup_directories_from_leaf_to_root(
        memory_root, memory_mount_root
    )
    memory_events = maximum_hierarchical_counters(
        memory_directories, "memory.oom_control"
    )
    local_oom_events = sum_local_counters(memory_directories, "memory.oom_control")
    if "oom_kill" in local_oom_events:
        memory_events["oom_kill"] = local_oom_events["oom_kill"]
    under_oom_samples = [
        parse_key_value_file(path).get("under_oom")
        for directory in memory_directories
        if (path := directory / "memory.oom_control").is_file()
    ]
    under_oom_samples = [value for value in under_oom_samples if value is not None]
    if under_oom_samples:
        memory_events["under_oom"] = int(any(value > 0 for value in under_oom_samples))

    fail_counts = [
        int(value.read_text(encoding="utf-8").strip())
        for directory in memory_directories
        if (value := directory / "memory.failcnt").is_file()
    ]
    if fail_counts:
        memory_events["failcnt"] = sum(fail_counts)
    return {
        "version": 1,
        "source": str(memory_root),
        "memoryLimitBytes": min(finite_limits) if finite_limits else None,
        "memoryCurrentBytes": leaf_current,
        "memoryAvailableBytes": min(available_headrooms)
        if available_headrooms
        else None,
        "cpuQuotaCores": min(cpu_quotas) if cpu_quotas else None,
        "memoryPressureAvg10Percent": read_memory_pressure_avg10(),
        "memoryEvents": memory_events,
        "cpuStats": cpu_stats,
        "status": "readable",
    }


def read_cgroup_v1_cpu(cpu_root: Path, cpu_mount_root: Path) -> dict[str, Any]:
    cpu_quotas: list[float] = []
    for ancestor in cgroup_directories_from_leaf_to_root(cpu_root, cpu_mount_root):
        quota_path = ancestor / "cpu.cfs_quota_us"
        period_path = ancestor / "cpu.cfs_period_us"
        if quota_path.is_file() or period_path.is_file():
            if not quota_path.is_file() or not period_path.is_file():
                raise ValueError("A v1 CPU quota has an incomplete quota/period pair.")
            quota = int(quota_path.read_text(encoding="utf-8").strip())
            period = int(period_path.read_text(encoding="utf-8").strip())
            if quota == -1 and period > 0:
                continue
            if quota <= 0 or period <= 0:
                raise ValueError("A v1 CPU quota or period is invalid.")
            cpu_quotas.append(quota / period)
    directories = cgroup_directories_from_leaf_to_root(cpu_root, cpu_mount_root)
    cpu_stats = cpu_stats_for_hierarchy(directories, cpu_root, version=1)
    return {
        "version": 1,
        "source": str(cpu_root),
        "memoryLimitBytes": None,
        "memoryCurrentBytes": None,
        "memoryAvailableBytes": None,
        "cpuQuotaCores": min(cpu_quotas) if cpu_quotas else None,
        "memoryPressureAvg10Percent": read_memory_pressure_avg10(),
        "memoryEvents": {},
        "cpuStats": cpu_stats,
        "status": "readable",
    }


def read_cgroup_metrics(
    membership_path: Path = Path("/proc/self/cgroup"),
    mount_root: Path = Path("/sys/fs/cgroup"),
) -> dict[str, Any]:
    """Read cgroup v1/v2 counters and the strictest finite ancestor resource bounds.

    Memory and CPU controllers are read independently. Finite ancestor limits further
    restrict effective capacity; unreadable finite memory/CPU samples are reported unknown.
    """
    try:
        membership_contents = membership_path.read_text(encoding="utf-8")
    except OSError as error:
        return {
            "version": None,
            "source": str(membership_path),
            "status": "unreadable",
            "reason": f"Cannot read the process cgroup membership: {error}",
        }
    memberships = parse_cgroup_memberships(membership_contents)

    unified_path = memberships.get("unifiedPath")
    if isinstance(unified_path, str):
        root = safe_cgroup_directory(mount_root, unified_path)
        if not root.is_dir():
            return {
                "version": 2,
                "source": str(root),
                "status": "unreadable",
                "reason": "The process cgroup v2 directory is unavailable.",
            }
        try:
            return read_cgroup_v2(root, mount_root)
        except (OSError, ValueError) as error:
            return {
                "version": 2,
                "source": str(root),
                "status": "unreadable",
                "reason": str(error),
            }

    controllers = memberships.get("controllers", {})
    if not isinstance(controllers, dict):
        controllers = {}
    memory_relative = controllers.get("memory")
    cpu_relative = controllers.get("cpu") or controllers.get("cpuacct")
    cpu_root = None
    cpu_mount_root = None
    if isinstance(cpu_relative, str):
        for controller_mount in ("cpu,cpuacct", "cpu", "cpuacct"):
            candidate_mount_root = mount_root / controller_mount
            candidate = safe_cgroup_directory(candidate_mount_root, cpu_relative)
            if candidate.is_dir():
                cpu_root = candidate
                cpu_mount_root = candidate_mount_root
                break

    if "cpu" in controllers and cpu_root is None:
        return {
            "version": 1,
            "source": str(membership_path),
            "status": "unreadable",
            "reason": "The process has a v1 CPU controller membership but no readable CPU controller mount.",
        }

    if isinstance(memory_relative, str):
        memory_mount_root = mount_root / "memory"
        memory_root = safe_cgroup_directory(memory_mount_root, memory_relative)
        if not memory_root.is_dir():
            return {
                "version": 1,
                "source": str(memory_root),
                "status": "unreadable",
                "reason": "The process has a v1 memory controller membership but no readable memory controller mount.",
            }
        try:
            return read_cgroup_v1(
                memory_root,
                cpu_root,
                memory_mount_root,
                cpu_mount_root,
            )
        except (OSError, ValueError) as error:
            return {
                "version": 1,
                "source": str(memory_root),
                "status": "unreadable",
                "reason": str(error),
            }

    if cpu_root is not None and cpu_mount_root is not None:
        try:
            return read_cgroup_v1_cpu(cpu_root, cpu_mount_root)
        except (OSError, ValueError) as error:
            return {
                "version": 1,
                "source": str(cpu_root),
                "status": "unreadable",
                "reason": str(error),
            }

    return {
        "version": None,
        "source": None,
        "status": "not-mounted",
        "reason": "The current process has no readable cgroup memory membership or controller.",
    }


def process_available_parallelism_count() -> int:
    """Match Rust's conservative process-visible CPU parallelism fallback."""
    if hasattr(os, "sched_getaffinity"):
        try:
            count = len(os.sched_getaffinity(0))
        except OSError:
            return 1
        return count if count > 0 else 1
    configured = os.cpu_count()
    return configured if isinstance(configured, int) and configured > 0 else 1


def affinity_processor_count() -> int | None:
    if not hasattr(os, "sched_getaffinity"):
        return None
    try:
        count = len(os.sched_getaffinity(0))
    except OSError:
        return None
    return count if count > 0 else None


def estimated_cpu_parallelism_cores(
    cgroup: dict[str, Any] | None = None,
) -> float | None:
    """Estimate CPU capacity from online topology, affinity, and quota."""
    bounds: list[float] = [float(process_available_parallelism_count())]
    logical_cores = online_logical_processor_count()
    if isinstance(logical_cores, int) and logical_cores > 0:
        bounds.append(float(logical_cores))
    affinity_count = affinity_processor_count()
    if affinity_count is not None:
        bounds.append(float(affinity_count))
    if cgroup is None:
        cgroup = read_cgroup_metrics()
    quota_cores = cgroup.get("cpuQuotaCores") if isinstance(cgroup, dict) else None
    if (
        isinstance(quota_cores, (int, float))
        and not isinstance(quota_cores, bool)
        and quota_cores > 0
    ):
        bounds.append(float(quota_cores))
    return min(bounds) if bounds else None


def cgroup_memory_guard_event_total(memory_events: Any) -> int | None:
    if not isinstance(memory_events, dict):
        return None
    values = [
        value
        for key, value in memory_events.items()
        if key in {"max", "oom", "oom_kill", "oom_group_kill", "failcnt"}
        and isinstance(value, int)
        and not isinstance(value, bool)
        and value >= 0
    ]
    return sum(values) if values else None


def current_resource_snapshot() -> dict[str, Any]:
    memory = read_meminfo()
    cgroup = read_cgroup_metrics()
    available = memory.get("MemAvailable")
    cgroup_available = cgroup.get("memoryAvailableBytes")
    cgroup_status = cgroup.get("status") if isinstance(cgroup, dict) else None
    if cgroup_status == "unreadable":
        effective_available = None
    elif isinstance(cgroup_available, int):
        effective_available = (
            cgroup_available if available is None else min(available, cgroup_available)
        )
    else:
        effective_available = available
    host_total = memory.get("MemTotal")
    cgroup_limit = cgroup.get("memoryLimitBytes") if isinstance(cgroup, dict) else None
    memory_limits: list[int] = []
    if (
        isinstance(host_total, int)
        and not isinstance(host_total, bool)
        and host_total > 0
    ):
        memory_limits.append(host_total)
    if (
        isinstance(cgroup_limit, int)
        and not isinstance(cgroup_limit, bool)
        and cgroup_limit >= 0
    ):
        memory_limits.append(cgroup_limit)
    effective_limit = min(memory_limits) if memory_limits else None
    cgroup_pressure = cgroup.get("memoryPressureAvg10Percent")
    return {
        "hostMemoryTotalBytes": host_total,
        "hostMemoryAvailableBytes": available,
        "effectiveMemoryLimitBytes": effective_limit,
        "effectiveMemoryAvailableBytes": effective_available,
        "physicalCoreCount": physical_core_count(),
        "onlineLogicalProcessorCount": online_logical_processor_count(),
        "processAvailableParallelism": process_available_parallelism_count(),
        "affinityProcessorCount": affinity_processor_count(),
        "swapTotalBytes": memory.get("SwapTotal"),
        "swapFreeBytes": memory.get("SwapFree"),
        **read_vmstat_swap_counters(),
        "memoryPressureAvg10Percent": (
            cgroup_pressure
            if cgroup_pressure is not None
            else read_memory_pressure_avg10()
        ),
        "estimatedCpuParallelismCores": estimated_cpu_parallelism_cores(cgroup),
        "cgroup": cgroup,
        "loadAverage": read_load_average(),
    }


def read_vmstat_swap_counters(
    path: Path = Path("/proc/vmstat"),
) -> dict[str, int | None]:
    """Return host-wide swap-in/out byte counters from Linux VM statistics."""
    counters: dict[str, int] = {}
    try:
        for line in path.read_text(encoding="utf-8").splitlines():
            name, separator, raw_value = line.partition(" ")
            if separator and name in {"pswpin", "pswpout"}:
                value = int(raw_value.strip())
                if value >= 0:
                    counters[name] = value
    except (OSError, ValueError):
        return {"swapInBytes": None, "swapOutBytes": None}
    if set(counters) != {"pswpin", "pswpout"}:
        return {"swapInBytes": None, "swapOutBytes": None}
    try:
        page_size = int(os.sysconf("SC_PAGE_SIZE"))
    except (OSError, ValueError, TypeError):
        return {"swapInBytes": None, "swapOutBytes": None}
    if page_size <= 0:
        return {"swapInBytes": None, "swapOutBytes": None}
    return {
        "swapInBytes": counters["pswpin"] * page_size,
        "swapOutBytes": counters["pswpout"] * page_size,
    }


def read_load_average() -> list[float] | None:
    try:
        return [
            float(value)
            for value in Path("/proc/loadavg").read_text(encoding="utf-8").split()[:3]
        ]
    except (OSError, ValueError):
        return None


def detect_java_version(java_executable: Path) -> str:
    result = command_output(
        [str(java_executable), "-XshowSettings:properties", "-version"], timeout=15
    )
    if not result["available"]:
        raise ValidationError(
            f"Java preflight failed: {result.get('reason') or result['output']}"
        )
    match = re.search(r"java\.version\s*=\s*([^\s]+)", result["output"])
    if not match:
        raise ValidationError(
            "Could not determine java.version from the configured Java executable."
        )
    version = match.group(1)
    major_match = re.match(r"^(\d+)", version)
    if not major_match or int(major_match.group(1)) < 25:
        raise ValidationError(
            f"benchmark requires JDK 25 or newer; configured runtime reports {version}."
        )
    return version


def detect_environment(
    root: Path, java_executable: Path, ludii_jar: Path, config: dict[str, Any]
) -> dict[str, Any]:
    cpu_model = None
    try:
        for line in (
            Path("/proc/cpuinfo")
            .read_text(encoding="utf-8", errors="replace")
            .splitlines()
        ):
            if line.lower().startswith("model name"):
                cpu_model = line.split(":", 1)[1].strip()
                break
    except OSError:
        pass
    git = {
        "commit": command_output(["git", "rev-parse", "HEAD"], root).get("output"),
        "branch": command_output(["git", "branch", "--show-current"], root).get(
            "output"
        ),
        "status": command_output(["git", "status", "--porcelain"], root).get("output"),
    }
    memory = read_meminfo()
    os_release = {}
    try:
        for line in Path("/etc/os-release").read_text(encoding="utf-8").splitlines():
            if "=" in line:
                key, value = line.split("=", 1)
                os_release[key] = value.strip('"')
    except OSError:
        pass
    return {
        "capturedAt": utc_now(),
        "git": git,
        "python": sys.version,
        "locale": {
            "LANG": os.environ.get("LANG"),
            "LC_ALL": os.environ.get("LC_ALL"),
            "LC_NUMERIC": os.environ.get("LC_NUMERIC"),
        },
        "os": {
            "system": platform.system(),
            "release": platform.release(),
            "version": platform.version(),
            "machine": platform.machine(),
            "distribution": os_release,
        },
        "cpu": {
            "model": cpu_model,
            "logicalCores": os.cpu_count(),
            "onlineLogicalCores": online_logical_processor_count(),
            "processAvailableParallelism": process_available_parallelism_count(),
            "physicalCores": physical_core_count(),
            "affinity": sorted(os.sched_getaffinity(0))
            if hasattr(os, "sched_getaffinity")
            else None,
            "estimatedParallelismCores": estimated_cpu_parallelism_cores(
                read_cgroup_metrics()
            ),
            "loadAverage": read_load_average(),
        },
        "memory": {
            "totalBytes": memory.get("MemTotal"),
            "availableBytes": memory.get("MemAvailable"),
            "swapTotalBytes": memory.get("SwapTotal"),
            "swapFreeBytes": memory.get("SwapFree"),
            "cgroup": read_cgroup_metrics(),
        },
        "toolchains": {
            "java": command_output([str(java_executable), "-version"], timeout=15),
            "rustc": command_output(["rustc", "--version"], root),
            "cargo": command_output(["cargo", "--version"], root),
            "node": command_output(["node", "--version"], root),
            "pnpm": command_output(["pnpm", "--version"], root),
            "gradleWrapper": command_output(
                [str(root / "ludii-service" / "gradlew"), "--version"], root, timeout=30
            ),
        },
        "runtime": {
            "javaVersion": detect_java_version(java_executable),
            "ludiiJar": str(ludii_jar),
            "ludiiJarSha256": sha256_file(ludii_jar),
            "jvmArguments": config["runtime"]["jvmArguments"],
            "runtimeLibraryDirectory": str(
                config["runtime"]["runtimeLibraryDirectory"]
            ),
        },
        "missingFields": {
            "physicalCores": "Not exposed by the standard-library host probe on this platform.",
            "powerProfile": "No portable standard-library interface is configured.",
            "governor": "No portable standard-library interface is configured.",
            "vmVendor": "The Java vendor is available in the raw java -version output.",
            "processorFrequency": "Not sampled by this runner.",
        },
    }


def parse_proc_stat(pid: int) -> dict[str, Any] | None:
    stat_path = Path(f"/proc/{pid}/stat")
    try:
        raw = stat_path.read_text(encoding="utf-8")
        closing = raw.rfind(")")
        name = raw[raw.find("(") + 1 : closing]
        fields = raw[closing + 2 :].split()
        parent = int(fields[1])
        user_ticks = int(fields[11])
        system_ticks = int(fields[12])
        rss_pages = int(fields[21])
        page_size = os.sysconf("SC_PAGE_SIZE")
        command_line_path = Path(f"/proc/{pid}/cmdline")
        try:
            command_line_parts = command_line_path.read_bytes().split(b"\0")
            command_line = " ".join(
                os.fsdecode(part) for part in command_line_parts if part
            )
        except OSError:
            command_line = ""
        return {
            "pid": pid,
            "ppid": parent,
            "name": name,
            "commandLine": command_line,
            "rssBytes": rss_pages * page_size,
            "cpuTimeNanoseconds": int(
                (user_ticks + system_ticks) * 1_000_000_000 / os.sysconf("SC_CLK_TCK")
            ),
        }
    except (OSError, ValueError, IndexError):
        return None


def process_tree(root_pid: int) -> list[dict[str, Any]]:
    processes: dict[int, dict[str, Any]] = {}
    for entry in Path("/proc").iterdir() if Path("/proc").is_dir() else []:
        if entry.name.isdigit():
            item = parse_proc_stat(int(entry.name))
            if item:
                processes[item["pid"]] = item
    selected = {root_pid}
    changed = True
    while changed:
        changed = False
        for pid, item in processes.items():
            if item["ppid"] in selected and pid not in selected:
                selected.add(pid)
                changed = True
    rows = []
    for pid in sorted(selected):
        item = processes.get(pid)
        if item is None:
            continue
        try:
            status = Path(f"/proc/{pid}/status").read_text(
                encoding="utf-8", errors="replace"
            )
            high_water_mark = re.search(r"^VmHWM:\s+(\d+)\s+kB$", status, re.MULTILINE)
            thread_count = re.search(r"^Threads:\s+(\d+)$", status, re.MULTILINE)
            item["vmHwmBytes"] = (
                int(high_water_mark.group(1)) * 1024 if high_water_mark else None
            )
            item["threadCount"] = int(thread_count.group(1)) if thread_count else None
        except OSError:
            item["vmHwmBytes"] = None
            item["threadCount"] = None
        rows.append(item)
    return rows


def read_cpu_throttled_usec() -> int | None:
    cgroup = read_cgroup_metrics()
    stats = cgroup.get("cpuStats")
    return stats.get("throttled_usec") if isinstance(stats, dict) else None


class TraceMonitor:
    """Incrementally tails coordinator/runtime traces without rescanning old JSONL records."""

    def __init__(self, events_directory: Path) -> None:
        self.events_directory = events_directory
        self.offsets: dict[Path, int] = {}
        self.partial_lines: dict[Path, bytes] = {}
        self.active_trials_by_process: dict[int, set[str]] = defaultdict(set)
        self.coordinator_active_trials: set[str] = set()
        self.runtime_process_ids: set[int] = set()
        self.phase = "warmup-or-preflight"
        self.measurement_started_monotonic: float | None = None

    def sample(self) -> tuple[dict[int, int], int, str]:
        if not self.events_directory.is_dir():
            return {}, len(self.coordinator_active_trials), self.phase
        for path in sorted(self.events_directory.glob("*.jsonl")):
            try:
                with path.open("rb") as stream:
                    stream.seek(self.offsets.get(path, 0))
                    chunk = stream.read()
                    self.offsets[path] = stream.tell()
            except OSError:
                continue
            if not chunk:
                continue
            content = self.partial_lines.get(path, b"") + chunk
            lines = content.split(b"\n")
            self.partial_lines[path] = lines.pop()
            for raw_line in lines:
                if not raw_line.strip():
                    continue
                try:
                    event = json.loads(raw_line)
                except (UnicodeDecodeError, json.JSONDecodeError):
                    continue
                if not isinstance(event, dict):
                    continue
                if path.name.startswith("runtime-"):
                    process_id = event.get("processId")
                    if not isinstance(process_id, int):
                        continue
                    self.runtime_process_ids.add(process_id)
                    active_trials = self.active_trials_by_process[process_id]
                    trial_id = event.get("trialId")
                    if not isinstance(trial_id, str):
                        continue
                    if event.get("eventType") == "execution_started":
                        active_trials.add(trial_id)
                    elif event.get("eventType") in TERMINAL_RUNTIME_EVENTS:
                        active_trials.discard(trial_id)
                elif path.name.startswith("coordinator-"):
                    event_type = event.get("eventType")
                    trial_id = event.get("trialId")
                    if isinstance(trial_id, str):
                        if event_type == "request_dispatched":
                            self.coordinator_active_trials.add(trial_id)
                        elif event_type == "slot_released":
                            self.coordinator_active_trials.discard(trial_id)
                    if event_type == "measurement_started":
                        self.phase = "measured"
                        if self.measurement_started_monotonic is None:
                            self.measurement_started_monotonic = time.monotonic()
                    elif event_type == "measurement_completed":
                        self.phase = "post-measurement"
        return (
            {
                process_id: len(trials)
                for process_id, trials in self.active_trials_by_process.items()
            },
            len(self.coordinator_active_trials),
            self.phase,
        )


def process_role(process: dict[str, Any], runtime_process_ids: set[int]) -> str:
    process_id = process.get("pid")
    process_name = str(process.get("name") or "").lower()
    command_line = str(process.get("commandLine") or "").lower()
    if process_id in runtime_process_ids or any(
        marker in command_line for marker in RUNTIME_PROCESS_COMMAND_MARKERS
    ):
        return "simulation-runtime"
    if (
        process_name in BUILD_TOOL_PROCESS_NAMES
        or process_name.startswith(
            ("rustc", "cargo", "build-script-", "ld.lld", "rust-lld")
        )
        or any(marker in command_line for marker in BUILD_TOOL_COMMAND_MARKERS)
    ):
        return "build-tool"
    if process_name.startswith("volvelle_lib") or "volvelle_lib-" in command_line:
        return "validation-harness"
    return "other"


def process_resource_totals(
    processes: list[dict[str, Any]], runtime_process_ids: set[int]
) -> dict[str, int]:
    """Separate runtime JVM memory from build tools and the Rust validation harness."""
    totals = {
        "aggregateProcessTreeRssBytes": 0,
        "simulationRuntimeRssBytes": 0,
        "buildToolRssBytes": 0,
        "validationHarnessRssBytes": 0,
        "otherProcessRssBytes": 0,
        "aggregateProcessTreeCpuTimeNanoseconds": 0,
        "simulationRuntimeCpuTimeNanoseconds": 0,
        "buildToolCpuTimeNanoseconds": 0,
        "validationHarnessCpuTimeNanoseconds": 0,
        "otherProcessCpuTimeNanoseconds": 0,
    }
    for process in processes:
        role = process_role(process, runtime_process_ids)
        rss = process.get("rssBytes")
        cpu_time = process.get("cpuTimeNanoseconds")
        if isinstance(rss, int) and rss >= 0:
            totals["aggregateProcessTreeRssBytes"] += rss
            role_field = {
                "simulation-runtime": "simulationRuntimeRssBytes",
                "build-tool": "buildToolRssBytes",
                "validation-harness": "validationHarnessRssBytes",
                "other": "otherProcessRssBytes",
            }[role]
            totals[role_field] += rss
        if isinstance(cpu_time, int) and cpu_time >= 0:
            totals["aggregateProcessTreeCpuTimeNanoseconds"] += cpu_time
            cpu_role_field = {
                "simulation-runtime": "simulationRuntimeCpuTimeNanoseconds",
                "build-tool": "buildToolCpuTimeNanoseconds",
                "validation-harness": "validationHarnessCpuTimeNanoseconds",
                "other": "otherProcessCpuTimeNanoseconds",
            }[role]
            totals[cpu_role_field] += cpu_time
    return totals


def collect_sample(
    process: subprocess.Popen[Any],
    started_nanoseconds: int,
    sample_id: int,
    run_directory: Path,
    trial_slot_count: int,
    trace_monitor: TraceMonitor,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    active_by_process, coordinator_active, phase = trace_monitor.sample()
    processes = process_tree(process.pid)
    if not processes:
        processes = [
            {
                "pid": process.pid,
                "ppid": None,
                "name": "cargo",
                "rssBytes": None,
                "vmHwmBytes": None,
                "cpuTimeNanoseconds": None,
                "threadCount": None,
            }
        ]
    totals = process_resource_totals(processes, trace_monitor.runtime_process_ids)
    root_process_present = any(item.get("pid") == process.pid for item in processes)
    process_tree_rss_sample_complete = root_process_present and all(
        isinstance(item.get("rssBytes"), int) and item["rssBytes"] >= 0
        for item in processes
    )
    process_tree_cpu_sample_complete = root_process_present and all(
        isinstance(item.get("cpuTimeNanoseconds"), int)
        and item["cpuTimeNanoseconds"] >= 0
        for item in processes
    )
    aggregate_thread_count = sum(
        item["threadCount"]
        for item in processes
        if isinstance(item.get("threadCount"), int)
    )
    resources = current_resource_snapshot()
    cgroup = resources["cgroup"]
    rows = []
    elapsed_nanoseconds = time.monotonic_ns() - started_nanoseconds
    cpu_stats = cgroup.get("cpuStats", {})
    cgroup_oom_events = cgroup_memory_guard_event_total(cgroup.get("memoryEvents"))
    for item in processes:
        process_id = item.get("pid")
        is_runtime_process = process_id in active_by_process
        rows.append(
            {
                "sampleId": sample_id,
                "elapsedNanoseconds": elapsed_nanoseconds,
                "pid": item.get("pid"),
                "parentPid": item.get("ppid"),
                "processName": item.get("name"),
                "processRole": process_role(item, trace_monitor.runtime_process_ids),
                "rssBytes": item.get("rssBytes"),
                "vmHwmBytes": item.get("vmHwmBytes"),
                "cpuTimeNanoseconds": item.get("cpuTimeNanoseconds"),
                "threadCount": item.get("threadCount"),
                **totals,
                "aggregateProcessTreeThreadCount": aggregate_thread_count,
                "processCount": len(processes),
                "processTreeRssSampleComplete": process_tree_rss_sample_complete,
                "processTreeCpuSampleComplete": process_tree_cpu_sample_complete,
                "systemAvailableMemoryBytes": resources.get("hostMemoryAvailableBytes"),
                "effectiveAvailableMemoryBytes": resources.get(
                    "effectiveMemoryAvailableBytes"
                ),
                "hostSwapTotalBytes": resources.get("swapTotalBytes"),
                "hostSwapFreeBytes": resources.get("swapFreeBytes"),
                "hostSwapInBytes": resources.get("swapInBytes"),
                "hostSwapOutBytes": resources.get("swapOutBytes"),
                "memoryPressureAvg10Percent": resources.get(
                    "memoryPressureAvg10Percent"
                ),
                "cgroupMemoryPressureAvg10Percent": cgroup.get(
                    "memoryPressureAvg10Percent"
                ),
                "cgroupMemoryGuardEvents": cgroup_oom_events,
                "cgroupCpuQuotaCores": cgroup.get("cpuQuotaCores"),
                "cgroupMemoryCurrentBytes": cgroup.get("memoryCurrentBytes"),
                "cgroupMemoryLimitBytes": cgroup.get("memoryLimitBytes"),
                "cgroupCpuThrottledUsec": cpu_stats.get("throttled_usec"),
                "systemLoadAverage1": resources["loadAverage"][0]
                if resources.get("loadAverage")
                else None,
                "systemLoadAverage5": resources["loadAverage"][1]
                if resources.get("loadAverage") and len(resources["loadAverage"]) > 1
                else None,
                "systemLoadAverage15": resources["loadAverage"][2]
                if resources.get("loadAverage") and len(resources["loadAverage"]) > 2
                else None,
                "activeTrialCount": active_by_process.get(process_id)
                if is_runtime_process
                else None,
                "coordinatorActiveTrialCount": coordinator_active,
                "configuredTrialSlotCount": trial_slot_count
                if is_runtime_process
                else None,
                "phase": phase,
            }
        )
    threshold = {
        "aggregateProcessTreeRssBytes": totals["aggregateProcessTreeRssBytes"],
        "processTreeRssSampleComplete": process_tree_rss_sample_complete,
        "hostMemoryAvailableBytes": resources.get("hostMemoryAvailableBytes"),
        "effectiveAvailableMemoryBytes": resources.get("effectiveMemoryAvailableBytes"),
        "hostSwapTotalBytes": resources.get("swapTotalBytes"),
        "hostSwapFreeBytes": resources.get("swapFreeBytes"),
        "hostSwapInBytes": resources.get("swapInBytes"),
        "hostSwapOutBytes": resources.get("swapOutBytes"),
        "memoryPressureAvg10Percent": resources.get("memoryPressureAvg10Percent"),
        "cgroupMemoryPressureAvg10Percent": cgroup.get("memoryPressureAvg10Percent"),
        "cgroupMemoryGuardEvents": cgroup_oom_events,
        "cgroupCpuQuotaCores": cgroup.get("cpuQuotaCores"),
        "cgroupMemoryEvents": cgroup.get("memoryEvents", {}),
        "cgroupCpuStats": cpu_stats,
        "cgroupCpuThrottledUsec": cpu_stats.get("throttled_usec"),
    }
    return rows, threshold


def write_resource_samples(path: Path, rows: list[dict[str, Any]]) -> None:
    fields = [
        "sampleId",
        "elapsedNanoseconds",
        "pid",
        "parentPid",
        "processName",
        "processRole",
        "rssBytes",
        "vmHwmBytes",
        "cpuTimeNanoseconds",
        "threadCount",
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
        "aggregateProcessTreeThreadCount",
        "processCount",
        "systemAvailableMemoryBytes",
        "effectiveAvailableMemoryBytes",
        "hostSwapTotalBytes",
        "hostSwapFreeBytes",
        "hostSwapInBytes",
        "hostSwapOutBytes",
        "memoryPressureAvg10Percent",
        "cgroupMemoryPressureAvg10Percent",
        "cgroupMemoryGuardEvents",
        "cgroupCpuQuotaCores",
        "processTreeRssSampleComplete",
        "processTreeCpuSampleComplete",
        "cgroupMemoryCurrentBytes",
        "cgroupMemoryLimitBytes",
        "cgroupCpuThrottledUsec",
        "systemLoadAverage1",
        "systemLoadAverage5",
        "systemLoadAverage15",
        "activeTrialCount",
        "coordinatorActiveTrialCount",
        "configuredTrialSlotCount",
        "phase",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    with temporary.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    os.replace(temporary, path)


RESOURCE_SAMPLE_REQUIRED_FIELDS = {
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
}
RESOURCE_TOTAL_FIELDS = {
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
}
PROCESS_ROLES = {"simulation-runtime", "build-tool", "validation-harness", "other"}
RESOURCE_PHASES = {"warmup-or-preflight", "measured", "post-measurement"}


def validate_resource_sample_csv(path: Path, errors: list[str]) -> None:
    with path.open("r", encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        missing_fields = RESOURCE_SAMPLE_REQUIRED_FIELDS - set(reader.fieldnames or [])
        if missing_fields:
            errors.append(
                f"{path.name}: resource samples are missing required fields: "
                f"{', '.join(sorted(missing_fields))}."
            )
            return
        rows = list(reader)

    if not rows:
        errors.append(f"{path.name}: no process resource samples were recorded.")
        return

    sample_metadata: dict[int, dict[str, str]] = {}
    process_ids_by_sample: dict[int, set[int]] = defaultdict(set)
    process_rows_by_sample: dict[int, list[dict[str, str]]] = defaultdict(list)
    Counter()
    sample_fields = RESOURCE_TOTAL_FIELDS | {
        "elapsedNanoseconds",
        "phase",
        "processCount",
        "processTreeRssSampleComplete",
        "processTreeCpuSampleComplete",
    }
    for row in rows:
        try:
            sample_id = int(row["sampleId"])
            elapsed_nanoseconds = int(row["elapsedNanoseconds"])
            process_id = int(row["pid"])
            process_count = int(row["processCount"])
            if (
                sample_id < 1
                or elapsed_nanoseconds < 0
                or process_id <= 0
                or process_count < 1
            ):
                raise ValueError(
                    "sample identity, process count, PID, or elapsed time is out of range"
                )
            if row["processRole"] not in PROCESS_ROLES:
                raise ValueError(f"unknown process role {row['processRole']!r}")
            if row["phase"] not in RESOURCE_PHASES:
                raise ValueError(f"unknown resource phase {row['phase']!r}")
            for field in RESOURCE_TOTAL_FIELDS:
                value = int(row[field])
                if value < 0:
                    raise ValueError(f"{field} cannot be negative")
            for field in (
                "processTreeRssSampleComplete",
                "processTreeCpuSampleComplete",
            ):
                if row[field] not in {"True", "False", "true", "false"}:
                    raise ValueError(f"{field} must be a boolean")
            rss_complete = row["processTreeRssSampleComplete"].lower() == "true"
            cpu_complete = row["processTreeCpuSampleComplete"].lower() == "true"
            if rss_complete:
                rss_value = int(row["rssBytes"])
                if rss_value < 0:
                    raise ValueError(
                        "rssBytes cannot be negative in a complete RSS sample"
                    )
            if cpu_complete:
                cpu_value = int(row["cpuTimeNanoseconds"])
                if cpu_value < 0:
                    raise ValueError(
                        "cpuTimeNanoseconds cannot be negative in a complete CPU sample"
                    )
        except (KeyError, TypeError, ValueError) as error:
            errors.append(f"{path.name}: invalid resource sample row: {error}.")
            continue

        previous_metadata = sample_metadata.setdefault(
            sample_id, {field: row[field] for field in sample_fields}
        )
        if any(previous_metadata[field] != row[field] for field in sample_fields):
            errors.append(
                f"{path.name}: sample-level totals or metadata differ between process rows "
                f"for sample {sample_id}."
            )
        if process_id in process_ids_by_sample[sample_id]:
            errors.append(
                f"{path.name}: duplicate PID {process_id} in sample {sample_id}."
            )
        process_ids_by_sample[sample_id].add(process_id)
        process_rows_by_sample[sample_id].append(row)

    rss_by_role = {
        "simulation-runtime": "simulationRuntimeRssBytes",
        "build-tool": "buildToolRssBytes",
        "validation-harness": "validationHarnessRssBytes",
        "other": "otherProcessRssBytes",
    }
    cpu_by_role = {
        "simulation-runtime": "simulationRuntimeCpuTimeNanoseconds",
        "build-tool": "buildToolCpuTimeNanoseconds",
        "validation-harness": "validationHarnessCpuTimeNanoseconds",
        "other": "otherProcessCpuTimeNanoseconds",
    }
    for sample_id, process_rows in process_rows_by_sample.items():
        metadata = sample_metadata[sample_id]
        if len(process_rows) != int(metadata["processCount"]):
            errors.append(
                f"{path.name}: sample {sample_id} declares {metadata['processCount']} processes "
                f"but contains {len(process_rows)} process rows."
            )

        if metadata["processTreeRssSampleComplete"].lower() == "true":
            role_totals = {field: 0 for field in rss_by_role.values()}
            for row in process_rows:
                role_totals[rss_by_role[row["processRole"]]] += int(row["rssBytes"])
            if any(
                int(metadata[field]) != value for field, value in role_totals.items()
            ):
                errors.append(
                    f"{path.name}: per-process RSS does not reconcile with role totals "
                    f"for complete sample {sample_id}."
                )
            if int(metadata["aggregateProcessTreeRssBytes"]) != sum(
                role_totals.values()
            ):
                errors.append(
                    f"{path.name}: process-tree RSS does not reconcile with role totals "
                    f"for complete sample {sample_id}."
                )

        if metadata["processTreeCpuSampleComplete"].lower() == "true":
            role_totals = {field: 0 for field in cpu_by_role.values()}
            for row in process_rows:
                role_totals[cpu_by_role[row["processRole"]]] += int(
                    row["cpuTimeNanoseconds"]
                )
            if any(
                int(metadata[field]) != value for field, value in role_totals.items()
            ):
                errors.append(
                    f"{path.name}: per-process CPU time does not reconcile with role totals "
                    f"for complete sample {sample_id}."
                )
            if int(metadata["aggregateProcessTreeCpuTimeNanoseconds"]) != sum(
                role_totals.values()
            ):
                errors.append(
                    f"{path.name}: process-tree CPU time does not reconcile with role totals "
                    f"for complete sample {sample_id}."
                )


def unique_resource_samples(
    resource_rows: list[dict[str, str]],
) -> list[dict[str, str]]:
    samples_by_id: dict[int, dict[str, str]] = {}
    for row in resource_rows:
        try:
            samples_by_id[int(row["sampleId"])] = row
        except (KeyError, ValueError):
            continue
    return [samples_by_id[key] for key in sorted(samples_by_id)]


def peak_resource_value(samples: list[dict[str, str]], field: str) -> int | None:
    values = [
        int(sample[field]) for sample in samples if sample.get(field, "").isdigit()
    ]
    return max(values) if values else None


def mean_resource_value(samples: list[dict[str, str]], field: str) -> float | None:
    values = [
        int(sample[field]) for sample in samples if sample.get(field, "").isdigit()
    ]
    return statistics.mean(values) if values else None


def resource_counter_delta(samples: list[dict[str, str]], field: str) -> int | None:
    values = [
        int(sample[field]) for sample in samples if sample.get(field, "").isdigit()
    ]
    if len(values) < 2:
        return None
    return max(0, values[-1] - values[0])


def mean_resource_float(samples: list[dict[str, str]], field: str) -> float | None:
    values = []
    for sample in samples:
        try:
            value = float(sample.get(field, ""))
        except (TypeError, ValueError):
            continue
        if math.isfinite(value):
            values.append(value)
    return statistics.mean(values) if values else None


def summarize_process_resources(
    resource_rows: list[dict[str, str]],
) -> dict[str, int | float | None]:
    """Summarize only complete process-tree samples and keep cgroup data separate."""
    samples = unique_resource_samples(resource_rows)
    complete_rss_samples = [
        sample
        for sample in samples
        if sample.get("processTreeRssSampleComplete", "").lower() == "true"
    ]
    complete_cpu_samples = [
        sample
        for sample in samples
        if sample.get("processTreeCpuSampleComplete", "").lower() == "true"
    ]
    measured = [
        sample for sample in complete_rss_samples if sample.get("phase") == "measured"
    ]
    before_measurement = [
        sample
        for sample in complete_rss_samples
        if sample.get("phase") == "warmup-or-preflight"
    ]
    [sample for sample in complete_cpu_samples if sample.get("phase") == "measured"]
    measured_cgroup = [
        sample for sample in samples if sample.get("phase") == "measured"
    ]
    return {
        "resourceSampleCount": len(samples),
        "completeProcessTreeRssSampleCount": len(complete_rss_samples),
        "incompleteProcessTreeRssSampleCount": len(samples) - len(complete_rss_samples),
        "completeProcessTreeCpuSampleCount": len(complete_cpu_samples),
        "incompleteProcessTreeCpuSampleCount": len(samples) - len(complete_cpu_samples),
        "peakSimulationRuntimeRssBytesDuringMeasurement": peak_resource_value(
            measured, "simulationRuntimeRssBytes"
        ),
        "meanSimulationRuntimeRssBytesDuringMeasurement": mean_resource_value(
            measured, "simulationRuntimeRssBytes"
        ),
        "peakBuildToolRssBytes": peak_resource_value(
            complete_rss_samples, "buildToolRssBytes"
        ),
        "peakBuildToolRssBytesBeforeMeasurement": peak_resource_value(
            before_measurement, "buildToolRssBytes"
        ),
        "peakValidationHarnessRssBytesDuringMeasurement": peak_resource_value(
            measured, "validationHarnessRssBytes"
        ),
        "peakOtherProcessRssBytesDuringMeasurement": peak_resource_value(
            measured, "otherProcessRssBytes"
        ),
        "peakAggregateProcessTreeRssBytes": peak_resource_value(
            complete_rss_samples, "aggregateProcessTreeRssBytes"
        ),
        "peakAggregateProcessTreeRssBytesDuringMeasurement": peak_resource_value(
            measured, "aggregateProcessTreeRssBytes"
        ),
        "meanAggregateProcessTreeRssBytesDuringMeasurement": mean_resource_value(
            measured, "aggregateProcessTreeRssBytes"
        ),
        "peakCgroupMemoryCurrentBytesDuringMeasurement": peak_resource_value(
            measured_cgroup, "cgroupMemoryCurrentBytes"
        ),
        "cgroupMemoryLimitBytesDuringMeasurement": peak_resource_value(
            measured_cgroup, "cgroupMemoryLimitBytes"
        ),
        "cgroupCpuThrottledUsecDeltaDuringMeasurement": resource_counter_delta(
            measured_cgroup, "cgroupCpuThrottledUsec"
        ),
        "cgroupMemoryGuardEventDeltaDuringMeasurement": resource_counter_delta(
            measured_cgroup, "cgroupMemoryGuardEvents"
        ),
        "cgroupMemoryPressureAvg10PercentDuringMeasurement": mean_resource_float(
            measured_cgroup, "cgroupMemoryPressureAvg10Percent"
        ),
        "hostSwapInBytesDeltaDuringMeasurement": resource_counter_delta(
            measured_cgroup, "hostSwapInBytes"
        ),
        "hostSwapOutBytesDeltaDuringMeasurement": resource_counter_delta(
            measured_cgroup, "hostSwapOutBytes"
        ),
    }


def saturation_execution_policy_errors(
    config: dict[str, Any], snapshot: dict[str, Any]
) -> list[str]:
    """Require bounded, observable resource conditions before launching saturation work."""
    if "saturation" not in config.get("matrix", {}).get("modes", []):
        return []

    resources = config.get("resources", {})
    errors: list[str] = []
    max_rss = resources.get("maxAggregateRssBytes")
    if not isinstance(max_rss, int) or isinstance(max_rss, bool) or max_rss <= 0:
        errors.append("set a positive --max-aggregate-rss abort threshold")

    max_throttling = resources.get("maxCpuThrottledUsecDelta")
    if (
        not isinstance(max_throttling, int)
        or isinstance(max_throttling, bool)
        or max_throttling <= 0
    ):
        errors.append("set a positive --max-cpu-throttled-usec-delta abort threshold")

    cgroup = snapshot.get("cgroup", {})
    cgroup_status = cgroup.get("status") if isinstance(cgroup, dict) else None
    memory_limit = cgroup.get("memoryLimitBytes") if isinstance(cgroup, dict) else None
    memory_events = cgroup.get("memoryEvents") if isinstance(cgroup, dict) else None
    memory_guard_events = cgroup_memory_guard_event_total(memory_events)
    cpu_stats = cgroup.get("cpuStats", {}) if isinstance(cgroup, dict) else {}
    throttled_usec = (
        cpu_stats.get("throttled_usec") if isinstance(cpu_stats, dict) else None
    )
    if (
        cgroup_status != "readable"
        or not isinstance(memory_limit, int)
        or isinstance(memory_limit, bool)
        or memory_limit <= 0
    ):
        errors.append(
            "run saturation inside a readable cgroup/container with a finite memory limit"
        )
    if memory_guard_events is None:
        errors.append(
            "run saturation with readable cgroup memory OOM/limit-event counters"
        )
    if (
        not isinstance(throttled_usec, int)
        or isinstance(throttled_usec, bool)
        or throttled_usec < 0
    ):
        errors.append(
            "run saturation with a readable cgroup cpu.stat throttled_usec counter so the CPU-throttling abort threshold is enforceable"
        )
    if (
        cgroup_status == "readable"
        and isinstance(memory_limit, int)
        and not isinstance(memory_limit, bool)
        and memory_limit > 0
        and isinstance(max_rss, int)
        and not isinstance(max_rss, bool)
        and max_rss > 0
    ):
        host_limit = snapshot.get("hostMemoryTotalBytes")
        effective_limit = (
            min(memory_limit, host_limit)
            if isinstance(host_limit, int)
            and not isinstance(host_limit, bool)
            and host_limit > 0
            else memory_limit
        )
        configured_reserve = resources.get("applicationReserveBytes", 0)
        if (
            not isinstance(configured_reserve, int)
            or isinstance(configured_reserve, bool)
            or configured_reserve < 0
        ):
            errors.append(
                "resources.applicationReserveBytes must be a non-negative integer"
            )
        elif (
            max_rss
            + system_application_reserve_bytes(effective_limit, configured_reserve)
            > effective_limit
        ):
            errors.append(
                "the aggregate RSS abort threshold plus application reserve exceeds the finite cgroup memory limit"
            )
    return errors


def cpu_parallelism_policy_errors(
    config: dict[str, Any], snapshot: dict[str, Any]
) -> list[str]:
    """Require the declared CPU capacity before comparing benchmark slot widths."""
    minimum_cores = config.get("resources", {}).get("minimumCpuParallelismCores")
    if minimum_cores is None:
        return []

    estimated_cores = snapshot.get("estimatedCpuParallelismCores")
    if estimated_cores is None:
        return [
            "process CPU parallelism could not be estimated from affinity and the visible cgroup quota"
        ]
    if estimated_cores < minimum_cores:
        return [
            (
                f"benchmark requires at least {minimum_cores} available CPU core(s), "
                f"but affinity and the visible cgroup quota indicate approximately {estimated_cores:g}"
            )
        ]
    return []


def maximum_concurrent_trials_for(
    workload: dict[str, Any], matrix: dict[str, Any]
) -> int | None:
    """Resolve a profile ceiling, inferring it from the historical slot ladder when absent."""
    configured = workload.get("maximumConcurrentTrials")
    if configured is not None:
        return (
            configured
            if isinstance(configured, int) and not isinstance(configured, bool)
            else None
        )
    slot_counts = matrix.get("trialSlotCounts")
    if (
        not isinstance(slot_counts, list)
        or not slot_counts
        or any(
            not isinstance(value, int) or isinstance(value, bool)
            for value in slot_counts
        )
    ):
        return None
    return max(slot_counts)


def memory_capacity_admitted_by_budget(
    usable_memory_budget_bytes: int,
    shared_runtime_memory_bytes: int,
    marginal_additional_slot_memory_bytes: int,
) -> int:
    """Apply the canonical one-runtime-plus-marginal-slots capacity formula."""
    if (
        shared_runtime_memory_bytes <= 0
        or usable_memory_budget_bytes < shared_runtime_memory_bytes
        or marginal_additional_slot_memory_bytes <= 0
    ):
        return 0
    return (
        1
        + (usable_memory_budget_bytes - shared_runtime_memory_bytes)
        // marginal_additional_slot_memory_bytes
    )


def native_overhead_budget_bytes(
    heap_bytes: int,
    configured_minimum_bytes: int = 0,
    resource_policy: dict[str, Any] | None = None,
) -> int:
    """Match the runtime's heap-proportional native allowance, with an optional stricter campaign floor."""
    policy = resource_policy or load_resource_policy()
    memory_envelope = policy["memoryEnvelope"]
    return max(
        heap_bytes // memory_envelope["nativeOverheadDivisor"],
        memory_envelope["minimumNativeOverheadMiB"] * BYTES_PER_MEBIBYTE,
        configured_minimum_bytes,
    )


def system_application_reserve_bytes(
    memory_limit_bytes: int,
    configured_minimum_bytes: int = 0,
    resource_policy: dict[str, Any] | None = None,
) -> int:
    """Use the same proportional/minimum reserve as Rust, never below the campaign override."""
    policy = resource_policy or load_resource_policy()
    memory_envelope = policy["memoryEnvelope"]
    return max(
        memory_limit_bytes // memory_envelope["systemApplicationReserveDivisor"],
        memory_envelope["minimumSystemApplicationReserveMiB"] * BYTES_PER_MEBIBYTE,
        configured_minimum_bytes,
    )


def planned_resource_budget(
    config: dict[str, Any],
    trial_slot_count: int,
    snapshot: dict[str, Any],
    *,
    allow_calibrated_override: bool = True,
) -> dict[str, Any]:
    memory = config["resources"]
    runtime = config["runtime"]
    heap = int(runtime["heapBytes"])
    resource_policy = load_resource_policy()
    maximum_slot_capacity = resource_policy["capacityModel"]["runtimeRepresentation"][
        "maximumSlotCapacity"
    ]
    if (
        not isinstance(trial_slot_count, int)
        or isinstance(trial_slot_count, bool)
        or trial_slot_count < 1
        or trial_slot_count > maximum_slot_capacity
    ):
        raise ValidationError(
            f"trialSlotCount must be between one and the runtime representation limit ({maximum_slot_capacity})."
        )
    calibrated_budget_name = resource_policy["trialSlotAdmission"][
        "calibratedMemoryBudgetEnvironmentVariable"
    ]
    calibrated_budget_value = (
        os.environ.get(calibrated_budget_name) if allow_calibrated_override else None
    )
    calibrated_budget_mib = None
    if calibrated_budget_value is not None and re.fullmatch(
        r"[0-9]+", calibrated_budget_value
    ):
        parsed_budget_mib = int(calibrated_budget_value)
        if 0 < parsed_budget_mib <= ((1 << 64) - 1) // BYTES_PER_MEBIBYTE:
            calibrated_budget_mib = parsed_budget_mib

    effective_memory_limit = snapshot.get("effectiveMemoryLimitBytes")
    if (
        not isinstance(effective_memory_limit, int)
        or isinstance(effective_memory_limit, bool)
        or effective_memory_limit <= 0
    ):
        raise ValidationError("Cannot start: the effective memory limit is unknown.")
    overhead = native_overhead_budget_bytes(
        heap, int(memory["nativeOverheadPerJvmBytes"]), resource_policy
    )
    reserve = system_application_reserve_bytes(
        effective_memory_limit, int(memory["applicationReserveBytes"]), resource_policy
    )
    planned_runtime_bytes = heap + overhead
    if calibrated_budget_mib is None:
        # No calibration: budget each additional logical slot as another whole JVM envelope.
        marginal_trial_slot_bytes = planned_runtime_bytes
        marginal_budget_source = "conservative_runtime_envelope"
    else:
        marginal_trial_slot_bytes = calibrated_budget_mib * BYTES_PER_MEBIBYTE
        marginal_budget_source = "campaign_calibration"

    planned_additional_trial_bytes = marginal_trial_slot_bytes * max(
        0, trial_slot_count - 1
    )
    planned_total = planned_runtime_bytes + planned_additional_trial_bytes + reserve
    minimum_available = int(memory["minimumAvailableMemoryBytes"])
    available = snapshot.get("effectiveMemoryAvailableBytes")
    if available is not None and (
        not isinstance(available, int)
        or isinstance(available, bool)
        or available < 0
        or available > (1 << 64) - 1
    ):
        raise ValidationError(
            "The effective available-memory sample must be a non-negative u64 integer or unknown."
        )
    if available is None:
        if memory.get("requireKnownEffectiveMemoryLimit", True):
            raise ValidationError(
                "Cannot start: neither host nor cgroup available memory is known."
            )
        # Match Rust's conservative unknown-memory source: do not infer that a
        # larger Trial pool is safe merely because the campaign permits missing telemetry.
        memory_supported_capacity = resource_policy["trialSlotAdmission"][
            "unknownMemoryLimitFallbackCapacity"
        ]
    else:
        memory_supported_capacity = memory_capacity_admitted_by_budget(
            max(0, available - reserve - minimum_available),
            planned_runtime_bytes,
            marginal_trial_slot_bytes,
        )
    if (
        memory_supported_capacity is not None
        and trial_slot_count > memory_supported_capacity
    ):
        raise ValidationError(
            f"Memory preflight refused the one-JVM point with {trial_slot_count} Trial slot(s): "
            f"the shared resource policy admits at most {memory_supported_capacity} "
            f"slot(s) from {available} B available after reserving {reserve} B."
        )
    if available is not None and available - planned_total < minimum_available:
        raise ValidationError(
            f"Memory preflight refused the one-JVM point with {trial_slot_count} Trial slot(s): "
            "the runtime, marginal-slot budget, and application reserve would leave "
            "less than the configured minimum available memory."
        )
    return {
        "runtimeProcessCount": 1,
        "trialSlotCount": trial_slot_count,
        "effectiveMemoryLimitBytes": effective_memory_limit,
        "effectiveAvailableMemoryBytes": available,
        "heapBytes": heap,
        "nativeOverheadBytes": overhead,
        "plannedRuntimeMemoryBytes": planned_runtime_bytes,
        "perAdditionalTrialSlotBytes": marginal_trial_slot_bytes,
        "perAdditionalTrialSlotBudgetSource": marginal_budget_source,
        "memorySupportedSlotCapacity": memory_supported_capacity,
        "plannedAdditionalTrialMemoryBytes": planned_additional_trial_bytes,
        "applicationReserveBytes": reserve,
        "plannedTotalBytes": planned_total,
        "remainingAvailableMemoryBytes": None
        if available is None
        else max(0, available - planned_total),
        "minimumAvailableMemoryBytes": minimum_available,
        "requireKnownEffectiveMemoryLimit": memory.get(
            "requireKnownEffectiveMemoryLimit", True
        ),
    }


def ensure_campaign_config(
    config: dict[str, Any], *, require_complete_workload_matrix: bool = True
) -> None:
    if not isinstance(config, dict):
        raise ValidationError("Campaign configuration must be an object.")
    required = ["campaign", "workloads", "matrix", "runtime", "resources"]
    missing = [key for key in required if key not in config]
    if missing:
        raise ValidationError(
            f"Campaign configuration is missing: {', '.join(missing)}"
        )
    for section_name in ("campaign", "matrix", "runtime", "resources"):
        if not isinstance(config[section_name], dict):
            raise ValidationError(
                f"Campaign configuration {section_name} section must be an object."
            )
    campaign = config["campaign"]
    matrix = config["matrix"]
    runtime = config["runtime"]
    resources = config["resources"]
    if not isinstance(campaign.get("id"), str) or not campaign["id"].strip():
        raise ValidationError("campaign.id must be a non-empty string.")
    if not isinstance(config["workloads"], list) or not config["workloads"]:
        raise ValidationError("workloads must contain at least one workload profile.")
    workload_ids = [
        item.get("id") for item in config["workloads"] if isinstance(item, dict)
    ]
    if len(workload_ids) != len(config["workloads"]) or len(workload_ids) != len(
        set(workload_ids)
    ):
        raise ValidationError("workloads must contain unique workload IDs.")

    expected_agent_pairs = {
        ("Random", "Random"),
        ("Random", "UCT"),
        ("UCT", "Random"),
        ("UCT", "UCT"),
    }
    calibration_policy = load_resource_policy()["memoryCalibration"]
    required_memory_calibration_kinds = set(calibration_policy["requiredWorkloadKinds"])
    agent_kind_map = calibration_policy["agentKindMap"]
    workload_kind_precedence = calibration_policy["workloadKindPrecedence"]
    observed_profiles: dict[str, set[tuple[str, str]]] = defaultdict(set)
    for workload in config["workloads"]:
        workload_id = workload["id"]
        status = workload.get("status")
        if status not in {"prepared", "verified"}:
            raise ValidationError(
                f"Workload {workload_id} status must be prepared or verified; unrecognized states are unsafe."
            )
        policy = workload.get("concurrencyPolicy", "exclusive")
        if not isinstance(policy, str) or policy not in {
            "exclusive",
            "bounded-concurrent",
        }:
            raise ValidationError(
                f"Workload {workload_id} concurrencyPolicy must be exclusive or bounded-concurrent."
            )
        maximum_concurrent_trials = maximum_concurrent_trials_for(workload, matrix)
        if (
            not isinstance(maximum_concurrent_trials, int)
            or isinstance(maximum_concurrent_trials, bool)
            or maximum_concurrent_trials < 1
        ):
            raise ValidationError(
                f"Workload {workload_id} maximumConcurrentTrials must be a positive integer."
            )
        if (policy == "exclusive") != (maximum_concurrent_trials == 1):
            raise ValidationError(
                f"Workload {workload_id} maximumConcurrentTrials must be one for exclusive workloads and greater than one for bounded-concurrent workloads."
            )
        memory_calibration_kinds = workload.get("memoryCalibrationKinds")
        assignment_records = workload.get("assignments")
        observed_agent_kinds = {
            agent_kind_map[assignment["registeredAgentName"]]
            for assignment in (
                assignment_records if isinstance(assignment_records, list) else []
            )
            if isinstance(assignment, dict)
            and assignment.get("registeredAgentName") in agent_kind_map
        }
        expected_memory_kind = next(
            (kind for kind in workload_kind_precedence if kind in observed_agent_kinds),
            None,
        )
        expected_memory_calibration_kinds = (
            [expected_memory_kind] if expected_memory_kind is not None else []
        )
        if require_complete_workload_matrix and (
            not isinstance(memory_calibration_kinds, list)
            or not memory_calibration_kinds
            or any(
                not isinstance(kind, str)
                or kind not in required_memory_calibration_kinds
                for kind in memory_calibration_kinds
            )
            or len(memory_calibration_kinds) != len(set(memory_calibration_kinds))
            or sorted(memory_calibration_kinds) != expected_memory_calibration_kinds
        ):
            raise ValidationError(
                f"Workload {workload_id} memoryCalibrationKinds must match the shared policy's registered-agent mapping."
            )
        roles = workload.get("roles")
        if (
            not isinstance(roles, list)
            or not roles
            or any(not isinstance(role, str) or not role.strip() for role in roles)
        ):
            raise ValidationError(
                f"Workload {workload_id} roles must be a non-empty list of names."
            )
        review = workload.get("review")
        if not isinstance(review, str) or not review.strip():
            raise ValidationError(
                f"Workload {workload_id} must include a non-empty review note."
            )
        if (
            not isinstance(workload.get("gameName"), str)
            or not workload["gameName"].strip()
        ):
            raise ValidationError(f"Workload {workload_id} must declare gameName.")
        if workload["gameName"] not in {"Tic-Tac-Toe", "Connect Four"}:
            raise ValidationError(
                f"Workload {workload_id} references an unreviewed benchmark game."
            )
        if (
            not isinstance(workload.get("sourcePath"), str)
            or not workload["sourcePath"].strip()
        ):
            raise ValidationError(f"Workload {workload_id} must declare sourcePath.")
        if not re.fullmatch(r"[0-9a-f]{64}", str(workload.get("sourceSha256", ""))):
            raise ValidationError(
                f"Workload {workload_id} must declare a lowercase SHA-256 source fingerprint."
            )
        if workload.get("ludiiVersion") != runtime.get("ludiiVersion"):
            raise ValidationError(
                f"Workload {workload_id} Ludii version must match runtime.ludiiVersion."
            )
        if not re.fullmatch(r"[0-9a-f]{64}", str(workload.get("ludiiJarSha256", ""))):
            raise ValidationError(
                f"Workload {workload_id} must declare a Ludii JAR SHA-256 fingerprint."
            )
        max_turns = workload.get("maxTurnsPerPlayer")
        if (
            not isinstance(max_turns, int)
            or isinstance(max_turns, bool)
            or max_turns < 1
        ):
            raise ValidationError(
                f"Workload {workload_id} maxTurnsPerPlayer must be positive."
            )
        maximum_moves = workload.get("maxPossibleMoves")
        if (
            not isinstance(maximum_moves, int)
            or isinstance(maximum_moves, bool)
            or maximum_moves < 1
        ):
            raise ValidationError(
                f"Workload {workload_id} maxPossibleMoves must be positive."
            )
        if workload.get("gameRandomnessSeedability") not in {
            "guaranteed",
            "partial",
            "notGuaranteed",
        }:
            raise ValidationError(
                f"Workload {workload_id} must declare a recognized game seedability state."
            )
        if (
            not isinstance(workload.get("gameRandomnessDetails"), list)
            or not workload["gameRandomnessDetails"]
        ):
            raise ValidationError(
                f"Workload {workload_id} must explain game randomness and seedability."
            )
        selections = workload.get("optionSelections")
        if not isinstance(selections, list) or any(
            not isinstance(selection, dict)
            or not isinstance(selection.get("nameOfOption"), str)
            or not selection["nameOfOption"].strip()
            or not isinstance(selection.get("nameOfItem"), str)
            or not selection["nameOfItem"].strip()
            for selection in selections
        ):
            raise ValidationError(
                f"Workload {workload_id} optionSelections must be valid Option–Item pairs."
            )
        if workload["gameName"] == "Connect Four":
            if selections != [{"nameOfOption": "Modelisation", "nameOfItem": "1D"}]:
                raise ValidationError(
                    f"Workload {workload_id} must run Connect Four with Modelisation/1D exactly."
                )
            if max_turns != 21 or maximum_moves != 42:
                raise ValidationError(
                    f"Workload {workload_id} Connect Four must use 21 turns per player and a 42-move bound."
                )
        elif selections or max_turns != 5 or maximum_moves != 10:
            raise ValidationError(
                f"Workload {workload_id} Tic-Tac-Toe must use the default configuration, five turns per player, and a ten-step bound including a possible forced Pass."
            )

        assignments = workload.get("assignments")
        if not isinstance(assignments, list) or len(assignments) != 2:
            raise ValidationError(
                f"Workload {workload_id} must declare exactly two player assignments."
            )
        ordered_assignments = sorted(
            assignments,
            key=lambda assignment: (
                assignment.get("numberOfPlayer", -1)
                if isinstance(assignment, dict)
                else -1
            ),
        )
        if [assignment.get("numberOfPlayer") for assignment in ordered_assignments] != [
            1,
            2,
        ]:
            raise ValidationError(
                f"Workload {workload_id} assignments must cover players one and two exactly once."
            )
        pair: list[str] = []
        for assignment in ordered_assignments:
            agent_name = assignment.get("registeredAgentName")
            if agent_name not in {"Random", "UCT"}:
                raise ValidationError(
                    f"Workload {workload_id} uses an unreviewed agent {agent_name!r}."
                )
            pair.append(agent_name)
            agent_configuration = assignment.get("configuration")
            defaults = assignment.get("defaults")
            if not isinstance(agent_configuration, dict) or not isinstance(
                defaults, dict
            ):
                raise ValidationError(
                    f"Workload {workload_id} agent configurations and defaults must be objects."
                )
            expected_defaults = {
                "maxSecondsPerMove": 1.0,
                "maxIterationsPerMove": -1,
                "maxSearchDepthPerMove": -1,
                "leniency": 0.0,
            }
            if defaults != expected_defaults:
                raise ValidationError(
                    f"Workload {workload_id} must pin the inspected Ludii Random/UCT defaults."
                )
            if assignment.get("seedability") not in {
                "guaranteed",
                "partial",
                "notGuaranteed",
            }:
                raise ValidationError(
                    f"Workload {workload_id} agent {agent_name} must declare seedability."
                )
            if (
                not isinstance(assignment.get("randomnessDetails"), list)
                or not assignment["randomnessDetails"]
            ):
                raise ValidationError(
                    f"Workload {workload_id} agent {agent_name} must explain randomness."
                )
            if agent_name == "Random":
                if any(value is not None for value in agent_configuration.values()):
                    raise ValidationError(
                        f"Workload {workload_id} Random assignments must use inspected defaults."
                    )
            else:
                seconds = agent_configuration.get("maxSecondsPerMove")
                iterations = agent_configuration.get("maxIterationsPerMove")
                if (
                    not isinstance(seconds, (int, float))
                    or isinstance(seconds, bool)
                    or seconds <= 0
                    or not isinstance(iterations, int)
                    or isinstance(iterations, bool)
                    or iterations <= 0
                    or agent_configuration.get("maxSearchDepthPerMove") is not None
                    or agent_configuration.get("leniency") is not None
                ):
                    raise ValidationError(
                        f"Workload {workload_id} UCT limits must be positive and depth/leniency unset."
                    )
                if assignment["seedability"] != "notGuaranteed":
                    raise ValidationError(
                        f"Workload {workload_id} UCT agent decisions must be marked notGuaranteed."
                    )
        profile_pair = (pair[0], pair[1])
        if profile_pair in observed_profiles[workload["gameName"]]:
            raise ValidationError(
                f"Duplicate benchmark game/agent matchup for {workload['gameName']}: {profile_pair}."
            )
        observed_profiles[workload["gameName"]].add(profile_pair)
        uct_assignments = [
            assignment
            for assignment in ordered_assignments
            if assignment["registeredAgentName"] == "UCT"
        ]
        uct_profile = workload.get("uctSearchConfiguration")
        if uct_assignments:
            if not isinstance(uct_profile, dict) or uct_profile.get("numThreads") != 1:
                raise ValidationError(
                    f"Workload {workload_id} UCT profiles must pin the one-thread MCTS configuration."
                )
            if (
                uct_profile.get("implementationClass") != "search.mcts.MCTS"
                or uct_profile.get("selection") != "UCB1"
                or not math.isclose(
                    uct_profile.get("explorationConstant", 0),
                    math.sqrt(2),
                    rel_tol=1e-12,
                )
                or uct_profile.get("playout") != "RandomPlayout"
                or uct_profile.get("maximumRandomPlayoutMoves") != 200
                or uct_profile.get("backpropagation") != "MonteCarloBackprop"
                or uct_profile.get("moveSelection") != "RobustChild"
                or uct_profile.get("treeReuse") is not True
            ):
                raise ValidationError(
                    f"Workload {workload_id} UCT strategy metadata does not match the reviewed MCTS setup."
                )
            for assignment in uct_assignments:
                if (
                    uct_profile.get("maxIterationsPerMove")
                    != assignment["configuration"]["maxIterationsPerMove"]
                    or uct_profile.get("maxSecondsPerMove")
                    != assignment["configuration"]["maxSecondsPerMove"]
                    or uct_profile.get("maxSearchDepthPerMove")
                    != assignment["configuration"].get("maxSearchDepthPerMove")
                ):
                    raise ValidationError(
                        f"Workload {workload_id} UCT search metadata must match its agent limits."
                    )
        elif uct_profile is not None:
            raise ValidationError(
                f"Workload {workload_id} must not declare UCT metadata without a UCT agent."
            )

        approved_uct_profiles = workload.get("approvedUctSearchProfiles", [])
        if not isinstance(approved_uct_profiles, list):
            raise ValidationError(
                f"Workload {workload_id} approvedUctSearchProfiles must be an array."
            )
        if approved_uct_profiles and profile_pair != ("UCT", "UCT"):
            raise ValidationError(
                f"Workload {workload_id} may approve deeper search profiles only for UCT/UCT."
            )
        approved_profile_ids: set[str] = set()
        for approved_profile in approved_uct_profiles:
            if not isinstance(approved_profile, dict):
                raise ValidationError(
                    f"Workload {workload_id} approved UCT search profile entries must be objects."
                )
            approved_profile_id = approved_profile.get("profileId")
            settings = approved_profile.get("settings")
            if (
                not isinstance(approved_profile_id, str)
                or not re.fullmatch(
                    r"[A-Za-z0-9][A-Za-z0-9_-]{0,39}", approved_profile_id
                )
                or approved_profile_id in approved_profile_ids
            ):
                raise ValidationError(
                    f"Workload {workload_id} approved UCT profile IDs must be unique safe identifiers."
                )
            approved_profile_ids.add(approved_profile_id)
            if not isinstance(settings, dict) or set(settings) != {
                "maxSecondsPerMove",
                "maxIterationsPerMove",
                "maxSearchDepthPerMove",
            }:
                raise ValidationError(
                    f"Workload {workload_id} approved UCT profile {approved_profile_id} must declare exactly the three search-limit settings."
                )
            seconds = settings["maxSecondsPerMove"]
            iterations = settings["maxIterationsPerMove"]
            depth = settings["maxSearchDepthPerMove"]
            baseline = workload["uctSearchConfiguration"]
            if (
                not isinstance(seconds, (int, float))
                or isinstance(seconds, bool)
                or not math.isfinite(float(seconds))
                or seconds <= 0
                or not isinstance(iterations, int)
                or isinstance(iterations, bool)
                or not 1 <= iterations <= (1 << 31) - 1
                or (
                    depth is not None
                    and (
                        not isinstance(depth, int)
                        or isinstance(depth, bool)
                        or not 1 <= depth <= (1 << 31) - 1
                    )
                )
                or seconds < baseline["maxSecondsPerMove"]
                or iterations < baseline["maxIterationsPerMove"]
                or (
                    seconds == baseline["maxSecondsPerMove"]
                    and iterations == baseline["maxIterationsPerMove"]
                )
            ):
                raise ValidationError(
                    f"Workload {workload_id} approved UCT profile {approved_profile_id} must use finite positive limits within the Kotlin/Rust integer range and increase the catalogue search budget."
                )

        candidate_uct_profiles = workload.get("candidateUctSearchProfiles", [])
        if not isinstance(candidate_uct_profiles, list):
            raise ValidationError(
                f"Workload {workload_id} candidateUctSearchProfiles must be an array."
            )
        if candidate_uct_profiles and profile_pair != ("UCT", "UCT"):
            raise ValidationError(
                f"Workload {workload_id} may register experimental search candidates only for UCT/UCT."
            )
        candidate_profile_ids: set[str] = set()
        for candidate_profile in candidate_uct_profiles:
            if not isinstance(candidate_profile, dict):
                raise ValidationError(
                    f"Workload {workload_id} candidate UCT search profile entries must be objects."
                )
            candidate_profile_id = candidate_profile.get("profileId")
            settings = candidate_profile.get("settings")
            if (
                not isinstance(candidate_profile_id, str)
                or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,39}", candidate_profile_id)
                or candidate_profile_id in candidate_profile_ids
            ):
                raise ValidationError(
                    f"Workload {workload_id} candidate UCT profile IDs must be unique safe identifiers."
                )
            candidate_profile_ids.add(candidate_profile_id)
            if candidate_profile_id in approved_profile_ids:
                raise ValidationError(
                    f"Workload {workload_id} UCT profile {candidate_profile_id} cannot be both experimental and production-approved."
                )
            if not isinstance(settings, dict) or set(settings) != {
                "maxSecondsPerMove", "maxIterationsPerMove", "maxSearchDepthPerMove"
            }:
                raise ValidationError(
                    f"Workload {workload_id} candidate UCT profile {candidate_profile_id} must declare exactly the three search-limit settings."
                )
            seconds = settings["maxSecondsPerMove"]
            iterations = settings["maxIterationsPerMove"]
            depth = settings["maxSearchDepthPerMove"]
            baseline = workload.get("uctSearchConfiguration", {})
            if (
                not isinstance(seconds, (int, float))
                or isinstance(seconds, bool)
                or not math.isfinite(float(seconds))
                or seconds <= 0
                or not isinstance(iterations, int)
                or isinstance(iterations, bool)
                or not 1 <= iterations <= (1 << 31) - 1
                or (depth is not None and (not isinstance(depth, int) or isinstance(depth, bool) or not 1 <= depth <= (1 << 31) - 1))
                or seconds < baseline.get("maxSecondsPerMove", float("inf"))
                or iterations < baseline.get("maxIterationsPerMove", 1 << 31)
                or (seconds == baseline.get("maxSecondsPerMove") and iterations == baseline.get("maxIterationsPerMove"))
            ):
                raise ValidationError(
                    f"Workload {workload_id} candidate UCT profile {candidate_profile_id} must use finite positive limits within the Kotlin/Rust integer range and increase the catalogue search budget."
                )

    if require_complete_workload_matrix:
        expected_games = {"Tic-Tac-Toe", "Connect Four"}
        if set(observed_profiles) != expected_games or any(
            observed_profiles[game_name] != expected_agent_pairs
            for game_name in expected_games
        ):
            raise ValidationError(
                "benchmark must include every ordered Random/UCT seating for Tic-Tac-Toe and Connect Four."
            )
    if not isinstance(matrix.get("repetitions"), int) or matrix["repetitions"] < 1:
        raise ValidationError("matrix.repetitions must be at least one.")
    if (
        not isinstance(matrix.get("modes"), list)
        or not matrix["modes"]
        or not set(matrix["modes"]).issubset({"fixed-work", "saturation"})
    ):
        raise ValidationError("matrix.modes must contain fixed-work and/or saturation.")
    for name in ("fixedTrialCount", "trialsPerSlot"):
        if not isinstance(matrix.get(name), int) or matrix[name] < 1:
            raise ValidationError(f"matrix.{name} must be a positive integer.")
    if (
        not isinstance(runtime.get("runtimeLibraryDirectory"), str)
        or not runtime["runtimeLibraryDirectory"].strip()
    ):
        raise ValidationError(
            "runtime.runtimeLibraryDirectory must be a non-empty path."
        )
    slot_counts = matrix.get("trialSlotCounts")
    if (
        not isinstance(slot_counts, list)
        or not slot_counts
        or any(
            not isinstance(value, int) or isinstance(value, bool) or value < 1
            for value in slot_counts
        )
        or slot_counts != sorted(set(slot_counts))
    ):
        raise ValidationError(
            "matrix.trialSlotCounts must contain unique positive integers in increasing order."
        )
    if any(count > 1 for count in slot_counts) and 1 not in slot_counts:
        raise ValidationError(
            "matrix.trialSlotCounts must include the one-slot baseline when it includes multi-slot points."
        )
    if "saturation" in matrix["modes"] and require_complete_workload_matrix:
        if matrix["repetitions"] < 5:
            raise ValidationError(
                "sustained saturation campaigns require at least five independent repetitions."
            )
        duration = matrix.get("saturationMeasurementDurationSeconds")
        queued_trials_per_slot = matrix.get("saturationQueuedTrialsPerSlot")
        minimum_fraction = matrix.get("saturationMinimumDurationFraction")
        if not isinstance(duration, int) or isinstance(duration, bool) or duration < 60:
            raise ValidationError(
                "matrix.saturationMeasurementDurationSeconds must be at least 60 seconds for steady-state measurement."
            )
        if (
            not isinstance(queued_trials_per_slot, int)
            or isinstance(queued_trials_per_slot, bool)
            or queued_trials_per_slot < 1_000
        ):
            raise ValidationError(
                "matrix.saturationQueuedTrialsPerSlot must preload at least 1,000 queued Trials per requested slot."
            )
        warmup_trials = matrix.get(
            "saturationWarmupTrialCount", matrix.get("warmupTrialCount", 0)
        )
        if (
            not isinstance(warmup_trials, int)
            or isinstance(warmup_trials, bool)
            or warmup_trials < 1
        ):
            raise ValidationError(
                "matrix.saturationWarmupTrialCount must warm the runtime with at least one Trial."
            )
        if (
            not isinstance(minimum_fraction, (int, float))
            or isinstance(minimum_fraction, bool)
            or not math.isfinite(float(minimum_fraction))
            or not 0.5 <= float(minimum_fraction) <= 1.0
        ):
            raise ValidationError(
                "matrix.saturationMinimumDurationFraction must be between 0.5 and 1.0."
            )
        certification = matrix.get("concurrencyCertification")
        if not isinstance(certification, dict) or certification.get("status") not in {
            "pending",
            "passed",
        }:
            raise ValidationError(
                "matrix.concurrencyCertification.status must be pending or passed."
            )
        candidate_maximum = certification.get("maximumConcurrentTrials")
        if (
            not isinstance(candidate_maximum, int)
            or isinstance(candidate_maximum, bool)
            or candidate_maximum < 1
        ):
            raise ValidationError(
                "matrix.concurrencyCertification.maximumConcurrentTrials must be a positive integer."
            )
        if certification.get("status") == "passed" and (
            not isinstance(certification.get("evidenceDescription"), str)
            or not certification["evidenceDescription"].strip()
            or not isinstance(certification.get("testedAt"), str)
            or not certification["testedAt"].strip()
        ):
            raise ValidationError(
                "passed concurrency certification requires evidenceDescription and testedAt."
            )
    if runtime.get("profilingMode", "unprofiled") not in {
        "unprofiled",
        "jfr",
        "nmt",
        "jfr+nmt",
    }:
        raise ValidationError(
            "runtime.profilingMode must be unprofiled, jfr, nmt, or jfr+nmt."
        )
    minimum_cpu_cores = resources.get("minimumCpuParallelismCores")
    if minimum_cpu_cores is None and not require_complete_workload_matrix:
        # Historical campaigns predate the optional benchmark host-capacity guard. Their
        # immutable measurements can still be validated; this default is never used to
        # launch a new campaign from the canonical catalogue.
        pass
    elif (
        not isinstance(minimum_cpu_cores, int)
        or isinstance(minimum_cpu_cores, bool)
        or minimum_cpu_cores < 1
    ):
        raise ValidationError(
            "resources.minimumCpuParallelismCores must be a positive integer."
        )
    for name in (
        "applicationReserveBytes",
        "nativeOverheadPerJvmBytes",
        "minimumAvailableMemoryBytes",
    ):
        if (
            not isinstance(resources.get(name), int)
            or isinstance(resources.get(name), bool)
            or resources[name] < 0
        ):
            raise ValidationError(
                f"resources.{name} must be a non-negative integer byte count."
            )
    for name in ("maxAggregateRssBytes", "maxCpuThrottledUsecDelta"):
        value = resources.get(name)
        if value is not None and (
            not isinstance(value, int) or isinstance(value, bool) or value <= 0
        ):
            raise ValidationError(
                f"resources.{name} must be null or a positive integer."
            )


def load_saturation_search_profile(
    profile_path: Path, root: Path, workloads: list[dict[str, Any]]
) -> dict[str, Any]:
    """Load an explicitly classified production or experimental UCT search profile."""
    resolved_path = profile_path if profile_path.is_absolute() else root / profile_path
    profile = load_json(resolved_path)
    if not isinstance(profile, dict) or profile.get("schemaVersion") != 1:
        raise ValidationError(
            "UCT search profile must be a schemaVersion 1 JSON object."
        )
    profile_id = profile.get("profileId")
    source_description = profile.get("sourceDescription")
    profile_kind = profile.get("profileKind", "production")
    settings_by_workload = profile.get("settingsByWorkload")
    if not isinstance(profile_id, str) or not re.fullmatch(
        r"[A-Za-z0-9][A-Za-z0-9_-]{0,39}", profile_id
    ):
        raise ValidationError(
            "UCT search profile profileId must be a safe 1-40 character identifier."
        )
    if profile_kind not in {"production", "experimental"}:
        raise ValidationError(
            "UCT search profile profileKind must be 'production' or 'experimental'."
        )
    if not isinstance(source_description, str) or len(source_description.strip()) < 12:
        raise ValidationError(
            "UCT search profile sourceDescription must identify the profile's actual provenance."
        )
    if not isinstance(settings_by_workload, dict):
        raise ValidationError(
            "UCT search profile settingsByWorkload must be an object."
        )

    saturation_workloads = {
        workload["id"]: workload
        for workload in workloads
        if tuple(
            assignment.get("registeredAgentName")
            for assignment in sorted(
                workload.get("assignments", []),
                key=lambda assignment: assignment.get("numberOfPlayer", 0),
            )
        )
        == ("UCT", "UCT")
    }
    if not saturation_workloads:
        raise ValidationError(
            "The selected workload set contains no UCT/UCT profiles for saturation."
        )
    missing = sorted(set(saturation_workloads) - set(settings_by_workload))
    unknown = sorted(set(settings_by_workload) - set(saturation_workloads))
    if missing or unknown:
        details = []
        if missing:
            details.append(f"missing UCT/UCT workloads: {', '.join(missing)}")
        if unknown:
            details.append(f"unselected or non-UCT/UCT workloads: {', '.join(unknown)}")
        raise ValidationError(
            "UCT search profile workload coverage is invalid ("
            + "; ".join(details)
            + ")."
        )

    normalized_settings: dict[str, dict[str, Any]] = {}
    for workload_id, workload in saturation_workloads.items():
        settings = settings_by_workload[workload_id]
        seconds = (
            settings.get("maxSecondsPerMove") if isinstance(settings, dict) else None
        )
        iterations = (
            settings.get("maxIterationsPerMove") if isinstance(settings, dict) else None
        )
        search_depth = (
            settings.get("maxSearchDepthPerMove")
            if isinstance(settings, dict)
            else "missing"
        )
        if (
            not isinstance(seconds, (int, float))
            or isinstance(seconds, bool)
            or not math.isfinite(float(seconds))
            or seconds <= 0
            or not isinstance(iterations, int)
            or isinstance(iterations, bool)
            or iterations <= 0
            or (
                search_depth != "missing"
                and search_depth is not None
                and (
                    not isinstance(search_depth, int)
                    or isinstance(search_depth, bool)
                    or search_depth <= 0
                )
            )
            or search_depth == "missing"
        ):
            raise ValidationError(
                f"UCT search profile {workload_id} must declare positive maxSecondsPerMove/maxIterationsPerMove and maxSearchDepthPerMove as null or a positive integer."
            )
        baseline = workload.get("uctSearchConfiguration", {})
        baseline_seconds = baseline.get("maxSecondsPerMove")
        baseline_iterations = baseline.get("maxIterationsPerMove")
        if (
            not isinstance(baseline_seconds, (int, float))
            or not isinstance(baseline_iterations, int)
            or seconds < baseline_seconds
            or iterations < baseline_iterations
            or (seconds == baseline_seconds and iterations == baseline_iterations)
        ):
            raise ValidationError(
                f"UCT search profile {workload_id} must be at least as deep as its catalogue baseline and increase either the time or iteration budget."
            )
        if iterations > (1 << 31) - 1 or (
            search_depth is not None and search_depth > (1 << 31) - 1
        ):
            raise ValidationError(
                f"UCT search profile {workload_id} integer settings must fit the runtime's signed 32-bit configuration fields."
            )
        registry_field = (
            "candidateUctSearchProfiles"
            if profile_kind == "experimental"
            else "approvedUctSearchProfiles"
        )
        registered_profiles = workload.get(registry_field, [])
        explicitly_registered = any(
            isinstance(registered, dict)
            and registered.get("profileId") == profile_id
            and isinstance(registered.get("settings"), dict)
            and registered["settings"].get("maxSecondsPerMove") == float(seconds)
            and registered["settings"].get("maxIterationsPerMove") == iterations
            and registered["settings"].get("maxSearchDepthPerMove") == search_depth
            for registered in registered_profiles
        )
        if not explicitly_registered:
            classification = "experimental candidate" if profile_kind == "experimental" else "production-approved profile"
            raise ValidationError(
                f"UCT search profile {profile_id!r} for {workload_id} is not explicitly registered with identical settings in workload-catalogue.json {registry_field}; it cannot be used as a {classification}."
            )
        normalized_settings[workload_id] = {
            "maxSecondsPerMove": float(seconds),
            "maxIterationsPerMove": iterations,
            "maxSearchDepthPerMove": search_depth,
            "catalogueSearchConfiguration": {
                key: value
                for key, value in baseline.items()
                if key
                not in {
                    "maxSecondsPerMove",
                    "maxIterationsPerMove",
                    "maxSearchDepthPerMove",
                    "stopCondition",
                }
            },
        }

    return {
        "profileId": profile_id,
        "profileKind": profile_kind,
        "sourceDescription": source_description.strip(),
        "sourceFileName": resolved_path.name,
        "sourceSha256": sha256_file(resolved_path),
        "settingsByWorkload": normalized_settings,
    }


def workload_for_point(
    config: dict[str, Any], workload: dict[str, Any], point: dict[str, Any]
) -> dict[str, Any]:
    """Return the exact workload configuration used by a point, including deep UCT saturation overrides."""
    if point.get("mode") != "saturation":
        return workload
    profile = config.get("saturationSearchProfile")
    if not isinstance(profile, dict):
        return workload
    settings = profile.get("settingsByWorkload", {}).get(workload.get("id"))
    if not isinstance(settings, dict):
        return workload
    adjusted = json.loads(json.dumps(workload))
    for assignment in adjusted["assignments"]:
        if assignment["registeredAgentName"] == "UCT":
            assignment["configuration"]["maxSecondsPerMove"] = settings[
                "maxSecondsPerMove"
            ]
            assignment["configuration"]["maxIterationsPerMove"] = settings[
                "maxIterationsPerMove"
            ]
            assignment["configuration"]["maxSearchDepthPerMove"] = settings[
                "maxSearchDepthPerMove"
            ]
    adjusted["uctSearchConfiguration"]["maxSecondsPerMove"] = settings[
        "maxSecondsPerMove"
    ]
    adjusted["uctSearchConfiguration"]["maxIterationsPerMove"] = settings[
        "maxIterationsPerMove"
    ]
    adjusted["uctSearchConfiguration"]["maxSearchDepthPerMove"] = settings[
        "maxSearchDepthPerMove"
    ]
    depth_description = (
        "no explicit maximum search depth"
        if settings["maxSearchDepthPerMove"] is None
        else f"maximum search depth {settings['maxSearchDepthPerMove']}"
    )
    adjusted["uctSearchConfiguration"]["stopCondition"] = (
        "Each move stops after "
        f"{settings['maxIterationsPerMove']} completed iterations or "
        f"{settings['maxSecondsPerMove']:g} seconds, whichever comes first, with "
        f"{depth_description}."
    )
    return adjusted


def saturation_search_profile_errors(config: dict[str, Any]) -> list[str]:
    if "saturation" not in config.get("matrix", {}).get("modes", []):
        return []
    profile = config.get("saturationSearchProfile")
    if not isinstance(profile, dict):
        return [
            "saturation requires --uct-search-profile with an explicitly classified, catalogue-approved UCT/UCT search profile"
        ]
    selected_uct_workloads = {
        workload["id"]
        for workload in config.get("workloads", [])
        if tuple(
            assignment.get("registeredAgentName")
            for assignment in sorted(
                workload.get("assignments", []),
                key=lambda assignment: assignment.get("numberOfPlayer", 0),
            )
        )
        == ("UCT", "UCT")
    }
    configured = profile.get("settingsByWorkload")
    if not isinstance(configured, dict) or set(configured) != selected_uct_workloads:
        return [
            "the saturation UCT search profile must cover every selected UCT/UCT workload exactly"
        ]
    return []


def load_and_resolve_config(
    config_path: Path, root: Path, overrides: argparse.Namespace
) -> tuple[dict[str, Any], Path]:
    config = load_json(config_path)
    ensure_campaign_config(config)
    resolved = json.loads(json.dumps(config))
    for workload in resolved["workloads"]:
        source_path = (root / workload["sourcePath"]).resolve()
        if not source_path.is_file():
            raise ValidationError(
                f"Workload {workload['id']} source file does not exist: {source_path}"
            )
        source_bytes = (
            source_path.read_text(encoding="utf-8")
            .replace("\r\n", "\n")
            .replace("\r", "\n")
            .encode("utf-8")
        )
        if sha256_bytes(source_bytes) != workload["sourceSha256"]:
            raise ValidationError(
                f"Workload {workload['id']} source file does not match its pinned SHA-256."
            )
        workload["sourcePath"] = str(source_path)
    extension_value = getattr(overrides, "extend_campaign", None)
    extension_directory = Path(extension_value).resolve() if extension_value else None
    campaign_id_override = getattr(overrides, "campaign_id", None)
    if extension_directory is not None and campaign_id_override is not None:
        raise ValidationError(
            "--campaign-id cannot be combined with --extend-campaign."
        )
    if extension_directory is not None:
        extension_manifest_path = extension_directory / "campaign-manifest.json"
        if not extension_manifest_path.is_file():
            raise ValidationError(
                f"Campaign extension manifest does not exist: {extension_manifest_path}."
            )
        extension_manifest = validate_campaign_manifest_schema(
            load_json(extension_manifest_path)
        )
        extension_campaign_id = extension_manifest.get("campaignId")
        if (
            not isinstance(extension_campaign_id, str)
            or not re.fullmatch(
                r"[A-Za-z0-9][A-Za-z0-9_-]{0,79}", extension_campaign_id
            )
            or extension_directory.name != extension_campaign_id
        ):
            raise ValidationError(
                "--extend-campaign must point to a campaign directory whose name matches its safe campaignId."
            )
        resolved["campaign"]["id"] = extension_campaign_id
    if campaign_id_override is not None:
        if not isinstance(campaign_id_override, str) or not re.fullmatch(
            r"[A-Za-z0-9][A-Za-z0-9_-]{0,79}", campaign_id_override
        ):
            raise ValidationError(
                "--campaign-id must be a 1-80 character identifier beginning with a letter or digit and containing only letters, digits, hyphens, or underscores."
            )
        resolved["campaign"]["id"] = campaign_id_override

    runtime = resolved["runtime"]
    java_value = runtime["javaExecutable"]
    java_path = Path(java_value)
    runtime["javaExecutable"] = (
        str((root / java_path).resolve())
        if (
            not java_path.is_absolute()
            and ("/" in java_value or (root / java_path).exists())
        )
        else java_value
    )
    runtime["runtimeLibraryDirectory"] = (
        str((root / runtime["runtimeLibraryDirectory"]).resolve())
        if not Path(runtime["runtimeLibraryDirectory"]).is_absolute()
        else runtime["runtimeLibraryDirectory"]
    )
    runtime["cargoManifest"] = str((root / runtime["cargoManifest"]).resolve())
    runtime["repositoryRoot"] = str(root.resolve())
    output_directory = Path(resolved["campaign"]["outputDirectory"])
    resolved["campaign"]["outputDirectory"] = str(
        output_directory.resolve()
        if output_directory.is_absolute()
        else (root / output_directory).resolve()
    )
    if extension_directory is not None:
        if overrides.output_dir:
            raise ValidationError(
                "--output-dir cannot be combined with --extend-campaign; the existing campaign directory determines the output path."
            )
        resolved["campaign"]["outputDirectory"] = str(extension_directory.parent)
    matrix = resolved["matrix"]
    if overrides.repetitions is not None:
        matrix["repetitions"] = overrides.repetitions
    if overrides.trials is not None:
        matrix["fixedTrialCount"] = overrides.trials
    if overrides.slots:
        try:
            requested = [int(value) for value in overrides.slots.split(",")]
        except ValueError as error:
            raise ValidationError(
                "--slots must be a comma-separated list of positive integers."
            ) from error
        if not requested or any(value < 1 for value in requested):
            raise ValidationError(
                "--slots must contain only positive Trial-slot counts."
            )
        if len(requested) != len(set(requested)):
            raise ValidationError(
                "--slots must not contain duplicate Trial-slot counts."
            )
        configured = set(matrix["trialSlotCounts"])
        unknown = sorted(set(requested) - configured)
        if unknown:
            raise ValidationError(
                f"Requested slot counts {unknown} are not in the configured ladder {matrix['trialSlotCounts']}."
            )
        if extension_directory is not None:
            # Keep the full configured ladder in the persisted campaign config. The
            # extension planner uses this selection only to append the requested points.
            overrides.extension_slot_counts = requested
        else:
            selected = set(requested)
            matrix["trialSlotCounts"] = [
                value for value in matrix["trialSlotCounts"] if value in selected
            ]
            if (
                any(value > 1 for value in matrix["trialSlotCounts"])
                and 1 not in matrix["trialSlotCounts"]
            ):
                raise ValidationError(
                    "--slots must include 1 when selecting multi-slot points so each workload has a paired baseline."
                )
    elif extension_directory is not None:
        raise ValidationError(
            "--extend-campaign requires --slots to select missing slot counts."
        )
    if overrides.workloads:
        selected = set(overrides.workloads.split(","))
        resolved["workloads"] = [
            item for item in resolved["workloads"] if item["id"] in selected
        ]
        if not resolved["workloads"]:
            raise ValidationError(
                "The requested workload filter selected no executable workload."
            )
    profile_value = getattr(overrides, "uct_search_profile", None)
    if profile_value:
        if "saturation" not in matrix["modes"]:
            raise ValidationError(
                "--uct-search-profile can only be used when saturation mode is selected."
            )
        resolved["saturationSearchProfile"] = load_saturation_search_profile(
            Path(profile_value), root, resolved["workloads"]
        )
        if campaign_id_override is None:
            suffix = resolved["saturationSearchProfile"]["profileId"]
            base_id = resolved["campaign"]["id"]
            resolved["campaign"]["id"] = f"{base_id[: 79 - len(suffix)]}-{suffix}"
    if overrides.output_dir:
        resolved["campaign"]["outputDirectory"] = str(
            (root / overrides.output_dir).resolve()
        )
    if overrides.run_label:
        resolved["campaign"]["label"] = overrides.run_label
    if overrides.heap:
        heap_bytes = parse_bytes(overrides.heap)
        resolved["runtime"]["heapBytes"] = heap_bytes
        resolved["runtime"]["jvmArguments"] = [
            arg for arg in runtime["jvmArguments"] if not arg.startswith("-Xmx")
        ]
        resolved["runtime"]["jvmArguments"].append(
            f"-Xmx{heap_bytes // (1024 * 1024)}m"
        )
    if getattr(overrides, "profiling_mode", None):
        resolved["runtime"]["profilingMode"] = overrides.profiling_mode
    if getattr(overrides, "jvm_arg", None):
        resolved["runtime"]["jvmArguments"].extend(overrides.jvm_arg)
    resource_overrides = {
        "application_reserve": "applicationReserveBytes",
        "native_overhead_per_jvm": "nativeOverheadPerJvmBytes",
        "minimum_available_memory": "minimumAvailableMemoryBytes",
        "max_aggregate_rss": "maxAggregateRssBytes",
        "max_cpu_throttled_usec_delta": "maxCpuThrottledUsecDelta",
    }
    for argument_name, config_name in resource_overrides.items():
        value = getattr(overrides, argument_name, None)
        if value is not None:
            resolved["resources"][config_name] = (
                parse_bytes(value)
                if argument_name != "max_cpu_throttled_usec_delta"
                else int(value)
            )
    if overrides.modes:
        selected_modes = set(overrides.modes.split(","))
        matrix["modes"] = [mode for mode in matrix["modes"] if mode in selected_modes]
        if not matrix["modes"]:
            raise ValidationError(
                "The requested mode filter selected no configured campaign mode."
            )
    return resolved, config_path.resolve()


def ensure_campaign_output_is_ignored(root: Path, output_directory: Path) -> None:
    """Keep generated campaign artifacts from dirtying the source checkout."""
    root = root.resolve()
    output_directory = output_directory.resolve()
    try:
        relative = output_directory.relative_to(root)
    except ValueError:
        return
    result = command_output(
        [
            "git",
            "check-ignore",
            "--quiet",
            "--no-index",
            "--",
            (relative / ".backend-validation-output-probe").as_posix(),
        ],
        root,
    )
    if not result["available"]:
        raise ValidationError(
            "Campaign output inside the repository must be ignored by .gitignore; "
            f"the configured directory is not ignored: {relative.as_posix()}. "
            "Choose an external --output-dir or add a specific ignore rule."
        )


def parse_bytes(value: str) -> int:
    match = re.fullmatch(r"\s*(\d+(?:\.\d+)?)\s*([kmgt]?i?b)?\s*", value, re.IGNORECASE)
    if not match:
        raise ValidationError(f"Invalid byte quantity: {value}")
    number = float(match.group(1))
    unit = (match.group(2) or "b").lower()
    factors = {
        "b": 1,
        "kb": 1000,
        "kib": 1024,
        "mb": 1000**2,
        "mib": 1024**2,
        "gb": 1000**3,
        "gib": 1024**3,
        "tb": 1000**4,
        "tib": 1024**4,
    }
    return int(number * factors[unit])


def expand_matrix(config: dict[str, Any]) -> list[dict[str, Any]]:
    points = []
    matrix = config["matrix"]
    configured_slots = matrix["trialSlotCounts"]
    for workload in config["workloads"]:
        concurrency_policy = workload.get("concurrencyPolicy", "exclusive")
        if concurrency_policy == "exclusive":
            if 1 not in configured_slots:
                raise ValidationError(
                    f"Exclusive workload {workload['id']} requires trialSlotCounts to include 1."
                )
            workload_slot_counts = [1]
        elif concurrency_policy == "bounded-concurrent":
            maximum_concurrent_trials = maximum_concurrent_trials_for(workload, matrix)
            if (
                not isinstance(maximum_concurrent_trials, int)
                or isinstance(maximum_concurrent_trials, bool)
                or maximum_concurrent_trials < 1
            ):
                raise ValidationError(
                    f"Workload {workload['id']} maximumConcurrentTrials must be a positive integer."
                )
            workload_slot_counts = [
                count
                for count in configured_slots
                if count <= maximum_concurrent_trials
            ]
            if not workload_slot_counts:
                continue
        else:
            raise ValidationError(
                f"Workload {workload['id']} has unsupported concurrencyPolicy {concurrency_policy!r}."
            )
        for mode in matrix["modes"]:
            mode_slot_counts = workload_slot_counts
            sustained_configuration = matrix.get("saturationMeasurementDurationSeconds")
            if mode == "saturation" and sustained_configuration is not None:
                assignments = workload.get("assignments", [])
                agent_pair = tuple(
                    assignment.get("registeredAgentName")
                    for assignment in sorted(
                        assignments,
                        key=lambda assignment: assignment.get("numberOfPlayer", 0),
                    )
                    if isinstance(assignment, dict)
                )
                # Saturation is a production-capacity experiment. Random and mixed
                # profiles remain fixed-work controls and never determine admission.
                if agent_pair != ("UCT", "UCT"):
                    continue
                saturation_ceiling = saturation_maximum_concurrent_trials_for(
                    workload, matrix
                )
                mode_slot_counts = [
                    count
                    for count in configured_slots
                    if isinstance(saturation_ceiling, int)
                    and count <= saturation_ceiling
                ]
                measured_count = int(matrix["saturationQueuedTrialsPerSlot"])
                warmup_count = int(
                    matrix.get(
                        "saturationWarmupTrialCount", matrix.get("warmupTrialCount", 0)
                    )
                )
            else:
                measured_count = int(matrix["fixedTrialCount"])
                warmup_count = int(matrix.get("warmupTrialCount", 0))
            for trial_slot_count in mode_slot_counts:
                if mode == "saturation" and sustained_configuration is not None:
                    # Keep the preloaded runway proportional to execution width.
                    # Otherwise a high-throughput slot configuration can consume
                    # the entire finite queue before the steady-state window ends.
                    point_measured_count = measured_count * trial_slot_count
                elif mode == "fixed-work":
                    point_measured_count = measured_count
                else:
                    point_measured_count = int(
                        matrix["trialsPerSlot"] * trial_slot_count
                    )
                for repetition in range(1, int(matrix["repetitions"]) + 1):
                    points.append(
                        {
                            "workloadId": workload["id"],
                            "mode": mode,
                            "runtimeProcessCount": 1,
                            "trialSlotCount": trial_slot_count,
                            "repetition": repetition,
                            "measuredTrialCount": point_measured_count,
                            "warmupTrialCount": warmup_count,
                            "targetMeasurementDurationSeconds": (
                                int(sustained_configuration)
                                if mode == "saturation"
                                and sustained_configuration is not None
                                else None
                            ),
                        }
                    )
    return points


def run_fingerprint(
    config: dict[str, Any],
    workload: dict[str, Any],
    point: dict[str, Any],
    java_version: str,
    jar_hash: str,
    workload_catalogue_fingerprint: str | None = None,
) -> str:
    relevant = {
        "schemaVersion": SCHEMA_VERSION,
        "campaignId": config["campaign"]["id"],
        "workload": workload,
        "point": point,
        "runtime": {
            "javaVersion": java_version,
            "ludiiVersion": config["runtime"]["ludiiVersion"],
            "jvmArguments": config["runtime"]["jvmArguments"],
            "jarSha256": jar_hash,
            "workloadCatalogueAndRuntimeJarsSha256": workload_catalogue_fingerprint,
        },
        "resources": config["resources"],
    }
    return sha256_bytes(canonical_json_bytes(relevant))


def build_driver_configuration(
    config: dict[str, Any],
    workload: dict[str, Any],
    point: dict[str, Any],
    run_directory: Path,
    run_id: str,
    java_version: str,
) -> dict[str, Any]:
    runtime = config["runtime"]
    effective_workload = workload_for_point(config, workload, point)
    profile_ceiling = (
        saturation_maximum_concurrent_trials_for(workload, config["matrix"])
        if point["mode"] == "saturation"
        else maximum_concurrent_trials_for(workload, config["matrix"])
    )
    return {
        "campaignId": config["campaign"]["id"],
        "runId": run_id,
        "runDirectory": str(run_directory.resolve()),
        "workload": {
            "id": workload["id"],
            "maximumConcurrentTrials": profile_ceiling,
            "sourcePath": effective_workload["sourcePath"],
            "sourceSha256": effective_workload["sourceSha256"],
            "maxTurnsPerPlayer": effective_workload["maxTurnsPerPlayer"],
            "maxPossibleMoves": effective_workload["maxPossibleMoves"],
            "gameRandomnessSeedability": effective_workload[
                "gameRandomnessSeedability"
            ],
            "optionSelections": effective_workload.get("optionSelections", []),
            "gameRandomnessDetails": effective_workload["gameRandomnessDetails"],
            "assignments": effective_workload["assignments"],
        },
        "countOfTrials": point["measuredTrialCount"],
        "warmupTrialCount": point["warmupTrialCount"],
        "trialSeeds": point["trialSeeds"],
        "warmupTrialSeeds": point["warmupTrialSeeds"],
        "mode": point["mode"],
        "saturationDurationSeconds": point.get("targetMeasurementDurationSeconds"),
        "saturationMinimumDurationFraction": config["matrix"].get(
            "saturationMinimumDurationFraction", 0.98
        ),
        "measurementStopFile": str(
            (run_directory / "measurement-stop.requested").resolve()
        ),
        "repetition": point["repetition"],
        "runtimeProcessCount": 1,
        "trialSlotCount": point["trialSlotCount"],
        "javaExecutable": runtime["javaExecutable"],
        "runtimeLibraryDirectory": runtime["runtimeLibraryDirectory"],
        "jvmArguments": runtime["jvmArguments"],
        "profilingMode": runtime.get("profilingMode", "unprofiled"),
        "expectedJavaVersion": java_version,
        "expectedLudiiVersion": runtime["ludiiVersion"],
        "abortFile": str((run_directory / "abort.requested").resolve()),
    }


def make_campaign_manifest(
    config: dict[str, Any], config_fingerprint: str, points: list[dict[str, Any]]
) -> dict[str, Any]:
    return {
        "schemaVersion": SCHEMA_VERSION,
        "campaignId": config["campaign"]["id"],
        "label": config["campaign"].get("label"),
        "status": "created",
        "configurationFingerprint": config_fingerprint,
        "createdAt": utc_now(),
        "updatedAt": utc_now(),
        "expectedPointCount": len(points),
        "attemptCount": 0,
        "resumeHistory": [],
        "seedPolicy": {
            "generator": "operating-system cryptographically secure random source",
            "representation": "signed 64-bit integer persisted on each Trial",
            "uniqueness": "each Simulation has distinct game seeds for all of its Trials",
            "applicationSimulations": "each newly persisted application Simulation receives its own OS-generated seed set; uniqueness is enforced within that Simulation, not globally",
            "comparisonPairing": "within each workload/mode/repetition, separate slot-count Simulations deliberately reuse the same warm-up seeds and corresponding measured-seed prefixes",
            "resume": "the campaign manifest persists the random seed plan so resumed points use their original seeds",
            "newCampaign": "a newly created campaign generates a fresh random seed plan",
            "replay": "the stored game seed controls Ludii Context RNG only and does not guarantee deterministic agent decisions or replay",
        },
        "saturationSearchProfile": config.get("saturationSearchProfile"),
        "saturationPlan": (
            {
                "measurementDurationSeconds": config["matrix"].get(
                    "saturationMeasurementDurationSeconds"
                ),
                "preloadedTrialCount": max(
                    (
                        int(point["measuredTrialCount"])
                        for point in points
                        if point["mode"] == "saturation"
                    ),
                    default=None,
                ),
                "preloadedTrialsPerSlot": config["matrix"].get(
                    "saturationQueuedTrialsPerSlot"
                ),
                "minimumDurationFraction": config["matrix"].get(
                    "saturationMinimumDurationFraction"
                ),
                "candidateSlotCounts": config["matrix"].get("trialSlotCounts", []),
                "eligibleSaturationSlotCounts": sorted(
                    {
                        point["trialSlotCount"]
                        for point in points
                        if point["mode"] == "saturation"
                    }
                ),
                "concurrencyCertification": config["matrix"].get(
                    "concurrencyCertification"
                ),
            }
            if "saturation" in config["matrix"].get("modes", [])
            else None
        ),
        "points": [
            {
                **point,
                "status": "pending",
                "attempts": 0,
                "runDirectory": None,
                "configurationFingerprint": None,
                "artifactHashes": {},
                "failure": None,
            }
            for point in points
        ],
    }


def find_validated_completed_run(
    run_directory: Path, expected_fingerprint: str
) -> bool:
    run_json = run_directory / "run.json"
    if not run_json.is_file():
        return False
    try:
        run = load_json(run_json)
        if (
            run.get("status") != "completed"
            or run.get("configurationFingerprint") != expected_fingerprint
        ):
            return False
        required = [
            run_directory / "driver-result.json",
            run_directory / "trials.csv",
            run_directory / "resources-50ms.csv",
        ]
        if not all(path.is_file() for path in required):
            return False
        recorded_hashes = run.get("artifactHashes")
        if not isinstance(
            recorded_hashes, dict
        ) or recorded_hashes != hash_run_artifacts(run_directory):
            return False
        validation = validate_run_artifacts(run_directory, run)
        return validation["eligibleForAnalysis"]
    except (ValidationError, OSError):
        return False


def flatten_runtime_identity(value: Any, prefix: str = "") -> dict[str, Any]:
    """Flatten a runtime identity into stable dotted field paths for diagnostics."""
    if isinstance(value, dict):
        flattened: dict[str, Any] = {}
        for key in sorted(value):
            child_prefix = f"{prefix}.{key}" if prefix else str(key)
            flattened.update(flatten_runtime_identity(value[key], child_prefix))
        return flattened
    return {prefix or "<root>": value}


def runtime_identity_differences(
    expected: dict[str, Any], actual: dict[str, Any]
) -> list[tuple[str, Any, Any]]:
    """Describe identity drift without weakening the runtime compatibility gate."""
    expected_fields = flatten_runtime_identity(expected)
    actual_fields = flatten_runtime_identity(actual)
    differences = []
    for field in sorted(set(expected_fields) | set(actual_fields)):
        expected_value = expected_fields.get(field, "<missing>")
        actual_value = actual_fields.get(field, "<missing>")
        if expected_value != actual_value:
            differences.append((field, expected_value, actual_value))
    return differences


def format_runtime_identity_differences(
    differences: list[tuple[str, Any, Any]], *, maximum_fields: int = 12
) -> str:
    """Format a concise, actionable list of changed runtime identity fields."""

    def render(value: Any) -> str:
        serialized = json.dumps(value, sort_keys=True, separators=(",", ":"))
        return serialized if len(serialized) <= 120 else serialized[:117] + "..."

    rendered = [
        f"{field}: baseline={render(expected)}, current={render(actual)}"
        for field, expected, actual in differences[:maximum_fields]
    ]
    remaining = len(differences) - len(rendered)
    if remaining > 0:
        rendered.append(f"... and {remaining} additional changed field(s)")
    return "; ".join(rendered) if rendered else "no field-level differences found"


def run_campaign(
    config: dict[str, Any],
    config_path: Path,
    dry_run: bool,
    no_resume: bool,
    stop_on_error: bool,
    extend_campaign_directory: Path | None = None,
    extension_slot_counts: list[int] | None = None,
) -> Path | None:
    root = Path(config["runtime"]["repositoryRoot"])
    output_root = Path(config["campaign"]["outputDirectory"])
    campaign_directory = (
        extend_campaign_directory.resolve()
        if extend_campaign_directory is not None
        else output_root / config["campaign"]["id"]
    )
    extension_manifest: dict[str, Any] | None = None
    extension_is_first_append = False
    if extend_campaign_directory is not None:
        if no_resume:
            raise ValidationError(
                "--no-resume cannot be combined with --extend-campaign."
            )
        if not extension_slot_counts:
            raise ValidationError(
                "Campaign extension requires one or more selected slot counts."
            )
        points, extension_manifest, extension_is_first_append = (
            prepare_campaign_extension(
                config, campaign_directory, extension_slot_counts
            )
        )
    else:
        points = expand_matrix(config)
    java_executable = Path(config["runtime"]["javaExecutable"])
    runtime_library_directory = Path(config["runtime"]["runtimeLibraryDirectory"])
    cargo_manifest = Path(config["runtime"]["cargoManifest"])
    ludii_jar = runtime_library_directory / "Ludii-1.3.14.jar"
    resource_snapshot = current_resource_snapshot()
    budgets: dict[int, dict[str, Any]] = {}
    active_slot_counts = sorted({point["trialSlotCount"] for point in points})
    for trial_slot_count in active_slot_counts:
        try:
            budgets[trial_slot_count] = {
                "status": "approved",
                **planned_resource_budget(
                    config,
                    trial_slot_count,
                    resource_snapshot,
                    allow_calibrated_override=(
                        "saturation" not in config["matrix"].get("modes", [])
                    ),
                ),
            }
        except ValidationError as error:
            if not dry_run:
                raise
            budgets[trial_slot_count] = {"status": "refused", "reason": str(error)}

    is_extension = extend_campaign_directory is not None
    memory_admission_signature = (
        extension_memory_admission_signature(
            budgets, extension_slot_counts or active_slot_counts
        )
        if is_extension
        else None
    )
    if is_extension and memory_admission_signature is not None:
        if extension_manifest is None or not extension_manifest.get("extensionHistory"):
            raise ValidationError(
                "Campaign extension has no persisted extension history."
            )
        recorded_signature = extension_manifest["extensionHistory"][-1].get(
            "memoryAdmission"
        )
        if extension_is_first_append:
            if recorded_signature is not None:
                raise ValidationError(
                    "New campaign extension unexpectedly contains a prior memory-admission signature."
                )
        elif recorded_signature != memory_admission_signature:
            raise ValidationError(
                "Memory-admission settings differ from the original extension. Keep the same "
                "VOLVELLE_TRIAL_SLOT_MEMORY_MIB value, JVM heap, native overhead, application "
                "reserve, and effective memory limit when resuming this campaign."
            )

    if dry_run:
        try:
            java_version = detect_java_version(java_executable)
        except ValidationError as error:
            java_version = f"not verified ({error})"
        environment = None
    else:
        ensure_campaign_output_is_ignored(root, output_root)
        if not runtime_library_directory.is_dir():
            raise ValidationError(
                f"Runtime distribution is missing: {runtime_library_directory}. Build it first with "
                "`cd ludii-service && ./gradlew :runtime:installDist`."
            )
        if not ludii_jar.is_file():
            raise ValidationError(
                f"Ludii runtime JAR is missing from the installed runtime distribution: {ludii_jar}"
            )
        workload_catalogue = verify_packaged_workload_catalogue(
            runtime_library_directory,
            root / "scripts" / "backend-validation" / "workload-catalogue.json",
        )
        if not cargo_manifest.is_file():
            raise ValidationError(
                f"Rust Cargo manifest does not exist: {cargo_manifest}"
            )
        java_version = detect_java_version(java_executable)
        environment = detect_environment(root, java_executable, ludii_jar, config)
        environment["runtime"]["workloadCatalogue"] = workload_catalogue

    print(f"Campaign: {config['campaign']['id']}")
    print(f"Output:   {campaign_directory}")
    print(f"Points:   {len(points)}")
    prepared_workloads = [
        item["id"] for item in config["workloads"] if item.get("status") != "verified"
    ]
    if prepared_workloads:
        print(
            "Workload verification gate: DRY-RUN ONLY — real execution is blocked until "
            "these profiles are reviewed and marked verified: "
            + ", ".join(sorted(prepared_workloads))
        )
    for workload in config["workloads"]:
        workload_points = [
            point["trialSlotCount"]
            for point in points
            if point["workloadId"] == workload["id"]
        ]
        if workload_points:
            print(
                f"  {workload['id']}: eligible slot counts "
                f"{sorted(set(workload_points))} (profile ceiling "
                f"{workload.get('maximumConcurrentTrials', 1)})"
            )
        else:
            print(
                f"  {workload['id']}: no points in the selected ladder "
                f"(profile ceiling {workload.get('maximumConcurrentTrials', 1)})"
            )
    saturation_points = [
        point for point in points if point["mode"] == "saturation"
    ]
    if saturation_points:
        queue_by_slots = {
            point["trialSlotCount"]: point["measuredTrialCount"]
            for point in saturation_points
        }
        print(
            "Saturation preload: "
            + ", ".join(
                f"{slots} slot(s)={count:,} Trials"
                for slots, count in sorted(queue_by_slots.items())
            )
        )
    print(f"Java:     {java_version}")
    estimated_cpu_cores = resource_snapshot.get("estimatedCpuParallelismCores")
    if estimated_cpu_cores is None:
        print("CPU:      estimated available parallelism unavailable")
    else:
        print(
            f"CPU:      approximately {estimated_cpu_cores:g} available core(s) from affinity and visible cgroup quota"
        )
    for trial_slot_count, budget in sorted(budgets.items()):
        if budget["status"] == "approved":
            print(
                f"  slots-{trial_slot_count}: APPROVED — one JVM, {trial_slot_count} Trial slot(s), planned {budget['plannedTotalBytes']:,} B"
            )
        else:
            print(f"  slots-{trial_slot_count}: REFUSED — {budget['reason']}")
    policy_errors = cpu_parallelism_policy_errors(config, resource_snapshot)
    policy_errors.extend(saturation_execution_policy_errors(config, resource_snapshot))
    policy_errors.extend(saturation_search_profile_errors(config))
    policy_errors.extend(
        budget["reason"]
        for budget in budgets.values()
        if budget.get("status") != "approved"
    )
    if policy_errors:
        print("Campaign execution policy: BLOCKED — " + "; ".join(policy_errors))
    else:
        print(
            "Campaign execution policy: APPROVED — CPU capacity and requested resource guards are satisfied"
        )
    if dry_run:
        for point in points:
            print("  " + json.dumps(point, sort_keys=True))
        print(
            "Architecture approval and runtime build artifacts: not required for dry-run; no workload was launched."
        )
        return None

    if policy_errors:
        raise ValidationError(
            "Campaign execution refused: " + "; ".join(policy_errors) + "."
        )

    approval = ensure_architecture_approval(root)
    output_root.mkdir(parents=True, exist_ok=True)
    workload_by_id = {item["id"]: item for item in config["workloads"]}
    source_hashes = {}
    for workload in config["workloads"]:
        source_path = Path(workload["sourcePath"])
        if not source_path.is_file():
            raise ValidationError(
                f"Workload source is missing for {workload['id']}: {source_path}"
            )
        normalized_hash = sha256_bytes(
            source_path.read_bytes().replace(b"\r\n", b"\n").replace(b"\r", b"\n")
        )
        if normalized_hash != workload["sourceSha256"]:
            raise ValidationError(
                f"Workload source hash mismatch for {workload['id']}."
            )
        source_hashes[workload["id"]] = normalized_hash

    config_hash = sha256_bytes(canonical_json_bytes(config))
    runtime_record = {
        "javaVersion": java_version,
        "ludiiJarSha256": environment["runtime"]["ludiiJarSha256"],
        "workloadCatalogue": workload_catalogue,
        "profilingMode": config["runtime"].get("profilingMode", "unprofiled"),
        "jvmArguments": config["runtime"]["jvmArguments"],
    }
    if is_extension:
        if extension_manifest is None:
            raise ValidationError(
                "Internal error: campaign extension manifest was not prepared."
            )
        manifest = extension_manifest
        if manifest.get("sourceHashes") != source_hashes:
            raise ValidationError(
                "Workload source hashes differ from the existing campaign; extension is refused."
            )
        recorded_runtime = manifest.get("runtime", {})
        if recorded_runtime != runtime_record:
            differences = runtime_identity_differences(
                recorded_runtime if isinstance(recorded_runtime, dict) else {},
                runtime_record,
            )
            details = format_runtime_identity_differences(differences)
            raise ValidationError(
                "Runtime identity differs from the existing campaign. "
                f"Changed fields: {details}. Rebuild or restore the exact original runtime; "
                "do not bypass this check because paired performance results require the same runtime."
            )
        if manifest.get("architectureApprovalCommit") != approval["architectureCommit"]:
            raise ValidationError(
                "Architecture approval commit differs from the existing campaign; extension is refused."
            )
        for entry in manifest["points"]:
            point_workload = workload_by_id.get(entry.get("workloadId"))
            if point_workload is None:
                raise ValidationError(
                    f"Existing campaign references unknown workload {entry.get('workloadId')!r}."
                )
            fingerprint_point = campaign_point_for_fingerprint(entry)
            expected_fingerprint = run_fingerprint(
                config,
                point_workload,
                fingerprint_point,
                java_version,
                environment["runtime"]["ludiiJarSha256"],
                sha256_bytes(canonical_json_bytes(workload_catalogue)),
            )
            recorded_fingerprint = entry.get("configurationFingerprint")
            if (
                recorded_fingerprint is not None
                and recorded_fingerprint != expected_fingerprint
            ):
                raise ValidationError(
                    "An existing campaign point fingerprint differs under the current runtime; extension is refused."
                )
        extension_history = manifest.get("extensionHistory", [])
        extension_number = len(extension_history)
        if extension_number < 1:
            raise ValidationError("Campaign extension history was not persisted.")
        if memory_admission_signature is None:
            raise ValidationError(
                "The campaign extension requires a successful shared resource-policy memory preflight."
            )
        recorded_signature = extension_history[-1].get("memoryAdmission")
        if (
            recorded_signature is not None
            and recorded_signature != memory_admission_signature
        ):
            raise ValidationError(
                "Memory-admission settings differ from the original extension; refusing to mix runs."
            )
        extension_history[-1]["memoryAdmission"] = memory_admission_signature
        extension_history[-1]["environmentFile"] = (
            f"extension-environment-{extension_number:02d}.json"
        )
        atomic_write_json(
            campaign_directory / extension_history[-1]["environmentFile"], environment
        )
        if extension_is_first_append:
            preserve_baseline_campaign_reports(
                campaign_directory, extension_history[-1]
            )
        manifest["updatedAt"] = utc_now()
        atomic_write_json(campaign_directory / "configuration.json", config)
        atomic_write_json(campaign_directory / "campaign-manifest.json", manifest)
    elif campaign_directory.exists():
        manifest_path = campaign_directory / "campaign-manifest.json"
        if no_resume:
            raise ValidationError(
                f"Campaign directory already exists; refusing to overwrite: {campaign_directory}"
            )
        if not manifest_path.is_file():
            raise ValidationError(
                f"Existing campaign directory has no manifest and cannot be resumed: {campaign_directory}"
            )
        manifest = validate_campaign_manifest_schema(load_json(manifest_path))
        if manifest.get("configurationFingerprint") != config_hash:
            raise ValidationError(
                "Existing campaign configuration fingerprint differs; use a new campaign ID or inspect the manifest."
            )
        manifest_points = manifest.get("points")
        if not isinstance(manifest_points, list) or len(manifest_points) != len(points):
            raise ValidationError(
                "Existing campaign manifest does not contain the expected seed-plan points; start a new campaign."
            )
        for point, entry in zip(points, manifest_points, strict=True):
            if campaign_point_identity(entry) != campaign_point_identity(point):
                raise ValidationError(
                    "Existing campaign point matrix differs; start a new campaign."
                )
            point["trialSeeds"] = validate_seed_plan(
                entry.get("trialSeeds"),
                int(point["measuredTrialCount"]),
                "Persisted measured seed plan",
            )
            point["warmupTrialSeeds"] = validate_seed_plan(
                entry.get("warmupTrialSeeds"),
                int(point["warmupTrialCount"]),
                "Persisted warm-up seed plan",
            )
        validate_paired_seed_plans(points)
        manifest.setdefault("resumeHistory", []).append(
            {
                "at": utc_now(),
                "reason": "operator resumed campaign with persisted random seed plan",
            }
        )
        manifest["updatedAt"] = utc_now()
        manifest["sourceHashes"] = source_hashes
        manifest["runtime"] = runtime_record
        manifest["architectureApprovalCommit"] = approval["architectureCommit"]
        atomic_write_json(campaign_directory / "configuration.json", config)
        atomic_write_json(campaign_directory / "environment.json", environment)
        atomic_write_json(campaign_directory / "architecture-approval.json", approval)
        atomic_write_json(campaign_directory / "campaign-manifest.json", manifest)
    else:
        attach_trial_seed_plans(points)
        campaign_directory.mkdir(parents=True, exist_ok=False)
        manifest = make_campaign_manifest(config, config_hash, points)
        manifest["sourceHashes"] = source_hashes
        manifest["runtime"] = runtime_record
        manifest["architectureApprovalCommit"] = approval["architectureCommit"]
        atomic_write_json(campaign_directory / "configuration.json", config)
        atomic_write_json(campaign_directory / "environment.json", environment)
        atomic_write_json(campaign_directory / "architecture-approval.json", approval)
        atomic_write_json(campaign_directory / "campaign-manifest.json", manifest)

    manifest_points = manifest["points"]
    entries_by_identity = {
        campaign_point_identity(entry): entry for entry in manifest_points
    }
    for point in points:
        entry = entries_by_identity[campaign_point_identity(point)]
        workload = workload_by_id[point["workloadId"]]
        trial_slot_count = int(point["trialSlotCount"])
        fingerprint = run_fingerprint(
            config,
            workload_for_point(config, workload, point),
            point,
            java_version,
            environment["runtime"]["ludiiJarSha256"],
            sha256_bytes(canonical_json_bytes(workload_catalogue)),
        )
        entry["configurationFingerprint"] = fingerprint
        run_directory = (
            campaign_directory
            / "runs"
            / point["workloadId"]
            / f"slots-{trial_slot_count}"
            / point["mode"]
            / f"repetition-{point['repetition']:02d}"
        )
        entry["runDirectory"] = str(run_directory.relative_to(campaign_directory))
        if (
            entry["status"] == "completed"
            and not no_resume
            and find_validated_completed_run(run_directory, fingerprint)
        ):
            print(
                f"[resume] validated, skipping {point['workloadId']} / {point['trialSlotCount']} / {point['mode']} / rep {point['repetition']}"
            )
            continue
        if run_directory.exists() and any(run_directory.iterdir()):
            if entry["status"] in {"running", "failed", "aborted", "completed"}:
                # Preserve the previous attempt and create a distinct attempt directory.
                attempt = int(entry.get("attempts", 0)) + 1
                run_directory = run_directory.with_name(
                    f"{run_directory.name}-attempt-{attempt:02d}"
                )
                entry["runDirectory"] = str(
                    run_directory.relative_to(campaign_directory)
                )
            else:
                raise ValidationError(
                    f"Refusing to reuse non-empty run directory: {run_directory}"
                )
        run_directory.mkdir(parents=True, exist_ok=False)
        for directory in ("logs", "events", "snapshots", "profiles"):
            (run_directory / directory).mkdir(parents=True, exist_ok=True)
        run_id = f"{point['workloadId']}-slots-{trial_slot_count}-{point['mode']}-r{point['repetition']:02d}"
        driver_config = build_driver_configuration(
            config, workload, point, run_directory, run_id, java_version
        )
        atomic_write_json(run_directory / "driver-config.json", driver_config)
        run_record = {
            "schemaVersion": SCHEMA_VERSION,
            **point,
            "runId": run_id,
            "status": "running",
            "configurationFingerprint": fingerprint,
            "configuration": driver_config,
            "resourceBudget": budgets[trial_slot_count],
            "startedAt": utc_now(),
            "command": [
                "cargo",
                "test",
                "--manifest-path",
                str(cargo_manifest),
                "--lib",
                "backend_validation_driver",
                "--",
                "--ignored",
                "--nocapture",
            ],
            "profilingMode": config["runtime"].get("profilingMode", "unprofiled"),
            "sourceSha256": workload["sourceSha256"],
            "optionConfigurationSha256": sha256_bytes(
                canonical_json_bytes(workload.get("optionSelections", []))
            ),
            "agentConfigurationSha256": sha256_bytes(
                canonical_json_bytes(driver_config["workload"]["assignments"])
            ),
            "ludiiJarSha256": environment["runtime"]["ludiiJarSha256"],
            "artifactHashes": {},
        }
        atomic_write_json(run_directory / "run.json", run_record)
        entry["status"] = "running"
        entry["attempts"] = int(entry.get("attempts", 0)) + 1
        entry["failure"] = None
        manifest["attemptCount"] += 1
        manifest["status"] = "running"
        manifest["updatedAt"] = utc_now()
        atomic_write_json(campaign_directory / "campaign-manifest.json", manifest)

        result = execute_one_run(
            root, cargo_manifest, driver_config, run_directory, point, config
        )
        run_record.update(result)
        run_record["endedAt"] = utc_now()
        run_record["artifactHashes"] = hash_run_artifacts(run_directory)
        atomic_write_json(run_directory / "run.json", run_record)
        entry["artifactHashes"] = run_record["artifactHashes"]
        entry["status"] = result["status"]
        entry["failure"] = result.get("failure")
        manifest["updatedAt"] = utc_now()
        atomic_write_json(campaign_directory / "campaign-manifest.json", manifest)
        print(
            f"[{result['status']}] {run_id}"
            + (f": {result['failure']}" if result.get("failure") else "")
        )
        if result["status"] != "completed" and stop_on_error:
            break

    statuses = [item["status"] for item in manifest["points"]]
    if all(status == "completed" for status in statuses):
        manifest["status"] = "completed"
    elif any(status == "aborted" for status in statuses):
        manifest["status"] = "aborted"
    elif any(status == "failed" for status in statuses):
        manifest["status"] = "failed"
    else:
        manifest["status"] = "incomplete"
    manifest["updatedAt"] = utc_now()
    atomic_write_json(campaign_directory / "campaign-manifest.json", manifest)

    validation = validate_campaign(campaign_directory)
    atomic_write_json(campaign_directory / "validation.json", validation)
    if validation["eligibleForAnalysis"]:
        analysis = analyze_campaign(campaign_directory)
        atomic_write_json(campaign_directory / "summary.json", analysis)
        write_summary_csv(campaign_directory / "summary.csv", analysis)
        write_architecture_decision_report(
            campaign_directory / "architecture-decision.md", analysis, manifest
        )
    return campaign_directory


def execute_one_run(
    root: Path,
    cargo_manifest: Path,
    driver_config: dict[str, Any],
    run_directory: Path,
    point: dict[str, Any],
    config: dict[str, Any],
) -> dict[str, Any]:
    environment = os.environ.copy()
    if "saturation" in config.get("matrix", {}).get("modes", []):
        calibrated_budget_name = load_resource_policy()["trialSlotAdmission"][
            "calibratedMemoryBudgetEnvironmentVariable"
        ]
        environment.pop(calibrated_budget_name, None)
    environment["VOLVELLE_BACKEND_DRIVER_CONFIG"] = str(
        (run_directory / "driver-config.json").resolve()
    )
    environment["VOLVELLE_BACKEND_TRACE_DIRECTORY"] = str(
        (run_directory / "events").resolve()
    )
    command = [
        "cargo",
        "test",
        "--manifest-path",
        str(cargo_manifest),
        "--lib",
        "backend_validation_driver",
        "--",
        "--ignored",
        "--nocapture",
    ]
    abort_file = Path(driver_config["abortFile"])
    measurement_stop_file = Path(driver_config["measurementStopFile"])
    saturation_duration_seconds = driver_config.get("saturationDurationSeconds")
    resource_config = config["resources"]
    sample_rows: list[dict[str, Any]] = []
    abort_reason = None
    forced_termination = False
    baseline_oom = None if point["mode"] == "saturation" else read_oom_events()
    baseline_throttled = (
        None if point["mode"] == "saturation" else read_cpu_throttled_usec()
    )
    saturation_abort_baseline_captured = point["mode"] != "saturation"
    saturation_baseline_error = None
    start_nanoseconds = time.monotonic_ns()
    last_sample = time.monotonic()
    sample_id = 0
    process_exit_code = None
    trace_monitor = TraceMonitor(run_directory / "events")
    timeout_seconds = float(resource_config.get("maxRunDurationSeconds", 21_600))
    abort_grace = float(resource_config.get("abortGraceSeconds", 120))
    with (run_directory / "logs" / "coordinator.log").open(
        "w", encoding="utf-8"
    ) as log:
        process = subprocess.Popen(
            command,
            cwd=root,
            env=environment,
            stdout=log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        sample_id += 1
        rows, metrics = collect_sample(
            process,
            start_nanoseconds,
            sample_id,
            run_directory,
            point["trialSlotCount"],
            trace_monitor,
        )
        sample_rows.extend(rows)
        if (
            point["mode"] == "saturation"
            and not saturation_abort_baseline_captured
            and trace_monitor.measurement_started_monotonic is not None
        ):
            baseline_oom = read_oom_events()
            baseline_throttled = read_cpu_throttled_usec()
            saturation_abort_baseline_captured = True
            saturation_baseline_error = saturation_abort_baseline_error(
                baseline_oom, baseline_throttled
            )
        abort_reason = saturation_baseline_error or evaluate_abort_thresholds(
            metrics, resource_config, baseline_oom, baseline_throttled
        )
        abort_started: float | None = None
        try:
            while process.poll() is None:
                now = time.monotonic()
                if now - last_sample >= SAMPLE_INTERVAL_SECONDS:
                    sample_id += 1
                    rows, metrics = collect_sample(
                        process,
                        start_nanoseconds,
                        sample_id,
                        run_directory,
                        point["trialSlotCount"],
                        trace_monitor,
                    )
                    sample_rows.extend(rows)
                    last_sample = now
                    if (
                        point["mode"] == "saturation"
                        and not saturation_abort_baseline_captured
                        and trace_monitor.measurement_started_monotonic is not None
                    ):
                        baseline_oom = read_oom_events()
                        baseline_throttled = read_cpu_throttled_usec()
                        saturation_abort_baseline_captured = True
                        saturation_baseline_error = saturation_abort_baseline_error(
                            baseline_oom, baseline_throttled
                        )
                    abort_reason = (
                        abort_reason
                        or saturation_baseline_error
                        or evaluate_abort_thresholds(
                            metrics,
                            resource_config,
                            baseline_oom,
                            baseline_throttled,
                        )
                    )
                if (
                    point["mode"] == "saturation"
                    and isinstance(saturation_duration_seconds, int)
                    and trace_monitor.measurement_started_monotonic is not None
                    and not measurement_stop_file.exists()
                    and now - trace_monitor.measurement_started_monotonic
                    >= saturation_duration_seconds
                    and abort_reason is None
                ):
                    measurement_stop_file.write_text(
                        "steady-state saturation measurement duration reached\n",
                        encoding="utf-8",
                    )
                    print(
                        "[planned saturation stop] steady-state measurement window reached; draining active Trials",
                    )
                if (
                    time.monotonic_ns() - start_nanoseconds
                ) / 1_000_000_000 > timeout_seconds and abort_reason is None:
                    abort_reason = (
                        f"Maximum run duration exceeded ({timeout_seconds:.0f} s)."
                    )
                if abort_reason and abort_started is None:
                    abort_started = now
                    abort_file.write_text(abort_reason + "\n", encoding="utf-8")
                    print(f"[abort requested] {abort_reason}", file=sys.stderr)
                if (
                    abort_started is not None
                    and now - abort_started > abort_grace
                    and process.poll() is None
                ):
                    forced_termination = True
                    try:
                        os.killpg(process.pid, signal.SIGTERM)
                    except ProcessLookupError:
                        pass
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        try:
                            os.killpg(process.pid, signal.SIGKILL)
                        except ProcessLookupError:
                            pass
                    break
                time.sleep(0.01)
        except KeyboardInterrupt:
            abort_reason = "Operator interrupted the campaign (Ctrl-C); requesting graceful Trial drain."
            abort_started = time.monotonic()
            abort_file.write_text(abort_reason + "\n", encoding="utf-8")
            print(f"[abort requested] {abort_reason}", file=sys.stderr)
            drain_deadline = time.monotonic() + abort_grace
            while process.poll() is None and time.monotonic() < drain_deadline:
                time.sleep(0.05)
            if process.poll() is None:
                forced_termination = True
                try:
                    os.killpg(process.pid, signal.SIGTERM)
                except ProcessLookupError:
                    pass
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
        process_exit_code = process.wait()
    write_resource_samples(run_directory / "resources-50ms.csv", sample_rows)

    driver_result_path = run_directory / "driver-result.json"
    driver_result = (
        load_json(driver_result_path) if driver_result_path.is_file() else None
    )
    planned_saturation_stop = (
        point["mode"] == "saturation"
        and isinstance(driver_result, dict)
        and driver_result.get("saturationDurationReached") is True
        and abort_reason is None
    )
    saturation_elapsed_seconds = (
        float(driver_result.get("measurementElapsedNanoseconds", 0)) / 1_000_000_000
        if isinstance(driver_result, dict)
        and isinstance(driver_result.get("measurementElapsedNanoseconds"), (int, float))
        else 0.0
    )
    required_saturation_seconds = (
        float(saturation_duration_seconds)
        * float(config["matrix"].get("saturationMinimumDurationFraction", 0.98))
        if isinstance(saturation_duration_seconds, (int, float))
        else 0.0
    )
    completed_trials = (
        driver_result.get("completedTrials", 0)
        if isinstance(driver_result, dict)
        else 0
    )
    requested_trials = (
        driver_result.get("requestedTrials", point["measuredTrialCount"])
        if isinstance(driver_result, dict)
        else point["measuredTrialCount"]
    )
    if abort_reason:
        status = "aborted"
    elif (
        planned_saturation_stop
        and process_exit_code == 0
        and saturation_elapsed_seconds >= required_saturation_seconds
        and isinstance(completed_trials, int)
        and isinstance(requested_trials, int)
        and 0 < completed_trials < requested_trials
    ) or (
        process_exit_code == 0
        and isinstance(driver_result, dict)
        and driver_result.get("simulationStatus") == "Completed"
        and driver_result.get("completedTrials") == point["measuredTrialCount"]
        and point["mode"] != "saturation"
    ):
        status = "completed"
    else:
        status = "failed"
        if point["mode"] == "saturation" and abort_reason is None:
            abort_reason = saturation_incomplete_run_reason(
                driver_result,
                saturation_elapsed_seconds,
                required_saturation_seconds,
            )
    if forced_termination:
        status = "aborted"
        abort_reason = (
            abort_reason or "Runner terminated a process that did not drain."
        ) + " The process group required forced termination."
    return {
        "status": status,
        "processExitCode": process_exit_code,
        "abortReason": abort_reason,
        "forcedTermination": forced_termination,
        "driverResult": driver_result,
        "failure": None
        if status == "completed"
        else abort_reason or summarize_failure(run_directory, process_exit_code),
        "resourceSampleCount": sample_id,
    }


def saturation_incomplete_run_reason(
    driver_result: dict[str, Any] | None,
    elapsed_seconds: float,
    required_seconds: float,
) -> str:
    """Explain whether saturation ended by exhausting its queue or another fault."""
    completed_trials = (
        driver_result.get("completedTrials") if isinstance(driver_result, dict) else None
    )
    requested_trials = (
        driver_result.get("requestedTrials") if isinstance(driver_result, dict) else None
    )
    if (
        isinstance(completed_trials, int)
        and not isinstance(completed_trials, bool)
        and isinstance(requested_trials, int)
        and not isinstance(requested_trials, bool)
        and requested_trials > 0
        and completed_trials >= requested_trials
    ):
        return (
            "Saturation point exhausted its preloaded Trial queue after "
            f"{elapsed_seconds:.1f} seconds; the configured steady-state window "
            f"requires at least {required_seconds:.1f} seconds. Increase "
            "matrix.saturationQueuedTrialsPerSlot or reduce the requested slot "
            "ladder only after reviewing throughput evidence."
        )
    return (
        "Saturation point ended before the configured steady-state window; "
        "inspect the driver result and coordinator trace for an early terminal state."
    )


def read_oom_events() -> int | None:
    return cgroup_memory_guard_event_total(read_cgroup_metrics().get("memoryEvents"))


def saturation_abort_baseline_error(
    baseline_oom: int | None, baseline_throttled: int | None
) -> str | None:
    """Refuse saturation when either cumulative abort counter cannot be baselined."""
    if baseline_oom is None:
        return (
            "Could not capture the cgroup memory OOM/limit-event baseline "
            "at measurement start."
        )
    if baseline_throttled is None:
        return (
            "Could not capture the cgroup CPU throttling baseline at measurement start."
        )
    return None


def evaluate_abort_thresholds(
    metrics: dict[str, Any],
    config: dict[str, Any],
    baseline_oom: int | None,
    baseline_throttled: int | None,
) -> str | None:
    max_rss = config.get("maxAggregateRssBytes")
    if (
        max_rss is not None
        and metrics.get("processTreeRssSampleComplete") is True
        and metrics["aggregateProcessTreeRssBytes"] > int(max_rss)
    ):
        return f"Complete aggregate campaign process-tree RSS {metrics['aggregateProcessTreeRssBytes']} B exceeded {max_rss} B."
    minimum_available = int(config.get("minimumAvailableMemoryBytes", 0))
    available = metrics.get("effectiveAvailableMemoryBytes")
    if available is not None and available < minimum_available:
        return f"Effective available memory fell below the abort threshold ({available} B < {minimum_available} B)."
    current_oom = cgroup_memory_guard_event_total(metrics.get("cgroupMemoryEvents"))
    if baseline_oom is not None and current_oom is None:
        return "Cgroup memory OOM telemetry became unavailable during the run."
    if baseline_oom is not None and current_oom > baseline_oom:
        return "The cgroup memory controller recorded a new OOM or memory-limit event."
    current_throttled = metrics.get("cgroupCpuThrottledUsec")
    max_throttled_delta = config.get("maxCpuThrottledUsecDelta")
    if baseline_throttled is not None and max_throttled_delta is not None:
        if current_throttled is None:
            return "Cgroup CPU throttling telemetry became unavailable during the run."
        if current_throttled - baseline_throttled > int(max_throttled_delta):
            return "Cgroup CPU throttling exceeded the configured cumulative threshold."
    return None


def summarize_failure(run_directory: Path, exit_code: int | None) -> str:
    log_path = run_directory / "logs" / "coordinator.log"
    excerpt = ""
    if log_path.is_file():
        lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
        excerpt = " | ".join(lines[-8:])
    return f"Runner process exited with code {exit_code}. {excerpt}".strip()


def hash_run_artifacts(run_directory: Path) -> dict[str, str]:
    hashes = {}
    for path in sorted(run_directory.rglob("*")):
        if (
            path.is_file()
            and path.name not in {"run.json", "campaign-manifest.json"}
            and not path.name.endswith(".tmp")
        ):
            hashes[str(path.relative_to(run_directory))] = sha256_file(path)
    return hashes


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    events = []
    with path.open("r", encoding="utf-8") as stream:
        for line_number, line in enumerate(stream, 1):
            if not line.strip():
                continue
            try:
                event = json.loads(line)
            except json.JSONDecodeError as error:
                raise ValidationError(
                    f"Invalid JSONL {path}:{line_number}: {error}"
                ) from error
            if not isinstance(event, dict):
                raise ValidationError(
                    f"Event at {path}:{line_number} is not a JSON object."
                )
            events.append(event)
    return events


def validate_runtime_trace(
    path: Path,
    configured_slots: int,
    errors: list[str],
    measured_trial_ids: set[str] | None = None,
) -> dict[str, Any]:
    events = read_jsonl(path)
    previous_seq = 0
    previous_monotonic = -1
    requests: dict[str, list[dict[str, Any]]] = defaultdict(list)
    admitted_requests: set[str] = set()
    occupied_slots: dict[int, str] = {}
    measured_occupied_slots: dict[int, str] = {}
    admitted_slot_by_request: dict[str, int] = {}
    terminal_requests: set[str] = set()
    pending_release_requests: set[str] = set()
    measured_trial_ids = measured_trial_ids or set()
    max_active = 0
    max_measured_active = 0
    counts = Counter()
    process_ids: set[int] = set()
    runtime_instance_ids: set[str] = set()
    seed_applications: dict[str, str] = {}
    seed_application_warnings: list[str] = []
    runtime_samples: list[dict[str, Any]] = []
    execution_durations_nanoseconds: dict[str, int] = {}
    for event in events:
        sequence = event.get("seq")
        monotonic = event.get("monotonicNanoseconds")
        if not isinstance(sequence, int) or sequence <= previous_seq:
            errors.append(
                f"{path.name}: sequence numbers must be positive and strictly increasing."
            )
        else:
            previous_seq = sequence
        if not isinstance(monotonic, int) or (
            previous_monotonic >= 0 and monotonic <= previous_monotonic
        ):
            errors.append(
                f"{path.name}: monotonic timestamps must be strictly increasing."
            )
        elif isinstance(monotonic, int):
            previous_monotonic = monotonic
        event_type = event.get("eventType")
        counts[str(event_type)] += 1
        runtime_instance_id = event.get("runtimeInstanceId")
        if not isinstance(runtime_instance_id, str) or not runtime_instance_id.strip():
            errors.append(
                f"{path.name}: every runtime event must include runtimeInstanceId."
            )
        else:
            runtime_instance_ids.add(runtime_instance_id)
        if event_type not in REQUIRED_RUNTIME_EVENTS and event_type not in {
            "runtime_sample",
            "runtime_started",
            "game_seed_applied",
        }:
            errors.append(f"{path.name}: unknown runtime event type {event_type!r}.")
        process_id = event.get("processId")
        if (
            isinstance(process_id, int)
            and not isinstance(process_id, bool)
            and process_id > 0
        ):
            process_ids.add(process_id)
        else:
            errors.append(
                f"{path.name}: every runtime event must include a positive processId."
            )
        if event_type == "runtime_sample":
            metrics = event.get("runtimeMetrics")
            if not isinstance(metrics, dict):
                errors.append(
                    f"{path.name}: runtime_sample has no runtimeMetrics object."
                )
            else:
                heap = metrics.get("heap")
                non_heap = metrics.get("nonHeap")
                if not isinstance(heap, dict) or not isinstance(non_heap, dict):
                    errors.append(
                        f"{path.name}: runtime_sample has incomplete heap/non-heap metrics."
                    )
                if not isinstance(
                    metrics.get("liveThreadCount"), int
                ) or not isinstance(metrics.get("loadedClassCount"), int):
                    errors.append(
                        f"{path.name}: runtime_sample has invalid JVM thread/class metrics."
                    )
                runtime_samples.append(metrics)
        request_id = event.get("requestId")
        if isinstance(request_id, str):
            requests[request_id].append(event)
            if event.get("trialId") != request_id:
                errors.append(
                    f"{path.name}: requestId and trialId diverged for request {request_id}."
                )
        elif event_type not in {"runtime_sample", "runtime_started"}:
            errors.append(
                f"{path.name}: request lifecycle event {event_type} has no requestId."
            )
        if event_type == "game_seed_applied" and isinstance(request_id, str):
            seed_value = event.get("outcome")
            if not isinstance(seed_value, str) or not re.fullmatch(
                r"-?\d+", seed_value
            ):
                seed_application_warnings.append(
                    f"{path.name}: applied game seed for {request_id} is missing or malformed."
                )
            elif request_id in seed_applications:
                seed_application_warnings.append(
                    f"{path.name}: Trial {request_id} emitted more than one game_seed_applied event."
                )
            else:
                seed_applications[request_id] = seed_value
        slot = event.get("slotIndex")
        if event_type == "admission_accepted":
            valid_slot = (
                isinstance(slot, int)
                and not isinstance(slot, bool)
                and 0 <= slot < configured_slots
            )
            if not valid_slot:
                errors.append(
                    f"{path.name}: accepted request has invalid slotIndex {slot!r}."
                )
            elif slot in occupied_slots:
                previous_request_id = occupied_slots[slot]
                if previous_request_id in terminal_requests:
                    # Older runtime builds made a slot reusable under admissionLock but
                    # appended slot_released after dropping that lock. A subsequent
                    # admission could therefore appear first in the trace. Reconcile only
                    # when the previous request's terminal event is already present; a
                    # genuinely overlapping execution remains an error.
                    del occupied_slots[slot]
                    if measured_occupied_slots.get(slot) == previous_request_id:
                        del measured_occupied_slots[slot]
                    pending_release_requests.add(previous_request_id)
                else:
                    errors.append(
                        f"{path.name}: slot {slot} was admitted to overlapping requests "
                        f"{previous_request_id} and {request_id}."
                    )
            if not isinstance(request_id, str):
                errors.append(f"{path.name}: accepted request has no requestId.")
            elif valid_slot and slot not in occupied_slots:
                occupied_slots[slot] = request_id
                admitted_slot_by_request[request_id] = slot
                admitted_requests.add(request_id)
                if request_id in measured_trial_ids:
                    measured_occupied_slots[slot] = request_id
            if len(occupied_slots) > configured_slots:
                errors.append(
                    f"{path.name}: active slot count exceeded configured capacity {configured_slots}."
                )
            max_active = max(max_active, len(occupied_slots))
            max_measured_active = max(max_measured_active, len(measured_occupied_slots))
        elif event_type == "slot_released":
            if (
                isinstance(request_id, str)
                and request_id in pending_release_requests
                and admitted_slot_by_request.get(request_id) == slot
            ):
                # Consume a delayed audit event for a request whose slot was safely
                # reused only after its terminal event had already been recorded.
                pending_release_requests.remove(request_id)
                admitted_slot_by_request.pop(request_id, None)
            elif not isinstance(slot, int) or occupied_slots.get(slot) != request_id:
                errors.append(
                    f"{path.name}: slot release does not match its active request ({request_id}, slot {slot})."
                )
            else:
                del occupied_slots[slot]
                admitted_slot_by_request.pop(request_id, None)
                if measured_occupied_slots.get(slot) == request_id:
                    del measured_occupied_slots[slot]
        if event_type in TERMINAL_RUNTIME_EVENTS and isinstance(request_id, str):
            terminal_requests.add(request_id)
        if (
            event_type in TERMINAL_RUNTIME_EVENTS
            and request_id not in admitted_requests
        ):
            errors.append(
                f"{path.name}: terminal execution for request {request_id} was never admitted."
            )
    if occupied_slots:
        errors.append(
            f"{path.name}: runtime trace ended with occupied slots: {occupied_slots}."
        )
    if pending_release_requests:
        missing_releases = sorted(pending_release_requests)
        errors.append(
            f"{path.name}: runtime trace ended without delayed slot_released events "
            f"for {missing_releases}."
        )

    phase_pairs = 0
    for request_id, request_events in requests.items():
        event_types = Counter(event.get("eventType") for event in request_events)
        received = event_types["request_received"]
        accepted = event_types["admission_accepted"]
        rejected = event_types["admission_rejected"]
        terminal = sum(event_types[item] for item in TERMINAL_RUNTIME_EVENTS)
        if received != 1:
            errors.append(
                f"{path.name}: request {request_id} must have exactly one request_received (found {received})."
            )
        if accepted + rejected != 1:
            errors.append(
                f"{path.name}: request {request_id} must be accepted or rejected exactly once."
            )
        if accepted:
            if event_types["execution_started"] != 1:
                errors.append(
                    f"{path.name}: accepted request {request_id} must have exactly one execution_started."
                )
            if terminal != 1:
                errors.append(
                    f"{path.name}: accepted request {request_id} must have exactly one terminal event."
                )
            if event_types["response_completed"] != 1:
                errors.append(
                    f"{path.name}: accepted request {request_id} must have exactly one response_completed."
                )
            if event_types["slot_released"] != 1:
                errors.append(
                    f"{path.name}: accepted request {request_id} must have exactly one slot_released."
                )
            if event_types["cancellation_requested"] > 1:
                errors.append(
                    f"{path.name}: request {request_id} recorded cancellation more than once."
                )
            if (
                event_types["execution_cancelled"] == 1
                and event_types["cancellation_requested"] != 1
            ):
                errors.append(
                    f"{path.name}: cancelled request {request_id} has no cancellation_requested event."
                )
            terminal_index = next(
                (
                    index
                    for index, item in enumerate(request_events)
                    if item.get("eventType") in TERMINAL_RUNTIME_EVENTS
                ),
                None,
            )
            release_index = next(
                (
                    index
                    for index, item in enumerate(request_events)
                    if item.get("eventType") == "slot_released"
                ),
                None,
            )
            response_index = next(
                (
                    index
                    for index, item in enumerate(request_events)
                    if item.get("eventType") == "response_completed"
                ),
                None,
            )
            seed_index = next(
                (
                    index
                    for index, item in enumerate(request_events)
                    if item.get("eventType") == "game_seed_applied"
                ),
                None,
            )
            if (
                terminal_index is not None
                and release_index is not None
                and release_index < terminal_index
            ):
                errors.append(
                    f"{path.name}: request {request_id} released its slot before execution became terminal."
                )
            if (
                release_index is not None
                and response_index is not None
                and response_index < release_index
            ):
                errors.append(
                    f"{path.name}: request {request_id} completed its response before the runtime slot was released."
                )
            if (
                terminal_index is not None
                and response_index is not None
                and response_index < terminal_index
            ):
                errors.append(
                    f"{path.name}: request {request_id} completed its response before execution became terminal."
                )
            if (
                seed_index is not None
                and terminal_index is not None
                and seed_index > terminal_index
            ):
                seed_application_warnings.append(
                    f"{path.name}: request {request_id} recorded game_seed_applied after execution became terminal."
                )
            if (
                event_types["execution_completed"] == 1
                and request_id not in seed_applications
            ):
                seed_application_warnings.append(
                    f"{path.name}: successful Trial {request_id} has no game_seed_applied event."
                )
            execution_started = next(
                (
                    event
                    for event in request_events
                    if event.get("eventType") == "execution_started"
                ),
                None,
            )
            execution_terminal = next(
                (
                    event
                    for event in request_events
                    if event.get("eventType") in TERMINAL_RUNTIME_EVENTS
                ),
                None,
            )
            if execution_started is not None and execution_terminal is not None:
                started_at = execution_started.get("monotonicNanoseconds")
                finished_at = execution_terminal.get("monotonicNanoseconds")
                started_process = execution_started.get("processId")
                finished_process = execution_terminal.get("processId")
                if (
                    isinstance(started_at, int)
                    and isinstance(finished_at, int)
                    and started_process == finished_process
                    and execution_started.get("runtimeInstanceId")
                    == execution_terminal.get("runtimeInstanceId")
                    and finished_at > started_at
                ):
                    execution_durations_nanoseconds[request_id] = (
                        finished_at - started_at
                    )
                else:
                    errors.append(
                        f"{path.name}: Trial {request_id} has invalid monotonic runtime execution timing or generation identity."
                    )
        else:
            for forbidden in (
                "execution_started",
                "response_completed",
                "slot_released",
            ):
                if event_types[forbidden]:
                    errors.append(
                        f"{path.name}: rejected request {request_id} unexpectedly emitted {forbidden}."
                    )
        phase_stacks: dict[str, list[int]] = defaultdict(list)
        for index, event in enumerate(request_events):
            event_type = event.get("eventType")
            phase = event.get("phase")
            if event_type == "phase_started" and isinstance(phase, str):
                phase_stacks[phase].append(index)
            elif event_type == "phase_finished" and isinstance(phase, str):
                if not phase_stacks[phase]:
                    errors.append(
                        f"{path.name}: request {request_id} finished phase {phase} without a start."
                    )
                else:
                    phase_stacks[phase].pop()
                    phase_pairs += 1
        if (
            any(phase_stacks.values())
            and terminal == 1
            and event_types["execution_completed"] == 1
        ):
            errors.append(
                f"{path.name}: successful request {request_id} has unfinished execution phases."
            )

    runtime_instance_id = next(iter(runtime_instance_ids), None)
    if len(process_ids) != 1:
        errors.append(
            f"{path.name}: a runtime trace must identify exactly one process (found {len(process_ids)})."
        )
    if len(runtime_instance_ids) != 1:
        errors.append(
            f"{path.name}: a runtime trace must identify exactly one runtime generation (found {len(runtime_instance_ids)})."
        )
    if (
        runtime_instance_id is not None
        and path.name != f"runtime-{runtime_instance_id}.jsonl"
    ):
        errors.append(
            f"{path.name}: filename must be runtime-{runtime_instance_id}.jsonl."
        )
    return {
        "path": str(path),
        "eventCount": len(events),
        "requestCount": len(requests),
        "eventCounts": dict(counts),
        "maximumActiveSlots": max_active,
        "maximumMeasuredActiveSlots": max_measured_active,
        "phasePairs": phase_pairs,
        "runtimeSampleCount": len(runtime_samples),
        "runtimeSamples": runtime_samples,
        "gameSeedApplications": seed_applications,
        "seedApplicationWarnings": seed_application_warnings,
        "executionDurationsNanoseconds": execution_durations_nanoseconds,
        "processId": next(iter(process_ids), None),
        "runtimeInstanceId": runtime_instance_id,
    }


def validate_coordinator_trace(
    path: Path,
    errors: list[str],
    global_slots: int | None = None,
    measured_trial_ids: set[str] | None = None,
) -> dict[str, Any]:
    events = read_jsonl(path)
    previous_seq = 0
    previous_monotonic = -1
    process_ids: set[int] = set()
    runtime_instance_ids: set[str] = set()
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    active_trials: dict[str, dict[str, Any]] = {}
    measured_trial_ids = measured_trial_ids or set()
    successful_trial_ids: set[str] = set()
    max_active = 0
    dispatch_timestamps: dict[str, int] = {}
    release_timestamps: dict[str, int] = {}
    measurement_start_timestamps: list[int] = []
    measurement_end_timestamps: list[int] = []
    for event in events:
        sequence = event.get("seq")
        monotonic = event.get("monotonicNanoseconds")
        if not isinstance(sequence, int) or sequence <= previous_seq:
            errors.append(
                f"{path.name}: coordinator sequence numbers must strictly increase."
            )
        else:
            previous_seq = sequence
        if not isinstance(monotonic, int) or (
            previous_monotonic >= 0 and monotonic <= previous_monotonic
        ):
            errors.append(
                f"{path.name}: coordinator monotonic timestamps must strictly increase."
            )
        elif isinstance(monotonic, int):
            previous_monotonic = monotonic
        if isinstance(event.get("processId"), int):
            process_ids.add(event["processId"])
        trial_id = event.get("trialId")
        event_type = event.get("eventType")
        if event_type in {"request_dispatched", "slot_released"}:
            runtime_instance_id = event.get("runtimeInstanceId")
            if (
                not isinstance(runtime_instance_id, str)
                or not runtime_instance_id.strip()
            ):
                errors.append(
                    f"{path.name}: {event_type} must include runtimeInstanceId."
                )
            else:
                runtime_instance_ids.add(runtime_instance_id)
        if event_type == "measurement_started" and isinstance(monotonic, int):
            measurement_start_timestamps.append(monotonic)
        elif event_type == "measurement_completed" and isinstance(monotonic, int):
            measurement_end_timestamps.append(monotonic)
        if isinstance(trial_id, str):
            grouped[trial_id].append(event)
            if event_type == "request_dispatched":
                if trial_id in active_trials:
                    errors.append(
                        f"{path.name}: Trial {trial_id} was dispatched while already active."
                    )
                for identity_field in ("attemptId", "runtimeInstanceId", "slotIndex"):
                    if event.get(identity_field) is None:
                        errors.append(
                            f"{path.name}: dispatched Trial {trial_id} has no {identity_field}."
                        )
                active_trials[trial_id] = event
                if isinstance(monotonic, int):
                    dispatch_timestamps[trial_id] = monotonic
                max_active = max(max_active, len(active_trials))
                if global_slots is not None and len(active_trials) > global_slots:
                    errors.append(
                        f"{path.name}: active Trials exceeded global execution capacity {global_slots}."
                    )
            elif event_type == "slot_released":
                dispatch = active_trials.pop(trial_id, None)
                if isinstance(monotonic, int):
                    release_timestamps[trial_id] = monotonic
                if dispatch is None:
                    errors.append(
                        f"{path.name}: Trial {trial_id} released a coordinator slot without an active dispatch."
                    )
                elif (
                    dispatch.get("attemptId") != event.get("attemptId")
                    or dispatch.get("runtimeInstanceId")
                    != event.get("runtimeInstanceId")
                    or dispatch.get("slotIndex") != event.get("slotIndex")
                ):
                    errors.append(
                        f"{path.name}: Trial {trial_id} release attribution differs from its dispatch."
                    )
    if active_trials:
        errors.append(
            f"{path.name}: coordinator trace ended with active Trial leases: {sorted(active_trials)}."
        )
    if len(process_ids) > 1:
        errors.append(
            f"{path.name}: a coordinator trace contains multiple process identities."
        )
    if len(runtime_instance_ids) > 1:
        errors.append(
            f"{path.name}: one coordinator trace cannot attribute Trials to multiple runtime generations."
        )
    for trial_id, trial_events in grouped.items():
        kinds = [event.get("eventType") for event in trial_events]
        if kinds.count("request_dispatched") != 1:
            errors.append(
                f"{path.name}: Trial {trial_id} must have exactly one request_dispatched event."
            )
        for event_type in (
            "response_received",
            "persistence_started",
            "persistence_completed",
            "slot_released",
        ):
            if kinds.count(event_type) != 1:
                errors.append(
                    f"{path.name}: Trial {trial_id} must have exactly one {event_type} event."
                )
        positions = {
            kind: kinds.index(kind)
            for kind in (
                "request_dispatched",
                "response_received",
                "persistence_started",
                "persistence_completed",
                "slot_released",
            )
            if kind in kinds
        }
        ordered = [
            "request_dispatched",
            "response_received",
            "persistence_started",
            "persistence_completed",
            "slot_released",
        ]
        present = [positions[kind] for kind in ordered if kind in positions]
        if present != sorted(present):
            errors.append(
                f"{path.name}: Trial {trial_id} coordinator lifecycle order is invalid: {positions}."
            )
        response_events = [
            event
            for event in trial_events
            if event.get("eventType") == "response_received"
        ]
        response_outcome = (
            response_events[0].get("outcome") if response_events else None
        )
        if response_events and response_outcome not in {"completed", "truncated"}:
            errors.append(
                f"{path.name}: Trial {trial_id} returned a non-successful execution outcome {response_outcome!r}."
            )
        persistence_events = [
            event
            for event in trial_events
            if event.get("eventType") == "persistence_completed"
        ]
        persistence_committed = bool(
            persistence_events and persistence_events[0].get("outcome") == "committed"
        )
        if persistence_events and not persistence_committed:
            errors.append(
                f"{path.name}: Trial {trial_id} did not commit its result before releasing the slot."
            )
        if response_outcome in {"completed", "truncated"} and persistence_committed:
            successful_trial_ids.add(trial_id)

    measurement_start = (
        measurement_start_timestamps[0]
        if len(measurement_start_timestamps) == 1
        else None
    )
    measurement_end = (
        measurement_end_timestamps[0] if len(measurement_end_timestamps) == 1 else None
    )
    if len(measurement_start_timestamps) != 1:
        errors.append(
            f"{path.name}: coordinator trace must contain exactly one measurement_started event."
        )
    if len(measurement_end_timestamps) != 1:
        errors.append(
            f"{path.name}: coordinator trace must contain exactly one measurement_completed event."
        )

    measured_intervals: list[tuple[int, int]] = []
    active_trial_nanoseconds = 0
    maximum_measured_active = 0
    measurement_duration = None
    completed_trial_ids_during_measurement: set[str] = set()
    queue_wait_nanoseconds_by_trial: dict[str, int] = {}
    if measurement_start is not None and measurement_end is not None:
        measurement_duration = measurement_end - measurement_start
        if measurement_duration <= 0:
            errors.append(
                f"{path.name}: measurement_completed must follow measurement_started."
            )
            measurement_duration = None
        else:
            for trial_id in sorted(measured_trial_ids):
                dispatch = dispatch_timestamps.get(trial_id)
                release = release_timestamps.get(trial_id)
                if dispatch is not None and dispatch <= measurement_end:
                    # The measurement barrier is the queue-wait origin. Trials
                    # already admitted at the barrier have zero measured wait.
                    queue_wait_nanoseconds_by_trial[trial_id] = max(
                        0, dispatch - measurement_start
                    )
                if dispatch is None or release is None:
                    errors.append(
                        f"{path.name}: measured Trial {trial_id} has no complete coordinator dispatch/release interval."
                    )
                    continue
                if (
                    measurement_start <= release <= measurement_end
                    and trial_id in successful_trial_ids
                ):
                    completed_trial_ids_during_measurement.add(trial_id)
                interval_start = max(dispatch, measurement_start)
                interval_end = min(release, measurement_end)
                if interval_end > interval_start:
                    measured_intervals.append((interval_start, interval_end))
                    active_trial_nanoseconds += interval_end - interval_start

            concurrency_events = sorted(
                (timestamp, delta)
                for interval_start, interval_end in measured_intervals
                for timestamp, delta in ((interval_start, 1), (interval_end, -1))
            )
            active_count = 0
            for _, delta in concurrency_events:
                active_count += delta
                maximum_measured_active = max(maximum_measured_active, active_count)

    mean_measured_active = (
        active_trial_nanoseconds / measurement_duration
        if measurement_duration is not None
        else None
    )
    return {
        "path": str(path),
        "eventCount": len(events),
        "trialCount": len(grouped),
        "maximumConcurrentTrials": max_active,
        "maximumMeasuredConcurrentTrials": maximum_measured_active,
        "meanMeasuredConcurrentTrials": mean_measured_active,
        "measurementDurationNanoseconds": measurement_duration,
        "completedTrialsDuringMeasurement": len(completed_trial_ids_during_measurement),
        "completedTrialIdsDuringMeasurement": sorted(
            completed_trial_ids_during_measurement
        ),
        "queueWaitNanosecondsByTrial": queue_wait_nanoseconds_by_trial,
        "activeTrialNanosecondsDuringMeasurement": active_trial_nanoseconds,
        "eventTypes": dict(Counter(event.get("eventType") for event in events)),
        "runtimeInstanceId": next(iter(runtime_instance_ids), None),
    }


def validate_trial_csv(
    path: Path,
    driver_result: dict[str, Any],
    run: dict[str, Any],
    errors: list[str],
    expected_seed_field: str = "trialSeeds",
    expected_count_field: str = "requestedTrials",
) -> dict[str, Any]:
    with path.open("r", encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        required_fields = {
            "trialId",
            "trialIndex",
            "gameSeed",
            "agent1Name",
            "agent2Name",
            "status",
            "attemptId",
            "runtimeInstanceId",
            "slotIndex",
            "runtimeExecutionDurationNanoseconds",
            "playbackDurationMilliseconds",
            "terminationReason",
            "winnerPlayer",
            "endType",
            "player1Rank",
            "player2Rank",
            "countOfSetupMoves",
            "countOfPlayoutMoves",
            "player1Turns",
            "player2Turns",
            "agent1DecisionCount",
            "agent1ThinkingTimeMilliseconds",
            "agent2DecisionCount",
            "agent2ThinkingTimeMilliseconds",
            "totalAgentDecisionCount",
            "totalAgentThinkingTimeMilliseconds",
        }
        csv_fields = set(reader.fieldnames or [])
        missing_fields = required_fields - csv_fields
        if missing_fields:
            errors.append(
                f"{path.name}: Trial artifacts are missing required fields: "
                f"{', '.join(sorted(missing_fields))}."
            )
        rows = list(reader)
    ids = [row.get("trialId", "") for row in rows]
    seed_values = [row.get("gameSeed", "") for row in rows]
    partial_execution = (
        driver_result.get("abortRequested") is True
        or driver_result.get("saturationDurationReached") is True
    )
    attempted_rows = [row for row in rows if row.get("attemptId")]
    attempted_trial_ids = [row.get("trialId", "") for row in attempted_rows]
    runtime_instance_ids = {
        row.get("runtimeInstanceId", "")
        for row in attempted_rows
        if row.get("runtimeInstanceId", "")
    }
    if len(ids) != len(set(ids)):
        errors.append(f"{path.name}: duplicate Trial IDs were found.")
    expected_count = int(driver_result.get(expected_count_field, -1))
    if len(rows) != expected_count:
        errors.append(
            f"{path.name}: expected {expected_count} Trial rows, found {len(rows)}."
        )
    if not all(ids) or not all(seed_values):
        errors.append(
            f"{path.name}: every Trial must have an ID and a persisted game seed."
        )
    agent_pairs = {
        (row.get("agent1Name", ""), row.get("agent2Name", "")) for row in rows
    }
    if any(not first or not second for first, second in agent_pairs):
        errors.append(f"{path.name}: every Trial must identify both assigned agents.")
    if any(
        first not in {"Random", "UCT"} or second not in {"Random", "UCT"}
        for first, second in agent_pairs
    ):
        errors.append(
            f"{path.name}: Trial artifacts contain an agent outside the benchmark Random/UCT matrix."
        )
    if len(agent_pairs) > 1:
        errors.append(
            f"{path.name}: agent assignments changed within one workload run."
        )
    if any(
        not row.get("runtimeInstanceId") or not row.get("slotIndex")
        for row in attempted_rows
    ):
        errors.append(
            f"{path.name}: every attempted Trial must have runtimeInstanceId and slotIndex."
        )
    if len(runtime_instance_ids) > 1:
        errors.append(
            f"{path.name}: a single run cannot contain more than one runtime generation."
        )
    driver_runtime_instance_id = driver_result.get("runtimeInstanceId")
    if (
        not isinstance(driver_runtime_instance_id, str)
        or not driver_runtime_instance_id.strip()
    ):
        errors.append(
            f"{path.name}: driver-result.json must declare runtimeInstanceId."
        )
    elif runtime_instance_ids != {driver_runtime_instance_id}:
        errors.append(
            f"{path.name}: runtimeInstanceId differs from driver-result.json."
        )
    if driver_result.get("runtimeProcessCount") != 1 or isinstance(
        driver_result.get("runtimeProcessCount"), bool
    ):
        errors.append(
            f"{path.name}: driver result must explicitly declare runtimeProcessCount = 1."
        )
    for row in rows:
        if not row.get("attemptId") and partial_execution:
            # Duration-bounded saturation intentionally leaves queued Trials
            # unattempted; they must still retain their persisted IDs and seeds.
            continue
        try:
            slot_index = int(row.get("slotIndex", ""))
            configured_slot_count = run.get("trialSlotCount")
            if (
                slot_index < 0
                or not isinstance(configured_slot_count, int)
                or slot_index >= configured_slot_count
            ):
                raise ValueError(
                    "slot index is outside the configured Trial-slot range"
                )
        except (TypeError, ValueError):
            errors.append(
                f"{path.name}: Trial {row.get('trialIndex')} has an invalid slotIndex."
            )

    configuration = run.get("configuration", {})
    workload_configuration = (
        configuration.get("workload", {}) if isinstance(configuration, dict) else {}
    )
    if not isinstance(workload_configuration, dict):
        errors.append(
            f"{path.name}: run configuration must include the canonical workload profile."
        )
        workload_configuration = {}
    maximum_moves = workload_configuration.get("maxPossibleMoves")
    maximum_turns = workload_configuration.get("maxTurnsPerPlayer")
    configured_assignments = workload_configuration.get("assignments")
    expected_agent_pair: tuple[str, str] | None = None
    if isinstance(configured_assignments, list):
        agents_by_player = {
            assignment.get("numberOfPlayer"): assignment.get("registeredAgentName")
            for assignment in configured_assignments
            if isinstance(assignment, dict)
        }
        if set(agents_by_player) == {1, 2} and all(
            agents_by_player.get(player) in {"Random", "UCT"} for player in (1, 2)
        ):
            expected_agent_pair = (agents_by_player[1], agents_by_player[2])
    if expected_agent_pair is None:
        errors.append(
            f"{path.name}: run workload must declare canonical assignments for players one and two."
        )
    elif agent_pairs and agent_pairs != {expected_agent_pair}:
        errors.append(
            f"{path.name}: Trial agent names differ from the configured player assignments."
        )
    expected_seeds = (
        configuration.get(expected_seed_field)
        if isinstance(configuration, dict)
        else None
    )
    point_seeds = run.get(expected_seed_field)
    if point_seeds != expected_seeds:
        errors.append(
            f"{path.name}: run record and driver configuration disagree on the seed plan."
        )
    try:
        expected_seeds = validate_seed_plan(
            expected_seeds, expected_count, f"{path.name} expected seed plan"
        )
    except ValidationError as error:
        errors.append(str(error))
        expected_seeds = []

    parsed_seeds: list[int] = []
    execution_durations_nanoseconds: dict[str, int] = {}
    for row in rows:
        try:
            index = int(row["trialIndex"])
            seed = int(row["gameSeed"])
            if seed < -(1 << 63) or seed >= (1 << 63):
                raise ValueError("seed is outside signed 64-bit range")
            if (
                index < 1
                or index > len(expected_seeds)
                or expected_seeds[index - 1] != seed
            ):
                errors.append(
                    f"{path.name}: Trial {row.get('trialIndex')} game seed differs from its persisted seed plan."
                )
            parsed_seeds.append(seed)
        except (KeyError, TypeError, ValueError):
            errors.append(
                f"{path.name}: Trial {row.get('trialIndex')} has an invalid Trial number or signed 64-bit game seed."
            )
        duration_text = row.get("runtimeExecutionDurationNanoseconds", "")
        if duration_text.isdigit() and int(duration_text) > 0:
            execution_durations_nanoseconds[row.get("trialId", "")] = int(duration_text)
        elif row.get("status") in {"completed", "truncated"} and not partial_execution:
            errors.append(
                f"{path.name}: completed Trial {row.get('trialIndex')} has no positive runtime execution duration in nanoseconds."
            )
        winner_text = row.get("winnerPlayer", "")
        if winner_text and (
            not winner_text.isdigit() or int(winner_text) not in {1, 2}
        ):
            errors.append(
                f"{path.name}: Trial {row.get('trialIndex')} has an invalid winnerPlayer."
            )
        for rank_field in ("player1Rank", "player2Rank"):
            rank_text = row.get(rank_field, "")
            if rank_text:
                try:
                    rank_value = float(rank_text)
                    if not math.isfinite(rank_value) or rank_value <= 0:
                        raise ValueError("rank must be finite and positive")
                except ValueError:
                    errors.append(
                        f"{path.name}: Trial {row.get('trialIndex')} has an invalid {rank_field}."
                    )
        if row.get("status") in {"completed", "truncated"}:
            numeric_metrics = (
                "countOfSetupMoves",
                "countOfPlayoutMoves",
                "player1Turns",
                "player2Turns",
                "agent1DecisionCount",
                "agent1ThinkingTimeMilliseconds",
                "agent2DecisionCount",
                "agent2ThinkingTimeMilliseconds",
                "totalAgentDecisionCount",
                "totalAgentThinkingTimeMilliseconds",
            )
            parsed_metrics: dict[str, int] = {}
            for field in numeric_metrics:
                value = row.get(field, "")
                if not value.isdigit():
                    errors.append(
                        f"{path.name}: completed Trial {row.get('trialIndex')} has missing or invalid {field}."
                    )
                else:
                    parsed_metrics[field] = int(value)
            if not row.get("terminationReason"):
                errors.append(
                    f"{path.name}: completed Trial {row.get('trialIndex')} has no terminationReason."
                )
            if len(parsed_metrics) == len(numeric_metrics):
                if (
                    isinstance(maximum_moves, int)
                    and not isinstance(maximum_moves, bool)
                    and parsed_metrics["countOfPlayoutMoves"] > maximum_moves
                ):
                    errors.append(
                        f"{path.name}: Trial {row.get('trialIndex')} exceeds the workload maxPossibleMoves bound."
                    )
                if (
                    isinstance(maximum_turns, int)
                    and not isinstance(maximum_turns, bool)
                    and any(
                        parsed_metrics[field] > maximum_turns
                        for field in ("player1Turns", "player2Turns")
                    )
                ):
                    errors.append(
                        f"{path.name}: Trial {row.get('trialIndex')} exceeds the workload maxTurnsPerPlayer bound."
                    )
                expected_decisions = (
                    parsed_metrics["agent1DecisionCount"]
                    + parsed_metrics["agent2DecisionCount"]
                )
                expected_thinking = (
                    parsed_metrics["agent1ThinkingTimeMilliseconds"]
                    + parsed_metrics["agent2ThinkingTimeMilliseconds"]
                )
                if parsed_metrics["totalAgentDecisionCount"] != expected_decisions:
                    errors.append(
                        f"{path.name}: Trial {row.get('trialIndex')} totalAgentDecisionCount is inconsistent."
                    )
                if (
                    parsed_metrics["totalAgentThinkingTimeMilliseconds"]
                    != expected_thinking
                ):
                    errors.append(
                        f"{path.name}: Trial {row.get('trialIndex')} totalAgentThinkingTimeMilliseconds is inconsistent."
                    )
    if len(parsed_seeds) != len(set(parsed_seeds)):
        errors.append(
            f"{path.name}: duplicate game seeds were found within one Simulation."
        )

    required_hashes = {
        "sourceSha256": driver_result.get("sourceSha256"),
        "optionConfigurationSha256": driver_result.get("optionConfigurationSha256"),
        "agentConfigurationSha256": driver_result.get("agentConfigurationSha256"),
        "ludiiJarSha256": driver_result.get("ludiiJarSha256"),
    }
    for field, expected in required_hashes.items():
        if not isinstance(expected, str) or not re.fullmatch(r"[0-9a-f]{64}", expected):
            errors.append(f"{path.name}: driver result has no valid {field}.")
            continue
        for row in rows:
            if row.get(field) != expected:
                errors.append(
                    f"{path.name}: Trial {row.get('trialIndex')} has missing or inconsistent {field}."
                )
    unsuccessful_attempts = [
        row.get("trialIndex")
        for row in attempted_rows
        if row.get("status") not in {"completed", "truncated"}
    ]
    if run.get("mode") == "saturation" and unsuccessful_attempts:
        errors.append(
            f"{path.name}: saturation attempted Trials must all complete or truncate successfully; "
            f"unsuccessful Trial indexes: {unsuccessful_attempts}."
        )
    incomplete = [
        row.get("trialIndex")
        for row in rows
        if row.get("status") not in {"completed", "truncated"}
    ]
    if not partial_execution and incomplete:
        errors.append(
            f"{path.name}: successful run contains incomplete Trial statuses at indexes {incomplete}."
        )
    missing_attempts = [
        row.get("trialIndex") for row in rows if not row.get("attemptId")
    ]
    if not partial_execution and missing_attempts:
        errors.append(
            f"{path.name}: successful run has Trials without Attempt identity: {missing_attempts}."
        )
    successful_trial_ids = [
        row.get("trialId", "")
        for row in attempted_rows
        if row.get("status") in {"completed", "truncated"}
    ]
    return {
        "trialCount": len(rows),
        "trialIds": ids,
        "attemptedTrialIds": attempted_trial_ids,
        "successfulTrialIds": successful_trial_ids,
        "gameSeeds": seed_values,
        "statuses": dict(Counter(row.get("status") for row in rows)),
        "runtimeInstanceId": next(iter(runtime_instance_ids), None),
        "runtimeExecutionDurationsNanoseconds": execution_durations_nanoseconds,
    }


def validate_game_seed_applications(
    trial_reports: list[dict[str, Any]],
    seed_applications: dict[str, str],
    warnings: list[str],
) -> dict[str, Any]:
    """Report seed provenance differences without blocking performance analysis.

    A stored game seed is useful run metadata, but it does not make UCT/agent execution
    replayable: agent-private random sources and scheduling are outside this seed contract.
    Keep the comparison visible as diagnostics, never as a throughput/latency acceptance gate.
    """
    persisted_seeds: dict[str, str] = {}
    attempted_trial_ids: set[str] = set()
    successful_trial_ids: set[str] = set()
    duplicate_trial_ids = 0

    for report in trial_reports:
        trial_ids = report.get("trialIds", [])
        game_seeds = report.get("gameSeeds", [])
        if len(trial_ids) != len(game_seeds):
            duplicate_trial_ids += abs(len(trial_ids) - len(game_seeds)) or 1
            continue
        for trial_id, game_seed in zip(trial_ids, game_seeds, strict=True):
            if trial_id in persisted_seeds:
                duplicate_trial_ids += 1
            persisted_seeds[trial_id] = game_seed
        attempted_trial_ids.update(report.get("attemptedTrialIds", []))
        successful_trial_ids.update(report.get("successfulTrialIds", []))

    missing_successful = sorted(successful_trial_ids - set(seed_applications))
    unknown_runtime = sorted(set(seed_applications) - set(persisted_seeds))
    never_attempted = sorted(set(seed_applications) - attempted_trial_ids)
    mismatched = sorted(
        trial_id
        for trial_id, applied_seed in seed_applications.items()
        if trial_id in persisted_seeds and applied_seed != persisted_seeds[trial_id]
    )
    diagnostics = {
        "persistedTrialCount": len(persisted_seeds),
        "attemptedTrialCount": len(attempted_trial_ids),
        "successfulTrialCount": len(successful_trial_ids),
        "runtimeSeedApplicationCount": len(seed_applications),
        "missingSuccessfulSeedApplicationCount": len(missing_successful),
        "unknownRuntimeSeedApplicationCount": len(unknown_runtime),
        "neverAttemptedSeedApplicationCount": len(never_attempted),
        "seedValueMismatchCount": len(mismatched),
        "duplicateTrialIdCount": duplicate_trial_ids,
        "sampleMismatchedTrialIds": mismatched[:10],
        "replayGuarantee": "not-provided",
    }
    if any(
        diagnostics[key]
        for key in (
            "missingSuccessfulSeedApplicationCount",
            "unknownRuntimeSeedApplicationCount",
            "neverAttemptedSeedApplicationCount",
            "seedValueMismatchCount",
            "duplicateTrialIdCount",
        )
    ):
        warnings.append(
            "Non-blocking game-seed provenance diagnostics: "
            f"{diagnostics['seedValueMismatchCount']} value mismatches, "
            f"{diagnostics['missingSuccessfulSeedApplicationCount']} missing successful-trial events, "
            f"{diagnostics['unknownRuntimeSeedApplicationCount']} unknown runtime IDs, "
            f"{diagnostics['neverAttemptedSeedApplicationCount']} events for non-attempted Trials, "
            f"{diagnostics['duplicateTrialIdCount']} duplicate/misaligned Trial IDs. "
            "Agent-level deterministic replay is not guaranteed and these differences do not invalidate performance measurements."
        )
    return diagnostics


def saturation_queue_has_unattempted_backlog(trial_report: dict[str, Any]) -> bool:
    """Require at least one preloaded Trial that was never dispatched."""
    trial_ids = trial_report.get("trialIds")
    attempted_trial_ids = trial_report.get("attemptedTrialIds")
    return (
        isinstance(trial_ids, list)
        and isinstance(attempted_trial_ids, list)
        and bool(trial_ids)
        and len(attempted_trial_ids) < len(trial_ids)
    )


def validate_run_artifacts(run_directory: Path, run: dict[str, Any]) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []
    partials: list[str] = []
    if not isinstance(run, dict):
        return {
            "eligibleForAnalysis": False,
            "errors": ["run.json must be a JSON object."],
            "warnings": [],
            "missingArtifacts": [],
            "runtimeTraces": [],
            "coordinatorTraces": [],
        }
    driver_result_path = run_directory / "driver-result.json"
    trials_path = run_directory / "trials.csv"
    resources_path = run_directory / "resources-50ms.csv"

    driver_configuration = run.get("configuration", {})
    if not isinstance(driver_configuration, dict):
        errors.append("Driver configuration must be a JSON object.")
        driver_configuration = {}
    configured_slots_value = run.get("trialSlotCount")
    if (
        not isinstance(configured_slots_value, int)
        or isinstance(configured_slots_value, bool)
        or configured_slots_value < 1
    ):
        errors.append(
            "Every campaign run must explicitly declare a positive trialSlotCount."
        )
        configured_slots = 1
    else:
        configured_slots = configured_slots_value
    if run.get("runtimeProcessCount") != 1 or isinstance(
        run.get("runtimeProcessCount"), bool
    ):
        errors.append(
            "Every campaign point must explicitly declare runtimeProcessCount = 1."
        )
    if (
        not isinstance(driver_configuration, dict)
        or driver_configuration.get("runtimeProcessCount") != 1
        or isinstance(driver_configuration.get("runtimeProcessCount"), bool)
    ):
        errors.append(
            "Every driver configuration must explicitly declare runtimeProcessCount = 1."
        )
    if isinstance(driver_configuration, dict) and not isinstance(
        driver_configuration.get("runtimeLibraryDirectory"), str
    ):
        errors.append("Driver configuration must declare runtimeLibraryDirectory.")

    if driver_result_path.is_file():
        loaded_driver_result = load_json(driver_result_path)
        if not isinstance(loaded_driver_result, dict):
            errors.append("driver-result.json must be a JSON object.")
            driver_result = {}
        else:
            driver_result = loaded_driver_result
            if driver_result.get("runtimeProcessCount") != 1 or isinstance(
                driver_result.get("runtimeProcessCount"), bool
            ):
                errors.append(
                    "Driver result must explicitly declare runtimeProcessCount = 1."
                )
    else:
        driver_result = {}

    for path in (driver_result_path, trials_path, resources_path):
        if not path.is_file():
            partials.append(str(path.relative_to(run_directory)))
    if partials:
        return {
            "eligibleForAnalysis": False,
            "errors": errors,
            "warnings": warnings,
            "missingArtifacts": partials,
            "runtimeTraces": [],
            "coordinatorTraces": [],
        }
    validate_resource_sample_csv(resources_path, errors)
    trial_report = validate_trial_csv(trials_path, driver_result, run, errors)
    warmup_trial_report = None
    warmup_count_value = driver_result.get("requestedWarmupTrials", 0)
    if (
        not isinstance(warmup_count_value, int)
        or isinstance(warmup_count_value, bool)
        or warmup_count_value < 0
    ):
        errors.append(
            "Driver result requestedWarmupTrials must be a non-negative integer."
        )
        warmup_count = 0
    else:
        warmup_count = warmup_count_value
    if warmup_count > 0:
        warmup_path = run_directory / "warmup" / "trials.csv"
        if not warmup_path.is_file():
            partials.append("warmup/trials.csv")
        else:
            warmup_driver_result = {**driver_result, "requestedTrials": warmup_count}
            warmup_trial_report = validate_trial_csv(
                warmup_path,
                warmup_driver_result,
                run,
                errors,
                expected_seed_field="warmupTrialSeeds",
            )
    planned_saturation_stop = (
        run.get("status") == "completed"
        and run.get("mode") == "saturation"
        and driver_result.get("saturationDurationReached") is True
    )
    measured_trial_ids = set(
        trial_report["attemptedTrialIds"]
        if planned_saturation_stop
        else trial_report["trialIds"]
    )
    runtime_traces = []
    coordinator_traces = []
    events_directory = run_directory / "events"
    if not events_directory.is_dir():
        partials.append("events/")
    else:
        for path in sorted(events_directory.glob("runtime-*.jsonl")):
            runtime_traces.append(
                validate_runtime_trace(
                    path, configured_slots, errors, measured_trial_ids
                )
            )
        for path in sorted(events_directory.glob("coordinator-*.jsonl")):
            coordinator_traces.append(
                validate_coordinator_trace(
                    path, errors, configured_slots, measured_trial_ids
                )
            )
    if not runtime_traces:
        partials.append("events/runtime-*.jsonl")
    if run.get("status") == "completed":
        if len(runtime_traces) != 1:
            errors.append(
                f"Completed run must contain exactly one runtime process trace, found {len(runtime_traces)}."
            )
        for trace in runtime_traces:
            if int(trace.get("runtimeSampleCount", 0)) < 1:
                errors.append(
                    f"{Path(trace['path']).name}: completed runtime has no JVM telemetry sample."
                )
        trace_runtime_ids = {
            trace.get("runtimeInstanceId")
            for trace in runtime_traces
            if trace.get("runtimeInstanceId")
        }
        expected_runtime_id = driver_result.get("runtimeInstanceId")
        if len(trace_runtime_ids) != 1:
            errors.append(
                "Completed run must identify exactly one runtimeInstanceId in its runtime trace."
            )
        elif expected_runtime_id != next(iter(trace_runtime_ids)):
            errors.append(
                "Runtime trace runtimeInstanceId differs from driver-result.json."
            )
        if trial_report.get("runtimeInstanceId") and trace_runtime_ids != {
            trial_report["runtimeInstanceId"]
        }:
            errors.append(
                "Trial CSV runtimeInstanceId differs from the runtime event trace."
            )
        if (
            warmup_trial_report
            and warmup_trial_report.get("runtimeInstanceId")
            and trace_runtime_ids != {warmup_trial_report["runtimeInstanceId"]}
        ):
            errors.append(
                "Warm-up Trial runtimeInstanceId differs from the runtime event trace."
            )
        trace_execution_durations = {
            trial_id: duration
            for trace in runtime_traces
            for trial_id, duration in trace.get(
                "executionDurationsNanoseconds", {}
            ).items()
        }
        all_trial_reports = [trial_report] + (
            [warmup_trial_report] if warmup_trial_report else []
        )
        for report in all_trial_reports:
            for trial_id in report["trialIds"]:
                artifact_duration = report["runtimeExecutionDurationsNanoseconds"].get(
                    trial_id
                )
                trace_duration = trace_execution_durations.get(trial_id)
                if artifact_duration != trace_duration:
                    errors.append(
                        f"Trial {trial_id} runtime execution duration differs between trials.csv "
                        "and the authoritative runtime monotonic trace."
                    )
        seed_applications = {
            trial_id: seed
            for trace in runtime_traces
            for trial_id, seed in trace.get("gameSeedApplications", {}).items()
        }
        for trace in runtime_traces:
            warnings.extend(trace.get("seedApplicationWarnings", []))
        seed_diagnostics = validate_game_seed_applications(
            all_trial_reports, seed_applications, warnings
        )
    else:
        seed_diagnostics = {}
    if not coordinator_traces:
        partials.append("events/coordinator-*.jsonl")
    coordinator_concurrency = max(
        (
            int(item.get("maximumMeasuredConcurrentTrials", 0))
            for item in coordinator_traces
        ),
        default=0,
    )
    if run.get("status") == "completed" and len(coordinator_traces) != 1:
        errors.append(
            f"Completed run must have exactly one coordinator event trace, found {len(coordinator_traces)}."
        )
    coordinator_trace = coordinator_traces[0] if len(coordinator_traces) == 1 else None
    coordinator_runtime_id = (
        coordinator_trace.get("runtimeInstanceId") if coordinator_trace else None
    )
    runtime_instance_id = driver_result.get("runtimeInstanceId")
    if (
        run.get("status") == "completed"
        and coordinator_runtime_id != runtime_instance_id
    ):
        errors.append(
            "Coordinator trace runtimeInstanceId differs from the runtime process identity."
        )
    coordinator_concurrency_metrics = (
        None
        if coordinator_trace is None
        else {
            "meanActiveTrials": coordinator_trace.get("meanMeasuredConcurrentTrials"),
            "maximumActiveTrials": coordinator_trace.get(
                "maximumMeasuredConcurrentTrials"
            ),
            "measurementDurationNanoseconds": coordinator_trace.get(
                "measurementDurationNanoseconds"
            ),
            "activeTrialNanoseconds": coordinator_trace.get(
                "activeTrialNanosecondsDuringMeasurement"
            ),
            "completedTrialsDuringMeasurement": coordinator_trace.get(
                "completedTrialsDuringMeasurement"
            ),
            "completedTrialIdsDuringMeasurement": coordinator_trace.get(
                "completedTrialIdsDuringMeasurement", []
            ),
            "queueWaitNanosecondsByTrial": coordinator_trace.get(
                "queueWaitNanosecondsByTrial", {}
            ),
            "source": "coordinator-monotonic-event-intervals",
        }
    )
    expected_processes = 1
    if run.get("status") == "completed":
        if len(runtime_traces) != expected_processes:
            errors.append(
                f"Completed run used {len(runtime_traces)} runtime process trace(s); exactly one is required."
            )
        if coordinator_concurrency < configured_slots:
            errors.append(
                f"Coordinator trace proved only {coordinator_concurrency} concurrent Trial(s), "
                f"below the configured Trial-slot capacity of {configured_slots}."
            )
        if (
            max(
                (
                    int(item.get("maximumMeasuredActiveSlots", 0))
                    for item in runtime_traces
                ),
                default=0,
            )
            < configured_slots
        ):
            errors.append(
                f"Runtime trace did not prove {configured_slots} simultaneous Trial slot(s)."
            )
    if run.get("status") == "completed":
        if not driver_result.get("simulationId"):
            errors.append("Completed run has no measured Simulation ID.")
        expected_simulation_status = (
            "Paused" if planned_saturation_stop else "Completed"
        )
        if driver_result.get("simulationStatus") != expected_simulation_status:
            errors.append(
                "Completed run's measured Simulation status was "
                f"{driver_result.get('simulationStatus')!r}; expected {expected_simulation_status!r}."
            )
        completed_trials = driver_result.get("completedTrials")
        requested_trials = driver_result.get("requestedTrials")
        if planned_saturation_stop:
            target_duration = run.get("configuration", {}).get(
                "saturationDurationSeconds"
            )
            minimum_fraction = run.get("configuration", {}).get(
                "saturationMinimumDurationFraction", 0.98
            )
            elapsed_nanoseconds = driver_result.get("measurementElapsedNanoseconds")
            if (
                not isinstance(target_duration, (int, float))
                or isinstance(target_duration, bool)
                or target_duration <= 0
                or not isinstance(minimum_fraction, (int, float))
                or isinstance(minimum_fraction, bool)
                or not 0.5 <= float(minimum_fraction) <= 1.0
                or not isinstance(elapsed_nanoseconds, int)
                or isinstance(elapsed_nanoseconds, bool)
                or elapsed_nanoseconds
                < target_duration * float(minimum_fraction) * 1_000_000_000
                or not isinstance(completed_trials, int)
                or isinstance(completed_trials, bool)
                or not isinstance(requested_trials, int)
                or isinstance(requested_trials, bool)
                or not 0 < completed_trials < requested_trials
                or not saturation_queue_has_unattempted_backlog(trial_report)
                or int(
                    coordinator_concurrency_metrics.get(
                        "completedTrialsDuringMeasurement", 0
                    )
                    or 0
                )
                <= 0
            ):
                errors.append(
                    "Duration-bounded saturation must meet its minimum steady-state window, "
                    "complete at least one Trial within that window, and retain at least one never-dispatched Trial in the queued backlog."
                )
        elif (
            not isinstance(completed_trials, int)
            or isinstance(completed_trials, bool)
            or not isinstance(requested_trials, int)
            or isinstance(requested_trials, bool)
            or completed_trials != requested_trials
        ):
            errors.append(
                "Completed run has incomplete or invalid measured Trial count."
            )
    return {
        "eligibleForAnalysis": not errors
        and not partials
        and run.get("status") == "completed",
        "errors": errors,
        "warnings": warnings,
        "seedDiagnostics": seed_diagnostics,
        "missingArtifacts": partials,
        "trialReport": trial_report,
        "warmupTrialReport": warmup_trial_report,
        "runtimeTraces": runtime_traces,
        "coordinatorTraces": coordinator_traces,
        "maximumConcurrentTrials": coordinator_concurrency,
        "coordinatorConcurrency": coordinator_concurrency_metrics,
        "expectedRuntimeProcessCount": expected_processes,
        "driverResult": driver_result,
    }


def validate_campaign(campaign_directory: Path) -> dict[str, Any]:
    manifest_path = campaign_directory / "campaign-manifest.json"
    if not manifest_path.is_file():
        raise ValidationError(f"Campaign manifest not found: {manifest_path}")
    manifest = validate_campaign_manifest_schema(load_json(manifest_path))
    points = manifest.get("points", [])
    errors: list[str] = []
    warnings: list[str] = []
    missing: list[str] = []

    configuration_path = campaign_directory / "configuration.json"
    if not configuration_path.is_file():
        missing.append("configuration.json")
    else:
        try:
            campaign_config = load_json(configuration_path)
            actual_fingerprint = sha256_bytes(canonical_json_bytes(campaign_config))
            if actual_fingerprint != manifest.get("configurationFingerprint"):
                errors.append(
                    "configuration.json: fingerprint does not match campaign-manifest.json."
                )
            else:
                # The canonical catalogue was checked before command-line workload filters
                # were applied. The persisted campaign config therefore describes only
                # the selected workload subset and must be validated as such.
                ensure_campaign_config(
                    campaign_config, require_complete_workload_matrix=False
                )
        except ValidationError as error:
            errors.append(f"configuration.json: {error}")
    validated_points = []
    trial_sets: dict[tuple[str, str, int], tuple[list[str], list[str]]] = {}
    observed_profiling_modes: list[str] = []
    for point in points:
        relative = point.get("runDirectory")
        if not relative:
            missing.append(
                f"{point.get('workloadId')}/{point.get('trialSlotCount')}/rep-{point.get('repetition')}: no run directory"
            )
            validated_points.append(
                {
                    "point": point,
                    "eligibleForAnalysis": False,
                    "errors": ["No run directory"],
                }
            )
            continue
        run_directory = campaign_directory / relative
        run_path = run_directory / "run.json"
        if not run_path.is_file():
            missing.append(str(run_path.relative_to(campaign_directory)))
            validated_points.append(
                {
                    "point": point,
                    "eligibleForAnalysis": False,
                    "errors": ["Missing run.json"],
                }
            )
            continue
        run = load_json(run_path)
        if not isinstance(run, dict):
            errors.append(f"{relative}: run.json must be a JSON object.")
            validated_points.append(
                {
                    "point": point,
                    "eligibleForAnalysis": False,
                    "errors": ["run.json must be a JSON object."],
                    "missingArtifacts": [],
                    "coordinatorConcurrency": None,
                }
            )
            continue
        observed_profiling_modes.append(str(run.get("profilingMode", "unprofiled")))
        result = validate_run_artifacts(run_directory, run)
        recorded_hashes = run.get("artifactHashes")
        if run.get("status") == "completed" and recorded_hashes != hash_run_artifacts(
            run_directory
        ):
            result.setdefault("errors", []).append(
                "Artifact hashes do not match run.json."
            )
            result["eligibleForAnalysis"] = False
        if result.get("trialReport"):
            key = (point["workloadId"], point["mode"], int(point["repetition"]))
            trial_sets.setdefault(
                key,
                (result["trialReport"]["trialIds"], result["trialReport"]["gameSeeds"]),
            )
            if point["mode"] == "fixed-work":
                current = (
                    result["trialReport"]["trialIds"],
                    result["trialReport"]["gameSeeds"],
                )
                prior = trial_sets[key]
                if current != prior:
                    errors.append(
                        f"Fixed-work Trial-slot configuration mismatch for workload/mode/repetition {key}: Trial IDs or seeds differ."
                    )
        errors.extend(f"{relative}: {error}" for error in result.get("errors", []))
        warnings.extend(f"{relative}: {warning}" for warning in result.get("warnings", []))
        missing.extend(
            f"{relative}: {item}" for item in result.get("missingArtifacts", [])
        )
        validated_points.append(
            {
                "point": point,
                "eligibleForAnalysis": result["eligibleForAnalysis"],
                "errors": result.get("errors", []),
                "warnings": result.get("warnings", []),
                "seedDiagnostics": result.get("seedDiagnostics", {}),
                "missingArtifacts": result.get("missingArtifacts", []),
                "coordinatorConcurrency": result.get("coordinatorConcurrency"),
            }
        )
    expected_profiling_mode = str(
        manifest.get("runtime", {}).get("profilingMode", "unprofiled")
    )
    errors.extend(
        validate_profiling_mode_consistency(
            expected_profiling_mode, observed_profiling_modes
        )
    )
    all_complete = len(points) == manifest.get("expectedPointCount") and all(
        item.get("eligibleForAnalysis") for item in validated_points
    )
    eligible = (
        all_complete
        and not errors
        and not missing
        and manifest.get("status") == "completed"
    )
    return {
        "schemaVersion": SCHEMA_VERSION,
        "campaignId": manifest.get("campaignId"),
        "validatedAt": utc_now(),
        "eligibleForAnalysis": eligible,
        "expectedPointCount": manifest.get("expectedPointCount"),
        "validatedPointCount": len(validated_points),
        "completedPointCount": sum(
            1 for item in validated_points if item.get("eligibleForAnalysis")
        ),
        "errors": errors,
        "warnings": warnings,
        "missingOrPartialArtifacts": missing,
        "points": validated_points,
    }


def percentile(values: list[float], quantile: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return float(ordered[0])
    position = (len(ordered) - 1) * quantile
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return float(ordered[lower])
    return float(
        ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)
    )


def nearest_rank_percentile(values: list[float], quantile: float) -> float | None:
    """Return the conservative nearest-rank percentile without interpolating below a sample."""
    if not values:
        return None
    if not 0 < quantile <= 1:
        raise ValueError("quantile must be in the interval (0, 1].")
    ordered = sorted(values)
    index = max(0, math.ceil(quantile * len(ordered)) - 1)
    return float(ordered[index])


def collect_memory_measurement(
    run_directory: Path, run: dict[str, Any]
) -> dict[str, int]:
    """Collect peak JVM heap+non-heap and runtime RSS only during the measured interval."""
    driver_result = run.get("driverResult")
    if not isinstance(driver_result, dict):
        raise ValidationError(
            f"{run_directory}: missing driverResult for memory calibration."
        )
    started = driver_result.get("measurementStartedAtUnixMilliseconds")
    finished = driver_result.get("measurementFinishedAtUnixMilliseconds")
    if (
        not isinstance(started, int)
        or isinstance(started, bool)
        or not isinstance(finished, int)
        or isinstance(finished, bool)
        or finished <= started
    ):
        raise ValidationError(
            f"{run_directory}: invalid measured interval for memory calibration."
        )

    runtime_samples = []
    for event_path in sorted((run_directory / "events").glob("runtime-*.jsonl")):
        for event in read_jsonl(event_path):
            sample_time = event.get("wallClockUnixMilliseconds")
            metrics = event.get("runtimeMetrics")
            if (
                event.get("eventType") == "runtime_sample"
                and isinstance(sample_time, int)
                and started <= sample_time <= finished
                and isinstance(metrics, dict)
            ):
                heap = metrics.get("heap")
                non_heap = metrics.get("nonHeap")
                heap_used = heap.get("usedBytes") if isinstance(heap, dict) else None
                non_heap_used = (
                    non_heap.get("usedBytes") if isinstance(non_heap, dict) else None
                )
                if (
                    isinstance(heap_used, int)
                    and not isinstance(heap_used, bool)
                    and heap_used >= 0
                    and isinstance(non_heap_used, int)
                    and not isinstance(non_heap_used, bool)
                    and non_heap_used >= 0
                ):
                    runtime_samples.append((heap_used, non_heap_used))
    if not runtime_samples:
        raise ValidationError(
            f"{run_directory}: no JVM heap/non-heap samples in measured interval."
        )

    resource_path = run_directory / "resources-50ms.csv"
    if not resource_path.is_file():
        raise ValidationError(
            f"{run_directory}: missing resources-50ms.csv for memory calibration."
        )
    with resource_path.open("r", encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    rss_samples = [
        row
        for row in unique_resource_samples(rows)
        if row.get("phase") == "measured"
        and row.get("processTreeRssSampleComplete", "").lower() == "true"
        and row.get("simulationRuntimeRssBytes", "").isdigit()
        and int(row["simulationRuntimeRssBytes"]) > 0
    ]
    if not rss_samples:
        raise ValidationError(
            f"{run_directory}: no complete runtime RSS samples in measured interval."
        )
    return {
        "peakHeapUsedBytes": max(heap for heap, _ in runtime_samples),
        "peakNonHeapUsedBytes": max(non_heap for _, non_heap in runtime_samples),
        "peakHeapPlusNonHeapUsedBytes": max(
            heap + non_heap for heap, non_heap in runtime_samples
        ),
        "peakRuntimeRssBytes": max(
            int(row["simulationRuntimeRssBytes"]) for row in rss_samples
        ),
        "jvmSampleCount": len(runtime_samples),
        "runtimeRssSampleCount": len(rss_samples),
    }


def derive_marginal_memory_budget(
    measurements: dict[str, dict[int, dict[int, dict[str, int]]]],
    policy: dict[str, Any],
) -> dict[str, Any]:
    """Derive a conservative per-slot budget from paired workload/repetition measurements."""
    calibration = policy["memoryCalibration"]
    slot_counts = calibration["slotCounts"]
    minimum_repetitions = calibration["minimumRepetitions"]
    percentile_value = float(calibration["percentile"])
    percentile_method = calibration["percentileMethod"]
    comparison_aggregation = calibration["comparisonAggregation"]
    safety_factor = float(calibration["safetyFactor"])
    required_kinds = set(calibration["requiredWorkloadKinds"])

    if not measurements:
        raise ValidationError("No workload memory measurements were supplied.")
    observed_kinds = {
        kind
        for record in measurements.values()
        for kind in record.get("memoryCalibrationKinds", [])
    }
    missing_kinds = sorted(required_kinds - observed_kinds)
    if missing_kinds:
        raise ValidationError(
            "Memory calibration is missing representative workload kinds: "
            + ", ".join(missing_kinds)
        )

    workload_reports = []
    workload_p95_estimates: list[float] = []
    for workload_id, record in sorted(measurements.items()):
        runs = record.get("runs", {})
        repetitions = sorted(runs)
        if len(repetitions) < minimum_repetitions:
            raise ValidationError(
                f"Workload {workload_id} has {len(repetitions)} repetitions; {minimum_repetitions} are required."
            )
        workload_candidates: list[float] = []
        comparisons = []
        repetition_summaries = []
        for repetition in repetitions:
            by_slot = runs[repetition]
            missing_slots = sorted(set(slot_counts) - set(by_slot))
            if missing_slots:
                raise ValidationError(
                    f"Workload {workload_id} repetition {repetition} is missing calibration slot counts {missing_slots}."
                )
            repetition_candidates: list[float] = []
            for lower_index, lower_slots in enumerate(slot_counts):
                for upper_slots in slot_counts[lower_index + 1 :]:
                    lower = by_slot[lower_slots]
                    upper = by_slot[upper_slots]
                    divisor = upper_slots - lower_slots
                    heap_delta = (
                        upper["peakHeapPlusNonHeapUsedBytes"]
                        - lower["peakHeapPlusNonHeapUsedBytes"]
                    )
                    rss_delta = (
                        upper["peakRuntimeRssBytes"] - lower["peakRuntimeRssBytes"]
                    )
                    heap_slope = max(0.0, heap_delta / divisor)
                    rss_slope = max(0.0, rss_delta / divisor)
                    candidate = max(heap_slope, rss_slope)
                    repetition_candidates.append(candidate)
                    comparisons.append(
                        {
                            "repetition": repetition,
                            "fromSlots": lower_slots,
                            "toSlots": upper_slots,
                            "heapPlusNonHeapDeltaBytes": heap_delta,
                            "heapPlusNonHeapBytesPerAdditionalSlot": heap_slope,
                            "runtimeRssDeltaBytes": rss_delta,
                            "runtimeRssBytesPerAdditionalSlot": rss_slope,
                            "conservativeBytesPerAdditionalSlot": candidate,
                        }
                    )
            if not repetition_candidates:
                raise ValidationError(
                    f"Workload {workload_id} repetition {repetition} produced no slot-pair comparisons."
                )
            # The three pairwise slopes in one repetition share the same 1/2/4 runs
            # and are correlated. Collapse them before treating repetitions as the
            # statistical sample population.
            if comparison_aggregation == "maximum-per-repetition":
                repetition_candidate = max(repetition_candidates)
            else:
                raise ValidationError(
                    f"Unsupported memory comparison aggregation: {comparison_aggregation}."
                )
            worst_repetition_candidate = repetition_candidate
            workload_candidates.append(worst_repetition_candidate)
            repetition_summaries.append(
                {
                    "repetition": repetition,
                    "pairwiseComparisonCount": len(repetition_candidates),
                    "worstMarginalBytesPerAdditionalSlot": worst_repetition_candidate,
                }
            )
        if percentile_method == "nearest-rank":
            p95 = nearest_rank_percentile(workload_candidates, percentile_value)
        else:
            raise ValidationError(
                f"Unsupported memory calibration percentile method: {percentile_method}."
            )
        if p95 is None:
            raise ValidationError(
                f"Workload {workload_id} produced no marginal memory observations."
            )
        workload_p95_estimates.append(p95)
        measurements_by_repetition = [
            {
                "repetition": repetition,
                "slots": {str(slot): runs[repetition][slot] for slot in slot_counts},
            }
            for repetition in repetitions
        ]
        workload_reports.append(
            {
                "workloadId": workload_id,
                "memoryCalibrationKinds": sorted(
                    record.get("memoryCalibrationKinds", [])
                ),
                "repetitionCount": len(repetitions),
                "marginalSampleCount": len(workload_candidates),
                "pairwiseComparisonCount": len(comparisons),
                "marginalP95BytesPerSlot": math.ceil(p95),
                "marginalSamplesByRepetition": repetition_summaries,
                "measurementsByRepetition": measurements_by_repetition,
                "comparisons": comparisons,
            }
        )

    # Use the highest per-workload percentile, not a pooled percentile that could hide a
    # memory-heavy UCT profile behind several lower-footprint Random workloads.
    global_p95 = max(workload_p95_estimates) if workload_p95_estimates else None
    if global_p95 is None:
        raise ValidationError(
            "Memory calibration produced no marginal memory observations."
        )
    if global_p95 <= 0:
        raise ValidationError(
            "Memory calibration did not observe positive marginal memory growth; "
            "a non-zero per-slot budget cannot be defensibly derived."
        )
    recommended_bytes = math.ceil(global_p95 * safety_factor)
    recommended_mib = math.ceil(recommended_bytes / BYTES_PER_MEBIBYTE)
    admission = policy["trialSlotAdmission"]
    return {
        "method": "paired fixed-work marginal peak; per slot-pair maximum of JVM heap+non-heap delta and runtime RSS delta; non-positive deltas floored at zero; worst slot-pair slope within each repetition; nearest-rank percentile across independent repetitions; highest per-workload percentile selected",
        "percentileMethod": percentile_method,
        "comparisonAggregation": comparison_aggregation,
        "sampleUnit": "one worst slot-pair slope per independent workload repetition",
        "slotCounts": list(slot_counts),
        "minimumRepetitions": minimum_repetitions,
        "percentile": percentile_value,
        "safetyFactor": safety_factor,
        "worstWorkloadMarginalP95BytesPerSlot": math.ceil(global_p95),
        "recommendedPerTrialSlotBudgetBytes": recommended_bytes,
        "recommendedPerTrialSlotBudgetMiB": recommended_mib,
        "environmentVariable": admission["calibratedMemoryBudgetEnvironmentVariable"],
        "operatorOptIn": f"{admission['calibratedMemoryBudgetEnvironmentVariable']}={recommended_mib}",
        "workloads": workload_reports,
        "status": "ready_for_operator_review_not_automatically_approved",
    }


def build_memory_calibration_report(campaign_directory: Path) -> dict[str, Any]:
    """Validate and summarize a complete one-JVM 1/2/4 fixed-work calibration campaign."""
    policy = load_resource_policy()
    validation = validate_campaign(campaign_directory)
    if not validation.get("eligibleForAnalysis"):
        raise ValidationError(
            "Memory calibration requires a fully validated campaign; run validation first and resolve all errors."
        )
    manifest = validate_campaign_manifest_schema(
        load_json(campaign_directory / "campaign-manifest.json")
    )
    configuration = load_json(campaign_directory / "configuration.json")
    calibration = policy["memoryCalibration"]
    if calibration.get("mode") != "fixed-work":
        raise ValidationError(
            "The resource policy memoryCalibration.mode must be fixed-work."
        )
    expected_profiling = calibration.get("profilingMode", "unprofiled")
    if manifest.get("runtime", {}).get("profilingMode") != expected_profiling:
        raise ValidationError(
            f"Memory calibration requires profiling mode {expected_profiling!r}."
        )
    matrix = configuration.get("matrix", {})
    if "fixed-work" not in matrix.get("modes", []):
        raise ValidationError(
            "Memory calibration campaign configuration does not include fixed-work mode."
        )
    configured_repetitions = matrix.get("repetitions")
    minimum_repetitions = calibration["minimumRepetitions"]
    if (
        not isinstance(configured_repetitions, int)
        or configured_repetitions < minimum_repetitions
    ):
        raise ValidationError(
            f"Memory calibration requires at least {minimum_repetitions} campaign repetitions."
        )

    slot_counts = calibration["slotCounts"]
    required_slot_counts = calibration["requiredSlotCounts"]
    if not set(slot_counts).issubset(set(matrix.get("trialSlotCounts", []))):
        raise ValidationError(
            f"Memory calibration requires configured slot counts {slot_counts}."
        )
    if not set(required_slot_counts).issubset(slot_counts):
        raise ValidationError(
            "Memory calibration requiredSlotCounts must be included in slotCounts."
        )
    workloads = {item["id"]: item for item in configuration["workloads"]}
    points = manifest.get("points", [])
    if any(point.get("mode") != "fixed-work" for point in points):
        raise ValidationError(
            "Memory calibration campaign must contain fixed-work points only."
        )
    observed_slot_counts = {point.get("trialSlotCount") for point in points}
    additional_slot_counts = observed_slot_counts - set(slot_counts)
    if any(
        not isinstance(slot, int) or slot <= max(slot_counts)
        for slot in additional_slot_counts
    ):
        raise ValidationError(
            "Only higher-slot fixed-work extensions may accompany the 1/2/4 memory calibration points."
        )
    # A later fixed-work extension may append 8-slot points to the same campaign.
    # Keep the calibration estimator anchored to the original 1/2/4 sample ladder.
    selected_points = [
        point for point in points if point.get("trialSlotCount") in set(slot_counts)
    ]

    expected_points = {
        (workload_id, repetition, slot_count)
        for workload_id in workloads
        for repetition in range(1, configured_repetitions + 1)
        for slot_count in slot_counts
    }
    observed_points = {
        (point.get("workloadId"), point.get("repetition"), point.get("trialSlotCount"))
        for point in selected_points
    }
    if observed_points != expected_points:
        missing_points = sorted(expected_points - observed_points)[:10]
        unexpected_points = sorted(observed_points - expected_points)[:10]
        raise ValidationError(
            "Memory calibration requires complete workload/repetition/slot coverage; "
            f"missing={missing_points}, unexpected={unexpected_points}."
        )

    measurements: dict[str, dict[str, Any]] = {}
    for point in selected_points:
        workload_id = point["workloadId"]
        if workload_id not in workloads:
            raise ValidationError(
                f"Campaign point references unknown workload {workload_id}."
            )
        slot_count = point["trialSlotCount"]
        if slot_count not in slot_counts:
            continue
        run_directory = campaign_directory / point["runDirectory"]
        run = load_json(run_directory / "run.json")
        if (
            run.get("status") != "completed"
            or run.get("profilingMode") != expected_profiling
        ):
            raise ValidationError(
                f"{run_directory}: memory calibration requires completed, {expected_profiling} runs."
            )
        workload = workloads[workload_id]
        kinds = workload.get("memoryCalibrationKinds")
        if (
            not isinstance(kinds, list)
            or not kinds
            or any(not isinstance(kind, str) for kind in kinds)
        ):
            raise ValidationError(
                f"Workload {workload_id} does not declare memoryCalibrationKinds."
            )
        observed = collect_memory_measurement(run_directory, run)
        repetition = int(point["repetition"])
        workload_measurements = measurements.setdefault(
            workload_id, {"memoryCalibrationKinds": sorted(kinds), "runs": {}}
        )
        repetition_measurements = workload_measurements["runs"].setdefault(
            repetition, {}
        )
        if slot_count in repetition_measurements:
            raise ValidationError(
                f"Duplicate memory calibration point for {workload_id}, repetition {repetition}, slots {slot_count}."
            )
        repetition_measurements[slot_count] = observed

    derived = derive_marginal_memory_budget(measurements, policy)
    return {
        "schemaVersion": SCHEMA_VERSION,
        "campaignId": manifest.get("campaignId"),
        "generatedAt": utc_now(),
        "campaignValidation": {
            "eligibleForAnalysis": True,
            "validatedPointCount": validation.get("validatedPointCount"),
            "completedPointCount": validation.get("completedPointCount"),
        },
        "resourcePolicySha256": sha256_file(RESOURCE_POLICY_PATH),
        "runtimeProcessCount": 1,
        "profilingMode": expected_profiling,
        "trialSeedPairingValidated": True,
        "calibration": derived,
    }


def repetition_statistics(values: list[float]) -> dict[str, float | int | None]:
    if not values:
        return {
            "count": 0,
            "median": None,
            "minimum": None,
            "maximum": None,
            "sampleStandardDeviation": None,
            "medianAbsoluteDeviation": None,
            "coefficientOfVariation": None,
        }
    median = statistics.median(values)
    stdev = statistics.stdev(values) if len(values) > 1 else None
    mad = statistics.median([abs(value - median) for value in values])
    return {
        "count": len(values),
        "median": median,
        "minimum": min(values),
        "maximum": max(values),
        "sampleStandardDeviation": stdev,
        "medianAbsoluteDeviation": mad,
        "coefficientOfVariation": None
        if stdev is None or median == 0
        else stdev / median,
    }


def parse_gc_logs(log_directory: Path) -> dict[str, Any]:
    pause_durations_milliseconds: list[float] = []
    log_count = 0
    expression = re.compile(
        r"\bPause\b.*?\b(?P<duration>\d+(?:[.,]\d+)?)(?P<unit>us|ms|s)\b"
    )
    for path in sorted(log_directory.glob("gc-*.log")):
        log_count += 1
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            match = expression.search(line)
            if not match:
                continue
            # HotSpot's unified GC log uses the process locale's decimal separator.
            # Normalize decimal commas before parsing so artifacts remain portable.
            duration = float(match.group("duration").replace(",", "."))
            unit = match.group("unit")
            pause_durations_milliseconds.append(
                duration / 1000
                if unit == "us"
                else duration * 1000
                if unit == "s"
                else duration
            )
    return {
        "logCount": log_count,
        "pauseCount": len(pause_durations_milliseconds),
        "totalPauseMilliseconds": sum(pause_durations_milliseconds),
        "maximumPauseMilliseconds": max(pause_durations_milliseconds)
        if pause_durations_milliseconds
        else None,
        "pauseP95Milliseconds": percentile(pause_durations_milliseconds, 0.95),
    }


def runtime_metrics_from_traces(events_directory: Path) -> list[dict[str, Any]]:
    samples = []
    for path in sorted(events_directory.glob("runtime-*.jsonl")):
        for event in read_jsonl(path):
            if event.get("eventType") == "runtime_sample" and isinstance(
                event.get("runtimeMetrics"), dict
            ):
                sample = dict(event["runtimeMetrics"])
                sample["processId"] = event.get("processId")
                sample["monotonicNanoseconds"] = event.get("monotonicNanoseconds")
                samples.append(sample)
    return samples


def summarize_jvm_runtime_metrics(samples: list[dict[str, Any]]) -> dict[str, Any]:
    """Summarize sampled and cumulative JVM metrics without summing cumulative counters repeatedly."""
    by_process: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for sample in samples:
        process_id = sample.get("processId")
        if isinstance(process_id, int):
            by_process[process_id].append(sample)

    def maximum_metric(path: tuple[str, ...]) -> int | None:
        values = []
        for process_samples in by_process.values():
            for sample in process_samples:
                value: Any = sample
                for key in path:
                    value = value.get(key) if isinstance(value, dict) else None
                if isinstance(value, int) and value >= 0:
                    values.append(value)
        return max(values) if values else None

    peak_pool_usage: dict[str, int] = {}
    peak_pool_peak_usage: dict[str, int] = {}
    collector_deltas: dict[str, dict[str, int]] = defaultdict(
        lambda: {"collectionCount": 0, "collectionTimeMilliseconds": 0}
    )
    class_load_deltas = {"totalLoadedClassCount": 0, "unloadedClassCount": 0}

    for process_samples in by_process.values():
        process_samples.sort(key=lambda sample: sample.get("monotonicNanoseconds", -1))
        first, last = process_samples[0], process_samples[-1]
        for sample in process_samples:
            pools = sample.get("memoryPools")
            if not isinstance(pools, list):
                continue
            for pool in pools:
                if not isinstance(pool, dict) or not isinstance(pool.get("name"), str):
                    continue
                name = pool["name"]
                for field, target in (
                    ("usage", peak_pool_usage),
                    ("peakUsage", peak_pool_peak_usage),
                ):
                    memory = pool.get(field)
                    used = memory.get("usedBytes") if isinstance(memory, dict) else None
                    if isinstance(used, int) and used >= 0:
                        target[name] = max(target.get(name, 0), used)

        first_collectors = {
            item.get("name"): item
            for item in first.get("garbageCollectors", [])
            if isinstance(item, dict) and isinstance(item.get("name"), str)
        }
        last_collectors = {
            item.get("name"): item
            for item in last.get("garbageCollectors", [])
            if isinstance(item, dict) and isinstance(item.get("name"), str)
        }
        for name, final in last_collectors.items():
            initial = first_collectors.get(name, {})
            for field in ("collectionCount", "collectionTimeMilliseconds"):
                before = initial.get(field)
                after = final.get(field)
                if (
                    isinstance(before, int)
                    and isinstance(after, int)
                    and after >= before
                ):
                    collector_deltas[name][field] += after - before

        for field in class_load_deltas:
            before = first.get(field)
            after = last.get(field)
            if isinstance(before, int) and isinstance(after, int) and after >= before:
                class_load_deltas[field] += after - before

    return {
        "processCount": len(by_process),
        "sampleCount": len(samples),
        "peakHeapUsedBytes": maximum_metric(("heap", "usedBytes")),
        "peakHeapCommittedBytes": maximum_metric(("heap", "committedBytes")),
        "maximumHeapBytes": maximum_metric(("heap", "maxBytes")),
        "peakNonHeapUsedBytes": maximum_metric(("nonHeap", "usedBytes")),
        "peakNonHeapCommittedBytes": maximum_metric(("nonHeap", "committedBytes")),
        "peakLiveThreadCount": maximum_metric(("liveThreadCount",)),
        "peakThreadCount": maximum_metric(("peakThreadCount",)),
        "totalStartedThreadCount": maximum_metric(("totalStartedThreadCount",)),
        "peakLoadedClassCount": maximum_metric(("loadedClassCount",)),
        "classLoadDeltas": class_load_deltas,
        "memoryPoolPeakUsageBytes": dict(sorted(peak_pool_usage.items())),
        "memoryPoolReportedPeakUsageBytes": dict(sorted(peak_pool_peak_usage.items())),
        "garbageCollectorDeltas": {
            name: values for name, values in sorted(collector_deltas.items())
        },
        "totalGarbageCollectionCount": sum(
            item["collectionCount"] for item in collector_deltas.values()
        ),
        "totalGarbageCollectionTimeMilliseconds": sum(
            item["collectionTimeMilliseconds"] for item in collector_deltas.values()
        ),
    }


def process_cpu_cores_during_measurement(
    resource_rows: list[dict[str, str]],
    cpu_time_field: str = "aggregateProcessTreeCpuTimeNanoseconds",
) -> float | None:
    samples = [
        sample
        for sample in unique_resource_samples(resource_rows)
        if sample.get("phase") == "measured"
        and sample.get("processTreeCpuSampleComplete", "").lower() == "true"
    ]
    if len(samples) < 2:
        return None
    first, last = samples[0], samples[-1]
    try:
        cpu_delta = int(last[cpu_time_field]) - int(first[cpu_time_field])
        elapsed_delta = int(last["elapsedNanoseconds"]) - int(
            first["elapsedNanoseconds"]
        )
    except (KeyError, ValueError):
        return None
    if elapsed_delta <= 0 or cpu_delta < 0:
        return None
    return cpu_delta / elapsed_delta


def validate_profiling_mode_consistency(
    expected_mode: str, observed_modes: Iterable[str]
) -> list[str]:
    modes = set(observed_modes)
    errors = []
    if len(modes) > 1:
        errors.append(
            "A campaign cannot mix profiling modes across points; run unprofiled, JFR, "
            "and NMT measurements as separate campaigns."
        )
    if modes and modes != {expected_mode}:
        errors.append(
            f"Run profiling modes {sorted(modes)} disagree with the campaign mode {expected_mode!r}."
        )
    return errors


def calculate_slot_count_comparisons(
    rows: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """Compare one-runtime Trial-slot counts against the single-slot baseline."""
    baseline_rows = {
        (row["workloadId"], row["mode"], row["repetition"]): row
        for row in rows
        if int(row["trialSlotCount"]) == 1
    }
    fixed_work_comparisons = []
    saturation_comparisons = []
    for row in rows:
        trial_slot_count = int(row["trialSlotCount"])
        baseline = baseline_rows.get(
            (row["workloadId"], row["mode"], row["repetition"])
        )
        if baseline is None or trial_slot_count == 1:
            continue
        common = {
            "workloadId": row["workloadId"],
            "trialSlotCount": trial_slot_count,
            "repetition": row["repetition"],
            "baselineTrialSlotCount": 1,
        }
        if row["mode"] == "fixed-work":
            measured_elapsed = row["measurementElapsedSeconds"]
            end_to_end_elapsed = row["endToEndElapsedSeconds"]
            baseline_measured_elapsed = baseline["measurementElapsedSeconds"]
            baseline_end_to_end_elapsed = baseline["endToEndElapsedSeconds"]
            if (
                min(
                    measured_elapsed,
                    baseline_measured_elapsed,
                    end_to_end_elapsed,
                    baseline_end_to_end_elapsed,
                )
                <= 0
            ):
                continue
            fixed_work_comparisons.append(
                {
                    **common,
                    "measurementCompletionTimeSpeedup": baseline_measured_elapsed
                    / measured_elapsed,
                    "endToEndCompletionTimeSpeedup": baseline_end_to_end_elapsed
                    / end_to_end_elapsed,
                }
            )
        elif row["mode"] == "saturation":
            throughput = row["throughputTrialsPerSecond"]
            baseline_throughput = baseline["throughputTrialsPerSecond"]
            slot_scaling_factor = trial_slot_count
            if (
                throughput is None
                or baseline_throughput is None
                or throughput <= 0
                or baseline_throughput <= 0
            ):
                continue
            throughput_speedup = throughput / baseline_throughput
            saturation_comparisons.append(
                {
                    **common,
                    "slotScalingFactor": slot_scaling_factor,
                    "throughputSpeedup": throughput_speedup,
                    "scalingEfficiency": throughput_speedup / slot_scaling_factor,
                }
            )

    geometric_means = []
    for trial_slot_count in sorted(
        {item["trialSlotCount"] for item in fixed_work_comparisons}
    ):
        per_workload = []
        for workload in sorted({item["workloadId"] for item in fixed_work_comparisons}):
            ratios = [
                item["measurementCompletionTimeSpeedup"]
                for item in fixed_work_comparisons
                if item["trialSlotCount"] == trial_slot_count
                and item["workloadId"] == workload
            ]
            if ratios and all(value > 0 for value in ratios):
                per_workload.append(statistics.median(ratios))
        if per_workload:
            geometric_means.append(
                {
                    "trialSlotCount": trial_slot_count,
                    "geometricMeanOfPerWorkloadMedianSpeedup": statistics.geometric_mean(
                        per_workload
                    ),
                    "workloadCount": len(per_workload),
                }
            )
    return fixed_work_comparisons, saturation_comparisons, geometric_means


def comparison_summary_for_point(
    point: dict[str, Any],
    fixed_work_comparisons: list[dict[str, Any]],
    saturation_comparisons: list[dict[str, Any]],
) -> dict[str, Any]:
    key = (point["workloadId"], point["trialSlotCount"])
    fixed = (
        [
            item
            for item in fixed_work_comparisons
            if (item["workloadId"], item["trialSlotCount"]) == key
        ]
        if point["mode"] == "fixed-work"
        else []
    )
    saturation = (
        [
            item
            for item in saturation_comparisons
            if (item["workloadId"], item["trialSlotCount"]) == key
        ]
        if point["mode"] == "saturation"
        else []
    )
    return {
        "fixedWorkMeasurementCompletionTimeSpeedup": repetition_statistics(
            [item["measurementCompletionTimeSpeedup"] for item in fixed]
        ),
        "fixedWorkEndToEndCompletionTimeSpeedup": repetition_statistics(
            [item["endToEndCompletionTimeSpeedup"] for item in fixed]
        ),
        "saturationThroughputSpeedup": repetition_statistics(
            [item["throughputSpeedup"] for item in saturation]
        ),
        "saturationScalingEfficiency": repetition_statistics(
            [item["scalingEfficiency"] for item in saturation]
        ),
    }


def summarize_gameplay_trials(trials: list[dict[str, Any]]) -> dict[str, Any]:
    """Summarize outcomes, game progression, and agent decision cost independently of throughput."""
    result_trials = [
        trial for trial in trials if trial.get("status") in {"completed", "truncated"}
    ]
    naturally_ended_trials = [
        trial for trial in result_trials if trial.get("status") == "completed"
    ]
    winners = Counter(
        str(trial["winnerPlayer"])
        for trial in naturally_ended_trials
        if trial.get("winnerPlayer") is not None
    )
    wins_by_agent: Counter[str] = Counter()
    appearances_by_agent: Counter[str] = Counter()
    ranks_by_agent: dict[str, list[float]] = defaultdict(list)
    decisions_by_agent: dict[str, list[int]] = defaultdict(list)
    thinking_by_agent: dict[str, list[int]] = defaultdict(list)
    total_decisions_by_agent: Counter[str] = Counter()
    total_thinking_by_agent: Counter[str] = Counter()
    for trial in naturally_ended_trials:
        winner = trial.get("winnerPlayer")
        if winner in {1, 2}:
            winner_agent = trial.get(f"agent{winner}Name")
            if winner_agent:
                wins_by_agent[str(winner_agent)] += 1
        for player in (1, 2):
            agent_name = trial.get(f"agent{player}Name")
            if not agent_name:
                continue
            appearances_by_agent[str(agent_name)] += 1
            rank = trial.get(f"player{player}Rank")
            if rank is not None:
                ranks_by_agent[str(agent_name)].append(float(rank))

    # Decision cost describes completed executions, including capped/truncated games;
    # only naturally ended games participate in win-rate and ranking denominators.
    for trial in result_trials:
        for player in (1, 2):
            agent_name = trial.get(f"agent{player}Name")
            if not agent_name:
                continue
            decisions = trial.get(f"agent{player}DecisionCount")
            if decisions is not None:
                decisions_by_agent[str(agent_name)].append(int(decisions))
                total_decisions_by_agent[str(agent_name)] += int(decisions)
            thinking_time = trial.get(f"agent{player}ThinkingTimeMilliseconds")
            if thinking_time is not None:
                thinking_by_agent[str(agent_name)].append(int(thinking_time))
                total_thinking_by_agent[str(agent_name)] += int(thinking_time)

    terminations = Counter(
        str(trial["terminationReason"])
        for trial in trials
        if trial.get("terminationReason")
    )
    end_types = Counter(
        str(trial["endType"]) for trial in trials if trial.get("endType")
    )
    without_winner = [
        trial for trial in result_trials if trial.get("winnerPlayer") is None
    ]
    naturally_ended_without_winner = [
        trial for trial in naturally_ended_trials if trial.get("winnerPlayer") is None
    ]
    truncated_without_winner = [
        trial for trial in without_winner if trial.get("status") == "truncated"
    ]
    return {
        "trialCount": len(trials),
        "resultTrialCount": len(result_trials),
        "naturallyEndedTrialCount": len(naturally_ended_trials),
        "winsByPlayer": dict(sorted(winners.items())),
        "winsByAgent": dict(sorted(wins_by_agent.items())),
        "agentAppearances": dict(sorted(appearances_by_agent.items())),
        "winRateByAgent": {
            name: wins_by_agent[name] / count
            for name, count in sorted(appearances_by_agent.items())
        },
        "trialsWithoutUniqueWinner": len(without_winner),
        "naturalEndsWithoutWinner": len(naturally_ended_without_winner),
        "truncatedTrialsWithoutWinner": len(truncated_without_winner),
        "statusCounts": dict(
            sorted(
                Counter(
                    str(trial.get("status")) for trial in trials if trial.get("status")
                ).items()
            )
        ),
        "terminationReasons": dict(sorted(terminations.items())),
        "endTypes": dict(sorted(end_types.items())),
        "rankByPlayer": {
            "player1": repetition_statistics(
                [
                    trial["player1Rank"]
                    for trial in naturally_ended_trials
                    if trial.get("player1Rank") is not None
                ]
            ),
            "player2": repetition_statistics(
                [
                    trial["player2Rank"]
                    for trial in naturally_ended_trials
                    if trial.get("player2Rank") is not None
                ]
            ),
        },
        "rankByAgent": {
            name: repetition_statistics(values)
            for name, values in sorted(ranks_by_agent.items())
        },
        "playoutMoves": repetition_statistics(
            [
                trial["countOfPlayoutMoves"]
                for trial in result_trials
                if trial.get("countOfPlayoutMoves") is not None
            ]
        ),
        "turnsByPlayer": {
            "player1": repetition_statistics(
                [
                    trial["player1Turns"]
                    for trial in result_trials
                    if trial.get("player1Turns") is not None
                ]
            ),
            "player2": repetition_statistics(
                [
                    trial["player2Turns"]
                    for trial in result_trials
                    if trial.get("player2Turns") is not None
                ]
            ),
        },
        "agentDecisionCountBySlot": {
            "slot1": repetition_statistics(
                [
                    trial["agent1DecisionCount"]
                    for trial in result_trials
                    if trial.get("agent1DecisionCount") is not None
                ]
            ),
            "slot2": repetition_statistics(
                [
                    trial["agent2DecisionCount"]
                    for trial in result_trials
                    if trial.get("agent2DecisionCount") is not None
                ]
            ),
            "total": repetition_statistics(
                [
                    trial["totalAgentDecisionCount"]
                    for trial in result_trials
                    if trial.get("totalAgentDecisionCount") is not None
                ]
            ),
        },
        "agentDecisionCountByAgent": {
            name: repetition_statistics(values)
            for name, values in sorted(decisions_by_agent.items())
        },
        "agentThinkingTimeMillisecondsBySlot": {
            "slot1": repetition_statistics(
                [
                    trial["agent1ThinkingTimeMilliseconds"]
                    for trial in result_trials
                    if trial.get("agent1ThinkingTimeMilliseconds") is not None
                ]
            ),
            "slot2": repetition_statistics(
                [
                    trial["agent2ThinkingTimeMilliseconds"]
                    for trial in result_trials
                    if trial.get("agent2ThinkingTimeMilliseconds") is not None
                ]
            ),
            "total": repetition_statistics(
                [
                    trial["totalAgentThinkingTimeMilliseconds"]
                    for trial in result_trials
                    if trial.get("totalAgentThinkingTimeMilliseconds") is not None
                ]
            ),
        },
        "agentThinkingTimeMillisecondsByAgent": {
            name: repetition_statistics(values)
            for name, values in sorted(thinking_by_agent.items())
        },
        "agentMeanThinkingTimeMillisecondsPerDecision": {
            name: (
                total_thinking_by_agent[name] / total_decisions_by_agent[name]
                if total_decisions_by_agent[name] > 0
                else None
            )
            for name in sorted(total_thinking_by_agent)
        },
    }


def select_points_for_analysis(
    manifest_points: list[dict[str, Any]],
    validation: dict[str, Any],
    allow_partial: bool,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Select independently valid points; partial mode never relaxes a point's checks."""
    validation_points = {
        item.get("point", {}).get("runDirectory"): item
        for item in validation.get("points", [])
        if isinstance(item, dict) and isinstance(item.get("point"), dict)
    }
    analyzable: list[dict[str, Any]] = []
    excluded: list[dict[str, Any]] = []
    for point in manifest_points:
        result = validation_points.get(point.get("runDirectory"), {})
        if result.get("eligibleForAnalysis") is True:
            analyzable.append(point)
        else:
            excluded.append(
                {
                    "workloadId": point.get("workloadId"),
                    "mode": point.get("mode"),
                    "trialSlotCount": point.get("trialSlotCount"),
                    "repetition": point.get("repetition"),
                    "runDirectory": point.get("runDirectory"),
                    "errors": result.get("errors", ["No successful point validation result."]),
                    "missingArtifacts": result.get("missingArtifacts", []),
                }
            )
    if excluded and not allow_partial:
        raise ValidationError(
            "Campaign contains invalid or incomplete points; use --allow-partial to analyze only individually valid points."
        )
    if allow_partial:
        point_prefixes = tuple(
            f"{point.get('runDirectory')}:"
            for point in manifest_points
            if isinstance(point.get("runDirectory"), str)
        )
        campaign_errors = [
            error
            for error in validation.get("errors", [])
            if not any(error.startswith(prefix) for prefix in point_prefixes)
        ]
        campaign_missing = [
            artifact
            for artifact in validation.get("missingOrPartialArtifacts", [])
            if not any(artifact.startswith(prefix) for prefix in point_prefixes)
        ]
        if campaign_errors or campaign_missing:
            details = campaign_errors + campaign_missing
            raise ValidationError(
                "Campaign-level integrity checks failed; partial point analysis cannot bypass them: "
                + " ".join(details[:10])
            )
    if not analyzable:
        raise ValidationError("Campaign has no individually valid points to analyze.")
    return analyzable, excluded


def analyze_campaign(
    campaign_directory: Path, allow_partial: bool = False
) -> dict[str, Any]:
    # Re-read raw inputs before analysis; cached validation reports are never treated as authority.
    validation = validate_campaign(campaign_directory)
    manifest = validate_campaign_manifest_schema(
        load_json(campaign_directory / "campaign-manifest.json")
    )
    analyzable_points, excluded_points = select_points_for_analysis(
        manifest.get("points", []), validation, allow_partial
    )
    validation_points = {
        item.get("point", {}).get("runDirectory"): item
        for item in validation.get("points", [])
        if isinstance(item, dict) and isinstance(item.get("point"), dict)
    }
    rows = []
    per_trial = []
    observed_profiling_modes: list[str] = []
    expected_profiling_mode = str(
        manifest.get("runtime", {}).get("profilingMode", "unprofiled")
    )

    for point in analyzable_points:
        run_directory = campaign_directory / point["runDirectory"]
        run = load_json(run_directory / "run.json")
        observed_profiling_mode = str(run.get("profilingMode", "unprofiled"))
        observed_profiling_modes.append(observed_profiling_mode)
        if observed_profiling_mode != expected_profiling_mode:
            raise ValidationError(
                f"Run {point['runDirectory']} uses profiling mode {observed_profiling_mode!r}; "
                f"campaign mode is {expected_profiling_mode!r}."
            )

        driver = load_json(run_directory / "driver-result.json")
        with (run_directory / "trials.csv").open(
            "r", encoding="utf-8", newline=""
        ) as stream:
            trial_reader = csv.DictReader(stream)
            required_trial_fields = {
                "trialId",
                "trialIndex",
                "gameSeed",
                "agent1Name",
                "agent2Name",
                "runtimeInstanceId",
                "slotIndex",
                "runtimeExecutionDurationNanoseconds",
                "playbackDurationMilliseconds",
                "terminationReason",
                "winnerPlayer",
                "endType",
                "player1Rank",
                "player2Rank",
                "countOfSetupMoves",
                "countOfPlayoutMoves",
                "player1Turns",
                "player2Turns",
                "agent1DecisionCount",
                "agent1ThinkingTimeMilliseconds",
                "agent2DecisionCount",
                "agent2ThinkingTimeMilliseconds",
                "totalAgentDecisionCount",
                "totalAgentThinkingTimeMilliseconds",
            }
            missing_trial_fields = required_trial_fields - set(
                trial_reader.fieldnames or []
            )
            if missing_trial_fields:
                raise ValidationError(
                    f"{point['runDirectory']}/trials.csv is missing required current fields: "
                    f"{', '.join(sorted(missing_trial_fields))}."
                )
            trials = list(trial_reader)

        elapsed = float(driver["measurementElapsedNanoseconds"]) / 1_000_000_000
        coordinator_paths = sorted(
            (run_directory / "events").glob("coordinator-*.jsonl")
        )
        completed_during_measurement_ids: set[str] = set()
        if len(coordinator_paths) == 1:
            coordinator_events = read_jsonl(coordinator_paths[0])
            measurement_starts = [
                event.get("monotonicNanoseconds")
                for event in coordinator_events
                if event.get("eventType") == "measurement_started"
                and isinstance(event.get("monotonicNanoseconds"), int)
            ]
            measurement_ends = [
                event.get("monotonicNanoseconds")
                for event in coordinator_events
                if event.get("eventType") == "measurement_completed"
                and isinstance(event.get("monotonicNanoseconds"), int)
            ]
            if len(measurement_starts) == 1 and len(measurement_ends) == 1:
                committed_trial_ids = {
                    str(event.get("trialId"))
                    for event in coordinator_events
                    if event.get("eventType") == "persistence_completed"
                    and event.get("outcome") == "committed"
                    and isinstance(event.get("trialId"), str)
                }
                successful_trial_ids = {
                    str(response.get("trialId"))
                    for response in coordinator_events
                    if response.get("eventType") == "response_received"
                    and response.get("outcome") in {"completed", "truncated"}
                    and isinstance(response.get("trialId"), str)
                    and response.get("trialId") in committed_trial_ids
                }
                completed_during_measurement_ids = {
                    str(event["trialId"])
                    for event in coordinator_events
                    if event.get("eventType") == "slot_released"
                    and isinstance(event.get("trialId"), str)
                    and event.get("trialId") in successful_trial_ids
                    and measurement_starts[0]
                    <= event.get("monotonicNanoseconds", -1)
                    <= measurement_ends[0]
                }
        runtime_execution_durations_nanoseconds = [
            int(item["runtimeExecutionDurationNanoseconds"])
            for item in trials
            if item.get("trialId") in completed_during_measurement_ids
            if item.get("runtimeExecutionDurationNanoseconds", "").isdigit()
        ]
        playback_durations_milliseconds = [
            int(item["playbackDurationMilliseconds"])
            for item in trials
            if item.get("trialId") in completed_during_measurement_ids
            if item.get("playbackDurationMilliseconds", "").isdigit()
        ]
        resource_path = run_directory / "resources-50ms.csv"
        resource_errors: list[str] = []
        validate_resource_sample_csv(resource_path, resource_errors)
        if resource_errors:
            raise ValidationError(
                f"Resource samples for {point['runDirectory']} are invalid: "
                + " ".join(resource_errors)
            )
        resource_rows = read_resource_samples(resource_path)
        process_resources = summarize_process_resources(resource_rows)
        runtime_samples = runtime_metrics_from_traces(run_directory / "events")
        jvm_runtime = summarize_jvm_runtime_metrics(runtime_samples)
        gc_summary = parse_gc_logs(run_directory / "logs")
        native_memory_reports = sorted(
            str(path.relative_to(run_directory))
            for path in run_directory.glob("logs/*.native-memory.txt")
        )
        point_validation = validation_points.get(point["runDirectory"], {})
        coordinator_concurrency = point_validation.get("coordinatorConcurrency")
        if not isinstance(coordinator_concurrency, dict):
            measured_trial_ids = {
                item.get("trialId", "") for item in trials if item.get("trialId")
            }
            coordinator_paths = sorted(
                (run_directory / "events").glob("coordinator-*.jsonl")
            )
            if len(coordinator_paths) == 1:
                coordinator_concurrency_report = validate_coordinator_trace(
                    coordinator_paths[0],
                    [],
                    int(run.get("trialSlotCount", 1)),
                    measured_trial_ids,
                )
                coordinator_concurrency = {
                    "meanActiveTrials": coordinator_concurrency_report.get(
                        "meanMeasuredConcurrentTrials"
                    ),
                    "maximumActiveTrials": coordinator_concurrency_report.get(
                        "maximumMeasuredConcurrentTrials"
                    ),
                    "measurementDurationNanoseconds": coordinator_concurrency_report.get(
                        "measurementDurationNanoseconds"
                    ),
                    "activeTrialNanoseconds": coordinator_concurrency_report.get(
                        "activeTrialNanosecondsDuringMeasurement"
                    ),
                    "completedTrialsDuringMeasurement": coordinator_concurrency_report.get(
                        "completedTrialsDuringMeasurement"
                    ),
                    "completedTrialIdsDuringMeasurement": coordinator_concurrency_report.get(
                        "completedTrialIdsDuringMeasurement", []
                    ),
                    "queueWaitNanosecondsByTrial": coordinator_concurrency_report.get(
                        "queueWaitNanosecondsByTrial", {}
                    ),
                    "source": "coordinator-monotonic-event-intervals",
                }
            else:
                coordinator_concurrency = {}

        queue_wait_durations_nanoseconds = [
            int(value)
            for value in coordinator_concurrency.get(
                "queueWaitNanosecondsByTrial", {}
            ).values()
            if isinstance(value, int) and not isinstance(value, bool) and value >= 0
        ]
        queue_wait_nanoseconds_by_trial = coordinator_concurrency.get(
            "queueWaitNanosecondsByTrial", {}
        )
        row = {
            "workloadId": point["workloadId"],
            "mode": point["mode"],
            "runtimeProcessCount": 1,
            "trialSlotCount": int(point["trialSlotCount"]),
            "repetition": point["repetition"],
            "measuredTrialCount": point["measuredTrialCount"],
            "measurementElapsedSeconds": elapsed,
            "targetMeasurementDurationSeconds": point.get(
                "targetMeasurementDurationSeconds"
            ),
            "completedTrialCount": int(driver.get("completedTrials", 0)),
            "completedTrialsDuringMeasurement": len(completed_during_measurement_ids),
            "queuedTrialCount": sum(
                1 for trial in trials if not trial.get("attemptId")
            ),
            "requestedTrialCount": len(trials),
            "throughputTrialsPerSecond": (
                len(completed_during_measurement_ids) / elapsed if elapsed > 0 else None
            ),
            "endToEndElapsedSeconds": float(driver["elapsedNanoseconds"])
            / 1_000_000_000,
            **process_resources,
            "peakHeapUsedBytes": jvm_runtime["peakHeapUsedBytes"],
            "peakHeapCommittedBytes": jvm_runtime["peakHeapCommittedBytes"],
            "peakNonHeapUsedBytes": jvm_runtime["peakNonHeapUsedBytes"],
            "peakNonHeapCommittedBytes": jvm_runtime["peakNonHeapCommittedBytes"],
            "peakLiveThreadCount": jvm_runtime["peakLiveThreadCount"],
            "peakThreadCount": jvm_runtime["peakThreadCount"],
            "peakLoadedClassCount": jvm_runtime["peakLoadedClassCount"],
            "totalStartedThreadCount": jvm_runtime["totalStartedThreadCount"],
            "jvmRuntime": jvm_runtime,
            "meanCoordinatorActiveTrialCountDuringMeasurement": coordinator_concurrency.get(
                "meanActiveTrials"
            ),
            "maximumCoordinatorActiveTrialCountDuringMeasurement": coordinator_concurrency.get(
                "maximumActiveTrials"
            ),
            "coordinatorConcurrencySource": coordinator_concurrency.get(
                "source", "unavailable"
            ),
            "processCpuCoresDuringMeasurement": process_cpu_cores_during_measurement(
                resource_rows
            ),
            "simulationRuntimeCpuCoresDuringMeasurement": process_cpu_cores_during_measurement(
                resource_rows, "simulationRuntimeCpuTimeNanoseconds"
            ),
            "gc": gc_summary,
            "nativeMemoryReports": native_memory_reports,
            "profilingMode": observed_profiling_mode,
            "runtimeExecutionDurationP50Nanoseconds": percentile(
                runtime_execution_durations_nanoseconds, 0.50
            ),
            "runtimeExecutionDurationP95Nanoseconds": percentile(
                runtime_execution_durations_nanoseconds, 0.95
            ),
            "runtimeExecutionDurationP99Nanoseconds": percentile(
                runtime_execution_durations_nanoseconds, 0.99
            ),
            "queueWaitDurationP50Nanoseconds": percentile(
                queue_wait_durations_nanoseconds, 0.50
            ),
            "queueWaitDurationP95Nanoseconds": percentile(
                queue_wait_durations_nanoseconds, 0.95
            ),
            "queueWaitDurationP99Nanoseconds": percentile(
                queue_wait_durations_nanoseconds, 0.99
            ),
            "playbackDurationP50Milliseconds": percentile(
                playback_durations_milliseconds, 0.50
            ),
            "playbackDurationP95Milliseconds": percentile(
                playback_durations_milliseconds, 0.95
            ),
            "playbackDurationP99Milliseconds": percentile(
                playback_durations_milliseconds, 0.99
            ),
        }
        rows.append(row)
        for trial in trials:
            runtime_duration = trial.get("runtimeExecutionDurationNanoseconds", "")
            playback_duration = trial.get("playbackDurationMilliseconds", "")
            per_trial.append(
                {
                    "workloadId": point["workloadId"],
                    "mode": point["mode"],
                    "trialSlotCount": point["trialSlotCount"],
                    "repetition": point["repetition"],
                    "trialIndex": int(trial["trialIndex"]),
                    "status": trial.get("status") or None,
                    "completedWithinMeasurementWindow": trial.get("trialId")
                    in completed_during_measurement_ids,
                    "agent1Name": trial.get("agent1Name") or None,
                    "agent2Name": trial.get("agent2Name") or None,
                    "runtimeExecutionDurationNanoseconds": int(runtime_duration)
                    if runtime_duration.isdigit()
                    else None,
                    "queueWaitDurationNanoseconds": queue_wait_nanoseconds_by_trial.get(
                        trial.get("trialId")
                    ),
                    "playbackDurationMilliseconds": int(playback_duration)
                    if playback_duration.isdigit()
                    else None,
                    "terminationReason": trial.get("terminationReason") or None,
                    "winnerPlayer": optional_trial_int(trial, "winnerPlayer"),
                    "endType": trial.get("endType") or None,
                    "player1Rank": optional_trial_float(trial, "player1Rank"),
                    "player2Rank": optional_trial_float(trial, "player2Rank"),
                    "countOfSetupMoves": optional_trial_int(trial, "countOfSetupMoves"),
                    "countOfPlayoutMoves": optional_trial_int(
                        trial, "countOfPlayoutMoves"
                    ),
                    "player1Turns": optional_trial_int(trial, "player1Turns"),
                    "player2Turns": optional_trial_int(trial, "player2Turns"),
                    "agent1DecisionCount": optional_trial_int(
                        trial, "agent1DecisionCount"
                    ),
                    "agent1ThinkingTimeMilliseconds": optional_trial_int(
                        trial, "agent1ThinkingTimeMilliseconds"
                    ),
                    "agent2DecisionCount": optional_trial_int(
                        trial, "agent2DecisionCount"
                    ),
                    "agent2ThinkingTimeMilliseconds": optional_trial_int(
                        trial, "agent2ThinkingTimeMilliseconds"
                    ),
                    "totalAgentDecisionCount": optional_trial_int(
                        trial, "totalAgentDecisionCount"
                    ),
                    "totalAgentThinkingTimeMilliseconds": optional_trial_int(
                        trial, "totalAgentThinkingTimeMilliseconds"
                    ),
                }
            )

    profiling_errors = validate_profiling_mode_consistency(
        expected_profiling_mode, observed_profiling_modes
    )
    if profiling_errors:
        raise ValidationError(" ".join(profiling_errors))

    grouped: dict[tuple[str, str, int], list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[(row["workloadId"], row["mode"], int(row["trialSlotCount"]))].append(
            row
        )

    point_summaries = []
    for (workload, mode, trial_slot_count), samples in sorted(grouped.items()):
        point_summaries.append(
            {
                "workloadId": workload,
                "mode": mode,
                "runtimeProcessCount": 1,
                "trialSlotCount": trial_slot_count,
                "repetitions": len(samples),
                "gameplay": summarize_gameplay_trials(
                    [
                        trial
                        for trial in per_trial
                        if trial["workloadId"] == workload
                        and trial["mode"] == mode
                        and int(trial["trialSlotCount"]) == trial_slot_count
                    ]
                ),
                "measurementElapsedSeconds": repetition_statistics(
                    [item["measurementElapsedSeconds"] for item in samples]
                ),
                "targetMeasurementDurationSeconds": repetition_statistics(
                    [
                        item["targetMeasurementDurationSeconds"]
                        for item in samples
                        if item["targetMeasurementDurationSeconds"] is not None
                    ]
                ),
                "completedTrialCount": repetition_statistics(
                    [item["completedTrialCount"] for item in samples]
                ),
                "completedTrialsDuringMeasurement": repetition_statistics(
                    [item["completedTrialsDuringMeasurement"] for item in samples]
                ),
                "queuedTrialCount": repetition_statistics(
                    [item["queuedTrialCount"] for item in samples]
                ),
                "throughputTrialsPerSecond": repetition_statistics(
                    [
                        item["throughputTrialsPerSecond"]
                        for item in samples
                        if item["throughputTrialsPerSecond"] is not None
                    ]
                ),
                "endToEndElapsedSeconds": repetition_statistics(
                    [item["endToEndElapsedSeconds"] for item in samples]
                ),
                "peakSimulationRuntimeRssBytesDuringMeasurement": repetition_statistics(
                    [
                        item["peakSimulationRuntimeRssBytesDuringMeasurement"]
                        for item in samples
                        if item["peakSimulationRuntimeRssBytesDuringMeasurement"]
                        is not None
                    ]
                ),
                "meanSimulationRuntimeRssBytesDuringMeasurement": repetition_statistics(
                    [
                        item["meanSimulationRuntimeRssBytesDuringMeasurement"]
                        for item in samples
                        if item["meanSimulationRuntimeRssBytesDuringMeasurement"]
                        is not None
                    ]
                ),
                "peakBuildToolRssBytes": repetition_statistics(
                    [
                        item["peakBuildToolRssBytes"]
                        for item in samples
                        if item["peakBuildToolRssBytes"] is not None
                    ]
                ),
                "peakBuildToolRssBytesBeforeMeasurement": repetition_statistics(
                    [
                        item["peakBuildToolRssBytesBeforeMeasurement"]
                        for item in samples
                        if item["peakBuildToolRssBytesBeforeMeasurement"] is not None
                    ]
                ),
                "peakValidationHarnessRssBytesDuringMeasurement": repetition_statistics(
                    [
                        item["peakValidationHarnessRssBytesDuringMeasurement"]
                        for item in samples
                        if item["peakValidationHarnessRssBytesDuringMeasurement"]
                        is not None
                    ]
                ),
                "peakOtherProcessRssBytesDuringMeasurement": repetition_statistics(
                    [
                        item["peakOtherProcessRssBytesDuringMeasurement"]
                        for item in samples
                        if item["peakOtherProcessRssBytesDuringMeasurement"] is not None
                    ]
                ),
                "resourceSampleCount": repetition_statistics(
                    [item["resourceSampleCount"] for item in samples]
                ),
                "completeProcessTreeRssSampleCount": repetition_statistics(
                    [item["completeProcessTreeRssSampleCount"] for item in samples]
                ),
                "incompleteProcessTreeRssSampleCount": repetition_statistics(
                    [item["incompleteProcessTreeRssSampleCount"] for item in samples]
                ),
                "completeProcessTreeCpuSampleCount": repetition_statistics(
                    [item["completeProcessTreeCpuSampleCount"] for item in samples]
                ),
                "incompleteProcessTreeCpuSampleCount": repetition_statistics(
                    [item["incompleteProcessTreeCpuSampleCount"] for item in samples]
                ),
                "peakAggregateProcessTreeRssBytes": repetition_statistics(
                    [
                        item["peakAggregateProcessTreeRssBytes"]
                        for item in samples
                        if item["peakAggregateProcessTreeRssBytes"] is not None
                    ]
                ),
                "peakAggregateProcessTreeRssBytesDuringMeasurement": repetition_statistics(
                    [
                        item["peakAggregateProcessTreeRssBytesDuringMeasurement"]
                        for item in samples
                        if item["peakAggregateProcessTreeRssBytesDuringMeasurement"]
                        is not None
                    ]
                ),
                "meanAggregateProcessTreeRssBytesDuringMeasurement": repetition_statistics(
                    [
                        item["meanAggregateProcessTreeRssBytesDuringMeasurement"]
                        for item in samples
                        if item["meanAggregateProcessTreeRssBytesDuringMeasurement"]
                        is not None
                    ]
                ),
                "peakCgroupMemoryCurrentBytesDuringMeasurement": repetition_statistics(
                    [
                        item["peakCgroupMemoryCurrentBytesDuringMeasurement"]
                        for item in samples
                        if item["peakCgroupMemoryCurrentBytesDuringMeasurement"]
                        is not None
                    ]
                ),
                "cgroupMemoryLimitBytesDuringMeasurement": repetition_statistics(
                    [
                        item["cgroupMemoryLimitBytesDuringMeasurement"]
                        for item in samples
                        if item["cgroupMemoryLimitBytesDuringMeasurement"] is not None
                    ]
                ),
                "cgroupCpuThrottledUsecDeltaDuringMeasurement": repetition_statistics(
                    [
                        item["cgroupCpuThrottledUsecDeltaDuringMeasurement"]
                        for item in samples
                        if item["cgroupCpuThrottledUsecDeltaDuringMeasurement"]
                        is not None
                    ]
                ),
                "cgroupMemoryGuardEventDeltaDuringMeasurement": repetition_statistics(
                    [
                        item["cgroupMemoryGuardEventDeltaDuringMeasurement"]
                        for item in samples
                        if item["cgroupMemoryGuardEventDeltaDuringMeasurement"]
                        is not None
                    ]
                ),
                "cgroupMemoryPressureAvg10PercentDuringMeasurement": repetition_statistics(
                    [
                        item["cgroupMemoryPressureAvg10PercentDuringMeasurement"]
                        for item in samples
                        if item["cgroupMemoryPressureAvg10PercentDuringMeasurement"]
                        is not None
                    ]
                ),
                "hostSwapInBytesDeltaDuringMeasurement": repetition_statistics(
                    [
                        item["hostSwapInBytesDeltaDuringMeasurement"]
                        for item in samples
                        if item["hostSwapInBytesDeltaDuringMeasurement"] is not None
                    ]
                ),
                "hostSwapOutBytesDeltaDuringMeasurement": repetition_statistics(
                    [
                        item["hostSwapOutBytesDeltaDuringMeasurement"]
                        for item in samples
                        if item["hostSwapOutBytesDeltaDuringMeasurement"] is not None
                    ]
                ),
                "peakHeapUsedBytes": repetition_statistics(
                    [
                        item["peakHeapUsedBytes"]
                        for item in samples
                        if item["peakHeapUsedBytes"] is not None
                    ]
                ),
                "peakHeapCommittedBytes": repetition_statistics(
                    [
                        item["peakHeapCommittedBytes"]
                        for item in samples
                        if item["peakHeapCommittedBytes"] is not None
                    ]
                ),
                "peakNonHeapUsedBytes": repetition_statistics(
                    [
                        item["peakNonHeapUsedBytes"]
                        for item in samples
                        if item["peakNonHeapUsedBytes"] is not None
                    ]
                ),
                "peakNonHeapCommittedBytes": repetition_statistics(
                    [
                        item["peakNonHeapCommittedBytes"]
                        for item in samples
                        if item["peakNonHeapCommittedBytes"] is not None
                    ]
                ),
                "peakLiveThreadCount": repetition_statistics(
                    [
                        item["peakLiveThreadCount"]
                        for item in samples
                        if item["peakLiveThreadCount"] is not None
                    ]
                ),
                "peakThreadCount": repetition_statistics(
                    [
                        item["peakThreadCount"]
                        for item in samples
                        if item["peakThreadCount"] is not None
                    ]
                ),
                "totalGarbageCollectionCount": repetition_statistics(
                    [
                        item["jvmRuntime"]["totalGarbageCollectionCount"]
                        for item in samples
                    ]
                ),
                "totalGarbageCollectionTimeMilliseconds": repetition_statistics(
                    [
                        item["jvmRuntime"]["totalGarbageCollectionTimeMilliseconds"]
                        for item in samples
                    ]
                ),
                "meanCoordinatorActiveTrialCountDuringMeasurement": repetition_statistics(
                    [
                        item["meanCoordinatorActiveTrialCountDuringMeasurement"]
                        for item in samples
                        if item["meanCoordinatorActiveTrialCountDuringMeasurement"]
                        is not None
                    ]
                ),
                "maximumCoordinatorActiveTrialCountDuringMeasurement": repetition_statistics(
                    [
                        item["maximumCoordinatorActiveTrialCountDuringMeasurement"]
                        for item in samples
                        if item["maximumCoordinatorActiveTrialCountDuringMeasurement"]
                        is not None
                    ]
                ),
                "processCpuCoresDuringMeasurement": repetition_statistics(
                    [
                        item["processCpuCoresDuringMeasurement"]
                        for item in samples
                        if item["processCpuCoresDuringMeasurement"] is not None
                    ]
                ),
                "simulationRuntimeCpuCoresDuringMeasurement": repetition_statistics(
                    [
                        item["simulationRuntimeCpuCoresDuringMeasurement"]
                        for item in samples
                        if item["simulationRuntimeCpuCoresDuringMeasurement"]
                        is not None
                    ]
                ),
                "gcPauseMilliseconds": repetition_statistics(
                    [item["gc"]["totalPauseMilliseconds"] for item in samples]
                ),
                "profilingModes": sorted({item["profilingMode"] for item in samples}),
                "queueWaitDurationNanoseconds": {
                    "p50AcrossRepetitions": percentile(
                        [
                            item["queueWaitDurationP50Nanoseconds"]
                            for item in samples
                            if item["queueWaitDurationP50Nanoseconds"] is not None
                        ],
                        0.50,
                    ),
                    "p95AcrossRepetitions": percentile(
                        [
                            item["queueWaitDurationP95Nanoseconds"]
                            for item in samples
                            if item["queueWaitDurationP95Nanoseconds"] is not None
                        ],
                        0.50,
                    ),
                    "p99AcrossRepetitions": percentile(
                        [
                            item["queueWaitDurationP99Nanoseconds"]
                            for item in samples
                            if item["queueWaitDurationP99Nanoseconds"] is not None
                        ],
                        0.50,
                    ),
                },
                "runtimeExecutionDurationNanoseconds": {
                    "p50AcrossRepetitions": percentile(
                        [
                            item["runtimeExecutionDurationP50Nanoseconds"]
                            for item in samples
                            if item["runtimeExecutionDurationP50Nanoseconds"]
                            is not None
                        ],
                        0.50,
                    ),
                    "p95AcrossRepetitions": percentile(
                        [
                            item["runtimeExecutionDurationP95Nanoseconds"]
                            for item in samples
                            if item["runtimeExecutionDurationP95Nanoseconds"]
                            is not None
                        ],
                        0.50,
                    ),
                    "p99AcrossRepetitions": percentile(
                        [
                            item["runtimeExecutionDurationP99Nanoseconds"]
                            for item in samples
                            if item["runtimeExecutionDurationP99Nanoseconds"]
                            is not None
                        ],
                        0.50,
                    ),
                },
                "playbackDurationMilliseconds": {
                    "p50AcrossRepetitions": percentile(
                        [
                            item["playbackDurationP50Milliseconds"]
                            for item in samples
                            if item["playbackDurationP50Milliseconds"] is not None
                        ],
                        0.50,
                    ),
                    "p95AcrossRepetitions": percentile(
                        [
                            item["playbackDurationP95Milliseconds"]
                            for item in samples
                            if item["playbackDurationP95Milliseconds"] is not None
                        ],
                        0.50,
                    ),
                    "p99AcrossRepetitions": percentile(
                        [
                            item["playbackDurationP99Milliseconds"]
                            for item in samples
                            if item["playbackDurationP99Milliseconds"] is not None
                        ],
                        0.50,
                    ),
                },
                "samples": samples,
            }
        )

    fixed_work_comparisons, saturation_scaling, geometric_mean_fixed_work_speedups = (
        calculate_slot_count_comparisons(rows)
    )
    for point_summary in point_summaries:
        point_summary["comparison"] = comparison_summary_for_point(
            point_summary, fixed_work_comparisons, saturation_scaling
        )

    verified_workloads = sorted({row["workloadId"] for row in rows})
    workload_scope = (
        "Single-workload screening only; Trial-slot capacity conclusions must not be generalized to other games or agents."
        if len(verified_workloads) == 1
        else "Results apply only to the listed verified workloads; review per-workload regressions before drawing a Trial-slot capacity conclusion."
    )
    complete_campaign = validation.get("eligibleForAnalysis") is True
    return {
        "schemaVersion": SCHEMA_VERSION,
        "campaignId": manifest["campaignId"],
        "analyzedAt": utc_now(),
        "eligibleForAnalysis": complete_campaign,
        "analysisScope": "complete" if complete_campaign else "partial-diagnostic",
        "validatedPointCount": len(analyzable_points),
        "expectedPointCount": len(manifest.get("points", [])),
        "excludedPointCount": len(excluded_points),
        "excludedPoints": excluded_points,
        "validationWarnings": validation.get("warnings", []),
        "validationErrors": validation.get("errors", []),
        "productionDecisionEligible": complete_campaign and manifest.get("saturationSearchProfile", {}).get("profileKind") != "experimental",
        "sampleUnit": "repetition",
        "workloadCoverage": {
            "verifiedWorkloadCount": len(verified_workloads),
            "workloads": verified_workloads,
            "scope": workload_scope,
        },
        "pointSummaries": point_summaries,
        "fixedWorkPairedSpeedups": fixed_work_comparisons,
        "saturationScaling": saturation_scaling,
        "geometricMeanFixedWorkSpeedups": geometric_mean_fixed_work_speedups,
        "rawRepetitions": rows,
        "perTrialDistributions": {
            "count": len(per_trial),
            "gameplay": summarize_gameplay_trials(per_trial),
            "queueWaitDurationNanoseconds": {
                "p50": percentile(
                    [
                        item["queueWaitDurationNanoseconds"]
                        for item in per_trial
                        if item["queueWaitDurationNanoseconds"] is not None
                    ],
                    0.50,
                ),
                "p95": percentile(
                    [
                        item["queueWaitDurationNanoseconds"]
                        for item in per_trial
                        if item["queueWaitDurationNanoseconds"] is not None
                    ],
                    0.95,
                ),
                "p99": percentile(
                    [
                        item["queueWaitDurationNanoseconds"]
                        for item in per_trial
                        if item["queueWaitDurationNanoseconds"] is not None
                    ],
                    0.99,
                ),
            },
            "runtimeExecutionDurationNanoseconds": {
                "p50": percentile(
                    [
                        item["runtimeExecutionDurationNanoseconds"]
                        for item in per_trial
                        if item["runtimeExecutionDurationNanoseconds"] is not None
                    ],
                    0.50,
                ),
                "p95": percentile(
                    [
                        item["runtimeExecutionDurationNanoseconds"]
                        for item in per_trial
                        if item["runtimeExecutionDurationNanoseconds"] is not None
                    ],
                    0.95,
                ),
                "p99": percentile(
                    [
                        item["runtimeExecutionDurationNanoseconds"]
                        for item in per_trial
                        if item["runtimeExecutionDurationNanoseconds"] is not None
                    ],
                    0.99,
                ),
            },
            "playbackDurationMilliseconds": {
                "p50": percentile(
                    [
                        item["playbackDurationMilliseconds"]
                        for item in per_trial
                        if item["playbackDurationMilliseconds"] is not None
                    ],
                    0.50,
                ),
                "p95": percentile(
                    [
                        item["playbackDurationMilliseconds"]
                        for item in per_trial
                        if item["playbackDurationMilliseconds"] is not None
                    ],
                    0.95,
                ),
                "p99": percentile(
                    [
                        item["playbackDurationMilliseconds"]
                        for item in per_trial
                        if item["playbackDurationMilliseconds"] is not None
                    ],
                    0.99,
                ),
            },
        },
        "interpretation": "Descriptive screening statistics only. Five repetitions are the minimum screening set; a single verified workload does not certify a general Trial-slot capacity choice. This output does not certify architecture safety or recommend a Trial-slot configuration by itself.",
    }


def read_resource_samples(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def write_summary_csv(path: Path, summary: dict[str, Any]) -> None:
    fields = [
        "schemaVersion",
        "workloadId",
        "mode",
        "runtimeProcessCount",
        "trialSlotCount",
        "repetitions",
        "completedTrialCountMedian",
        "completedTrialsDuringMeasurementMedian",
        "queuedTrialCountMedian",
        "targetMeasurementDurationSecondsMedian",
        "measurementMedianSeconds",
        "measurementMinSeconds",
        "measurementMaxSeconds",
        "measurementStdevSeconds",
        "measurementMadSeconds",
        "measurementCv",
        "throughputMedianTrialsPerSecond",
        "throughputMinTrialsPerSecond",
        "throughputMaxTrialsPerSecond",
        "throughputStdevTrialsPerSecond",
        "throughputMadTrialsPerSecond",
        "throughputCv",
        "coordinatorMeanActiveTrialsMedian",
        "coordinatorMaximumActiveTrialsMedian",
        "peakSimulationRuntimeRssMedianBytesDuringMeasurement",
        "meanSimulationRuntimeRssMedianBytesDuringMeasurement",
        "peakBuildToolRssMedianBytes",
        "peakBuildToolRssBeforeMeasurementMedianBytes",
        "peakValidationHarnessRssMedianBytesDuringMeasurement",
        "peakOtherProcessRssMedianBytesDuringMeasurement",
        "completeProcessTreeRssSamplesMedian",
        "incompleteProcessTreeRssSamplesMedian",
        "completeProcessTreeCpuSamplesMedian",
        "incompleteProcessTreeCpuSamplesMedian",
        "peakAggregateProcessTreeRssMedianBytes",
        "peakAggregateProcessTreeRssDuringMeasurementMedianBytes",
        "peakCgroupMemoryCurrentMedianBytesDuringMeasurement",
        "cgroupMemoryLimitMedianBytesDuringMeasurement",
        "cgroupCpuThrottledUsecDeltaMedianDuringMeasurement",
        "cgroupMemoryGuardEventDeltaMedianDuringMeasurement",
        "cgroupMemoryPressureAvg10PercentMedianDuringMeasurement",
        "hostSwapInBytesDeltaMedianDuringMeasurement",
        "hostSwapOutBytesDeltaMedianDuringMeasurement",
        "peakHeapUsedMedianBytes",
        "peakHeapCommittedMedianBytes",
        "peakNonHeapUsedMedianBytes",
        "peakThreadsMedian",
        "gcCollectionsMedian",
        "gcTimeMedianMilliseconds",
        "runtimeExecutionP50Nanoseconds",
        "runtimeExecutionP95Nanoseconds",
        "runtimeExecutionP99Nanoseconds",
        "queueWaitP50Nanoseconds",
        "queueWaitP95Nanoseconds",
        "queueWaitP99Nanoseconds",
        "playbackP50Milliseconds",
        "playbackP95Milliseconds",
        "playbackP99Milliseconds",
        "processCpuCoresMedian",
        "simulationRuntimeCpuCoresMedian",
        "fixedWorkMeasurementCompletionTimeSpeedupMedian",
        "fixedWorkEndToEndCompletionTimeSpeedupMedian",
        "saturationThroughputSpeedupMedian",
        "saturationScalingEfficiencyMedian",
    ]
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        for item in summary["pointSummaries"]:
            elapsed = item["measurementElapsedSeconds"]
            throughput = item["throughputTrialsPerSecond"]
            comparison = item["comparison"]
            execution = item["runtimeExecutionDurationNanoseconds"]
            queue_wait = item["queueWaitDurationNanoseconds"]
            playback = item["playbackDurationMilliseconds"]
            writer.writerow(
                {
                    "schemaVersion": SCHEMA_VERSION,
                    "workloadId": item["workloadId"],
                    "mode": item["mode"],
                    "runtimeProcessCount": item["runtimeProcessCount"],
                    "trialSlotCount": item["trialSlotCount"],
                    "repetitions": item["repetitions"],
                    "completedTrialCountMedian": item.get(
                        "completedTrialCount", {}
                    ).get("median"),
                    "completedTrialsDuringMeasurementMedian": item.get(
                        "completedTrialsDuringMeasurement", {}
                    ).get("median"),
                    "queuedTrialCountMedian": item.get("queuedTrialCount", {}).get(
                        "median"
                    ),
                    "targetMeasurementDurationSecondsMedian": item.get(
                        "targetMeasurementDurationSeconds", {}
                    ).get("median"),
                    "measurementMedianSeconds": elapsed["median"],
                    "measurementMinSeconds": elapsed["minimum"],
                    "measurementMaxSeconds": elapsed["maximum"],
                    "measurementStdevSeconds": elapsed["sampleStandardDeviation"],
                    "measurementMadSeconds": elapsed["medianAbsoluteDeviation"],
                    "measurementCv": elapsed["coefficientOfVariation"],
                    "throughputMedianTrialsPerSecond": throughput["median"],
                    "throughputMinTrialsPerSecond": throughput["minimum"],
                    "throughputMaxTrialsPerSecond": throughput["maximum"],
                    "throughputStdevTrialsPerSecond": throughput[
                        "sampleStandardDeviation"
                    ],
                    "throughputMadTrialsPerSecond": throughput[
                        "medianAbsoluteDeviation"
                    ],
                    "throughputCv": throughput["coefficientOfVariation"],
                    "coordinatorMeanActiveTrialsMedian": item[
                        "meanCoordinatorActiveTrialCountDuringMeasurement"
                    ]["median"],
                    "coordinatorMaximumActiveTrialsMedian": item[
                        "maximumCoordinatorActiveTrialCountDuringMeasurement"
                    ]["median"],
                    "peakSimulationRuntimeRssMedianBytesDuringMeasurement": item[
                        "peakSimulationRuntimeRssBytesDuringMeasurement"
                    ]["median"],
                    "meanSimulationRuntimeRssMedianBytesDuringMeasurement": item[
                        "meanSimulationRuntimeRssBytesDuringMeasurement"
                    ]["median"],
                    "peakBuildToolRssMedianBytes": item["peakBuildToolRssBytes"][
                        "median"
                    ],
                    "peakBuildToolRssBeforeMeasurementMedianBytes": item[
                        "peakBuildToolRssBytesBeforeMeasurement"
                    ]["median"],
                    "peakValidationHarnessRssMedianBytesDuringMeasurement": item[
                        "peakValidationHarnessRssBytesDuringMeasurement"
                    ]["median"],
                    "peakOtherProcessRssMedianBytesDuringMeasurement": item[
                        "peakOtherProcessRssBytesDuringMeasurement"
                    ]["median"],
                    "completeProcessTreeRssSamplesMedian": item[
                        "completeProcessTreeRssSampleCount"
                    ]["median"],
                    "incompleteProcessTreeRssSamplesMedian": item[
                        "incompleteProcessTreeRssSampleCount"
                    ]["median"],
                    "completeProcessTreeCpuSamplesMedian": item[
                        "completeProcessTreeCpuSampleCount"
                    ]["median"],
                    "incompleteProcessTreeCpuSamplesMedian": item[
                        "incompleteProcessTreeCpuSampleCount"
                    ]["median"],
                    "peakAggregateProcessTreeRssMedianBytes": item[
                        "peakAggregateProcessTreeRssBytes"
                    ]["median"],
                    "peakAggregateProcessTreeRssDuringMeasurementMedianBytes": item[
                        "peakAggregateProcessTreeRssBytesDuringMeasurement"
                    ]["median"],
                    "peakCgroupMemoryCurrentMedianBytesDuringMeasurement": item[
                        "peakCgroupMemoryCurrentBytesDuringMeasurement"
                    ]["median"],
                    "cgroupMemoryLimitMedianBytesDuringMeasurement": item[
                        "cgroupMemoryLimitBytesDuringMeasurement"
                    ]["median"],
                    "cgroupCpuThrottledUsecDeltaMedianDuringMeasurement": item[
                        "cgroupCpuThrottledUsecDeltaDuringMeasurement"
                    ]["median"],
                    "cgroupMemoryGuardEventDeltaMedianDuringMeasurement": item[
                        "cgroupMemoryGuardEventDeltaDuringMeasurement"
                    ]["median"],
                    "cgroupMemoryPressureAvg10PercentMedianDuringMeasurement": item[
                        "cgroupMemoryPressureAvg10PercentDuringMeasurement"
                    ]["median"],
                    "hostSwapInBytesDeltaMedianDuringMeasurement": item[
                        "hostSwapInBytesDeltaDuringMeasurement"
                    ]["median"],
                    "hostSwapOutBytesDeltaMedianDuringMeasurement": item[
                        "hostSwapOutBytesDeltaDuringMeasurement"
                    ]["median"],
                    "peakHeapUsedMedianBytes": item["peakHeapUsedBytes"]["median"],
                    "peakHeapCommittedMedianBytes": item["peakHeapCommittedBytes"][
                        "median"
                    ],
                    "peakNonHeapUsedMedianBytes": item["peakNonHeapUsedBytes"][
                        "median"
                    ],
                    "peakThreadsMedian": item["peakLiveThreadCount"]["median"],
                    "gcCollectionsMedian": item["totalGarbageCollectionCount"][
                        "median"
                    ],
                    "gcTimeMedianMilliseconds": item[
                        "totalGarbageCollectionTimeMilliseconds"
                    ]["median"],
                    "runtimeExecutionP50Nanoseconds": execution["p50AcrossRepetitions"],
                    "runtimeExecutionP95Nanoseconds": execution["p95AcrossRepetitions"],
                    "runtimeExecutionP99Nanoseconds": execution["p99AcrossRepetitions"],
                    "queueWaitP50Nanoseconds": queue_wait["p50AcrossRepetitions"],
                    "queueWaitP95Nanoseconds": queue_wait["p95AcrossRepetitions"],
                    "queueWaitP99Nanoseconds": queue_wait["p99AcrossRepetitions"],
                    "playbackP50Milliseconds": playback["p50AcrossRepetitions"],
                    "playbackP95Milliseconds": playback["p95AcrossRepetitions"],
                    "playbackP99Milliseconds": playback["p99AcrossRepetitions"],
                    "processCpuCoresMedian": item["processCpuCoresDuringMeasurement"][
                        "median"
                    ],
                    "simulationRuntimeCpuCoresMedian": item[
                        "simulationRuntimeCpuCoresDuringMeasurement"
                    ]["median"],
                    "fixedWorkMeasurementCompletionTimeSpeedupMedian": comparison[
                        "fixedWorkMeasurementCompletionTimeSpeedup"
                    ]["median"],
                    "fixedWorkEndToEndCompletionTimeSpeedupMedian": comparison[
                        "fixedWorkEndToEndCompletionTimeSpeedup"
                    ]["median"],
                    "saturationThroughputSpeedupMedian": comparison[
                        "saturationThroughputSpeedup"
                    ]["median"],
                    "saturationScalingEfficiencyMedian": comparison[
                        "saturationScalingEfficiency"
                    ]["median"],
                }
            )


def write_architecture_decision_report(
    path: Path, summary: dict[str, Any], manifest: dict[str, Any]
) -> None:
    format_value = lambda value, divisor=1.0, digits=3: (
        "—" if value is None else f"{value / divisor:.{digits}f}"
    )
    lines = [
        f"# Backend architecture decision report: {summary['campaignId']}",
        "",
        f"schemaVersion: {SCHEMA_VERSION}",
        f"Generated: {summary['analyzedAt']}",
        "Every campaign point uses exactly one runtime process; trialSlotCount is the only execution-width dimension.",
        "Repetitions are the independent samples for throughput and peak process memory; Trial-level percentiles are descriptive.",
        "",
        (
            "> This report is a screening artifact, not an architecture certification or production Trial-slot recommendation. "
            "Production multi-slot defaults remain disabled until correctness, resource, and repeatability gates pass."
        ),
        "",
        "## Sustained UCT/UCT campaign plan",
        "",
    ]
    if summary.get("analysisScope") == "partial-diagnostic":
        lines.extend(
            [
                "> PARTIAL DIAGNOSTIC ANALYSIS: invalid points were excluded, not waived. The measurements below are exploratory only; missing repetitions and slot-trace failures prevent complete campaign acceptance or production-capacity approval.",
                f"> Included {summary.get('validatedPointCount')} of {summary.get('expectedPointCount')} points; excluded {summary.get('excludedPointCount')} points.",
                "",
            ]
        )
    saturation_plan = manifest.get("saturationPlan")
    if isinstance(saturation_plan, dict):
        certification = saturation_plan.get("concurrencyCertification", {})
        preloaded_trials_per_slot = saturation_plan.get("preloadedTrialsPerSlot")
        if isinstance(preloaded_trials_per_slot, int):
            preloaded_backlog_description = (
                f"{preloaded_trials_per_slot:,} per requested slot "
                f"(maximum {saturation_plan.get('preloadedTrialCount'):,} in this campaign)"
            )
        else:
            preloaded_backlog_description = str(
                saturation_plan.get("preloadedTrialCount")
            )
        lines.extend(
            [
                f"- Target measurement duration: {saturation_plan.get('measurementDurationSeconds')} seconds.",
                f"- Preloaded measured Trial backlog: {preloaded_backlog_description}.",
                f"- Minimum accepted duration fraction: {saturation_plan.get('minimumDurationFraction')}.",
                f"- Candidate slot ladder: {', '.join(str(value) for value in saturation_plan.get('candidateSlotCounts', []))}.",
                f"- Eligible saturation slots in this campaign: {', '.join(str(value) for value in saturation_plan.get('eligibleSaturationSlotCounts', []))}.",
                f"- 12/16 concurrency certification status: `{certification.get('status', 'not recorded')}`.",
            ]
        )
    else:
        lines.append("No saturation plan was recorded for this campaign.")
    lines.extend(["", "## Sustained UCT/UCT search profile", ""])
    saturation_profile = manifest.get("saturationSearchProfile")
    if isinstance(saturation_profile, dict):
        if saturation_profile.get("profileKind") == "experimental":
            lines.extend(
                [
                    "> EXPERIMENTAL PROFILE: these measurements characterize the declared benchmark workload only. They are not evidence of deployed production search settings and must not be used as production-capacity approval without separate operator review.",
                    "",
                ]
            )
        lines.extend(
            [
                f"- Profile classification: `{saturation_profile.get('profileKind', 'production')}`.",
                f"- Profile ID: `{saturation_profile.get('profileId', 'unknown')}`.",
                f"- Source description: {saturation_profile.get('sourceDescription', 'not recorded')}.",
                f"- Source file: `{saturation_profile.get('sourceFileName', 'unknown')}`.",
                f"- Source SHA-256: `{saturation_profile.get('sourceSha256', 'unknown')}`.",
                (
                    "- Per-workload experimental benchmark search budgets (not production settings):"
                    if saturation_profile.get("profileKind") == "experimental"
                    else "- Per-workload production search budgets:"
                ),
            ]
        )
        for workload_id, settings in sorted(
            saturation_profile.get("settingsByWorkload", {}).items()
        ):
            strategy = settings.get("catalogueSearchConfiguration", {})
            lines.append(
                f"  - `{workload_id}`: {settings.get('maxIterationsPerMove')} iterations or "
                f"{settings.get('maxSecondsPerMove')} seconds per move, whichever comes first; "
                f"maximum search depth: {settings.get('maxSearchDepthPerMove')}; "
                f"MCTS={strategy.get('implementationClass')}, internal threads={strategy.get('numThreads')}, "
                f"selection={strategy.get('selection')}, exploration={strategy.get('explorationConstant')}, "
                f"playout={strategy.get('playout')} (max {strategy.get('maximumRandomPlayoutMoves')} moves), "
                f"backpropagation={strategy.get('backpropagation')}, move selection={strategy.get('moveSelection')}, "
                f"tree reuse={strategy.get('treeReuse')}."
            )
    else:
        lines.append("No sustained UCT/UCT search profile was recorded.")
    lines.extend(
        [
            "",
            "Saturation throughput counts only Trials whose coordinator slot-release event falls inside the exact measurement interval. Trials that finish during the subsequent graceful drain are included in Completed Trials, but excluded from measured throughput and measured-window latency percentiles. Remaining queued Trials were never dispatched.",
            "",
            "## Repetition summaries",
            "",
            "| Workload | Mode | Runtime processes | Trial slots | Repetitions | Completed Trials | Completed in measurement | Remaining queued Trials | Target duration (s) | Median throughput (Trials/s) | Median elapsed (s) | Coordinator mean/max active Trials | Runtime peak RSS during measurement (GiB) | Build-tool peak RSS before measurement (GiB) | Other-process peak RSS during measurement (GiB) | Full process-tree peak RSS (all phases, GiB) | Peak cgroup memory (GiB) | Cgroup memory PSI avg10 (%) | Cgroup OOM/limit-event delta | Host swap-in / swap-out (MiB) | CPU throttled delta (s) | Peak heap (GiB) | GC time (ms) | Peak threads | Complete/incomplete RSS samples | Complete/incomplete CPU samples | Queue wait p50/p95/p99 (ms) | Runtime execution p50/p95/p99 (ms) |",
            "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
        ]
    )
    for item in summary["pointSummaries"]:
        throughput = item["throughputTrialsPerSecond"].get("median")
        elapsed = item["measurementElapsedSeconds"].get("median")
        target_duration = item.get("targetMeasurementDurationSeconds", {}).get("median")
        completed_total = item.get("completedTrialCount", {}).get("median")
        completed_measured = item.get("completedTrialsDuringMeasurement", {}).get(
            "median"
        )
        queued_remaining = item.get("queuedTrialCount", {}).get("median")
        runtime_rss = item["peakSimulationRuntimeRssBytesDuringMeasurement"].get(
            "median"
        )
        build_rss = item["peakBuildToolRssBytesBeforeMeasurement"].get("median")
        other_rss = item["peakOtherProcessRssBytesDuringMeasurement"].get("median")
        tree_rss = item["peakAggregateProcessTreeRssBytes"].get("median")
        cgroup_rss = item["peakCgroupMemoryCurrentBytesDuringMeasurement"].get("median")
        heap = item["peakHeapUsedBytes"].get("median")
        cgroup_memory_pressure = item[
            "cgroupMemoryPressureAvg10PercentDuringMeasurement"
        ].get("median")
        cgroup_oom_delta = item["cgroupMemoryGuardEventDeltaDuringMeasurement"].get(
            "median"
        )
        host_swap_in_delta = item["hostSwapInBytesDeltaDuringMeasurement"].get("median")
        host_swap_out_delta = item["hostSwapOutBytesDeltaDuringMeasurement"].get(
            "median"
        )
        cgroup_throttled_delta = item[
            "cgroupCpuThrottledUsecDeltaDuringMeasurement"
        ].get("median")
        gc_time = item["totalGarbageCollectionTimeMilliseconds"].get("median")
        threads = item["peakLiveThreadCount"].get("median")
        coordinator_mean = item["meanCoordinatorActiveTrialCountDuringMeasurement"].get(
            "median"
        )
        coordinator_maximum = item[
            "maximumCoordinatorActiveTrialCountDuringMeasurement"
        ].get("median")
        complete_rss_samples = item["completeProcessTreeRssSampleCount"].get("median")
        incomplete_rss_samples = item["incompleteProcessTreeRssSampleCount"].get(
            "median"
        )
        complete_cpu_samples = item["completeProcessTreeCpuSampleCount"].get("median")
        incomplete_cpu_samples = item["incompleteProcessTreeCpuSampleCount"].get(
            "median"
        )
        queue_wait = item["queueWaitDurationNanoseconds"]
        queue_wait_percentiles = " / ".join(
            format_value(queue_wait[key], 1_000_000, 3)
            for key in (
                "p50AcrossRepetitions",
                "p95AcrossRepetitions",
                "p99AcrossRepetitions",
            )
        )
        execution = item["runtimeExecutionDurationNanoseconds"]
        execution_percentiles = " / ".join(
            format_value(execution[key], 1_000_000, 3)
            for key in (
                "p50AcrossRepetitions",
                "p95AcrossRepetitions",
                "p99AcrossRepetitions",
            )
        )
        coordinator_occupancy = (
            f"{format_value(coordinator_mean)} / {format_value(coordinator_maximum)}"
        )
        lines.append(
            f"| {item['workloadId']} | {item['mode']} | {item['runtimeProcessCount']} | {item['trialSlotCount']} | {item['repetitions']} | "
            f"{format_value(completed_total, digits=0)} | {format_value(completed_measured, digits=0)} | {format_value(queued_remaining, digits=0)} | "
            f"{format_value(target_duration)} | {format_value(throughput)} | {format_value(elapsed)} | {coordinator_occupancy} | "
            f"{format_value(runtime_rss, 1024**3)} | {format_value(build_rss, 1024**3)} | "
            f"{format_value(other_rss, 1024**3)} | {format_value(tree_rss, 1024**3)} | "
            f"{format_value(cgroup_rss, 1024**3)} | "
            f"{format_value(cgroup_memory_pressure)} | {format_value(cgroup_oom_delta, digits=0)} | "
            f"{format_value(host_swap_in_delta, 1024**2)} / {format_value(host_swap_out_delta, 1024**2)} | "
            f"{format_value(cgroup_throttled_delta, 1_000_000)} | "
            f"{format_value(heap, 1024**3)} | "
            f"{format_value(gc_time)} | {format_value(threads)} | "
            f"{format_value(complete_rss_samples, digits=0)}/{format_value(incomplete_rss_samples, digits=0)} | "
            f"{format_value(complete_cpu_samples, digits=0)}/{format_value(incomplete_cpu_samples, digits=0)} | "
            f"{queue_wait_percentiles} | {execution_percentiles} |"
        )

    lines.extend(
        [
            "",
            (
                "Runtime peak RSS is sampled only from JVM simulation-runtime processes during the measured interval. "
                "Build-tool RSS is reported separately and is not attributed to the simulation runtime. "
                "Unclassified child processes remain in an explicit other-process category rather than being guessed to be part of the runtime. "
                "Full process-tree RSS remains a whole-run diagnostic and includes every process role. "
                "Only samples explicitly marked complete contribute to process-tree or role-specific RSS/CPU peaks; sample completeness counts are included in summary.csv."
            ),
            "",
            "## Resource sample completeness",
            "",
            (
                "The CSV and report show complete/incomplete process-tree RSS and CPU sample counts for every repetition. "
                "A peak is left unavailable when no complete sample exists; incomplete totals are never presented as a complete process-tree measurement. "
                "The RSS abort threshold is evaluated only against complete process-tree samples; cgroup memory and OOM counters remain independent safeguards."
            ),
            "",
            "## Saturation execution safety policy",
            "",
            (
                "Real saturation execution requires a readable finite cgroup/container memory limit, a positive aggregate process-tree RSS abort threshold, "
                "and a positive cumulative cgroup CPU-throttling abort threshold. The RSS threshold plus application reserve must fit within the cgroup memory limit. "
                "Dry-runs display policy blockers without launching work; real runs are refused until the policy is satisfied."
            ),
            "",
            "## Workload scope",
            "",
            summary["workloadCoverage"]["scope"],
            "",
            "Each point uses exactly one runtime process; only the logical Trial-slot capacity varies.",
            "",
            "## Fixed-work paired completion-time speedups",
            "",
            (
                "Fixed-work points execute the same amount of work. Ratios compare the one-runtime/one-slot baseline "
                "with the candidate slot count within the same workload and repetition."
            ),
            "",
            "| Workload | Trial slots | Repetition | Measurement completion-time speedup | End-to-end completion-time speedup |",
            "|---|---|---:|---:|---:|",
        ]
    )
    if summary["fixedWorkPairedSpeedups"]:
        for item in summary["fixedWorkPairedSpeedups"]:
            lines.append(
                f"| {item['workloadId']} | {item['trialSlotCount']} | {item['repetition']} | "
                f"{item['measurementCompletionTimeSpeedup']:.3f}× | "
                f"{item['endToEndCompletionTimeSpeedup']:.3f}× |"
            )
    else:
        lines.append(
            "| No fixed-work Trial-slot configuration comparisons in this campaign | — | — | — | — |"
        )

    lines.extend(
        [
            "",
            "## Saturation throughput scaling",
            "",
            (
                "Saturation total work increases with Trial slots. These ratios are throughput multipliers, "
                "not fixed-work completion-time speedups. Scaling efficiency is throughput multiplier divided by the slot-scaling factor."
            ),
            "",
            "| Workload | Trial slots | Repetition | Slots | Slot scaling factor | Throughput multiplier | Scaling efficiency |",
            "|---|---|---:|---:|---:|---:|---:|",
        ]
    )
    if summary["saturationScaling"]:
        for item in summary["saturationScaling"]:
            lines.append(
                f"| {item['workloadId']} | {item['trialSlotCount']} | {item['repetition']} | "
                f"{item['trialSlotCount']} | {item['slotScalingFactor']:.3f}× | "
                f"{item['throughputSpeedup']:.3f}× | {item['scalingEfficiency']:.1%} |"
            )
    else:
        lines.append(
            "| No saturation scaling comparisons in this campaign | — | — | — | — | — | — |"
        )

    saturation_memory_points = [
        item for item in summary["pointSummaries"] if item["mode"] == "saturation"
    ]
    lines.extend(
        [
            "",
            "## Sustained UCT/UCT memory curve",
            "",
            "Peak RSS, heap and cgroup memory are reported per slot count. These are workload observations; they are not a universal per-slot memory constant. The fixed-work memory calibration remains the approved method for deriving an admission budget.",
            "",
            "| Workload | Trial slots | Runtime peak RSS (GiB) | Peak heap used (GiB) | Peak cgroup current (GiB) | Cgroup OOM/limit-event delta | CPU throttled delta (s) | Remaining queued Trials |",
            "|---|---:|---:|---:|---:|---:|---:|---:|",
        ]
    )
    if saturation_memory_points:
        for item in sorted(
            saturation_memory_points,
            key=lambda point: (point["workloadId"], point["trialSlotCount"]),
        ):
            lines.append(
                f"| {item['workloadId']} | {item['trialSlotCount']} | "
                f"{format_value(item['peakSimulationRuntimeRssBytesDuringMeasurement'].get('median'), 1024**3)} | "
                f"{format_value(item['peakHeapUsedBytes'].get('median'), 1024**3)} | "
                f"{format_value(item['peakCgroupMemoryCurrentBytesDuringMeasurement'].get('median'), 1024**3)} | "
                f"{format_value(item['cgroupMemoryGuardEventDeltaDuringMeasurement'].get('median'), digits=0)} | "
                f"{format_value(item['cgroupCpuThrottledUsecDeltaDuringMeasurement'].get('median'), 1_000_000)} | "
                f"{format_value(item.get('queuedTrialCount', {}).get('median'), digits=0)} |"
            )
    else:
        lines.append(
            "| No sustained UCT/UCT memory-curve points were analyzed | — | — | — | — | — |"
        )

    workload_coverage = summary["workloadCoverage"]
    lines.extend(
        [
            "",
            "## Evidence and limitations",
            "",
            f"- Architecture approval commit: `{manifest.get('architectureApprovalCommit', 'not recorded')}`.",
            f"- Verified workload count: {workload_coverage['verifiedWorkloadCount']}.",
            f"- Workloads measured: {', '.join(workload_coverage['workloads'])}.",
            f"- Scope: {workload_coverage['scope']}",
            f"- Profiling mode: `{manifest.get('runtime', {}).get('profilingMode', 'unknown')}`.",
            "- Unprofiled measurements and intrusive JFR/NMT measurements must be interpreted separately and belong to separate campaigns.",
            "- Agent randomness is only reproducible where the workload registry explicitly confirms supported seed control; per-Trial seeds alone do not guarantee deterministic agent decisions.",
            "- A Trial-slot configuration is not certified merely because it completed a benchmark; review trace invariants, memory admission, fault behavior, and per-workload regressions.",
            "- The full process-tree peak RSS is diagnostic; compare JVM runtime RSS during the measured interval when evaluating simulation memory.",
            "",
        ]
    )
    atomic_write_text(path, "\n".join(lines))


def command_run(args: argparse.Namespace) -> int:
    root = Path(__file__).resolve().parents[1]
    config, _ = load_and_resolve_config(Path(args.config), root, args)
    unreviewed = [
        item["id"] for item in config["workloads"] if item.get("status") != "verified"
    ]
    if unreviewed and not args.dry_run:
        raise ValidationError(
            "Workloads are not executable until their exact configuration is reviewed: "
            + ", ".join(sorted(unreviewed))
        )
    extend_campaign_value = getattr(args, "extend_campaign", None)
    extend_campaign_directory = (
        Path(extend_campaign_value).resolve() if extend_campaign_value else None
    )
    campaign = run_campaign(
        config,
        Path(args.config),
        args.dry_run,
        args.no_resume,
        args.stop_on_error,
        extend_campaign_directory=extend_campaign_directory,
        extension_slot_counts=getattr(args, "extension_slot_counts", None),
    )
    if campaign:
        print(f"Campaign artifacts: {campaign}")
        print(f"Validation: {campaign / 'validation.json'}")
    return 0


def command_validate(args: argparse.Namespace) -> int:
    campaign = Path(args.campaign).resolve()
    result = validate_campaign(campaign)
    atomic_write_json(campaign / "validation.json", result)
    print(json.dumps(result, indent=2))
    return 0 if result["eligibleForAnalysis"] else 2


def command_memory_report(args: argparse.Namespace) -> int:
    campaign = Path(args.campaign).resolve()
    report = build_memory_calibration_report(campaign)
    destination = campaign / "memory-calibration.json"
    atomic_write_json(destination, report)
    print(json.dumps(report, indent=2))
    print(f"Memory calibration report: {destination}")
    print(
        "Review this estimate and the raw memory observations before exporting "
        f"{report['calibration']['operatorOptIn']} to the application environment."
    )
    return 0


def command_analyze(args: argparse.Namespace) -> int:
    campaign = Path(args.campaign).resolve()
    validation = validate_campaign(campaign)
    atomic_write_json(campaign / "validation.json", validation)
    if not validation["eligibleForAnalysis"] and not args.allow_partial:
        print(json.dumps(validation, indent=2), file=sys.stderr)
        raise ValidationError(
            "Campaign validation failed; use --allow-partial to analyze individually valid points without relaxing any point-level checks."
        )
    summary = analyze_campaign(campaign, allow_partial=args.allow_partial)
    atomic_write_json(campaign / "summary.json", summary)
    write_summary_csv(campaign / "summary.csv", summary)
    manifest = validate_campaign_manifest_schema(
        load_json(campaign / "campaign-manifest.json")
    )
    write_architecture_decision_report(
        campaign / "architecture-decision.md", summary, manifest
    )
    print(f"Analysis written to {campaign / 'summary.json'}")
    if summary.get("analysisScope") == "partial-diagnostic":
        print(
            "Partial diagnostic analysis: "
            f"{summary['validatedPointCount']}/{summary['expectedPointCount']} points included; "
            f"{summary['excludedPointCount']} invalid points excluded. "
            "This report is not a complete campaign or production approval."
        )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    run = subparsers.add_parser(
        "run", help="expand and execute the configured campaign matrix"
    )
    run.add_argument("--config", required=True)
    run.add_argument(
        "--campaign-id",
        help="use a new campaign identity and output subdirectory instead of the ID in the config; required when intentionally starting a fresh campaign after configuration changes",
    )
    run.add_argument(
        "--extend-campaign",
        help="append missing fixed-work slot points to an existing validated campaign, reusing its persisted one-slot Trial seeds",
    )
    run.add_argument("--workloads")
    run.add_argument(
        "--slots",
        help="comma-separated Trial-slot counts selected from the configured slot ladder",
    )
    run.add_argument("--modes")
    run.add_argument(
        "--uct-search-profile",
        help=(
            "JSON file containing catalogue-approved UCT/UCT search settings; "
            "profileKind must explicitly classify them as production or experimental"
        ),
    )
    run.add_argument("--repetitions", type=int)
    run.add_argument("--trials", type=int)
    run.add_argument("--heap", help="override heap size, e.g. 1536MiB")
    run.add_argument(
        "--profiling-mode", choices=("unprofiled", "jfr", "nmt", "jfr+nmt")
    )
    run.add_argument(
        "--jvm-arg",
        action="append",
        default=[],
        help="append one JVM argument; repeat as needed",
    )
    run.add_argument(
        "--application-reserve", help="override application memory reserve, e.g. 1GiB"
    )
    run.add_argument(
        "--native-overhead-per-jvm", help="override per-JVM native memory allowance"
    )
    run.add_argument(
        "--minimum-available-memory", help="override required remaining memory"
    )
    run.add_argument(
        "--max-aggregate-rss",
        help="abort when a complete campaign process-tree RSS sample exceeds this limit",
    )
    run.add_argument(
        "--max-cpu-throttled-usec-delta",
        type=int,
        help="abort after this cgroup CPU throttling delta",
    )
    run.add_argument("--output-dir")
    run.add_argument("--run-label")
    run.add_argument("--dry-run", action="store_true")
    run.add_argument("--no-resume", action="store_true")
    run.add_argument("--stop-on-error", action="store_true")
    run.set_defaults(handler=command_run)

    validate = subparsers.add_parser(
        "validate", help="validate immutable campaign artifacts and traces"
    )
    validate.add_argument("--campaign", required=True)
    validate.set_defaults(handler=command_validate)

    memory_report = subparsers.add_parser(
        "memory-report",
        help="derive a conservative per-Trial-slot memory budget from validated 1/2/4 fixed-work points (higher-slot extensions are ignored)",
    )
    memory_report.add_argument("--campaign", required=True)
    memory_report.set_defaults(handler=command_memory_report)

    analyze = subparsers.add_parser(
        "analyze", help="analyze a validated campaign; optionally report valid points from a partial campaign"
    )
    analyze.add_argument("--campaign", required=True)
    analyze.add_argument(
        "--allow-partial",
        action="store_true",
        help="analyze only individually valid points; excluded points remain listed and the report is non-certifying",
    )
    analyze.set_defaults(handler=command_analyze)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.handler(args))
    except ValidationError as error:
        print(f"error: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
