//! Read-only host and cgroup resource probes used by capacity admission and diagnostics.
//!
//! The probe deliberately records missing information as `None`. It never substitutes a
//! guessed physical-core count, an unlimited cgroup value, or host headroom for an unreadable
//! finite cgroup limit.

use std::{collections::HashMap, fs, path::Path};

#[cfg(target_os = "linux")]
use std::path::{Component, PathBuf};

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct DiagnosticsOfMachineResources {
    pub affinity_processor_count: Option<usize>,
    pub cgroup_version: Option<u8>,
    pub cgroup_status: &'static str,
    pub cgroup_memory_limit_bytes: Option<u64>,
    pub cgroup_memory_current_bytes: Option<u64>,
    pub cgroup_memory_available_bytes: Option<u64>,
    pub cgroup_cpu_quota_millicores: Option<u64>,
    pub cgroup_memory_high_events: Option<u64>,
    pub cgroup_memory_max_events: Option<u64>,
    pub cgroup_memory_fail_count: Option<u64>,
    pub cgroup_oom_events: Option<u64>,
    pub cgroup_oom_kill_events: Option<u64>,
    pub cgroup_under_oom: Option<bool>,
    pub cgroup_cpu_throttled_periods: Option<u64>,
    pub cgroup_cpu_throttled_usec: Option<u64>,
    pub swap_total_bytes: Option<u64>,
    pub swap_free_bytes: Option<u64>,
    /// PSI `some avg10`, stored in hundredths of a percentage point.
    pub memory_pressure_avg10_basis_points: Option<u32>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct CgroupResourceSnapshot {
    pub version: u8,
    pub memory_limit_bytes: Option<u64>,
    pub memory_current_bytes: Option<u64>,
    pub memory_available_bytes: Option<u64>,
    pub cpu_quota_millicores: Option<u64>,
    pub memory_high_events: Option<u64>,
    pub memory_max_events: Option<u64>,
    pub memory_fail_count: Option<u64>,
    pub oom_events: Option<u64>,
    pub oom_kill_events: Option<u64>,
    pub under_oom: Option<bool>,
    pub cpu_throttled_periods: Option<u64>,
    pub cpu_throttled_usec: Option<u64>,
    pub memory_pressure_avg10_basis_points: Option<u32>,
}

/// Detects the current process's resource boundaries and additional pressure signals.
pub fn detect_online_logical_processor_count(fallback_count: usize) -> usize {
    #[cfg(target_os = "linux")]
    {
        resolve_online_logical_processor_count(
            fs::read_to_string("/sys/devices/system/cpu/online")
                .ok()
                .as_deref(),
            fallback_count,
        )
    }
    #[cfg(not(target_os = "linux"))]
    {
        fallback_count.max(1)
    }
}

pub fn detect_diagnostics_of_machine_resources() -> DiagnosticsOfMachineResources {
    let mut diagnostics = DiagnosticsOfMachineResources {
        affinity_processor_count: detect_affinity_processor_count(),
        swap_total_bytes: read_meminfo_value("SwapTotal"),
        swap_free_bytes: read_meminfo_value("SwapFree"),
        memory_pressure_avg10_basis_points: read_pressure_avg10(Path::new("/proc/pressure/memory")),
        cgroup_status: "not-mounted",
        ..DiagnosticsOfMachineResources::default()
    };

    #[cfg(target_os = "linux")]
    if let Some(snapshot) = detect_cgroup_resource_snapshot() {
        diagnostics.cgroup_version = Some(snapshot.version);
        diagnostics.cgroup_status = "readable";
        diagnostics.cgroup_memory_limit_bytes = snapshot.memory_limit_bytes;
        diagnostics.cgroup_memory_current_bytes = snapshot.memory_current_bytes;
        diagnostics.cgroup_memory_available_bytes = snapshot.memory_available_bytes;
        diagnostics.cgroup_cpu_quota_millicores = snapshot.cpu_quota_millicores;
        diagnostics.cgroup_memory_high_events = snapshot.memory_high_events;
        diagnostics.cgroup_memory_max_events = snapshot.memory_max_events;
        diagnostics.cgroup_memory_fail_count = snapshot.memory_fail_count;
        diagnostics.cgroup_oom_events = snapshot.oom_events;
        diagnostics.cgroup_oom_kill_events = snapshot.oom_kill_events;
        diagnostics.cgroup_under_oom = snapshot.under_oom;
        diagnostics.cgroup_cpu_throttled_periods = snapshot.cpu_throttled_periods;
        diagnostics.cgroup_cpu_throttled_usec = snapshot.cpu_throttled_usec;
        if snapshot.memory_pressure_avg10_basis_points.is_some() {
            diagnostics.memory_pressure_avg10_basis_points =
                snapshot.memory_pressure_avg10_basis_points;
        }
    } else if cgroup_membership_is_present() {
        diagnostics.cgroup_status = "unreadable";
    }

    diagnostics
}

/// Uses the Linux online CPU list when valid and otherwise keeps the detected fallback.
pub fn resolve_online_logical_processor_count(
    online_cpu_list: Option<&str>,
    fallback_count: usize,
) -> usize {
    online_cpu_list
        .and_then(count_cpu_list)
        .unwrap_or(fallback_count.max(1))
}

/// Returns the strictest detected integer trial-slot parallelism limit.
/// A positive quota below one core still permits one scheduled trial, albeit throttled.
pub fn effective_cpu_parallelism(
    process_parallelism: usize,
    online_logical_processors: usize,
    affinity_processors: Option<usize>,
    quota_millicores: Option<u64>,
) -> usize {
    let mut capacity = process_parallelism
        .max(1)
        .min(online_logical_processors.max(1));
    if let Some(affinity_count) = affinity_processors.filter(|count| *count > 0) {
        capacity = capacity.min(affinity_count);
    }
    if let Some(quota) = quota_millicores.filter(|quota| *quota > 0) {
        let quota_slots = usize::try_from(quota / 1_000).unwrap_or(usize::MAX).max(1);
        capacity = capacity.min(quota_slots);
    }
    capacity.max(1)
}

/// Counts a Linux CPU-list expression such as `0-3,5,8-9`.
pub fn count_cpu_list(value: &str) -> Option<usize> {
    let mut count = 0_usize;
    let mut found = false;
    for range in value.trim().split(',') {
        if range.is_empty() {
            return None;
        }
        let (start, end) = match range.split_once('-') {
            Some((start, end)) => (start.parse::<usize>().ok()?, end.parse::<usize>().ok()?),
            None => {
                let index = range.parse::<usize>().ok()?;
                (index, index)
            }
        };
        if end < start {
            return None;
        }
        let range_count = end.checked_sub(start)?.checked_add(1)?;
        count = count.checked_add(range_count)?;
        found = true;
    }
    (found && count > 0).then_some(count)
}

pub fn parse_cpu_quota_millicores(quota_contents: &str, period_contents: &str) -> Option<u64> {
    let quota = quota_contents.trim().parse::<i64>().ok()?;
    let period = period_contents.trim().parse::<u64>().ok()?;
    if quota <= 0 || period == 0 {
        return None;
    }
    let scaled_quota = (quota as u128).checked_mul(1_000)?;
    let period = u128::from(period);
    let millicores = scaled_quota / period;
    u64::try_from(millicores).ok().map(|value| value.max(1))
}

pub fn parse_cgroup_v2_cpu_max(contents: &str) -> Option<u64> {
    parse_cgroup_v2_cpu_max_limit(contents).flatten()
}

fn parse_cgroup_v2_cpu_max_limit(contents: &str) -> Option<Option<u64>> {
    let mut fields = contents.split_whitespace();
    let quota = fields.next()?;
    let period = fields.next()?;
    if fields.next().is_some() {
        return None;
    }
    if quota == "max" {
        return (period.parse::<u64>().ok()? > 0).then_some(None);
    }
    Some(Some(parse_cpu_quota_millicores(quota, period)?))
}

fn parse_cgroup_v1_cpu_quota_millicores(
    quota_contents: &str,
    period_contents: &str,
) -> Option<Option<u64>> {
    let quota = quota_contents.trim().parse::<i64>().ok()?;
    if quota == -1 {
        return (period_contents.trim().parse::<u64>().ok()? > 0).then_some(None);
    }
    if quota <= 0 {
        return None;
    }
    Some(Some(parse_cpu_quota_millicores(
        quota_contents,
        period_contents,
    )?))
}

fn parse_cgroup_v2_memory_limit(contents: &str) -> Option<Option<u64>> {
    let value = contents.trim();
    if value == "max" {
        return Some(None);
    }
    Some(Some(value.parse::<u64>().ok()?))
}

fn parse_cgroup_v1_memory_limit(contents: &str) -> Option<Option<u64>> {
    let limit = contents.trim().parse::<u64>().ok()?;
    Some((limit < (1_u64 << 60)).then_some(limit))
}

pub fn parse_pressure_avg10(contents: &str) -> Option<u32> {
    let some_line = contents.lines().find(|line| line.starts_with("some "))?;
    let value = some_line
        .split_whitespace()
        .find_map(|field| field.strip_prefix("avg10=")?.parse::<f64>().ok())?;
    if !value.is_finite() || !(0.0..=100.0).contains(&value) {
        return None;
    }
    Some((value * 100.0).round() as u32)
}

fn detect_affinity_processor_count() -> Option<usize> {
    #[cfg(target_os = "linux")]
    {
        let contents = fs::read_to_string("/proc/self/status").ok()?;
        let allowed = contents
            .lines()
            .find_map(|line| line.strip_prefix("Cpus_allowed_list:"))?;
        count_cpu_list(allowed)
    }
    #[cfg(not(target_os = "linux"))]
    {
        None
    }
}

fn read_meminfo_value(key: &str) -> Option<u64> {
    let contents = fs::read_to_string("/proc/meminfo").ok()?;
    contents.lines().find_map(|line| {
        let (name, value) = line.split_once(':')?;
        if name != key {
            return None;
        }
        let mut parts = value.split_whitespace();
        let count = parts.next()?.parse::<u64>().ok()?;
        let unit = parts.next()?;
        (unit == "kB").then(|| count.checked_mul(1_024)).flatten()
    })
}

fn read_pressure_avg10(path: &Path) -> Option<u32> {
    parse_pressure_avg10(&fs::read_to_string(path).ok()?)
}

#[cfg(target_os = "linux")]
fn cgroup_membership_is_present() -> bool {
    fs::read_to_string("/proc/self/cgroup")
        .map(|contents| {
            contents.lines().any(|line| {
                line.split_once(':')
                    .is_some_and(|(hierarchy, _)| hierarchy == "0")
                    || line.split(':').nth(1).is_some_and(|controllers| {
                        controllers
                            .split(',')
                            .any(|name| matches!(name, "memory" | "cpu" | "cpuacct"))
                    })
            })
        })
        // On Linux, failure to read the membership file is not proof that the process
        // is outside a cgroup. Treat it as unknown so memory admission fails closed.
        .unwrap_or(true)
}

#[cfg(not(target_os = "linux"))]
fn cgroup_membership_is_present() -> bool {
    false
}

#[cfg(target_os = "linux")]
fn detect_cgroup_resource_snapshot() -> Option<CgroupResourceSnapshot> {
    let contents = fs::read_to_string("/proc/self/cgroup").ok()?;
    if let Some(path) = path_of_cgroup_v2(&contents) {
        let root = Path::new("/sys/fs/cgroup");
        return read_cgroup_v2_hierarchy(root, path);
    }

    let memberships = parse_cgroup_v1_memberships(&contents);
    let cpu_membership = memberships
        .get("cpu")
        .or_else(|| memberships.get("cpuacct"));
    let cpu_directory = cpu_membership.and_then(|path| {
        ["cpu,cpuacct", "cpu", "cpuacct"].iter().find_map(|mount| {
            let root = Path::new("/sys/fs/cgroup").join(mount);
            let directory = safe_cgroup_directory(&root, path)?;
            directory.is_dir().then_some((root, directory))
        })
    });
    if memberships.contains_key("cpu") && cpu_directory.is_none() {
        return None;
    }

    if let Some(memory_path) = memberships.get("memory") {
        let memory_root = Path::new("/sys/fs/cgroup/memory");
        let memory_directory = safe_cgroup_directory(memory_root, memory_path)?;
        if !memory_directory.is_dir() {
            return None;
        }
        return read_cgroup_v1_hierarchy(
            memory_root,
            memory_path,
            cpu_directory
                .as_ref()
                .map(|(root, directory)| (root.as_path(), directory.as_path())),
        );
    }

    cpu_directory
        .as_ref()
        .and_then(|(root, leaf)| read_cgroup_v1_cpu_hierarchy(root, leaf))
}

#[cfg(target_os = "linux")]
fn path_of_cgroup_v2(contents: &str) -> Option<&str> {
    contents.lines().find_map(|line| {
        let (hierarchy, rest) = line.split_once(':')?;
        let (controllers, path) = rest.split_once(':')?;
        (hierarchy == "0" && controllers.is_empty()).then_some(path)
    })
}

#[cfg(target_os = "linux")]
fn parse_cgroup_v1_memberships(contents: &str) -> HashMap<&str, &str> {
    let mut memberships = HashMap::new();
    for line in contents.lines() {
        let Some((_, remainder)) = line.split_once(':') else {
            continue;
        };
        let Some((controllers, path)) = remainder.split_once(':') else {
            continue;
        };
        for controller in controllers.split(',') {
            memberships.insert(controller, path);
        }
    }
    memberships
}

#[cfg(target_os = "linux")]
fn safe_cgroup_directory(root: &Path, cgroup_path: &str) -> Option<PathBuf> {
    let relative = Path::new(cgroup_path.trim_start_matches('/'));
    if relative
        .components()
        .any(|component| !matches!(component, Component::Normal(_)))
    {
        return None;
    }
    Some(root.join(relative))
}

#[cfg(target_os = "linux")]
fn directories_from_leaf_to_root(root: &Path, leaf: &Path) -> Vec<PathBuf> {
    let mut directories = Vec::new();
    let mut directory = leaf.to_path_buf();
    loop {
        directories.push(directory.clone());
        if directory == root || !directory.pop() {
            break;
        }
    }
    directories
}

#[cfg(target_os = "linux")]
fn read_cgroup_v2_hierarchy(root: &Path, cgroup_path: &str) -> Option<CgroupResourceSnapshot> {
    let leaf = safe_cgroup_directory(root, cgroup_path)?;
    if !leaf.is_dir() {
        return None;
    }
    let mut snapshot = CgroupResourceSnapshot {
        version: 2,
        ..CgroupResourceSnapshot::default()
    };
    let directories = directories_from_leaf_to_root(root, &leaf);
    if let Ok(contents) = fs::read_to_string(leaf.join("memory.current")) {
        snapshot.memory_current_bytes = Some(contents.trim().parse::<u64>().ok()?);
    }

    for directory in &directories {
        let memory_limit_path = directory.join("memory.max");
        if memory_limit_path.is_file() {
            let limit_contents = fs::read_to_string(memory_limit_path).ok()?;
            let limit = parse_cgroup_v2_memory_limit(&limit_contents)?;
            if let Some(limit) = limit {
                let current = fs::read_to_string(directory.join("memory.current"))
                    .ok()?
                    .trim()
                    .parse::<u64>()
                    .ok()?;
                let available = limit.saturating_sub(current);
                snapshot.memory_limit_bytes = Some(
                    snapshot
                        .memory_limit_bytes
                        .map_or(limit, |previous| previous.min(limit)),
                );
                snapshot.memory_available_bytes = Some(
                    snapshot
                        .memory_available_bytes
                        .map_or(available, |previous| previous.min(available)),
                );
                if directory.as_path() == leaf.as_path() {
                    snapshot.memory_current_bytes = Some(current);
                }
            }
        }

        let cpu_quota_path = directory.join("cpu.max");
        if cpu_quota_path.is_file() {
            let quota_contents = fs::read_to_string(cpu_quota_path).ok()?;
            let quota = parse_cgroup_v2_cpu_max_limit(&quota_contents)?;
            if let Some(quota) = quota {
                snapshot.cpu_quota_millicores = Some(
                    snapshot
                        .cpu_quota_millicores
                        .map_or(quota, |previous| previous.min(quota)),
                );
            }
        }
    }

    // memory.events.local reports only events charged to each cgroup. Sum those
    // disjoint counters; on older kernels without that file, memory.events is
    // hierarchical by default, so select the largest visible subtree total.
    snapshot.memory_high_events =
        local_or_hierarchical_counter(&directories, "memory.events.local", "memory.events", "high");
    snapshot.memory_max_events =
        local_or_hierarchical_counter(&directories, "memory.events.local", "memory.events", "max");
    snapshot.oom_events =
        local_or_hierarchical_counter(&directories, "memory.events.local", "memory.events", "oom");
    snapshot.oom_kill_events = local_or_hierarchical_counter(
        &directories,
        "memory.events.local",
        "memory.events",
        "oom_kill",
    );
    // CFS bandwidth counters in cpu.stat are local to each cgroup's own limit,
    // not hierarchical. Sum the distinct per-limit counters. cpu.stat.local on
    // the leaf reports actual leaf-runqueue throttling, including ancestor limits.
    snapshot.cpu_throttled_periods = sum_local_counter(&directories, "cpu.stat", "nr_throttled");
    snapshot.cpu_throttled_usec = read_key_value_file(&leaf.join("cpu.stat.local"))
        .get("throttled_usec")
        .copied()
        .or_else(|| sum_local_counter(&directories, "cpu.stat", "throttled_usec"));
    snapshot.memory_pressure_avg10_basis_points = directories
        .iter()
        .filter_map(|directory| read_pressure_avg10(&directory.join("memory.pressure")))
        .max();
    Some(snapshot)
}

#[cfg(target_os = "linux")]
fn read_cgroup_v1_hierarchy(
    memory_root: &Path,
    memory_path: &str,
    cpu_location: Option<(&Path, &Path)>,
) -> Option<CgroupResourceSnapshot> {
    let memory_leaf = safe_cgroup_directory(memory_root, memory_path)?;
    if !memory_leaf.is_dir() {
        return None;
    }
    let mut snapshot = CgroupResourceSnapshot {
        version: 1,
        ..CgroupResourceSnapshot::default()
    };
    let directories = directories_from_leaf_to_root(memory_root, &memory_leaf);
    let mut memory_controller_is_present = false;
    if let Ok(contents) = fs::read_to_string(memory_leaf.join("memory.usage_in_bytes")) {
        snapshot.memory_current_bytes = Some(contents.trim().parse::<u64>().ok()?);
        memory_controller_is_present = true;
    }
    for directory in directories {
        let memory_limit_path = directory.join("memory.limit_in_bytes");
        if !memory_limit_path.is_file() {
            continue;
        }
        memory_controller_is_present = true;
        let limit_contents = fs::read_to_string(memory_limit_path).ok()?;
        if let Some(limit) = parse_cgroup_v1_memory_limit(&limit_contents)? {
            let current = fs::read_to_string(directory.join("memory.usage_in_bytes"))
                .ok()?
                .trim()
                .parse::<u64>()
                .ok()?;
            let available = limit.saturating_sub(current);
            snapshot.memory_limit_bytes = Some(
                snapshot
                    .memory_limit_bytes
                    .map_or(limit, |previous| previous.min(limit)),
            );
            snapshot.memory_available_bytes = Some(
                snapshot
                    .memory_available_bytes
                    .map_or(available, |previous| previous.min(available)),
            );
            if directory == memory_leaf {
                snapshot.memory_current_bytes = Some(current);
            }
        }
    }
    if !memory_controller_is_present {
        return None;
    }

    if let Some((cpu_root, cpu_leaf)) = cpu_location {
        for directory in directories_from_leaf_to_root(cpu_root, cpu_leaf) {
            let quota_path = directory.join("cpu.cfs_quota_us");
            let period_path = directory.join("cpu.cfs_period_us");
            if quota_path.is_file() || period_path.is_file() {
                let quota = fs::read_to_string(quota_path).ok()?;
                let period = fs::read_to_string(period_path).ok()?;
                if let Some(value) = parse_cgroup_v1_cpu_quota_millicores(&quota, &period)? {
                    snapshot.cpu_quota_millicores = Some(
                        snapshot
                            .cpu_quota_millicores
                            .map_or(value, |previous| previous.min(value)),
                    );
                }
            }
        }
        let cpu_directories = directories_from_leaf_to_root(cpu_root, cpu_leaf);
        snapshot.cpu_throttled_periods =
            sum_local_counter(&cpu_directories, "cpu.stat", "nr_throttled");
        snapshot.cpu_throttled_usec =
            sum_local_counter(&cpu_directories, "cpu.stat", "throttled_time")
                .map(|nanoseconds| nanoseconds / 1_000);
    }

    let memory_events = directories_from_leaf_to_root(memory_root, &memory_leaf);
    snapshot.oom_kill_events = sum_local_counter(&memory_events, "memory.oom_control", "oom_kill");
    let under_oom_samples = memory_events
        .iter()
        .filter_map(|directory| {
            read_key_value_file(&directory.join("memory.oom_control"))
                .get("under_oom")
                .copied()
        })
        .collect::<Vec<_>>();
    snapshot.under_oom =
        (!under_oom_samples.is_empty()).then(|| under_oom_samples.iter().any(|value| *value > 0));
    snapshot.memory_fail_count = sum_local_file_counters(&memory_events, "memory.failcnt");
    snapshot.memory_pressure_avg10_basis_points =
        read_pressure_avg10(Path::new("/proc/pressure/memory"));
    Some(snapshot)
}

#[cfg(target_os = "linux")]
fn read_cgroup_v1_cpu_hierarchy(root: &Path, leaf: &Path) -> Option<CgroupResourceSnapshot> {
    let mut snapshot = CgroupResourceSnapshot {
        version: 1,
        ..CgroupResourceSnapshot::default()
    };
    for directory in directories_from_leaf_to_root(root, leaf) {
        let quota_path = directory.join("cpu.cfs_quota_us");
        let period_path = directory.join("cpu.cfs_period_us");
        if quota_path.is_file() || period_path.is_file() {
            let quota = fs::read_to_string(quota_path).ok()?;
            let period = fs::read_to_string(period_path).ok()?;
            if let Some(value) = parse_cgroup_v1_cpu_quota_millicores(&quota, &period)? {
                snapshot.cpu_quota_millicores = Some(
                    snapshot
                        .cpu_quota_millicores
                        .map_or(value, |previous| previous.min(value)),
                );
            }
        }
    }
    let directories = directories_from_leaf_to_root(root, leaf);
    snapshot.cpu_throttled_periods = sum_local_counter(&directories, "cpu.stat", "nr_throttled");
    snapshot.cpu_throttled_usec = sum_local_counter(&directories, "cpu.stat", "throttled_time")
        .map(|nanoseconds| nanoseconds / 1_000);
    snapshot.memory_pressure_avg10_basis_points =
        read_pressure_avg10(Path::new("/proc/pressure/memory"));
    Some(snapshot)
}

#[cfg(target_os = "linux")]
fn maximum_hierarchical_counter(
    directories: &[PathBuf],
    file_name: &str,
    counter_name: &str,
) -> Option<u64> {
    directories
        .iter()
        .map(|directory| read_key_value_file(&directory.join(file_name)))
        .filter_map(|counters| counters.get(counter_name).copied())
        .max()
}

#[cfg(target_os = "linux")]
fn local_or_hierarchical_counter(
    directories: &[PathBuf],
    local_file_name: &str,
    hierarchical_file_name: &str,
    counter_name: &str,
) -> Option<u64> {
    sum_local_counter(directories, local_file_name, counter_name)
        .or_else(|| maximum_hierarchical_counter(directories, hierarchical_file_name, counter_name))
}

#[cfg(target_os = "linux")]
fn sum_local_counter(directories: &[PathBuf], file_name: &str, counter_name: &str) -> Option<u64> {
    let mut found = false;
    let total = directories.iter().fold(0_u64, |total, directory| {
        let value = read_key_value_file(&directory.join(file_name))
            .get(counter_name)
            .copied();
        if let Some(value) = value {
            found = true;
            total.saturating_add(value)
        } else {
            total
        }
    });
    found.then_some(total)
}

#[cfg(target_os = "linux")]
fn sum_local_file_counters(directories: &[PathBuf], file_name: &str) -> Option<u64> {
    let mut found = false;
    let total = directories.iter().fold(0_u64, |total, directory| {
        let value = fs::read_to_string(directory.join(file_name))
            .ok()
            .and_then(|contents| contents.trim().parse::<u64>().ok());
        if let Some(value) = value {
            found = true;
            total.saturating_add(value)
        } else {
            total
        }
    });
    found.then_some(total)
}

#[cfg(target_os = "linux")]
fn read_key_value_file(path: &Path) -> HashMap<String, u64> {
    fs::read_to_string(path).map_or_else(
        |_| HashMap::new(),
        |contents| parse_key_value_pairs(&contents),
    )
}

pub fn parse_key_value_pairs(contents: &str) -> HashMap<String, u64> {
    contents
        .lines()
        .filter_map(|line| {
            let mut fields = line.split_whitespace();
            let key = fields.next()?;
            let value = fields.next()?.parse::<u64>().ok()?;
            fields.next().is_none().then(|| (key.to_owned(), value))
        })
        .collect()
}

pub fn parse_finite_memory_limit(contents: &str) -> Option<u64> {
    let value = contents.trim();
    let limit = value.parse::<u64>().ok()?;
    (limit > 0 && limit < (1_u64 << 60)).then_some(limit)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cpu_list_counts_ranges_and_individual_processors() {
        assert_eq!(count_cpu_list("0-3,5,8-9\n"), Some(7));
        assert_eq!(count_cpu_list("2"), Some(1));
    }

    #[test]
    fn cpu_list_rejects_malformed_or_overflowing_ranges() {
        assert_eq!(count_cpu_list(""), None);
        assert_eq!(count_cpu_list("0-2,4-"), None);
        assert_eq!(count_cpu_list("4-2"), None);
        assert_eq!(count_cpu_list("0-18446744073709551615"), None);
    }

    #[test]
    fn online_cpu_count_falls_back_when_sysfs_is_missing_or_malformed() {
        assert_eq!(resolve_online_logical_processor_count(None, 6), 6);
        assert_eq!(
            resolve_online_logical_processor_count(Some("invalid"), 6),
            6
        );
        assert_eq!(resolve_online_logical_processor_count(Some("0-3,6"), 2), 5);
        assert_eq!(resolve_online_logical_processor_count(None, 0), 1);
    }

    #[test]
    fn effective_cpu_capacity_uses_the_strictest_available_bound() {
        assert_eq!(effective_cpu_parallelism(16, 12, Some(10), Some(8_000)), 8);
        assert_eq!(effective_cpu_parallelism(16, 12, Some(10), None), 10);
        assert_eq!(effective_cpu_parallelism(16, 12, None, Some(4_000)), 4);
    }

    #[test]
    fn fractional_cpu_quota_does_not_create_zero_admission_capacity() {
        assert_eq!(effective_cpu_parallelism(8, 8, Some(8), Some(500)), 1);
        assert_eq!(effective_cpu_parallelism(8, 8, Some(8), Some(1_999)), 1);
        assert_eq!(effective_cpu_parallelism(8, 8, Some(8), Some(2_000)), 2);
    }

    #[test]
    fn cpu_quota_parsers_handle_finite_unlimited_and_invalid_inputs() {
        assert_eq!(parse_cgroup_v2_cpu_max("150000 100000"), Some(1_500));
        assert_eq!(parse_cgroup_v2_cpu_max("max 100000"), None);
        assert_eq!(parse_cgroup_v2_cpu_max("100000 0"), None);
        assert_eq!(parse_cgroup_v2_cpu_max_limit("max 100000"), Some(None));
        assert_eq!(parse_cgroup_v2_cpu_max_limit("bad 100000"), None);
        assert_eq!(
            parse_cgroup_v1_cpu_quota_millicores("-1", "100000"),
            Some(None)
        );
        assert_eq!(parse_cgroup_v1_cpu_quota_millicores("-2", "100000"), None);
        assert_eq!(parse_cpu_quota_millicores("50000", "100000"), Some(500));
        assert_eq!(parse_cpu_quota_millicores("199999", "100000"), Some(1_999));
        assert_eq!(parse_cpu_quota_millicores("200001", "100000"), Some(2_000));
        assert_eq!(parse_cpu_quota_millicores("1", "100000000"), Some(1));
        assert_eq!(parse_cpu_quota_millicores("-1", "100000"), None);
        assert_eq!(parse_cpu_quota_millicores("100000", "0"), None);
    }

    #[test]
    fn finite_memory_limit_parser_treats_v2_and_v1_unlimited_values_as_unknown() {
        assert_eq!(parse_finite_memory_limit("1024\n"), Some(1_024));
        assert_eq!(parse_finite_memory_limit("max"), None);
        assert_eq!(parse_finite_memory_limit("9223372036854771712"), None);
        assert_eq!(parse_finite_memory_limit("bad"), None);
        assert_eq!(parse_cgroup_v2_memory_limit("max"), Some(None));
        assert_eq!(parse_cgroup_v2_memory_limit("8192"), Some(Some(8_192)));
        assert_eq!(parse_cgroup_v2_memory_limit("invalid"), None);
        assert_eq!(
            parse_cgroup_v1_memory_limit("9223372036854771712"),
            Some(None)
        );
        assert_eq!(parse_cgroup_v1_memory_limit("invalid"), None);
    }

    #[test]
    fn pressure_parser_reads_some_avg10_and_rejects_invalid_samples() {
        assert_eq!(
            parse_pressure_avg10(
                "some avg10=2.35 avg60=1.20 avg300=0.50 total=12\nfull avg10=0.10"
            ),
            Some(235)
        );
        assert_eq!(
            parse_pressure_avg10("some avg10=101.00 avg60=1.0 avg300=1.0 total=2"),
            None
        );
        assert_eq!(
            parse_pressure_avg10("full avg10=1.0 avg60=1.0 avg300=1.0 total=2"),
            None
        );
    }

    #[test]
    fn key_value_parser_preserves_oom_and_cpu_throttling_counters() {
        let counters = parse_key_value_pairs(
            "high 2\nmax 3\noom 4\noom_kill 1\nnr_throttled 8\nthrottled_usec 900\n",
        );
        assert_eq!(counters.get("oom_kill"), Some(&1));
        assert_eq!(counters.get("throttled_usec"), Some(&900));
        assert_eq!(counters.get("unknown"), None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn cgroup_directory_rejects_parent_traversal() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        assert!(safe_cgroup_directory(directory.path(), "/../../etc").is_none());
        assert_eq!(
            safe_cgroup_directory(directory.path(), "/tenant/job"),
            Some(directory.path().join("tenant/job"))
        );
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v2_hierarchy_uses_strictest_finite_memory_and_cpu_ancestors() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let leaf = directory.path().join("slice/leaf");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(directory.path().join("memory.max"), "max").unwrap();
        fs::write(directory.path().join("cpu.max"), "300000 100000").unwrap();
        fs::write(directory.path().join("slice/memory.max"), "4096").unwrap();
        fs::write(directory.path().join("slice/memory.current"), "3072").unwrap();
        fs::write(directory.path().join("slice/cpu.max"), "200000 100000").unwrap();
        fs::write(leaf.join("memory.max"), "8192").unwrap();
        fs::write(leaf.join("memory.current"), "1024").unwrap();
        fs::write(leaf.join("cpu.max"), "max 100000").unwrap();
        fs::write(
            leaf.join("memory.events"),
            "high 2\nmax 1\noom 0\noom_kill 0\n",
        )
        .unwrap();
        fs::write(
            leaf.join("cpu.stat"),
            "nr_throttled 3\nthrottled_usec 4500\n",
        )
        .unwrap();

        let snapshot = read_cgroup_v2_hierarchy(directory.path(), "/slice/leaf").unwrap();
        assert_eq!(snapshot.memory_limit_bytes, Some(4_096));
        assert_eq!(snapshot.memory_available_bytes, Some(1_024));
        assert_eq!(snapshot.memory_current_bytes, Some(1_024));
        assert_eq!(snapshot.cpu_quota_millicores, Some(2_000));
        assert_eq!(snapshot.memory_high_events, Some(2));
        assert_eq!(snapshot.cpu_throttled_usec, Some(4_500));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v2_parent_only_pressure_counters_are_visible_without_double_counting() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let parent = directory.path().join("tenant");
        let leaf = parent.join("job");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(parent.join("memory.max"), "8192").unwrap();
        fs::write(parent.join("memory.current"), "4096").unwrap();
        fs::write(
            parent.join("memory.events"),
            "high 9\nmax 6\noom 2\noom_kill 1\n",
        )
        .unwrap();
        fs::write(
            parent.join("memory.events.local"),
            "high 6\nmax 4\noom 1\noom_kill 1\n",
        )
        .unwrap();
        fs::write(
            parent.join("memory.pressure"),
            "some avg10=4.50 avg60=2.00 avg300=1.00 total=900\n",
        )
        .unwrap();
        fs::write(
            parent.join("cpu.stat"),
            "nr_periods 20\nnr_throttled 8\nthrottled_usec 3000\n",
        )
        .unwrap();
        fs::write(
            leaf.join("memory.events"),
            "high 3\nmax 1\noom 0\noom_kill 0\n",
        )
        .unwrap();
        fs::write(
            leaf.join("memory.events.local"),
            "high 3\nmax 2\noom 1\noom_kill 0\n",
        )
        .unwrap();
        fs::write(
            leaf.join("memory.pressure"),
            "some avg10=1.25 avg60=0.50 avg300=0.10 total=100\n",
        )
        .unwrap();
        fs::write(
            leaf.join("cpu.stat"),
            "nr_periods 7\nnr_throttled 2\nthrottled_usec 500\n",
        )
        .unwrap();
        // The leaf's actual runqueue throttling includes ancestor bandwidth limits.
        fs::write(leaf.join("cpu.stat.local"), "throttled_usec 3500\n").unwrap();

        let snapshot = read_cgroup_v2_hierarchy(directory.path(), "/tenant/job").unwrap();
        assert_eq!(snapshot.memory_high_events, Some(9));
        assert_eq!(snapshot.memory_max_events, Some(6));
        assert_eq!(snapshot.oom_events, Some(2));
        assert_eq!(snapshot.oom_kill_events, Some(1));
        assert_eq!(snapshot.cpu_throttled_periods, Some(10));
        assert_eq!(snapshot.cpu_throttled_usec, Some(3_500));
        assert_eq!(snapshot.memory_pressure_avg10_basis_points, Some(450));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v2_legacy_hierarchical_memory_events_and_cpu_stats_have_safe_fallbacks() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let parent = directory.path().join("tenant");
        let leaf = parent.join("job");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(parent.join("memory.max"), "8192").unwrap();
        fs::write(parent.join("memory.current"), "4096").unwrap();
        fs::write(
            parent.join("memory.events"),
            "high 9\nmax 6\noom 2\noom_kill 1\n",
        )
        .unwrap();
        fs::write(
            leaf.join("memory.events"),
            "high 3\nmax 2\noom 1\noom_kill 0\n",
        )
        .unwrap();
        fs::write(
            parent.join("cpu.stat"),
            "nr_periods 20\nnr_throttled 8\nthrottled_usec 3000\n",
        )
        .unwrap();
        fs::write(
            leaf.join("cpu.stat"),
            "nr_periods 7\nnr_throttled 2\nthrottled_usec 500\n",
        )
        .unwrap();

        let snapshot = read_cgroup_v2_hierarchy(directory.path(), "/tenant/job").unwrap();
        // Legacy memory.events is hierarchical, so taking the max avoids counting
        // the same child events again at the parent. CFS cpu.stat fields are local.
        assert_eq!(snapshot.memory_high_events, Some(9));
        assert_eq!(snapshot.memory_max_events, Some(6));
        assert_eq!(snapshot.oom_events, Some(2));
        assert_eq!(snapshot.oom_kill_events, Some(1));
        assert_eq!(snapshot.cpu_throttled_periods, Some(10));
        // Without cpu.stat.local, sum the per-cgroup local throttle-time counters.
        assert_eq!(snapshot.cpu_throttled_usec, Some(3_500));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v1_parent_only_pressure_counters_are_visible_without_double_counting() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let memory_root = directory.path().join("memory");
        let cpu_root = directory.path().join("cpu");
        let memory_parent = memory_root.join("tenant");
        let memory_leaf = memory_parent.join("job");
        let cpu_parent = cpu_root.join("tenant");
        let cpu_leaf = cpu_parent.join("job");
        fs::create_dir_all(&memory_leaf).unwrap();
        fs::create_dir_all(&cpu_leaf).unwrap();
        fs::write(memory_parent.join("memory.limit_in_bytes"), "8192").unwrap();
        fs::write(memory_parent.join("memory.usage_in_bytes"), "4096").unwrap();
        fs::write(memory_parent.join("memory.failcnt"), "12").unwrap();
        fs::write(
            memory_parent.join("memory.oom_control"),
            "under_oom 1\noom_kill 5\n",
        )
        .unwrap();
        fs::write(memory_leaf.join("memory.failcnt"), "3").unwrap();
        fs::write(
            memory_leaf.join("memory.oom_control"),
            "under_oom 0\noom_kill 1\n",
        )
        .unwrap();
        fs::write(
            cpu_parent.join("cpu.stat"),
            "nr_periods 20\nnr_throttled 8\nthrottled_time 6000000\n",
        )
        .unwrap();
        fs::write(
            cpu_leaf.join("cpu.stat"),
            "nr_periods 7\nnr_throttled 2\nthrottled_time 500000\n",
        )
        .unwrap();

        let snapshot = read_cgroup_v1_hierarchy(
            &memory_root,
            "/tenant/job",
            Some((cpu_root.as_path(), cpu_leaf.as_path())),
        )
        .unwrap();

        assert_eq!(snapshot.memory_fail_count, Some(15));
        assert_eq!(snapshot.oom_kill_events, Some(6));
        assert_eq!(snapshot.under_oom, Some(true));
        assert_eq!(snapshot.cpu_throttled_periods, Some(10));
        assert_eq!(snapshot.cpu_throttled_usec, Some(6_500));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v1_cpu_only_probe_reads_parent_throttling_counters() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let parent = directory.path().join("tenant");
        let leaf = parent.join("job");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(
            parent.join("cpu.stat"),
            "nr_periods 20\nnr_throttled 8\nthrottled_time 6000000\n",
        )
        .unwrap();
        fs::write(
            leaf.join("cpu.stat"),
            "nr_periods 7\nnr_throttled 2\nthrottled_time 500000\n",
        )
        .unwrap();

        let snapshot = read_cgroup_v1_cpu_hierarchy(directory.path(), &leaf).unwrap();
        assert_eq!(snapshot.cpu_throttled_periods, Some(10));
        assert_eq!(snapshot.cpu_throttled_usec, Some(6_500));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v1_cpu_quota_is_detected_without_a_memory_controller() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let leaf = directory.path().join("tenant/job");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(leaf.join("cpu.cfs_quota_us"), "50000").unwrap();
        fs::write(leaf.join("cpu.cfs_period_us"), "100000").unwrap();

        let snapshot = read_cgroup_v1_cpu_hierarchy(directory.path(), &leaf).unwrap();
        assert_eq!(snapshot.memory_limit_bytes, None);
        assert_eq!(snapshot.cpu_quota_millicores, Some(500));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v1_hierarchy_reads_ancestor_quotas_oom_counters_and_throttling() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let memory_root = directory.path().join("memory");
        let cpu_root = directory.path().join("cpu");
        let memory_parent = memory_root.join("tenant");
        let memory_leaf = memory_parent.join("job");
        let cpu_parent = cpu_root.join("tenant");
        let cpu_leaf = cpu_parent.join("job");
        fs::create_dir_all(&memory_leaf).unwrap();
        fs::create_dir_all(&cpu_leaf).unwrap();

        fs::write(memory_parent.join("memory.limit_in_bytes"), "8192").unwrap();
        fs::write(memory_parent.join("memory.usage_in_bytes"), "7168").unwrap();
        fs::write(memory_leaf.join("memory.limit_in_bytes"), "16384").unwrap();
        fs::write(memory_leaf.join("memory.usage_in_bytes"), "1024").unwrap();
        fs::write(memory_leaf.join("memory.failcnt"), "4").unwrap();
        fs::write(
            memory_leaf.join("memory.oom_control"),
            "under_oom 1\noom_kill 2\n",
        )
        .unwrap();
        fs::write(cpu_parent.join("cpu.cfs_quota_us"), "200000").unwrap();
        fs::write(cpu_parent.join("cpu.cfs_period_us"), "100000").unwrap();
        fs::write(cpu_leaf.join("cpu.cfs_quota_us"), "-1").unwrap();
        fs::write(cpu_leaf.join("cpu.cfs_period_us"), "100000").unwrap();
        fs::write(
            cpu_leaf.join("cpu.stat"),
            "nr_throttled 3\nthrottled_time 4500000\n",
        )
        .unwrap();

        let snapshot = read_cgroup_v1_hierarchy(
            &memory_root,
            "/tenant/job",
            Some((cpu_root.as_path(), cpu_leaf.as_path())),
        )
        .unwrap();

        assert_eq!(snapshot.memory_limit_bytes, Some(8_192));
        assert_eq!(snapshot.memory_available_bytes, Some(1_024));
        assert_eq!(snapshot.cpu_quota_millicores, Some(2_000));
        assert_eq!(snapshot.memory_fail_count, Some(4));
        assert_eq!(snapshot.oom_events, None);
        assert_eq!(snapshot.oom_kill_events, Some(2));
        assert_eq!(snapshot.under_oom, Some(true));
        assert_eq!(snapshot.cpu_throttled_periods, Some(3));
        assert_eq!(snapshot.cpu_throttled_usec, Some(4_500));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v1_finite_ancestor_limit_is_used_when_the_leaf_has_no_memory_files() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let parent = directory.path().join("tenant");
        let leaf = parent.join("job");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(parent.join("memory.limit_in_bytes"), "8192").unwrap();
        fs::write(parent.join("memory.usage_in_bytes"), "6144").unwrap();

        let snapshot = read_cgroup_v1_hierarchy(directory.path(), "/tenant/job", None).unwrap();
        assert_eq!(snapshot.memory_limit_bytes, Some(8_192));
        assert_eq!(snapshot.memory_available_bytes, Some(2_048));
        assert_eq!(snapshot.memory_current_bytes, None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v1_finite_ancestor_limit_requires_its_own_usage_sample() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let parent = directory.path().join("tenant");
        let leaf = parent.join("job");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(parent.join("memory.limit_in_bytes"), "8192").unwrap();

        assert!(read_cgroup_v1_hierarchy(directory.path(), "/tenant/job", None).is_none());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn cgroup_headroom_tracks_changes_in_current_memory_usage() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let leaf = directory.path().join("leaf");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(leaf.join("memory.max"), "8192").unwrap();
        fs::write(leaf.join("memory.current"), "1024").unwrap();

        let first = read_cgroup_v2_hierarchy(directory.path(), "/leaf").unwrap();
        fs::write(leaf.join("memory.current"), "6144").unwrap();
        let second = read_cgroup_v2_hierarchy(directory.path(), "/leaf").unwrap();

        assert_eq!(first.memory_available_bytes, Some(7_168));
        assert_eq!(second.memory_available_bytes, Some(2_048));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v2_unlimited_memory_does_not_require_an_unneeded_usage_sample() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let leaf = directory.path().join("leaf");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(leaf.join("memory.max"), "max").unwrap();
        fs::write(leaf.join("cpu.max"), "max 100000").unwrap();

        let snapshot = read_cgroup_v2_hierarchy(directory.path(), "/leaf").unwrap();
        assert_eq!(snapshot.memory_current_bytes, None);
        assert_eq!(snapshot.memory_limit_bytes, None);
        assert_eq!(snapshot.memory_available_bytes, None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v2_finite_memory_limit_requires_a_readable_usage_sample() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let leaf = directory.path().join("leaf");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(leaf.join("memory.max"), "8192").unwrap();

        assert!(read_cgroup_v2_hierarchy(directory.path(), "/leaf").is_none());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v2_finite_ancestor_limit_is_used_when_the_leaf_has_no_memory_limit_file() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let parent = directory.path().join("tenant");
        let leaf = parent.join("job");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(parent.join("memory.max"), "8192").unwrap();
        fs::write(parent.join("memory.current"), "6144").unwrap();
        fs::write(leaf.join("cpu.max"), "max 100000").unwrap();

        let snapshot = read_cgroup_v2_hierarchy(directory.path(), "/tenant/job").unwrap();
        assert_eq!(snapshot.memory_limit_bytes, Some(8_192));
        assert_eq!(snapshot.memory_available_bytes, Some(2_048));
        assert_eq!(snapshot.memory_current_bytes, None);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v2_cpu_quota_is_detected_when_the_memory_controller_is_not_enabled() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let leaf = directory.path().join("leaf");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(leaf.join("cpu.max"), "150000 100000").unwrap();

        let snapshot = read_cgroup_v2_hierarchy(directory.path(), "/leaf").unwrap();
        assert_eq!(snapshot.memory_limit_bytes, None);
        assert_eq!(snapshot.cpu_quota_millicores, Some(1_500));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn malformed_v2_memory_limit_makes_the_snapshot_unreadable() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let leaf = directory.path().join("leaf");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(leaf.join("memory.max"), "not-a-limit").unwrap();
        fs::write(leaf.join("memory.current"), "1").unwrap();

        assert!(read_cgroup_v2_hierarchy(directory.path(), "/leaf").is_none());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn v2_unlimited_memory_does_not_invent_a_cgroup_memory_limit() {
        let directory = tempfile::tempdir().expect("fixture hierarchy should exist");
        let leaf = directory.path().join("leaf");
        fs::create_dir_all(&leaf).unwrap();
        fs::write(leaf.join("memory.max"), "max").unwrap();
        fs::write(leaf.join("cpu.max"), "max 100000").unwrap();

        let snapshot = read_cgroup_v2_hierarchy(directory.path(), "/leaf").unwrap();
        assert_eq!(snapshot.memory_limit_bytes, None);
        assert_eq!(snapshot.memory_available_bytes, None);
        assert_eq!(snapshot.cpu_quota_millicores, None);
    }
}
