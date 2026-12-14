#!/usr/bin/env python3
"""Run, validate, and analyze Volvelle's production-path backend validation campaigns.

This runner intentionally uses only the Python standard library. It drives the ignored Rust
integration test, which in turn owns the real Rust coordinator, SQLite store, JSON-RPC client,
and Kotlin/Ludii worker processes. Historical benchmark report schemas are not supported.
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
import shutil
import signal
import statistics
import subprocess
import sys
import threading
import time
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

SCHEMA_VERSION = 1
SAMPLE_INTERVAL_SECONDS = 0.05
TERMINAL_WORKER_EVENTS = {
    "execution_completed",
    "execution_failed",
    "execution_cancelled",
}
REQUIRED_WORKER_EVENTS = {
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


class ValidationError(RuntimeError):
    """A campaign or run artifact violates the canonical validation contract."""


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def canonical_json_bytes(value: Any) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def sha256_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def derive_trial_game_seed(master_seed: int, trial_number: int) -> int:
    payload = (
        b"volvelle-trial-seed\0"
        + int(master_seed).to_bytes(8, byteorder="big", signed=True)
        + int(trial_number).to_bytes(4, byteorder="big", signed=False)
    )
    value = int.from_bytes(hashlib.sha256(payload).digest()[:8], byteorder="big", signed=False)
    return value if value < (1 << 63) else value - (1 << 64)


def atomic_write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    with temporary.open("wb") as stream:
        stream.write(json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False).encode("utf-8"))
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
        raise ValidationError(f"Could not read valid JSON from {path}: {error}") from error


def command_output(arguments: list[str], cwd: Path | None = None, timeout: int = 5) -> dict[str, Any]:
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
        return {"command": arguments, "exitCode": None, "output": None, "available": False, "reason": str(error)}


PHASE5_VALIDATION_GATES = (
    "phase0_5",
    "phase3",
    "phase3_5",
    "phase4",
    "phase5",
)


def ensure_architecture_freeze(root: Path) -> dict[str, Any]:
    """Require the recorded freeze and focused validation gates; Git state is not a campaign gate."""
    marker_path = root / "scripts" / "backend-validation" / "architecture-freeze.json"
    marker = load_json(marker_path)
    if not isinstance(marker, dict) or marker.get("status") != "frozen":
        raise ValidationError(
            "Phase 6 campaigns are gated until Phase 5 architecture freeze is recorded in "
            f"{marker_path.relative_to(root)}. Dry-runs remain available."
        )
    validations = marker.get("validation")
    if not isinstance(validations, dict):
        raise ValidationError("The architecture-freeze marker must include Phase 5 validation statuses.")
    incomplete = [name for name in PHASE5_VALIDATION_GATES if validations.get(name) != "passed"]
    if incomplete:
        raise ValidationError(
            "Phase 6 campaigns require passing focused validation for: " + ", ".join(incomplete) + "."
        )
    return {
        # Retained as informational provenance only; it is not checked against Git.
        "architectureCommit": marker.get("architectureCommit"),
        "validatedAt": utc_now(),
        "validation": {name: validations[name] for name in PHASE5_VALIDATION_GATES},
    }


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


def read_cgroup_v2(root: Path) -> dict[str, Any]:
    limit_path = root / "memory.max"
    current_path = root / "memory.current"
    if not limit_path.is_file() or not current_path.is_file():
        return {"status": "unreadable", "reason": "The process cgroup has no readable v2 memory controller files."}
    raw_limit = limit_path.read_text(encoding="utf-8").strip()
    current = int(current_path.read_text(encoding="utf-8").strip())
    limit = None if raw_limit == "max" else int(raw_limit)
    cpu_quota = None
    cpu_path = root / "cpu.max"
    if cpu_path.is_file():
        parts = cpu_path.read_text(encoding="utf-8").split()
        if len(parts) >= 2 and parts[0] != "max" and int(parts[1]) > 0:
            cpu_quota = int(parts[0]) / int(parts[1])
    events_path = root / "memory.events"
    memory_events = parse_key_value_file(events_path) if events_path.is_file() else {}
    cpu_stats_path = root / "cpu.stat"
    cpu_stats = parse_key_value_file(cpu_stats_path) if cpu_stats_path.is_file() else {}
    return {
        "version": 2,
        "source": str(root),
        "memoryLimitBytes": limit,
        "memoryCurrentBytes": current,
        "memoryAvailableBytes": None if limit is None else max(0, limit - current),
        "cpuQuotaCores": cpu_quota,
        "memoryEvents": memory_events,
        "cpuStats": cpu_stats,
        "status": "readable",
    }


def read_cgroup_v1(memory_root: Path, cpu_root: Path | None) -> dict[str, Any]:
    limit_path = memory_root / "memory.limit_in_bytes"
    current_path = memory_root / "memory.usage_in_bytes"
    if not limit_path.is_file() or not current_path.is_file():
        return {"version": 1, "source": str(memory_root), "status": "unreadable", "reason": "The process cgroup has no readable v1 memory controller files."}
    limit = int(limit_path.read_text(encoding="utf-8").strip())
    current = int(current_path.read_text(encoding="utf-8").strip())
    if limit >= (1 << 60):
        limit = None
    cpu_quota = None
    cpu_stats: dict[str, int] = {}
    if cpu_root is not None:
        quota_path = cpu_root / "cpu.cfs_quota_us"
        period_path = cpu_root / "cpu.cfs_period_us"
        if quota_path.is_file() and period_path.is_file():
            quota = int(quota_path.read_text(encoding="utf-8").strip())
            period = int(period_path.read_text(encoding="utf-8").strip())
            if quota > 0 and period > 0:
                cpu_quota = quota / period
        stats_path = cpu_root / "cpu.stat"
        if stats_path.is_file():
            cpu_stats = parse_key_value_file(stats_path)
            if "throttled_time" in cpu_stats:
                cpu_stats["throttled_usec"] = cpu_stats["throttled_time"] // 1_000
    events_path = memory_root / "memory.oom_control"
    memory_events = parse_key_value_file(events_path) if events_path.is_file() else {}
    fail_count_path = memory_root / "memory.failcnt"
    if fail_count_path.is_file():
        memory_events["failcnt"] = int(fail_count_path.read_text(encoding="utf-8").strip())
    return {
        "version": 1,
        "source": str(memory_root),
        "memoryLimitBytes": limit,
        "memoryCurrentBytes": current,
        "memoryAvailableBytes": None if limit is None else max(0, limit - current),
        "cpuQuotaCores": cpu_quota,
        "memoryEvents": memory_events,
        "cpuStats": cpu_stats,
        "status": "readable",
    }


def read_cgroup_metrics(
    membership_path: Path = Path("/proc/self/cgroup"),
    mount_root: Path = Path("/sys/fs/cgroup"),
) -> dict[str, Any]:
    """Read the current process's cgroup leaf for v1/v2, including nested containers.

    When membership identifies a leaf but its controller files are unreadable, report that
    state. Do not silently fall back to an ancestor with a potentially looser limit.
    """
    try:
        memberships = parse_cgroup_memberships(membership_path.read_text(encoding="utf-8"))
    except OSError:
        memberships = {"unifiedPath": None, "controllers": {}}

    unified_path = memberships.get("unifiedPath")
    if isinstance(unified_path, str):
        root = mount_root / unified_path.lstrip("/")
        if root.is_dir():
            try:
                return read_cgroup_v2(root)
            except (OSError, ValueError) as error:
                return {"version": 2, "source": str(root), "status": "unreadable", "reason": str(error)}

    controllers = memberships.get("controllers", {})
    memory_relative = controllers.get("memory") if isinstance(controllers, dict) else None
    if isinstance(memory_relative, str):
        memory_root = mount_root / "memory" / memory_relative.lstrip("/")
        cpu_relative = None
        for name in ("cpu", "cpuacct"):
            if name in controllers:
                cpu_relative = controllers[name]
                break
        cpu_root = None
        if isinstance(cpu_relative, str):
            for controller_mount in ("cpu,cpuacct", "cpu", "cpuacct"):
                candidate = mount_root / controller_mount / cpu_relative.lstrip("/")
                if candidate.is_dir():
                    cpu_root = candidate
                    break
        if memory_root.is_dir():
            try:
                return read_cgroup_v1(memory_root, cpu_root)
            except (OSError, ValueError) as error:
                return {"version": 1, "source": str(memory_root), "status": "unreadable", "reason": str(error)}

    return {
        "version": None,
        "source": None,
        "status": "not-mounted",
        "reason": "The current process has no readable cgroup memory membership or controller.",
    }


def current_resource_snapshot() -> dict[str, Any]:
    memory = read_meminfo()
    cgroup = read_cgroup_metrics()
    available = memory.get("MemAvailable")
    cgroup_available = cgroup.get("memoryAvailableBytes")
    effective_available = available
    if isinstance(cgroup_available, int):
        effective_available = cgroup_available if effective_available is None else min(effective_available, cgroup_available)
    return {
        "hostMemoryTotalBytes": memory.get("MemTotal"),
        "hostMemoryAvailableBytes": available,
        "effectiveMemoryAvailableBytes": effective_available,
        "cgroup": cgroup,
        "loadAverage": read_load_average(),
    }


def read_load_average() -> list[float] | None:
    try:
        return [float(value) for value in Path("/proc/loadavg").read_text(encoding="utf-8").split()[:3]]
    except (OSError, ValueError):
        return None


def detect_java_version(java_executable: Path) -> str:
    result = command_output([str(java_executable), "-XshowSettings:properties", "-version"], timeout=15)
    if not result["available"]:
        raise ValidationError(f"Java preflight failed: {result.get('reason') or result['output']}")
    match = re.search(r"java\.version\s*=\s*([^\s]+)", result["output"])
    if not match:
        raise ValidationError("Could not determine java.version from the configured Java executable.")
    version = match.group(1)
    major_match = re.match(r"^(\d+)", version)
    if not major_match or int(major_match.group(1)) < 25:
        raise ValidationError(f"Phase 6 requires JDK 25 or newer; configured runtime reports {version}.")
    return version


def detect_environment(root: Path, java_executable: Path, ludii_jar: Path, config: dict[str, Any]) -> dict[str, Any]:
    cpu_model = None
    try:
        for line in Path("/proc/cpuinfo").read_text(encoding="utf-8", errors="replace").splitlines():
            if line.lower().startswith("model name"):
                cpu_model = line.split(":", 1)[1].strip()
                break
    except OSError:
        pass
    git = {
        "commit": command_output(["git", "rev-parse", "HEAD"], root).get("output"),
        "branch": command_output(["git", "branch", "--show-current"], root).get("output"),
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
        "os": {"system": platform.system(), "release": platform.release(), "version": platform.version(), "machine": platform.machine(), "distribution": os_release},
        "cpu": {"model": cpu_model, "logicalCores": os.cpu_count(), "physicalCores": None, "affinity": sorted(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else None, "loadAverage": read_load_average()},
        "memory": {"totalBytes": memory.get("MemTotal"), "availableBytes": memory.get("MemAvailable"), "swapTotalBytes": memory.get("SwapTotal"), "swapFreeBytes": memory.get("SwapFree"), "cgroup": read_cgroup_metrics()},
        "toolchains": {
            "java": command_output([str(java_executable), "-version"], timeout=15),
            "rustc": command_output(["rustc", "--version"], root),
            "cargo": command_output(["cargo", "--version"], root),
            "node": command_output(["node", "--version"], root),
            "pnpm": command_output(["pnpm", "--version"], root),
            "gradleWrapper": command_output([str(root / "ludii-service" / "gradlew"), "--version"], root, timeout=30),
        },
        "runtime": {
            "javaVersion": detect_java_version(java_executable),
            "ludiiJar": str(ludii_jar),
            "ludiiJarSha256": sha256_file(ludii_jar),
            "jvmArguments": config["runtime"]["jvmArguments"],
            "workerLibraryDirectory": str(config["runtime"]["workerLibraryDirectory"]),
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
        return {"pid": pid, "ppid": parent, "name": name, "rssBytes": rss_pages * page_size, "cpuTimeNanoseconds": int((user_ticks + system_ticks) * 1_000_000_000 / os.sysconf("SC_CLK_TCK"))}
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
            status = Path(f"/proc/{pid}/status").read_text(encoding="utf-8", errors="replace")
            high_water_mark = re.search(r"^VmHWM:\s+(\d+)\s+kB$", status, re.MULTILINE)
            thread_count = re.search(r"^Threads:\s+(\d+)$", status, re.MULTILINE)
            item["vmHwmBytes"] = int(high_water_mark.group(1)) * 1024 if high_water_mark else None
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
    """Incrementally tails coordinator/JVM traces without rescanning old JSONL records."""

    def __init__(self, events_directory: Path) -> None:
        self.events_directory = events_directory
        self.offsets: dict[Path, int] = {}
        self.partial_lines: dict[Path, bytes] = {}
        self.active_trials_by_process: dict[int, set[str]] = defaultdict(set)
        self.coordinator_active_trials: set[str] = set()
        self.phase = "warmup-or-preflight"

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
                if path.name.startswith("jvm-"):
                    process_id = event.get("processId")
                    if not isinstance(process_id, int):
                        continue
                    active_trials = self.active_trials_by_process[process_id]
                    trial_id = event.get("trialId")
                    if not isinstance(trial_id, str):
                        continue
                    if event.get("eventType") == "execution_started":
                        active_trials.add(trial_id)
                    elif event.get("eventType") in TERMINAL_WORKER_EVENTS:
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
                    elif event_type == "measurement_completed":
                        self.phase = "post-measurement"
        return (
            {process_id: len(trials) for process_id, trials in self.active_trials_by_process.items()},
            len(self.coordinator_active_trials),
            self.phase,
        )


def collect_sample(
    process: subprocess.Popen[Any],
    started: float,
    sample_id: int,
    run_directory: Path,
    slots_per_process: int,
    global_slots: int,
    trace_monitor: TraceMonitor,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    processes = process_tree(process.pid)
    aggregate_rss = sum(item["rssBytes"] for item in processes if isinstance(item.get("rssBytes"), int))
    aggregate_cpu_time = sum(item["cpuTimeNanoseconds"] for item in processes if isinstance(item.get("cpuTimeNanoseconds"), int))
    aggregate_thread_count = sum(item["threadCount"] for item in processes if isinstance(item.get("threadCount"), int))
    resources = current_resource_snapshot()
    cgroup = resources["cgroup"]
    rows = []
    elapsed_ms = int((time.monotonic() - started) * 1000)
    if not processes:
        processes = [{"pid": process.pid, "ppid": None, "name": "cargo", "rssBytes": None, "vmHwmBytes": None, "cpuTimeNanoseconds": None, "threadCount": None}]
    active_by_process, coordinator_active, phase = trace_monitor.sample()
    cpu_stats = cgroup.get("cpuStats", {})
    for item in processes:
        process_id = item.get("pid")
        is_worker_process = process_id in active_by_process
        rows.append({
            "sampleId": sample_id,
            "elapsedMilliseconds": elapsed_ms,
            "pid": item.get("pid"),
            "parentPid": item.get("ppid"),
            "processName": item.get("name"),
            "rssBytes": item.get("rssBytes"),
            "vmHwmBytes": item.get("vmHwmBytes"),
            "cpuTimeNanoseconds": item.get("cpuTimeNanoseconds"),
            "threadCount": item.get("threadCount"),
            "aggregateTreeRssBytes": aggregate_rss,
            "aggregateTreeCpuTimeNanoseconds": aggregate_cpu_time,
            "aggregateTreeThreadCount": aggregate_thread_count,
            "processCount": len(processes),
            "systemAvailableMemoryBytes": resources.get("hostMemoryAvailableBytes"),
            "effectiveAvailableMemoryBytes": resources.get("effectiveMemoryAvailableBytes"),
            "cgroupMemoryCurrentBytes": cgroup.get("memoryCurrentBytes"),
            "cgroupMemoryLimitBytes": cgroup.get("memoryLimitBytes"),
            "cgroupCpuThrottledUsec": cpu_stats.get("throttled_usec"),
            "systemLoadAverage1": resources["loadAverage"][0] if resources.get("loadAverage") else None,
            "systemLoadAverage5": resources["loadAverage"][1] if resources.get("loadAverage") and len(resources["loadAverage"]) > 1 else None,
            "systemLoadAverage15": resources["loadAverage"][2] if resources.get("loadAverage") and len(resources["loadAverage"]) > 2 else None,
            "activeTrialCount": active_by_process.get(process_id) if is_worker_process else None,
            "coordinatorActiveTrialCount": coordinator_active,
            "configuredExecutionSlots": slots_per_process if is_worker_process else None,
            "configuredGlobalExecutionSlots": global_slots,
            "phase": phase,
        })
    threshold = {
        "aggregateTreeRssBytes": aggregate_rss,
        "hostMemoryAvailableBytes": resources.get("hostMemoryAvailableBytes"),
        "effectiveAvailableMemoryBytes": resources.get("effectiveMemoryAvailableBytes"),
        "cgroupMemoryEvents": cgroup.get("memoryEvents", {}),
        "cgroupCpuStats": cpu_stats,
    }
    return rows, threshold


def write_resource_samples(path: Path, rows: list[dict[str, Any]]) -> None:
    fields = [
        "sampleId", "elapsedMilliseconds", "pid", "parentPid", "processName", "rssBytes", "vmHwmBytes",
        "cpuTimeNanoseconds", "threadCount", "aggregateTreeRssBytes", "aggregateTreeCpuTimeNanoseconds",
        "aggregateTreeThreadCount", "processCount", "systemAvailableMemoryBytes", "effectiveAvailableMemoryBytes",
        "cgroupMemoryCurrentBytes", "cgroupMemoryLimitBytes", "cgroupCpuThrottledUsec", "systemLoadAverage1",
        "systemLoadAverage5", "systemLoadAverage15", "activeTrialCount", "coordinatorActiveTrialCount",
        "configuredExecutionSlots", "configuredGlobalExecutionSlots", "phase",
    ]
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    with temporary.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    os.replace(temporary, path)


def planned_resource_budget(config: dict[str, Any], topology: dict[str, Any], snapshot: dict[str, Any]) -> dict[str, Any]:
    memory = config["resources"]
    runtime = config["runtime"]
    heap = int(runtime["heapBytes"])
    overhead = int(memory["nativeOverheadPerJvmBytes"])
    reserve = int(memory["applicationReserveBytes"])
    process_count = int(topology["processCapacity"])
    planned_jvm_bytes = process_count * (heap + overhead)
    planned_total = planned_jvm_bytes + reserve
    available = snapshot.get("effectiveMemoryAvailableBytes")
    if available is None and memory.get("requireKnownEffectiveMemoryLimit", True):
        raise ValidationError("Cannot start: neither host nor cgroup available memory is known.")
    if available is not None and planned_total > max(0, available):
        raise ValidationError(
            f"Memory preflight refused topology {topology['id']}: planned heap/native/reserve "
            f"{planned_total} B exceeds currently available {available} B."
        )
    if available is not None and available - planned_total < int(memory["minimumAvailableMemoryBytes"]):
        raise ValidationError(
            f"Memory preflight refused topology {topology['id']}: JVMs plus application reserve would leave "
            "less than the configured minimum available memory."
        )
    return {
        "effectiveAvailableMemoryBytes": available,
        "processCount": process_count,
        "slotsPerProcess": topology["slotsPerProcess"],
        "globalExecutionSlots": topology["globalExecutionSlots"],
        "heapPerJvmBytes": heap,
        "nativeOverheadPerJvmBytes": overhead,
        "plannedJvmMemoryBytes": planned_jvm_bytes,
        "applicationReserveBytes": reserve,
        "plannedTotalBytes": planned_total,
        "remainingAvailableMemoryBytes": None if available is None else max(0, available - planned_total),
        "minimumAvailableMemoryBytes": memory["minimumAvailableMemoryBytes"],
        "requireKnownEffectiveMemoryLimit": memory.get("requireKnownEffectiveMemoryLimit", True),
    }


def ensure_campaign_config(config: dict[str, Any]) -> None:
    if not isinstance(config, dict) or config.get("schemaVersion") != SCHEMA_VERSION:
        raise ValidationError(f"Only canonical campaign schema {SCHEMA_VERSION} is supported.")
    required = ["campaign", "workloads", "workloadRegistry", "matrix", "runtime", "resources"]
    missing = [key for key in required if key not in config]
    if missing:
        raise ValidationError(f"Campaign configuration is missing: {', '.join(missing)}")
    campaign = config["campaign"]
    matrix = config["matrix"]
    runtime = config["runtime"]
    resources = config["resources"]
    if not isinstance(campaign.get("id"), str) or not campaign["id"].strip():
        raise ValidationError("campaign.id must be a non-empty string.")
    if not isinstance(config["workloads"], list) or not config["workloads"]:
        raise ValidationError("workloads must contain at least one reviewed workload.")
    registry = config["workloadRegistry"]
    if not isinstance(registry, list):
        raise ValidationError("workloadRegistry must be an array.")
    registry_ids = [item.get("id") for item in registry if isinstance(item, dict)]
    if len(registry_ids) != len(registry) or len(registry_ids) != len(set(registry_ids)):
        raise ValidationError("workloadRegistry must contain unique workload IDs.")
    workload_ids = [item.get("id") for item in config["workloads"] if isinstance(item, dict)]
    if len(workload_ids) != len(config["workloads"]) or len(workload_ids) != len(set(workload_ids)):
        raise ValidationError("workloads must contain unique workload IDs.")
    by_registry = {item["id"]: item for item in registry}
    for workload in config["workloads"]:
        if workload["id"] not in by_registry:
            raise ValidationError(f"Workload {workload['id']} is missing from workloadRegistry.")
        if not re.fullmatch(r"[0-9a-f]{64}", str(workload.get("sourceSha256", ""))):
            raise ValidationError(f"Workload {workload['id']} must declare a lowercase SHA-256 source fingerprint.")
        if not isinstance(workload.get("assignments"), list) or not workload["assignments"]:
            raise ValidationError(f"Workload {workload['id']} must declare at least one player assignment.")
    if not isinstance(matrix.get("repetitions"), int) or matrix["repetitions"] < 1:
        raise ValidationError("matrix.repetitions must be at least one.")
    if not isinstance(matrix.get("modes"), list) or not matrix["modes"] or not set(matrix["modes"]).issubset({"fixed-work", "saturation"}):
        raise ValidationError("matrix.modes must contain fixed-work and/or saturation.")
    for name in ("fixedTrialCount", "trialsPerSlot"):
        if not isinstance(matrix.get(name), int) or matrix[name] < 1:
            raise ValidationError(f"matrix.{name} must be a positive integer.")
    if not isinstance(matrix.get("topologies"), list) or not matrix["topologies"]:
        raise ValidationError("matrix.topologies cannot be empty.")
    topology_ids = []
    for topology in matrix["topologies"]:
        topology_ids.append(topology.get("id"))
        process_count = topology.get("processCapacity")
        slots_per_process = topology.get("slotsPerProcess")
        global_slots = topology.get("globalExecutionSlots")
        if not all(isinstance(value, int) and value > 0 for value in (process_count, slots_per_process, global_slots)):
            raise ValidationError(f"Topology {topology.get('id')} has invalid process/slot capacities.")
        if global_slots > process_count * slots_per_process:
            raise ValidationError(f"Topology {topology.get('id')} overcommits its process/slot capacity.")
    if len(topology_ids) != len(set(topology_ids)):
        raise ValidationError("Topology IDs must be unique.")
    if runtime.get("profilingMode", "unprofiled") not in {"unprofiled", "jfr", "nmt", "jfr+nmt"}:
        raise ValidationError("runtime.profilingMode must be unprofiled, jfr, nmt, or jfr+nmt.")
    for name in ("applicationReserveBytes", "nativeOverheadPerJvmBytes", "minimumAvailableMemoryBytes"):
        if not isinstance(resources.get(name), int) or resources[name] < 0:
            raise ValidationError(f"resources.{name} must be a non-negative integer byte count.")


def load_and_resolve_config(config_path: Path, root: Path, overrides: argparse.Namespace) -> tuple[dict[str, Any], Path]:
    config = load_json(config_path)
    ensure_campaign_config(config)
    resolved = json.loads(json.dumps(config))
    for workload in resolved["workloads"]:
        workload["sourcePath"] = str((root / workload["sourcePath"]).resolve())
    runtime = resolved["runtime"]
    java_value = runtime["javaExecutable"]
    java_path = Path(java_value)
    runtime["javaExecutable"] = str((root / java_path).resolve()) if (not java_path.is_absolute() and ("/" in java_value or (root / java_path).exists())) else java_value
    runtime["workerLibraryDirectory"] = str((root / runtime["workerLibraryDirectory"]).resolve()) if not Path(runtime["workerLibraryDirectory"]).is_absolute() else runtime["workerLibraryDirectory"]
    runtime["cargoManifest"] = str((root / runtime["cargoManifest"]).resolve())
    runtime["repositoryRoot"] = str(root.resolve())
    output_directory = Path(resolved["campaign"]["outputDirectory"])
    resolved["campaign"]["outputDirectory"] = str(
        output_directory.resolve() if output_directory.is_absolute() else (root / output_directory).resolve()
    )
    matrix = resolved["matrix"]
    if overrides.repetitions is not None:
        matrix["repetitions"] = overrides.repetitions
    if overrides.trials is not None:
        matrix["fixedTrialCount"] = overrides.trials
    if overrides.seed_base is not None:
        matrix["seedBase"] = overrides.seed_base
    if overrides.topologies:
        selected = set(overrides.topologies.split(","))
        matrix["topologies"] = [item for item in matrix["topologies"] if item["id"] in selected]
        if not matrix["topologies"]:
            raise ValidationError("The requested topology filter selected no configured topology.")
    if overrides.workloads:
        selected = set(overrides.workloads.split(","))
        resolved["workloads"] = [item for item in resolved["workloads"] if item["id"] in selected]
        if not resolved["workloads"]:
            raise ValidationError("The requested workload filter selected no executable workload.")
    if overrides.output_dir:
        resolved["campaign"]["outputDirectory"] = str((root / overrides.output_dir).resolve())
    if overrides.run_label:
        resolved["campaign"]["label"] = overrides.run_label
    if overrides.heap:
        heap_bytes = parse_bytes(overrides.heap)
        resolved["runtime"]["heapBytes"] = heap_bytes
        resolved["runtime"]["jvmArguments"] = [arg for arg in runtime["jvmArguments"] if not arg.startswith("-Xmx")]
        resolved["runtime"]["jvmArguments"].append(f"-Xmx{heap_bytes // (1024 * 1024)}m")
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
            resolved["resources"][config_name] = parse_bytes(value) if argument_name != "max_cpu_throttled_usec_delta" else int(value)
    if overrides.modes:
        selected_modes = set(overrides.modes.split(","))
        matrix["modes"] = [mode for mode in matrix["modes"] if mode in selected_modes]
        if not matrix["modes"]:
            raise ValidationError("The requested mode filter selected no configured campaign mode.")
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
        ["git", "check-ignore", "--quiet", "--no-index", "--", (relative / ".phase6-output-probe").as_posix()],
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
    factors = {"b": 1, "kb": 1000, "kib": 1024, "mb": 1000**2, "mib": 1024**2, "gb": 1000**3, "gib": 1024**3, "tb": 1000**4, "tib": 1024**4}
    return int(number * factors[unit])


def expand_matrix(config: dict[str, Any]) -> list[dict[str, Any]]:
    points = []
    matrix = config["matrix"]
    for workload in config["workloads"]:
        for mode in matrix["modes"]:
            for topology in matrix["topologies"]:
                measured_count = int(matrix["fixedTrialCount"] if mode == "fixed-work" else matrix["trialsPerSlot"] * topology["globalExecutionSlots"])
                for repetition in range(1, int(matrix["repetitions"]) + 1):
                    master_seed = int(matrix["seedBase"]) + repetition - 1
                    points.append({
                        "workloadId": workload["id"],
                        "mode": mode,
                        "topologyId": topology["id"],
                        "processCapacity": topology["processCapacity"],
                        "slotsPerProcess": topology["slotsPerProcess"],
                        "globalExecutionSlots": topology["globalExecutionSlots"],
                        "repetition": repetition,
                        "measuredTrialCount": measured_count,
                        "warmupTrialCount": int(matrix.get("warmupTrialCount", 0)),
                        "masterSeed": master_seed,
                    })
    return points


def run_fingerprint(config: dict[str, Any], workload: dict[str, Any], point: dict[str, Any], java_version: str, jar_hash: str) -> str:
    relevant = {
        "schemaVersion": SCHEMA_VERSION,
        "campaignId": config["campaign"]["id"],
        "workload": workload,
        "point": point,
        "runtime": {"javaVersion": java_version, "ludiiVersion": config["runtime"]["ludiiVersion"], "jvmArguments": config["runtime"]["jvmArguments"], "jarSha256": jar_hash},
        "resources": config["resources"],
    }
    return sha256_bytes(canonical_json_bytes(relevant))


def build_driver_configuration(
    config: dict[str, Any], workload: dict[str, Any], point: dict[str, Any], run_directory: Path,
    run_id: str, java_version: str,
) -> dict[str, Any]:
    runtime = config["runtime"]
    return {
        "campaignId": config["campaign"]["id"],
        "runId": run_id,
        "runDirectory": str(run_directory.resolve()),
        "workload": {
            "id": workload["id"],
            "sourcePath": workload["sourcePath"],
            "sourceSha256": workload["sourceSha256"],
            "maxTurnsPerPlayer": workload["maxTurnsPerPlayer"],
            "gameRandomnessSeedability": workload["gameRandomnessSeedability"],
            "optionSelections": workload.get("optionSelections", []),
            "gameRandomnessDetails": workload["gameRandomnessDetails"],
            "assignments": workload["assignments"],
        },
        "countOfTrials": point["measuredTrialCount"],
        "warmupTrialCount": point["warmupTrialCount"],
        "masterSeed": point["masterSeed"],
        "mode": point["mode"],
        "repetition": point["repetition"],
        "processCapacity": point["processCapacity"],
        "slotsPerProcess": point["slotsPerProcess"],
        "globalExecutionSlots": point["globalExecutionSlots"],
        "javaExecutable": runtime["javaExecutable"],
        "workerLibraryDirectory": runtime["workerLibraryDirectory"],
        "jvmArguments": runtime["jvmArguments"],
        "profilingMode": runtime.get("profilingMode", "unprofiled"),
        "expectedJavaVersion": java_version,
        "expectedLudiiVersion": runtime["ludiiVersion"],
        "abortFile": str((run_directory / "abort.requested").resolve()),
    }


def make_campaign_manifest(config: dict[str, Any], config_fingerprint: str, points: list[dict[str, Any]]) -> dict[str, Any]:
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
        "points": [
            {**point, "status": "pending", "attempts": 0, "runDirectory": None, "configurationFingerprint": None, "artifactHashes": {}, "failure": None}
            for point in points
        ],
    }


def find_validated_completed_run(run_directory: Path, expected_fingerprint: str) -> bool:
    run_json = run_directory / "run.json"
    if not run_json.is_file():
        return False
    try:
        run = load_json(run_json)
        if run.get("status") != "completed" or run.get("configurationFingerprint") != expected_fingerprint:
            return False
        required = [run_directory / "driver-result.json", run_directory / "trials.csv", run_directory / "resources-50ms.csv"]
        if not all(path.is_file() for path in required):
            return False
        recorded_hashes = run.get("artifactHashes")
        if not isinstance(recorded_hashes, dict) or recorded_hashes != hash_run_artifacts(run_directory):
            return False
        validation = validate_run_artifacts(run_directory, run)
        return validation["eligibleForAnalysis"]
    except (ValidationError, OSError):
        return False


def run_campaign(config: dict[str, Any], config_path: Path, dry_run: bool, no_resume: bool, stop_on_error: bool) -> Path | None:
    root = Path(config["runtime"]["repositoryRoot"])
    output_root = Path(config["campaign"]["outputDirectory"])
    campaign_directory = output_root / config["campaign"]["id"]
    points = expand_matrix(config)
    java_executable = Path(config["runtime"]["javaExecutable"])
    worker_library_directory = Path(config["runtime"]["workerLibraryDirectory"])
    cargo_manifest = Path(config["runtime"]["cargoManifest"])
    ludii_jar = worker_library_directory / "Ludii-1.3.14.jar"
    resource_snapshot = current_resource_snapshot()
    budgets = {}
    for point in points:
        topology = next(item for item in config["matrix"]["topologies"] if item["id"] == point["topologyId"])
        if topology["id"] in budgets:
            continue
        try:
            budgets[topology["id"]] = {"status": "approved", **planned_resource_budget(config, topology, resource_snapshot)}
        except ValidationError as error:
            if not dry_run:
                raise
            budgets[topology["id"]] = {"status": "refused", "reason": str(error)}

    if dry_run:
        try:
            java_version = detect_java_version(java_executable)
        except ValidationError as error:
            java_version = f"not verified ({error})"
        environment = None
    else:
        ensure_campaign_output_is_ignored(root, output_root)
        if not worker_library_directory.is_dir():
            raise ValidationError(
                f"Worker distribution is missing: {worker_library_directory}. Build it first with "
                "`cd ludii-service && ./gradlew :simulation-worker:installDist`."
            )
        if not ludii_jar.is_file():
            raise ValidationError(f"Ludii runtime JAR is missing from the installed worker distribution: {ludii_jar}")
        if not cargo_manifest.is_file():
            raise ValidationError(f"Rust Cargo manifest does not exist: {cargo_manifest}")
        java_version = detect_java_version(java_executable)
        environment = detect_environment(root, java_executable, ludii_jar, config)

    print(f"Campaign: {config['campaign']['id']}")
    print(f"Output:   {campaign_directory}")
    print(f"Points:   {len(points)}")
    print(f"Java:     {java_version}")
    for topology_id, budget in budgets.items():
        if budget["status"] == "approved":
            print(f"  {topology_id}: APPROVED — {budget['processCount']} JVM(s), {budget['globalExecutionSlots']} slot(s), planned {budget['plannedTotalBytes']:,} B")
        else:
            print(f"  {topology_id}: REFUSED — {budget['reason']}")
    if dry_run:
        for point in points:
            print("  " + json.dumps(point, sort_keys=True))
        print("Architecture freeze and runtime build artifacts: not required for dry-run; no workload was launched.")
        return None

    freeze = ensure_architecture_freeze(root)
    output_root.mkdir(parents=True, exist_ok=True)
    workload_by_id = {item["id"]: item for item in config["workloads"]}
    source_hashes = {}
    for workload in config["workloads"]:
        source_path = Path(workload["sourcePath"])
        if not source_path.is_file():
            raise ValidationError(f"Workload source is missing for {workload['id']}: {source_path}")
        normalized_hash = sha256_bytes(source_path.read_bytes().replace(b"\r\n", b"\n").replace(b"\r", b"\n"))
        if normalized_hash != workload["sourceSha256"]:
            raise ValidationError(f"Workload source hash mismatch for {workload['id']}.")
        source_hashes[workload["id"]] = normalized_hash

    config_hash = sha256_bytes(canonical_json_bytes(config))
    if campaign_directory.exists():
        manifest_path = campaign_directory / "campaign-manifest.json"
        if no_resume:
            raise ValidationError(f"Campaign directory already exists; refusing to overwrite: {campaign_directory}")
        if not manifest_path.is_file():
            raise ValidationError(f"Existing campaign directory has no manifest and cannot be resumed: {campaign_directory}")
        manifest = load_json(manifest_path)
        if manifest.get("configurationFingerprint") != config_hash:
            raise ValidationError("Existing campaign configuration fingerprint differs; use a new campaign ID or inspect the manifest.")
        manifest["resumeHistory"].append({"at": utc_now(), "reason": "operator resumed campaign"})
        manifest["updatedAt"] = utc_now()
    else:
        campaign_directory.mkdir(parents=True, exist_ok=False)
        manifest = make_campaign_manifest(config, config_hash, points)
    manifest["sourceHashes"] = source_hashes
    manifest["runtime"] = {
        "javaVersion": java_version,
        "ludiiJarSha256": environment["runtime"]["ludiiJarSha256"],
        "profilingMode": config["runtime"].get("profilingMode", "unprofiled"),
        "jvmArguments": config["runtime"]["jvmArguments"],
    }
    manifest["architectureFreezeCommit"] = freeze["architectureCommit"]
    atomic_write_json(campaign_directory / "configuration.json", config)
    atomic_write_json(campaign_directory / "environment.json", environment)
    atomic_write_json(campaign_directory / "architecture-freeze.json", freeze)
    atomic_write_json(campaign_directory / "campaign-manifest.json", manifest)

    manifest_points = manifest["points"]
    for point_index, point in enumerate(points):
        entry = manifest_points[point_index]
        workload = workload_by_id[point["workloadId"]]
        topology = next(item for item in config["matrix"]["topologies"] if item["id"] == point["topologyId"])
        fingerprint = run_fingerprint(config, workload, point, java_version, environment["runtime"]["ludiiJarSha256"])
        entry["configurationFingerprint"] = fingerprint
        run_directory = campaign_directory / "runs" / point["workloadId"] / point["topologyId"] / point["mode"] / f"repetition-{point['repetition']:02d}"
        entry["runDirectory"] = str(run_directory.relative_to(campaign_directory))
        if entry["status"] == "completed" and not no_resume and find_validated_completed_run(run_directory, fingerprint):
            print(f"[resume] validated, skipping {point['workloadId']} / {point['topologyId']} / {point['mode']} / rep {point['repetition']}")
            continue
        if run_directory.exists() and any(run_directory.iterdir()):
            if entry["status"] in {"running", "failed", "aborted", "completed"}:
                # Preserve the previous attempt and create a distinct attempt directory.
                attempt = int(entry.get("attempts", 0)) + 1
                run_directory = run_directory.with_name(f"{run_directory.name}-attempt-{attempt:02d}")
                entry["runDirectory"] = str(run_directory.relative_to(campaign_directory))
            else:
                raise ValidationError(f"Refusing to reuse non-empty run directory: {run_directory}")
        run_directory.mkdir(parents=True, exist_ok=False)
        for directory in ("logs", "events", "snapshots", "profiles"):
            (run_directory / directory).mkdir(parents=True, exist_ok=True)
        run_id = f"{point['workloadId']}-{point['topologyId']}-{point['mode']}-r{point['repetition']:02d}"
        driver_config = build_driver_configuration(config, workload, point, run_directory, run_id, java_version)
        atomic_write_json(run_directory / "driver-config.json", driver_config)
        run_record = {
            "schemaVersion": SCHEMA_VERSION,
            **point,
            "runId": run_id,
            "status": "running",
            "configurationFingerprint": fingerprint,
            "configuration": driver_config,
            "resourceBudget": budgets[topology["id"]],
            "startedAt": utc_now(),
            "command": ["cargo", "test", "--manifest-path", str(cargo_manifest), "--lib", "phase6_backend_validation_driver", "--", "--ignored", "--nocapture"],
            "profilingMode": config["runtime"].get("profilingMode", "unprofiled"),
            "sourceSha256": workload["sourceSha256"],
            "optionConfigurationSha256": sha256_bytes(canonical_json_bytes(workload.get("optionSelections", []))),
            "agentConfigurationSha256": sha256_bytes(canonical_json_bytes(workload["assignments"])),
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

        result = execute_one_run(root, cargo_manifest, driver_config, run_directory, point, config)
        run_record.update(result)
        run_record["endedAt"] = utc_now()
        run_record["artifactHashes"] = hash_run_artifacts(run_directory)
        atomic_write_json(run_directory / "run.json", run_record)
        entry["artifactHashes"] = run_record["artifactHashes"]
        entry["status"] = result["status"]
        entry["failure"] = result.get("failure")
        manifest["updatedAt"] = utc_now()
        atomic_write_json(campaign_directory / "campaign-manifest.json", manifest)
        print(f"[{result['status']}] {run_id}" + (f": {result['failure']}" if result.get("failure") else ""))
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
        write_architecture_decision_report(campaign_directory / "architecture-decision.md", analysis, manifest)
    return campaign_directory


def execute_one_run(root: Path, cargo_manifest: Path, driver_config: dict[str, Any], run_directory: Path, point: dict[str, Any], config: dict[str, Any]) -> dict[str, Any]:
    environment = os.environ.copy()
    environment["VOLVELLE_BACKEND_DRIVER_CONFIG"] = str((run_directory / "driver-config.json").resolve())
    environment["VOLVELLE_BACKEND_TRACE_DIRECTORY"] = str((run_directory / "events").resolve())
    command = ["cargo", "test", "--manifest-path", str(cargo_manifest), "--lib", "phase6_backend_validation_driver", "--", "--ignored", "--nocapture"]
    abort_file = Path(driver_config["abortFile"])
    resource_config = config["resources"]
    sample_rows: list[dict[str, Any]] = []
    abort_reason = None
    forced_termination = False
    baseline_oom = read_oom_events()
    baseline_throttled = read_cpu_throttled_usec()
    start = time.monotonic()
    last_sample = start
    sample_id = 0
    process_exit_code = None
    trace_monitor = TraceMonitor(run_directory / "events")
    timeout_seconds = float(resource_config.get("maxRunDurationSeconds", 21_600))
    abort_grace = float(resource_config.get("abortGraceSeconds", 120))
    with (run_directory / "logs" / "coordinator.log").open("w", encoding="utf-8") as log:
        process = subprocess.Popen(command, cwd=root, env=environment, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        sample_id += 1
        rows, metrics = collect_sample(
            process, start, sample_id, run_directory, point["slotsPerProcess"], point["globalExecutionSlots"], trace_monitor,
        )
        sample_rows.extend(rows)
        abort_reason = evaluate_abort_thresholds(metrics, resource_config, baseline_oom, baseline_throttled)
        abort_started: float | None = None
        try:
            while process.poll() is None:
                now = time.monotonic()
                if now - last_sample >= SAMPLE_INTERVAL_SECONDS:
                    sample_id += 1
                    rows, metrics = collect_sample(
                        process, start, sample_id, run_directory, point["slotsPerProcess"], point["globalExecutionSlots"], trace_monitor,
                    )
                    sample_rows.extend(rows)
                    last_sample = now
                    abort_reason = abort_reason or evaluate_abort_thresholds(metrics, resource_config, baseline_oom, baseline_throttled)
                if now - start > timeout_seconds and abort_reason is None:
                    abort_reason = f"Maximum run duration exceeded ({timeout_seconds:.0f} s)."
                if abort_reason and abort_started is None:
                    abort_started = now
                    abort_file.write_text(abort_reason + "\n", encoding="utf-8")
                    print(f"[abort requested] {abort_reason}", file=sys.stderr)
                if abort_started is not None and now - abort_started > abort_grace and process.poll() is None:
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
    driver_result = load_json(driver_result_path) if driver_result_path.is_file() else None
    if abort_reason:
        status = "aborted"
    elif process_exit_code == 0 and isinstance(driver_result, dict) and driver_result.get("simulationStatus") == "Completed" and driver_result.get("completedTrials") == point["measuredTrialCount"]:
        status = "completed"
    else:
        status = "failed"
    if forced_termination:
        status = "aborted"
        abort_reason = (abort_reason or "Runner terminated a process that did not drain.") + " The process group required forced termination."
    return {
        "status": status,
        "processExitCode": process_exit_code,
        "abortReason": abort_reason,
        "forcedTermination": forced_termination,
        "driverResult": driver_result,
        "failure": None if status == "completed" else abort_reason or summarize_failure(run_directory, process_exit_code),
        "resourceSampleCount": sample_id,
    }


def read_oom_events() -> int | None:
    events = read_cgroup_metrics().get("memoryEvents")
    if not isinstance(events, dict):
        return None
    return sum(value for key, value in events.items() if key in {"oom", "oom_kill", "oom_kill_disable"})


def evaluate_abort_thresholds(metrics: dict[str, Any], config: dict[str, Any], baseline_oom: int | None, baseline_throttled: int | None) -> str | None:
    max_rss = config.get("maxAggregateRssBytes")
    if max_rss is not None and metrics["aggregateTreeRssBytes"] > int(max_rss):
        return f"Aggregate campaign process RSS {metrics['aggregateTreeRssBytes']} B exceeded {max_rss} B."
    minimum_available = int(config.get("minimumAvailableMemoryBytes", 0))
    available = metrics.get("effectiveAvailableMemoryBytes")
    if available is not None and available < minimum_available:
        return f"Effective available memory fell below the abort threshold ({available} B < {minimum_available} B)."
    current_oom = sum(value for key, value in metrics.get("cgroupMemoryEvents", {}).items() if key in {"oom", "oom_kill", "oom_kill_disable"})
    if baseline_oom is not None and current_oom > baseline_oom:
        return "The cgroup memory controller recorded a new OOM event."
    current_throttled = metrics.get("cgroupCpuThrottledUsec")
    max_throttled_delta = config.get("maxCpuThrottledUsecDelta")
    if baseline_throttled is not None and current_throttled is not None and max_throttled_delta is not None:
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
        if path.is_file() and path.name not in {"run.json", "campaign-manifest.json"} and not path.name.endswith(".tmp"):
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
                raise ValidationError(f"Invalid JSONL {path}:{line_number}: {error}") from error
            if not isinstance(event, dict):
                raise ValidationError(f"Event at {path}:{line_number} is not a JSON object.")
            events.append(event)
    return events


def validate_worker_trace(path: Path, configured_slots: int, errors: list[str], measured_trial_ids: set[str] | None = None) -> dict[str, Any]:
    events = read_jsonl(path)
    previous_seq = 0
    previous_monotonic = -1
    requests: dict[str, list[dict[str, Any]]] = defaultdict(list)
    admitted_requests: set[str] = set()
    occupied_slots: dict[int, str] = {}
    measured_occupied_slots: dict[int, str] = {}
    measured_trial_ids = measured_trial_ids or set()
    max_active = 0
    max_measured_active = 0
    counts = Counter()
    process_ids: set[int] = set()
    shard_ids: set[str] = set()
    seed_applications: dict[str, str] = {}
    runtime_samples: list[dict[str, Any]] = []
    for event in events:
        sequence = event.get("seq")
        monotonic = event.get("monotonicNanoseconds")
        if not isinstance(sequence, int) or sequence <= previous_seq:
            errors.append(f"{path.name}: sequence numbers must be positive and strictly increasing.")
        else:
            previous_seq = sequence
        if not isinstance(monotonic, int) or (previous_monotonic >= 0 and monotonic <= previous_monotonic):
            errors.append(f"{path.name}: monotonic timestamps must be strictly increasing.")
        elif isinstance(monotonic, int):
            previous_monotonic = monotonic
        event_type = event.get("eventType")
        counts[str(event_type)] += 1
        if event_type not in REQUIRED_WORKER_EVENTS and event_type not in {"runtime_sample", "worker_started", "game_seed_applied"}:
            errors.append(f"{path.name}: unknown worker event type {event_type!r}.")
        if isinstance(event.get("processId"), int):
            process_ids.add(event["processId"])
        if isinstance(event.get("shardId"), str):
            shard_ids.add(event["shardId"])
        if event_type == "runtime_sample":
            metrics = event.get("runtimeMetrics")
            if not isinstance(metrics, dict):
                errors.append(f"{path.name}: runtime_sample has no runtimeMetrics object.")
            else:
                heap = metrics.get("heap")
                non_heap = metrics.get("nonHeap")
                if not isinstance(heap, dict) or not isinstance(non_heap, dict):
                    errors.append(f"{path.name}: runtime_sample has incomplete heap/non-heap metrics.")
                if not isinstance(metrics.get("liveThreadCount"), int) or not isinstance(metrics.get("loadedClassCount"), int):
                    errors.append(f"{path.name}: runtime_sample has invalid JVM thread/class metrics.")
                runtime_samples.append(metrics)
        request_id = event.get("requestId")
        if isinstance(request_id, str):
            requests[request_id].append(event)
            if event.get("trialId") != request_id:
                errors.append(f"{path.name}: requestId and trialId diverged for request {request_id}.")
        elif event_type != "runtime_sample" and event_type != "worker_started":
            errors.append(f"{path.name}: request lifecycle event {event_type} has no requestId.")
        if event_type == "game_seed_applied" and isinstance(request_id, str):
            seed_value = event.get("outcome")
            if not isinstance(seed_value, str) or not re.fullmatch(r"-?\d+", seed_value):
                errors.append(f"{path.name}: applied game seed for {request_id} is missing or malformed.")
            elif request_id in seed_applications:
                errors.append(f"{path.name}: Trial {request_id} applied its game seed more than once.")
            else:
                seed_applications[request_id] = seed_value
        slot = event.get("slotId")
        if event_type == "admission_accepted":
            if not isinstance(slot, int):
                errors.append(f"{path.name}: accepted request has no slotId.")
            elif slot < 0 or slot >= configured_slots:
                errors.append(f"{path.name}: request {request_id} used out-of-range slot {slot} for capacity {configured_slots}.")
            elif slot in occupied_slots:
                errors.append(f"{path.name}: slot {slot} was admitted to overlapping requests {occupied_slots[slot]} and {request_id}.")
            elif not isinstance(request_id, str):
                errors.append(f"{path.name}: accepted request has no requestId.")
            else:
                occupied_slots[slot] = request_id
                admitted_requests.add(request_id)
                if request_id in measured_trial_ids:
                    measured_occupied_slots[slot] = request_id
            if len(occupied_slots) > configured_slots:
                errors.append(f"{path.name}: active slot count exceeded configured capacity {configured_slots}.")
            max_active = max(max_active, len(occupied_slots))
            max_measured_active = max(max_measured_active, len(measured_occupied_slots))
        elif event_type == "slot_released":
            if not isinstance(slot, int) or occupied_slots.get(slot) != request_id:
                errors.append(f"{path.name}: slot release does not match its active request ({request_id}, slot {slot}).")
            else:
                del occupied_slots[slot]
                if measured_occupied_slots.get(slot) == request_id:
                    del measured_occupied_slots[slot]
        if event_type in TERMINAL_WORKER_EVENTS and request_id not in admitted_requests:
            errors.append(f"{path.name}: terminal execution for request {request_id} was never admitted.")
    if occupied_slots:
        errors.append(f"{path.name}: worker trace ended with occupied slots: {occupied_slots}.")

    phase_pairs = 0
    for request_id, request_events in requests.items():
        event_types = Counter(event.get("eventType") for event in request_events)
        received = event_types["request_received"]
        accepted = event_types["admission_accepted"]
        rejected = event_types["admission_rejected"]
        terminal = sum(event_types[item] for item in TERMINAL_WORKER_EVENTS)
        if received != 1:
            errors.append(f"{path.name}: request {request_id} must have exactly one request_received (found {received}).")
        if accepted + rejected != 1:
            errors.append(f"{path.name}: request {request_id} must be accepted or rejected exactly once.")
        if accepted:
            if event_types["execution_started"] != 1:
                errors.append(f"{path.name}: accepted request {request_id} must have exactly one execution_started.")
            if terminal != 1:
                errors.append(f"{path.name}: accepted request {request_id} must have exactly one terminal event.")
            if event_types["response_completed"] != 1:
                errors.append(f"{path.name}: accepted request {request_id} must have exactly one response_completed.")
            if event_types["slot_released"] != 1:
                errors.append(f"{path.name}: accepted request {request_id} must have exactly one slot_released.")
            if event_types["cancellation_requested"] > 1:
                errors.append(f"{path.name}: request {request_id} recorded cancellation more than once.")
            if event_types["execution_cancelled"] == 1 and event_types["cancellation_requested"] != 1:
                errors.append(f"{path.name}: cancelled request {request_id} has no cancellation_requested event.")
            terminal_index = next((index for index, item in enumerate(request_events) if item.get("eventType") in TERMINAL_WORKER_EVENTS), None)
            release_index = next((index for index, item in enumerate(request_events) if item.get("eventType") == "slot_released"), None)
            response_index = next((index for index, item in enumerate(request_events) if item.get("eventType") == "response_completed"), None)
            seed_index = next((index for index, item in enumerate(request_events) if item.get("eventType") == "game_seed_applied"), None)
            if terminal_index is not None and release_index is not None and release_index < terminal_index:
                errors.append(f"{path.name}: request {request_id} released its slot before execution became terminal.")
            if release_index is not None and response_index is not None and response_index < release_index:
                errors.append(f"{path.name}: request {request_id} completed its response before the worker slot was released.")
            if terminal_index is not None and response_index is not None and response_index < terminal_index:
                errors.append(f"{path.name}: request {request_id} completed its response before execution became terminal.")
            if seed_index is not None and terminal_index is not None and seed_index > terminal_index:
                errors.append(f"{path.name}: request {request_id} applied its game seed after execution became terminal.")
            if event_types["execution_completed"] == 1 and request_id not in seed_applications:
                errors.append(f"{path.name}: successful Trial {request_id} has no game_seed_applied event.")
        else:
            for forbidden in ("execution_started", "response_completed", "slot_released"):
                if event_types[forbidden]:
                    errors.append(f"{path.name}: rejected request {request_id} unexpectedly emitted {forbidden}.")
        phase_stacks: dict[str, list[int]] = defaultdict(list)
        for index, event in enumerate(request_events):
            event_type = event.get("eventType")
            phase = event.get("phase")
            if event_type == "phase_started" and isinstance(phase, str):
                phase_stacks[phase].append(index)
            elif event_type == "phase_finished" and isinstance(phase, str):
                if not phase_stacks[phase]:
                    errors.append(f"{path.name}: request {request_id} finished phase {phase} without a start.")
                else:
                    phase_stacks[phase].pop()
                    phase_pairs += 1
        if any(phase_stacks.values()) and terminal == 1 and event_types["execution_completed"] == 1:
            errors.append(f"{path.name}: successful request {request_id} has unfinished execution phases.")
    if len(process_ids) > 1 or len(shard_ids) > 1:
        errors.append(f"{path.name}: a JVM trace contains inconsistent process or shard identity.")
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
        "processId": next(iter(process_ids), None),
        "shardId": next(iter(shard_ids), None),
    }


def validate_coordinator_trace(path: Path, errors: list[str], global_slots: int | None = None, measured_trial_ids: set[str] | None = None) -> dict[str, Any]:
    events = read_jsonl(path)
    previous_seq = 0
    previous_monotonic = -1
    process_ids: set[int] = set()
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    active_trials: dict[str, dict[str, Any]] = {}
    measured_trial_ids = measured_trial_ids or set()
    max_active = 0
    dispatch_timestamps: dict[str, int] = {}
    release_timestamps: dict[str, int] = {}
    measurement_start_timestamps: list[int] = []
    measurement_end_timestamps: list[int] = []
    for event in events:
        sequence = event.get("seq")
        monotonic = event.get("monotonicNanoseconds")
        if not isinstance(sequence, int) or sequence <= previous_seq:
            errors.append(f"{path.name}: coordinator sequence numbers must strictly increase.")
        else:
            previous_seq = sequence
        if not isinstance(monotonic, int) or (previous_monotonic >= 0 and monotonic <= previous_monotonic):
            errors.append(f"{path.name}: coordinator monotonic timestamps must strictly increase.")
        elif isinstance(monotonic, int):
            previous_monotonic = monotonic
        if isinstance(event.get("processId"), int):
            process_ids.add(event["processId"])
        trial_id = event.get("trialId")
        event_type = event.get("eventType")
        if event_type == "measurement_started" and isinstance(monotonic, int):
            measurement_start_timestamps.append(monotonic)
        elif event_type == "measurement_completed" and isinstance(monotonic, int):
            measurement_end_timestamps.append(monotonic)
        if isinstance(trial_id, str):
            grouped[trial_id].append(event)
            if event_type == "request_dispatched":
                if trial_id in active_trials:
                    errors.append(f"{path.name}: Trial {trial_id} was dispatched while already active.")
                for identity_field in ("attemptId", "workerInstanceId", "slotId"):
                    if event.get(identity_field) is None:
                        errors.append(f"{path.name}: dispatched Trial {trial_id} has no {identity_field}.")
                active_trials[trial_id] = event
                if isinstance(monotonic, int):
                    dispatch_timestamps[trial_id] = monotonic
                max_active = max(max_active, len(active_trials))
                if global_slots is not None and len(active_trials) > global_slots:
                    errors.append(f"{path.name}: active Trials exceeded global execution capacity {global_slots}.")
            elif event_type == "slot_released":
                dispatch = active_trials.pop(trial_id, None)
                if isinstance(monotonic, int):
                    release_timestamps[trial_id] = monotonic
                if dispatch is None:
                    errors.append(f"{path.name}: Trial {trial_id} released a coordinator slot without an active dispatch.")
                elif (
                    dispatch.get("attemptId") != event.get("attemptId")
                    or dispatch.get("workerInstanceId") != event.get("workerInstanceId")
                    or dispatch.get("slotId") != event.get("slotId")
                ):
                    errors.append(f"{path.name}: Trial {trial_id} release attribution differs from its dispatch.")
    if active_trials:
        errors.append(f"{path.name}: coordinator trace ended with active Trial leases: {sorted(active_trials)}.")
    if len(process_ids) > 1:
        errors.append(f"{path.name}: a coordinator trace contains multiple process identities.")
    for trial_id, trial_events in grouped.items():
        kinds = [event.get("eventType") for event in trial_events]
        if kinds.count("request_dispatched") != 1:
            errors.append(f"{path.name}: Trial {trial_id} must have exactly one request_dispatched event.")
        for event_type in ("response_received", "persistence_started", "persistence_completed", "slot_released"):
            if kinds.count(event_type) != 1:
                errors.append(f"{path.name}: Trial {trial_id} must have exactly one {event_type} event.")
        positions = {kind: kinds.index(kind) for kind in ("request_dispatched", "response_received", "persistence_started", "persistence_completed", "slot_released") if kind in kinds}
        ordered = ["request_dispatched", "response_received", "persistence_started", "persistence_completed", "slot_released"]
        present = [positions[kind] for kind in ordered if kind in positions]
        if present != sorted(present):
            errors.append(f"{path.name}: Trial {trial_id} coordinator lifecycle order is invalid: {positions}.")
        persistence_events = [event for event in trial_events if event.get("eventType") == "persistence_completed"]
        if persistence_events and persistence_events[0].get("outcome") != "committed":
            errors.append(f"{path.name}: Trial {trial_id} did not commit its result before releasing the slot.")

    measurement_start = measurement_start_timestamps[0] if len(measurement_start_timestamps) == 1 else None
    measurement_end = measurement_end_timestamps[0] if len(measurement_end_timestamps) == 1 else None
    if len(measurement_start_timestamps) != 1:
        errors.append(f"{path.name}: coordinator trace must contain exactly one measurement_started event.")
    if len(measurement_end_timestamps) != 1:
        errors.append(f"{path.name}: coordinator trace must contain exactly one measurement_completed event.")

    measured_intervals: list[tuple[int, int]] = []
    active_trial_nanoseconds = 0
    maximum_measured_active = 0
    measurement_duration = None
    if measurement_start is not None and measurement_end is not None:
        measurement_duration = measurement_end - measurement_start
        if measurement_duration <= 0:
            errors.append(f"{path.name}: measurement_completed must follow measurement_started.")
            measurement_duration = None
        else:
            for trial_id in sorted(measured_trial_ids):
                dispatch = dispatch_timestamps.get(trial_id)
                release = release_timestamps.get(trial_id)
                if dispatch is None or release is None:
                    errors.append(f"{path.name}: measured Trial {trial_id} has no complete coordinator dispatch/release interval.")
                    continue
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
        "activeTrialNanosecondsDuringMeasurement": active_trial_nanoseconds,
        "eventTypes": dict(Counter(event.get("eventType") for event in events)),
    }


def validate_trial_csv(path: Path, driver_result: dict[str, Any], run: dict[str, Any], errors: list[str]) -> dict[str, Any]:
    with path.open("r", encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    ids = [row.get("trialId", "") for row in rows]
    seeds = [row.get("gameSeed", "") for row in rows]
    if len(ids) != len(set(ids)):
        errors.append(f"{path.name}: duplicate Trial IDs were found.")
    if len(rows) != int(driver_result.get("requestedTrials", -1)):
        errors.append(f"{path.name}: expected {driver_result.get('requestedTrials')} Trial rows, found {len(rows)}.")
    if not all(ids) or not all(seeds):
        errors.append(f"{path.name}: every Trial must have an ID and a derived game seed.")
    master_seed = driver_result.get("masterSeed")
    if isinstance(master_seed, int):
        for row in rows:
            try:
                expected_seed = derive_trial_game_seed(master_seed, int(row["trialIndex"]))
                if row.get("gameSeed") != str(expected_seed):
                    errors.append(f"{path.name}: Trial {row.get('trialIndex')} game seed differs from the canonical derivation.")
            except (KeyError, TypeError, ValueError, OverflowError):
                errors.append(f"{path.name}: Trial {row.get('trialIndex')} has an invalid Trial number or seed.")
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
                errors.append(f"{path.name}: Trial {row.get('trialIndex')} has missing or inconsistent {field}.")
    incomplete = [row.get("trialIndex") for row in rows if row.get("status") not in {"completed", "truncated"}]
    if driver_result.get("abortRequested") is False and incomplete:
        errors.append(f"{path.name}: successful run contains incomplete Trial statuses at indexes {incomplete}.")
    missing_attempts = [row.get("trialIndex") for row in rows if not row.get("attemptId")]
    if driver_result.get("abortRequested") is False and missing_attempts:
        errors.append(f"{path.name}: successful run has Trials without Attempt identity: {missing_attempts}.")
    return {"trialCount": len(rows), "trialIds": ids, "gameSeeds": seeds, "statuses": dict(Counter(row.get("status") for row in rows)), "durationsMilliseconds": [int(row["durationMilliseconds"]) for row in rows if row.get("durationMilliseconds", "").isdigit()]}


def validate_run_artifacts(run_directory: Path, run: dict[str, Any]) -> dict[str, Any]:
    errors: list[str] = []
    partials: list[str] = []
    driver_result_path = run_directory / "driver-result.json"
    trials_path = run_directory / "trials.csv"
    resources_path = run_directory / "resources-50ms.csv"
    for path in (driver_result_path, trials_path, resources_path):
        if not path.is_file():
            partials.append(str(path.relative_to(run_directory)))
    if partials:
        return {"eligibleForAnalysis": False, "errors": errors, "missingArtifacts": partials, "workerTraces": [], "coordinatorTraces": []}
    driver_result = load_json(driver_result_path)
    trial_report = validate_trial_csv(trials_path, driver_result, run, errors)
    measured_trial_ids = set(trial_report["trialIds"])
    configured_slots = int(run.get("globalExecutionSlots", run.get("configuration", {}).get("globalExecutionSlots", 1)))
    slots_per_process = int(run.get("slotsPerProcess", run.get("configuration", {}).get("slotsPerProcess", 1)))
    process_capacity = int(run.get("processCapacity", run.get("configuration", {}).get("processCapacity", 1)))
    worker_traces = []
    coordinator_traces = []
    events_directory = run_directory / "events"
    if not events_directory.is_dir():
        partials.append("events/")
    else:
        for path in sorted(events_directory.glob("jvm-*.jsonl")):
            worker_traces.append(validate_worker_trace(path, slots_per_process, errors, measured_trial_ids))
        for path in sorted(events_directory.glob("coordinator-*.jsonl")):
            coordinator_traces.append(validate_coordinator_trace(path, errors, configured_slots, measured_trial_ids))
    if not worker_traces:
        partials.append("events/jvm-*.jsonl")
    if run.get("status") == "completed":
        for trace in worker_traces:
            if int(trace.get("runtimeSampleCount", 0)) < 1:
                errors.append(f"{Path(trace['path']).name}: completed worker has no JVM runtime telemetry sample.")
        seed_applications = {
            trial_id: seed
            for trace in worker_traces
            for trial_id, seed in trace.get("gameSeedApplications", {}).items()
        }
        for trial_id, seed in zip(trial_report["trialIds"], trial_report["gameSeeds"], strict=True):
            if seed_applications.get(trial_id) != seed:
                errors.append(f"Trial {trial_id} applied seed does not match its persisted game seed.")
    if not coordinator_traces:
        partials.append("events/coordinator-*.jsonl")
    coordinator_concurrency = max(
        (int(item.get("maximumMeasuredConcurrentTrials", 0)) for item in coordinator_traces),
        default=0,
    )
    if run.get("status") == "completed" and len(coordinator_traces) != 1:
        errors.append(
            f"Completed run must have exactly one coordinator event trace, found {len(coordinator_traces)}."
        )
    coordinator_trace = coordinator_traces[0] if len(coordinator_traces) == 1 else None
    coordinator_concurrency_metrics = None if coordinator_trace is None else {
        "meanActiveTrials": coordinator_trace.get("meanMeasuredConcurrentTrials"),
        "maximumActiveTrials": coordinator_trace.get("maximumMeasuredConcurrentTrials"),
        "measurementDurationNanoseconds": coordinator_trace.get("measurementDurationNanoseconds"),
        "activeTrialNanoseconds": coordinator_trace.get("activeTrialNanosecondsDuringMeasurement"),
        "source": "coordinator-monotonic-event-intervals",
    }
    expected_processes = min(process_capacity, math.ceil(configured_slots / slots_per_process))
    if run.get("status") == "completed":
        if len(worker_traces) != expected_processes:
            errors.append(
                f"Completed run used {len(worker_traces)} JVM trace(s), expected {expected_processes} "
                "for its configured process/slot topology."
            )
        if coordinator_concurrency < configured_slots:
            errors.append(
                f"Coordinator trace proved only {coordinator_concurrency} concurrent Trial(s), "
                f"below the configured global capacity of {configured_slots}."
            )
        if slots_per_process > 1 and max(
            (int(item.get("maximumMeasuredActiveSlots", 0)) for item in worker_traces),
            default=0,
        ) < slots_per_process:
            errors.append(
                f"No JVM trace proved {slots_per_process} simultaneous local Trial slot(s)."
            )
    if run.get("status") == "completed":
        if not driver_result.get("simulationId"):
            errors.append("Completed run has no measured Simulation ID.")
        if driver_result.get("simulationStatus") != "Completed":
            errors.append("Completed run's measured Simulation was not Completed.")
        if int(driver_result.get("completedTrials", -1)) != int(driver_result.get("requestedTrials", -2)):
            errors.append("Completed run has incomplete measured Trial count.")
    return {
        "eligibleForAnalysis": not errors and not partials and run.get("status") == "completed",
        "errors": errors,
        "missingArtifacts": partials,
        "trialReport": trial_report,
        "workerTraces": worker_traces,
        "coordinatorTraces": coordinator_traces,
        "maximumConcurrentTrials": coordinator_concurrency,
        "coordinatorConcurrency": coordinator_concurrency_metrics,
        "expectedProcessCount": expected_processes,
        "driverResult": driver_result,
    }


def validate_campaign(campaign_directory: Path) -> dict[str, Any]:
    manifest_path = campaign_directory / "campaign-manifest.json"
    if not manifest_path.is_file():
        raise ValidationError(f"Campaign manifest not found: {manifest_path}")
    manifest = load_json(manifest_path)
    if manifest.get("schemaVersion") != SCHEMA_VERSION:
        raise ValidationError("Campaign manifest does not use the canonical schema.")
    points = manifest.get("points", [])
    errors: list[str] = []
    missing: list[str] = []
    validated_points = []
    trial_sets: dict[tuple[str, str, int], tuple[list[str], list[str]]] = {}
    for point in points:
        relative = point.get("runDirectory")
        if not relative:
            missing.append(f"{point.get('workloadId')}/{point.get('topologyId')}/rep-{point.get('repetition')}: no run directory")
            validated_points.append({"point": point, "eligibleForAnalysis": False, "errors": ["No run directory"]})
            continue
        run_directory = campaign_directory / relative
        run_path = run_directory / "run.json"
        if not run_path.is_file():
            missing.append(str(run_path.relative_to(campaign_directory)))
            validated_points.append({"point": point, "eligibleForAnalysis": False, "errors": ["Missing run.json"]})
            continue
        run = load_json(run_path)
        result = validate_run_artifacts(run_directory, run)
        recorded_hashes = run.get("artifactHashes")
        if run.get("status") == "completed" and recorded_hashes != hash_run_artifacts(run_directory):
            result.setdefault("errors", []).append("Artifact hashes do not match run.json.")
            result["eligibleForAnalysis"] = False
        if result.get("trialReport"):
            key = (point["workloadId"], point["mode"], int(point["repetition"]))
            trial_sets.setdefault(key, (result["trialReport"]["trialIds"], result["trialReport"]["gameSeeds"]))
            if point["mode"] == "fixed-work":
                current = (result["trialReport"]["trialIds"], result["trialReport"]["gameSeeds"])
                prior = trial_sets[key]
                if current != prior:
                    errors.append(f"Fixed-work topology mismatch for workload/mode/repetition {key}: Trial IDs or seeds differ.")
        errors.extend(f"{relative}: {error}" for error in result.get("errors", []))
        missing.extend(f"{relative}: {item}" for item in result.get("missingArtifacts", []))
        validated_points.append({
            "point": point,
            "eligibleForAnalysis": result["eligibleForAnalysis"],
            "errors": result.get("errors", []),
            "missingArtifacts": result.get("missingArtifacts", []),
            "coordinatorConcurrency": result.get("coordinatorConcurrency"),
        })
    all_complete = len(points) == manifest.get("expectedPointCount") and all(item.get("eligibleForAnalysis") for item in validated_points)
    eligible = all_complete and not errors and not missing and manifest.get("status") == "completed"
    return {
        "schemaVersion": SCHEMA_VERSION,
        "campaignId": manifest.get("campaignId"),
        "validatedAt": utc_now(),
        "eligibleForAnalysis": eligible,
        "expectedPointCount": manifest.get("expectedPointCount"),
        "validatedPointCount": len(validated_points),
        "completedPointCount": sum(1 for item in validated_points if item.get("eligibleForAnalysis")),
        "errors": errors,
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
    return float(ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower))


def repetition_statistics(values: list[float]) -> dict[str, float | int | None]:
    if not values:
        return {"count": 0, "median": None, "minimum": None, "maximum": None, "sampleStandardDeviation": None, "medianAbsoluteDeviation": None, "coefficientOfVariation": None}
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
        "coefficientOfVariation": None if stdev is None or median == 0 else stdev / median,
    }


def parse_gc_logs(log_directory: Path) -> dict[str, Any]:
    pause_durations_milliseconds: list[float] = []
    log_count = 0
    expression = re.compile(r"\bPause\b.*?\b(?P<duration>\d+(?:[.,]\d+)?)(?P<unit>us|ms|s)\b")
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
            pause_durations_milliseconds.append(duration / 1000 if unit == "us" else duration * 1000 if unit == "s" else duration)
    return {
        "logCount": log_count,
        "pauseCount": len(pause_durations_milliseconds),
        "totalPauseMilliseconds": sum(pause_durations_milliseconds),
        "maximumPauseMilliseconds": max(pause_durations_milliseconds) if pause_durations_milliseconds else None,
        "pauseP95Milliseconds": percentile(pause_durations_milliseconds, 0.95),
    }


def runtime_metrics_from_traces(events_directory: Path) -> list[dict[str, Any]]:
    samples = []
    for path in sorted(events_directory.glob("jvm-*.jsonl")):
        for event in read_jsonl(path):
            if event.get("eventType") == "runtime_sample" and isinstance(event.get("runtimeMetrics"), dict):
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
    collector_deltas: dict[str, dict[str, int]] = defaultdict(lambda: {"collectionCount": 0, "collectionTimeMilliseconds": 0})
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
                for field, target in (("usage", peak_pool_usage), ("peakUsage", peak_pool_peak_usage)):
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
                if isinstance(before, int) and isinstance(after, int) and after >= before:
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
        "garbageCollectorDeltas": {name: values for name, values in sorted(collector_deltas.items())},
        "totalGarbageCollectionCount": sum(item["collectionCount"] for item in collector_deltas.values()),
        "totalGarbageCollectionTimeMilliseconds": sum(item["collectionTimeMilliseconds"] for item in collector_deltas.values()),
    }


def process_cpu_cores_during_measurement(resource_rows: list[dict[str, str]]) -> float | None:
    samples_by_id: dict[int, dict[str, str]] = {}
    for row in resource_rows:
        if row.get("phase") == "measured":
            try:
                samples_by_id[int(row["sampleId"])] = row
            except (KeyError, ValueError):
                continue
    samples = [samples_by_id[key] for key in sorted(samples_by_id)]
    if len(samples) < 2:
        return None
    first, last = samples[0], samples[-1]
    try:
        cpu_delta = int(last["aggregateTreeCpuTimeNanoseconds"]) - int(first["aggregateTreeCpuTimeNanoseconds"])
        elapsed_delta = int(last["elapsedMilliseconds"]) - int(first["elapsedMilliseconds"])
    except (KeyError, ValueError):
        return None
    if elapsed_delta <= 0 or cpu_delta < 0:
        return None
    return cpu_delta / (elapsed_delta * 1_000_000)


def analyze_campaign(campaign_directory: Path) -> dict[str, Any]:
    validation_path = campaign_directory / "validation.json"
    validation = load_json(validation_path) if validation_path.is_file() else validate_campaign(campaign_directory)
    if not validation.get("eligibleForAnalysis"):
        raise ValidationError("Campaign is incomplete or failed validation; it is not eligible for analysis.")
    manifest = load_json(campaign_directory / "campaign-manifest.json")
    validation_points = {
        item.get("point", {}).get("runDirectory"): item
        for item in validation.get("points", [])
        if isinstance(item, dict) and isinstance(item.get("point"), dict)
    }
    rows = []
    per_trial = []
    for point in manifest["points"]:
        run_directory = campaign_directory / point["runDirectory"]
        run = load_json(run_directory / "run.json")
        driver = load_json(run_directory / "driver-result.json")
        with (run_directory / "trials.csv").open("r", encoding="utf-8", newline="") as stream:
            trials = list(csv.DictReader(stream))
        elapsed = float(driver["measurementElapsedNanoseconds"]) / 1_000_000_000
        trial_durations = [float(item["durationMilliseconds"]) for item in trials if item.get("durationMilliseconds", "").isdigit()]
        resource_rows = read_resource_samples(run_directory / "resources-50ms.csv")
        by_sample: dict[int, dict[str, Any]] = {}
        for resource in resource_rows:
            by_sample[int(resource["sampleId"])] = resource
        aggregate_rss = [float(item["aggregateTreeRssBytes"]) for item in by_sample.values() if item.get("aggregateTreeRssBytes", "").isdigit()]
        runtime_samples = runtime_metrics_from_traces(run_directory / "events")
        jvm_runtime = summarize_jvm_runtime_metrics(runtime_samples)
        gc_summary = parse_gc_logs(run_directory / "logs")
        native_memory_reports = sorted(str(path.relative_to(run_directory)) for path in run_directory.glob("logs/*.native-memory.txt"))
        point_validation = validation_points.get(point["runDirectory"], {})
        coordinator_concurrency = point_validation.get("coordinatorConcurrency")
        if not isinstance(coordinator_concurrency, dict):
            # Older validation.json files did not persist these derived metrics. Recompute
            # them from immutable event traces rather than falling back to 50 ms snapshots.
            measured_trial_ids = {item.get("trialId", "") for item in trials if item.get("trialId")}
            coordinator_paths = sorted((run_directory / "events").glob("coordinator-*.jsonl"))
            if len(coordinator_paths) == 1:
                coordinator_concurrency_report = validate_coordinator_trace(
                    coordinator_paths[0], [], int(run.get("globalExecutionSlots", 1)), measured_trial_ids
                )
                coordinator_concurrency = {
                    "meanActiveTrials": coordinator_concurrency_report.get("meanMeasuredConcurrentTrials"),
                    "maximumActiveTrials": coordinator_concurrency_report.get("maximumMeasuredConcurrentTrials"),
                    "measurementDurationNanoseconds": coordinator_concurrency_report.get("measurementDurationNanoseconds"),
                    "activeTrialNanoseconds": coordinator_concurrency_report.get("activeTrialNanosecondsDuringMeasurement"),
                    "source": "coordinator-monotonic-event-intervals",
                }
            else:
                coordinator_concurrency = {}
        rows.append({
            "workloadId": point["workloadId"],
            "mode": point["mode"],
            "topologyId": point["topologyId"],
            "globalExecutionSlots": point["globalExecutionSlots"],
            "processCapacity": point["processCapacity"],
            "slotsPerProcess": point["slotsPerProcess"],
            "repetition": point["repetition"],
            "measuredTrialCount": point["measuredTrialCount"],
            "measurementElapsedSeconds": elapsed,
            "throughputTrialsPerSecond": point["measuredTrialCount"] / elapsed if elapsed > 0 else None,
            "endToEndElapsedSeconds": float(driver["elapsedNanoseconds"]) / 1_000_000_000,
            "peakAggregateRssBytes": max(aggregate_rss) if aggregate_rss else None,
            "meanAggregateRssBytes": statistics.mean(aggregate_rss) if aggregate_rss else None,
            "peakHeapUsedBytes": jvm_runtime["peakHeapUsedBytes"],
            "peakHeapCommittedBytes": jvm_runtime["peakHeapCommittedBytes"],
            "peakNonHeapUsedBytes": jvm_runtime["peakNonHeapUsedBytes"],
            "peakNonHeapCommittedBytes": jvm_runtime["peakNonHeapCommittedBytes"],
            "peakLiveThreadCount": jvm_runtime["peakLiveThreadCount"],
            "peakThreadCount": jvm_runtime["peakThreadCount"],
            "peakLoadedClassCount": jvm_runtime["peakLoadedClassCount"],
            "totalStartedThreadCount": jvm_runtime["totalStartedThreadCount"],
            "jvmRuntime": jvm_runtime,
            "meanCoordinatorActiveTrialCountDuringMeasurement": coordinator_concurrency.get("meanActiveTrials"),
            "maximumCoordinatorActiveTrialCountDuringMeasurement": coordinator_concurrency.get("maximumActiveTrials"),
            "coordinatorConcurrencySource": coordinator_concurrency.get("source", "unavailable"),
            "processCpuCoresDuringMeasurement": process_cpu_cores_during_measurement(resource_rows),
            "gc": gc_summary,
            "nativeMemoryReports": native_memory_reports,
            "profilingMode": run.get("profilingMode", "unprofiled"),
            "trialDurationP50Milliseconds": percentile(trial_durations, 0.50),
            "trialDurationP95Milliseconds": percentile(trial_durations, 0.95),
            "trialDurationP99Milliseconds": percentile(trial_durations, 0.99),
        })
        for trial in trials:
            if trial.get("durationMilliseconds", "").isdigit():
                per_trial.append({"workloadId": point["workloadId"], "mode": point["mode"], "topologyId": point["topologyId"], "repetition": point["repetition"], "trialIndex": int(trial["trialIndex"]), "durationMilliseconds": int(trial["durationMilliseconds"])})

    grouped: dict[tuple[str, str, str, int], list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[(row["workloadId"], row["mode"], row["topologyId"], row["globalExecutionSlots"])].append(row)
    point_summaries = []
    for (workload, mode, topology, slots), samples in sorted(grouped.items()):
        point_summaries.append({
            "workloadId": workload,
            "mode": mode,
            "topologyId": topology,
            "globalExecutionSlots": slots,
            "repetitions": len(samples),
            "measurementElapsedSeconds": repetition_statistics([item["measurementElapsedSeconds"] for item in samples]),
            "throughputTrialsPerSecond": repetition_statistics([item["throughputTrialsPerSecond"] for item in samples if item["throughputTrialsPerSecond"] is not None]),
            "endToEndElapsedSeconds": repetition_statistics([item["endToEndElapsedSeconds"] for item in samples]),
            "peakAggregateRssBytes": repetition_statistics([item["peakAggregateRssBytes"] for item in samples if item["peakAggregateRssBytes"] is not None]),
            "peakHeapUsedBytes": repetition_statistics([item["peakHeapUsedBytes"] for item in samples if item["peakHeapUsedBytes"] is not None]),
            "peakHeapCommittedBytes": repetition_statistics([item["peakHeapCommittedBytes"] for item in samples if item["peakHeapCommittedBytes"] is not None]),
            "peakNonHeapUsedBytes": repetition_statistics([item["peakNonHeapUsedBytes"] for item in samples if item["peakNonHeapUsedBytes"] is not None]),
            "peakNonHeapCommittedBytes": repetition_statistics([item["peakNonHeapCommittedBytes"] for item in samples if item["peakNonHeapCommittedBytes"] is not None]),
            "peakLiveThreadCount": repetition_statistics([item["peakLiveThreadCount"] for item in samples if item["peakLiveThreadCount"] is not None]),
            "peakThreadCount": repetition_statistics([item["peakThreadCount"] for item in samples if item["peakThreadCount"] is not None]),
            "totalGarbageCollectionCount": repetition_statistics([item["jvmRuntime"]["totalGarbageCollectionCount"] for item in samples]),
            "totalGarbageCollectionTimeMilliseconds": repetition_statistics([item["jvmRuntime"]["totalGarbageCollectionTimeMilliseconds"] for item in samples]),
            "meanCoordinatorActiveTrialCountDuringMeasurement": repetition_statistics([item["meanCoordinatorActiveTrialCountDuringMeasurement"] for item in samples if item["meanCoordinatorActiveTrialCountDuringMeasurement"] is not None]),
            "maximumCoordinatorActiveTrialCountDuringMeasurement": repetition_statistics([item["maximumCoordinatorActiveTrialCountDuringMeasurement"] for item in samples if item["maximumCoordinatorActiveTrialCountDuringMeasurement"] is not None]),
            "processCpuCoresDuringMeasurement": repetition_statistics([item["processCpuCoresDuringMeasurement"] for item in samples if item["processCpuCoresDuringMeasurement"] is not None]),
            "gcPauseMilliseconds": repetition_statistics([item["gc"]["totalPauseMilliseconds"] for item in samples]),
            "profilingModes": sorted({item["profilingMode"] for item in samples}),
            "trialDurationMilliseconds": {
                "p50AcrossTrials": percentile([item["trialDurationP50Milliseconds"] for item in samples if item["trialDurationP50Milliseconds"] is not None], 0.5),
                "p95AcrossTrials": percentile([item["trialDurationP95Milliseconds"] for item in samples if item["trialDurationP95Milliseconds"] is not None], 0.5),
                "p99AcrossTrials": percentile([item["trialDurationP99Milliseconds"] for item in samples if item["trialDurationP99Milliseconds"] is not None], 0.5),
            },
            "samples": samples,
        })

    baselines = {(row["workloadId"], row["mode"], row["repetition"]): row for row in rows if row["topologyId"] == "single-jvm-1-slot"}
    speedups = []
    for row in rows:
        baseline = baselines.get((row["workloadId"], row["mode"], row["repetition"]))
        if baseline and row["topologyId"] != "single-jvm-1-slot" and row["measurementElapsedSeconds"] > 0:
            speedups.append({
                "workloadId": row["workloadId"], "mode": row["mode"], "topologyId": row["topologyId"],
                "repetition": row["repetition"],
                "pairedSpeedup": baseline["measurementElapsedSeconds"] / row["measurementElapsedSeconds"],
            })
    geometric_means = []
    for topology in sorted({item["topologyId"] for item in speedups}):
        per_workload = []
        for workload in sorted({item["workloadId"] for item in speedups}):
            ratios = [item["pairedSpeedup"] for item in speedups if item["topologyId"] == topology and item["workloadId"] == workload and item["mode"] == "fixed-work"]
            if ratios:
                per_workload.append(statistics.median(ratios))
        if per_workload and all(value > 0 for value in per_workload):
            geometric_means.append({"topologyId": topology, "geometricMeanOfPerWorkloadMedianSpeedup": statistics.geometric_mean(per_workload), "workloadCount": len(per_workload)})
    return {
        "schemaVersion": SCHEMA_VERSION,
        "campaignId": manifest["campaignId"],
        "analyzedAt": utc_now(),
        "eligibleForAnalysis": True,
        "sampleUnit": "repetition",
        "pointSummaries": point_summaries,
        "pairedSpeedups": speedups,
        "geometricMeanSpeedups": geometric_means,
        "rawRepetitions": rows,
        "perTrialDistributions": {
            "count": len(per_trial),
            "durationP50Milliseconds": percentile([item["durationMilliseconds"] for item in per_trial], 0.50),
            "durationP95Milliseconds": percentile([item["durationMilliseconds"] for item in per_trial], 0.95),
            "durationP99Milliseconds": percentile([item["durationMilliseconds"] for item in per_trial], 0.99),
        },
        "interpretation": "Descriptive screening statistics only. Five repetitions are the minimum screening set; this output does not certify architecture safety or recommend a topology by itself.",
    }


def read_resource_samples(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def write_summary_csv(path: Path, summary: dict[str, Any]) -> None:
    fields = ["workloadId", "mode", "topologyId", "globalExecutionSlots", "repetitions", "measurementMedianSeconds", "measurementMinSeconds", "measurementMaxSeconds", "measurementStdevSeconds", "measurementMadSeconds", "measurementCv", "throughputMedian", "throughputMin", "throughputMax", "throughputStdev", "throughputMad", "throughputCv", "coordinatorMeanActiveTrialsMedian", "coordinatorMaximumActiveTrialsMedian", "peakRssMedianBytes", "peakHeapUsedMedianBytes", "peakHeapCommittedMedianBytes", "peakNonHeapUsedMedianBytes", "peakThreadsMedian", "gcCollectionsMedian", "gcTimeMedianMilliseconds", "trialP50Milliseconds", "trialP95Milliseconds", "trialP99Milliseconds"]
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        for item in summary["pointSummaries"]:
            elapsed = item["measurementElapsedSeconds"]
            throughput = item["throughputTrialsPerSecond"]
            writer.writerow({
                "workloadId": item["workloadId"], "mode": item["mode"], "topologyId": item["topologyId"], "globalExecutionSlots": item["globalExecutionSlots"], "repetitions": item["repetitions"],
                "measurementMedianSeconds": elapsed["median"], "measurementMinSeconds": elapsed["minimum"], "measurementMaxSeconds": elapsed["maximum"], "measurementStdevSeconds": elapsed["sampleStandardDeviation"], "measurementMadSeconds": elapsed["medianAbsoluteDeviation"], "measurementCv": elapsed["coefficientOfVariation"],
                "throughputMedian": throughput["median"], "throughputMin": throughput["minimum"], "throughputMax": throughput["maximum"], "throughputStdev": throughput["sampleStandardDeviation"], "throughputMad": throughput["medianAbsoluteDeviation"], "throughputCv": throughput["coefficientOfVariation"],
                "coordinatorMeanActiveTrialsMedian": item["meanCoordinatorActiveTrialCountDuringMeasurement"]["median"],
                "coordinatorMaximumActiveTrialsMedian": item["maximumCoordinatorActiveTrialCountDuringMeasurement"]["median"],
                "peakRssMedianBytes": item["peakAggregateRssBytes"]["median"],
                "peakHeapUsedMedianBytes": item["peakHeapUsedBytes"]["median"],
                "peakHeapCommittedMedianBytes": item["peakHeapCommittedBytes"]["median"],
                "peakNonHeapUsedMedianBytes": item["peakNonHeapUsedBytes"]["median"],
                "peakThreadsMedian": item["peakLiveThreadCount"]["median"],
                "gcCollectionsMedian": item["totalGarbageCollectionCount"]["median"],
                "gcTimeMedianMilliseconds": item["totalGarbageCollectionTimeMilliseconds"]["median"],
                "trialP50Milliseconds": item["trialDurationMilliseconds"]["p50AcrossTrials"],
                "trialP95Milliseconds": item["trialDurationMilliseconds"]["p95AcrossTrials"],
                "trialP99Milliseconds": item["trialDurationMilliseconds"]["p99AcrossTrials"],
            })


def write_architecture_decision_report(path: Path, summary: dict[str, Any], manifest: dict[str, Any]) -> None:
    lines = [
        f"# Backend architecture decision report: {summary['campaignId']}",
        "",
        f"Generated: {summary['analyzedAt']}",
        f"Campaign repetitions are summarized as independent samples; Trial-level percentiles are descriptive.",
        "",
        "> This report is a screening artifact, not an architecture certification or a production-topology recommendation. "
        "Production multi-slot defaults remain disabled until all explicit correctness, resource, and repeatability gates pass.",
        "",
        "## Repetition summaries",
        "",
        "| Workload | Mode | Topology | Repetitions | Median throughput (Trials/s) | Median elapsed (s) | Coordinator mean/max active Trials | Median peak RSS (GiB) | Median peak heap (GiB) | Median GC time (ms) | Median peak threads |",
        "|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for item in summary["pointSummaries"]:
        throughput = item["throughputTrialsPerSecond"].get("median")
        elapsed = item["measurementElapsedSeconds"].get("median")
        rss = item["peakAggregateRssBytes"].get("median")
        heap = item["peakHeapUsedBytes"].get("median")
        gc_time = item["totalGarbageCollectionTimeMilliseconds"].get("median")
        threads = item["peakLiveThreadCount"].get("median")
        coordinator_mean = item["meanCoordinatorActiveTrialCountDuringMeasurement"].get("median")
        coordinator_maximum = item["maximumCoordinatorActiveTrialCountDuringMeasurement"].get("median")
        fmt = lambda value, divisor=1.0: "—" if value is None else f"{value / divisor:.3f}"
        coordinator_occupancy = f"{fmt(coordinator_mean)} / {fmt(coordinator_maximum)}"
        lines.append(
            "| {workload} | {mode} | {topology} | {repetitions} | {throughput} | {elapsed} | {coordinator_occupancy} | {rss} | {heap} | {gc_time} | {threads} |".format(
                workload=item["workloadId"],
                mode=item["mode"],
                topology=item["topologyId"],
                repetitions=item["repetitions"],
                throughput=fmt(throughput),
                elapsed=fmt(elapsed),
                coordinator_occupancy=coordinator_occupancy,
                rss=fmt(rss, 1024**3),
                heap=fmt(heap, 1024**3),
                gc_time=fmt(gc_time),
                threads=fmt(threads),
            )
        )
    lines.extend(["", "## Paired fixed-work speedups", "", "| Workload | Mode | Topology | Repetition | Paired speedup |", "|---|---|---|---:|---:|"])
    for item in summary["pairedSpeedups"]:
        lines.append(
            f"| {item['workloadId']} | {item['mode']} | {item['topologyId']} | {item['repetition']} | {item['pairedSpeedup']:.3f}× |"
        )
    lines.extend([
        "",
        "## Evidence and limitations",
        "",
        f"- Architecture-freeze commit: `{manifest.get('architectureFreezeCommit', 'not recorded')}`.",
        f"- Verified workload count: {len(manifest.get('sourceHashes', {}))}.",
        f"- Profiling modes: {', '.join(manifest.get('runtime', {}).get('profilingMode', []) if isinstance(manifest.get('runtime', {}).get('profilingMode'), list) else [str(manifest.get('runtime', {}).get('profilingMode', 'unknown'))])}.",
        "- Unprofiled measurements and intrusive JFR/NMT measurements must be interpreted separately.",
        "- Agent randomness is only reproducible where the workload registry explicitly confirms supported seed control.",
        "- A topology is not certified merely because it completed a benchmark; review trace invariants, memory admission, fault behavior, and per-workload regressions.",
        "",
    ])
    atomic_write_text(path, "\n".join(lines))


def command_run(args: argparse.Namespace) -> int:
    root = Path(__file__).resolve().parents[1]
    config, _ = load_and_resolve_config(Path(args.config), root, args)
    selected_workloads = {item["id"] for item in config["workloads"]}
    registry = {item["id"]: item for item in config["workloadRegistry"]}
    unreviewed = [item for item in selected_workloads if registry.get(item, {}).get("status") != "verified"]
    if unreviewed:
        raise ValidationError(f"Workloads are not executable until their exact configuration is reviewed: {', '.join(sorted(unreviewed))}")
    campaign = run_campaign(config, Path(args.config), args.dry_run, args.no_resume, args.stop_on_error)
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


def command_analyze(args: argparse.Namespace) -> int:
    campaign = Path(args.campaign).resolve()
    validation = validate_campaign(campaign)
    atomic_write_json(campaign / "validation.json", validation)
    if not validation["eligibleForAnalysis"]:
        print(json.dumps(validation, indent=2), file=sys.stderr)
        raise ValidationError("Campaign validation failed; no aggregate analysis was produced.")
    summary = analyze_campaign(campaign)
    atomic_write_json(campaign / "summary.json", summary)
    write_summary_csv(campaign / "summary.csv", summary)
    manifest = load_json(campaign / "campaign-manifest.json")
    write_architecture_decision_report(campaign / "architecture-decision.md", summary, manifest)
    print(f"Analysis written to {campaign / 'summary.json'}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)
    run = subparsers.add_parser("run", help="expand and execute the configured campaign matrix")
    run.add_argument("--config", required=True)
    run.add_argument("--workloads")
    run.add_argument("--topologies")
    run.add_argument("--modes")
    run.add_argument("--repetitions", type=int)
    run.add_argument("--trials", type=int)
    run.add_argument("--seed-base", type=int)
    run.add_argument("--heap", help="override heap size, e.g. 1536MiB")
    run.add_argument("--profiling-mode", choices=("unprofiled", "jfr", "nmt", "jfr+nmt"))
    run.add_argument("--jvm-arg", action="append", default=[], help="append one JVM argument; repeat as needed")
    run.add_argument("--application-reserve", help="override application memory reserve, e.g. 1GiB")
    run.add_argument("--native-overhead-per-jvm", help="override per-JVM native memory allowance")
    run.add_argument("--minimum-available-memory", help="override required remaining memory")
    run.add_argument("--max-aggregate-rss", help="abort when the measured process tree exceeds this RSS")
    run.add_argument("--max-cpu-throttled-usec-delta", type=int, help="abort after this cgroup CPU throttling delta")
    run.add_argument("--output-dir")
    run.add_argument("--run-label")
    run.add_argument("--dry-run", action="store_true")
    run.add_argument("--no-resume", action="store_true")
    run.add_argument("--stop-on-error", action="store_true")
    run.set_defaults(handler=command_run)

    validate = subparsers.add_parser("validate", help="validate immutable campaign artifacts and traces")
    validate.add_argument("--campaign", required=True)
    validate.set_defaults(handler=command_validate)

    analyze = subparsers.add_parser("analyze", help="analyze a fully validated campaign")
    analyze.add_argument("--campaign", required=True)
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
