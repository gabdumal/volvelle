//! The machine feature's execution-concurrency preference and domain rules.

use serde::{Deserialize, Serialize};
use specta::Type;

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
