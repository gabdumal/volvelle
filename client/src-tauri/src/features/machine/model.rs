//! The machine feature's execution-resource preferences and domain rules.

use serde::{Deserialize, Serialize};
use specta::Type;

pub const DEFAULT_JVM_MAX_HEAP_MEBIBYTES: u32 = 1_536;
pub const MINIMUM_JVM_MAX_HEAP_MEBIBYTES: u32 = 512;
pub const MAXIMUM_JVM_MAX_HEAP_MEBIBYTES: u32 = 65_536;
const MEBIBYTE_IN_BYTES: u64 = 1_048_576;
const MINIMUM_RESERVED_SYSTEM_MEMORY_MEBIBYTES: u64 = 2_048;
const RESERVED_SYSTEM_MEMORY_SHARE_DENOMINATOR: u64 = 4;

/// Derives a conservative JVM heap capacity from total detected system memory.
///
/// The heap must leave at least 2 GiB or 25% of system memory, whichever is greater,
/// for the operating system, native JVM allocations, and other applications. Instantaneous
/// available memory is deliberately not used because it changes while the application runs.
pub fn maximum_jvm_heap_capacity_mebibytes(total_memory_bytes: Option<u64>) -> Option<u32> {
    let total_memory_mebibytes = total_memory_bytes? / MEBIBYTE_IN_BYTES;
    let reserved_memory_mebibytes = (total_memory_mebibytes
        / RESERVED_SYSTEM_MEMORY_SHARE_DENOMINATOR)
        .max(MINIMUM_RESERVED_SYSTEM_MEMORY_MEBIBYTES);
    let capacity_mebibytes = total_memory_mebibytes
        .saturating_sub(reserved_memory_mebibytes)
        .min(u64::from(MAXIMUM_JVM_MAX_HEAP_MEBIBYTES));

    u32::try_from(capacity_mebibytes)
        .ok()
        .filter(|capacity| *capacity >= MINIMUM_JVM_MAX_HEAP_MEBIBYTES)
}

/// Resolves the saved heap preference against the current hardware-based capacity.
/// If memory is unavailable, use the default; if detected capacity is below the supported
/// range, start with the minimum supported heap.
pub fn resolve_maximum_jvm_heap_mebibytes(
    preference_mebibytes: u32,
    total_memory_bytes: Option<u64>,
) -> u32 {
    match total_memory_bytes {
        None => DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
        Some(total_memory_bytes) => maximum_jvm_heap_capacity_mebibytes(Some(total_memory_bytes))
            .map_or(MINIMUM_JVM_MAX_HEAP_MEBIBYTES, |maximum_capacity| {
                preference_mebibytes.min(maximum_capacity)
            }),
    }
}

/// Validates the stable application-wide range for a persisted JVM heap preference.
pub fn validate_maximum_jvm_heap_mebibytes(value: u32) -> Result<(), String> {
    if (MINIMUM_JVM_MAX_HEAP_MEBIBYTES..=MAXIMUM_JVM_MAX_HEAP_MEBIBYTES).contains(&value) {
        Ok(())
    } else {
        Err(format!(
            "The maximum JVM heap must be between {} and {} MiB.",
            MINIMUM_JVM_MAX_HEAP_MEBIBYTES, MAXIMUM_JVM_MAX_HEAP_MEBIBYTES
        ))
    }
}

/// Validates a user's requested heap against the capacity detected for this machine.
pub fn validate_maximum_jvm_heap_mebibytes_for_capacity(
    value: u32,
    maximum_capacity_mebibytes: Option<u32>,
) -> Result<(), String> {
    validate_maximum_jvm_heap_mebibytes(value)?;

    let maximum_capacity_mebibytes = maximum_capacity_mebibytes.ok_or_else(|| {
        "This machine does not have enough detected memory to configure a supported JVM heap."
            .to_owned()
    })?;
    if value > maximum_capacity_mebibytes {
        return Err(format!(
            "The maximum JVM heap cannot exceed the detected capacity ({} MiB).",
            maximum_capacity_mebibytes
        ));
    }

    Ok(())
}

/// Optional user-selected ceiling for concurrently executing trials.
///
/// `AllAvailable` means use all effective CPU parallelism. `Limited` expresses
/// the user's own lower ceiling; it is not inferred from performance.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "mode", rename_all = "snake_case", deny_unknown_fields)]
pub enum PreferenceOfTrialSlots {
    // Keep this as an empty struct variant rather than a unit variant. Serde's
    // internally tagged unit variants ignore additional fields, while struct
    // variants honor `deny_unknown_fields`.
    AllAvailable {},
    Limited { limit: u32 },
}

impl Default for PreferenceOfTrialSlots {
    fn default() -> Self {
        Self::AllAvailable {}
    }
}

impl PreferenceOfTrialSlots {
    /// Validates a custom limit against effective CPU parallelism.
    pub fn validate_for_maximum_capacity(self, maximum_capacity: u32) -> Result<(), String> {
        match self {
            Self::AllAvailable {} => Ok(()),
            Self::Limited { limit: 0 } => {
                Err("The concurrent trial-slot limit must be at least one.".to_owned())
            }
            Self::Limited { limit } => {
                if limit > maximum_capacity {
                    Err(format!(
                        "The custom trial-slot limit cannot exceed effective CPU parallelism ({maximum_capacity})."
                    ))
                } else {
                    Ok(())
                }
            }
        }
    }

    pub(crate) fn is_valid(self) -> bool {
        matches!(self, Self::AllAvailable {} | Self::Limited { limit: 1.. })
    }
}

/// Resolves the trial concurrency ceiling from CPU parallelism and the optional user cap.
pub fn resolve_trial_slot_capacity(
    preference: PreferenceOfTrialSlots,
    maximum_capacity: u32,
) -> u32 {
    match preference {
        PreferenceOfTrialSlots::AllAvailable {} => maximum_capacity,
        PreferenceOfTrialSlots::Limited { limit } => limit.max(1).min(maximum_capacity),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn heap_capacity_reserves_the_greater_of_two_gibibytes_or_one_quarter_of_memory() {
        assert_eq!(
            maximum_jvm_heap_capacity_mebibytes(Some(4 * 1_024 * MEBIBYTE_IN_BYTES)),
            Some(2 * 1_024)
        );
        assert_eq!(
            maximum_jvm_heap_capacity_mebibytes(Some(32 * 1_024 * MEBIBYTE_IN_BYTES)),
            Some(24 * 1_024)
        );
    }

    #[test]
    fn heap_capacity_is_unavailable_when_memory_cannot_support_the_minimum_and_reserve() {
        assert_eq!(
            maximum_jvm_heap_capacity_mebibytes(Some(2 * 1_024 * MEBIBYTE_IN_BYTES)),
            None
        );
        assert_eq!(maximum_jvm_heap_capacity_mebibytes(None), None);
    }

    #[test]
    fn saved_heap_preference_is_clamped_to_detected_capacity_at_startup() {
        assert_eq!(
            resolve_maximum_jvm_heap_mebibytes(16 * 1_024, Some(8 * 1_024 * MEBIBYTE_IN_BYTES)),
            6 * 1_024
        );
        assert_eq!(
            resolve_maximum_jvm_heap_mebibytes(1_536, Some(2 * 1_024 * MEBIBYTE_IN_BYTES)),
            MINIMUM_JVM_MAX_HEAP_MEBIBYTES
        );
    }

    #[test]
    fn default_heap_is_used_when_system_memory_cannot_be_detected() {
        assert_eq!(
            resolve_maximum_jvm_heap_mebibytes(4_096, None),
            DEFAULT_JVM_MAX_HEAP_MEBIBYTES
        );
    }

    #[test]
    fn heap_preference_must_not_exceed_detected_hardware_capacity() {
        assert!(validate_maximum_jvm_heap_mebibytes_for_capacity(6_144, Some(6_144)).is_ok());
        assert!(validate_maximum_jvm_heap_mebibytes_for_capacity(6_145, Some(6_144)).is_err());
        assert!(validate_maximum_jvm_heap_mebibytes_for_capacity(1_536, None).is_err());
    }

    #[test]
    fn all_available_uses_effective_cpu_parallelism() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::AllAvailable {}, 10),
            10
        );
    }

    #[test]
    fn user_custom_limit_reduces_cpu_parallelism() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::Limited { limit: 4 }, 10),
            4
        );
    }

    #[test]
    fn stored_custom_limit_is_clamped_when_cpu_parallelism_falls() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::Limited { limit: 8 }, 6),
            6
        );
    }

    #[test]
    fn runtime_capacity_uses_the_unsigned_application_representation() {
        assert_eq!(
            resolve_trial_slot_capacity(PreferenceOfTrialSlots::AllAvailable {}, u32::MAX),
            u32::MAX
        );
    }

    #[test]
    fn user_custom_limit_is_validated_against_cpu_parallelism() {
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 10 }
                .validate_for_maximum_capacity(10_u32)
                .is_ok()
        );
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 11 }
                .validate_for_maximum_capacity(10_u32)
                .is_err()
        );
        assert!(
            PreferenceOfTrialSlots::Limited { limit: 0 }
                .validate_for_maximum_capacity(10_u32)
                .is_err()
        );
    }
}
