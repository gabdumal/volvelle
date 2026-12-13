//! Separates the global Trial concurrency ceiling from the JVM shard count.
//!
//! The user preference is a ceiling on concurrently executing Trials. JVM process count is
//! derived from the memory-admitted process budget and is independent of the number of slots
//! exposed by each process. Shared-JVM slots remain opt-in and workload-gated until Phase 6.

use std::env;

use crate::infrastructure::machine_settings::PreferenceOfSimulationWorkers;

pub const ENVIRONMENT_VARIABLE_OF_EXPERIMENTAL_TRIAL_SLOTS: &str =
    "VOLVELLE_EXPERIMENTAL_TRIAL_SLOTS";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ConfigurationOfLudiiExecutionTopology {
    pub slots_per_process: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CapacityOfLudiiExecutionTopology {
    pub process_capacity: usize,
    pub execution_slot_capacity: usize,
}

impl ConfigurationOfLudiiExecutionTopology {
    /// Reads the same opt-in that the Kotlin worker reads. Missing means the safe one-slot
    /// production topology; two slots are experimental and remain workload-gated in Kotlin.
    pub fn from_environment() -> Result<Self, String> {
        let value = match env::var(ENVIRONMENT_VARIABLE_OF_EXPERIMENTAL_TRIAL_SLOTS) {
            Ok(value) => Some(value),
            Err(env::VarError::NotPresent) => None,
            Err(env::VarError::NotUnicode(_)) => {
                return Err(format!(
                    "{ENVIRONMENT_VARIABLE_OF_EXPERIMENTAL_TRIAL_SLOTS} must be valid UTF-8."
                ));
            }
        };
        Self::parse(value.as_deref())
    }

    pub fn parse(value: Option<&str>) -> Result<Self, String> {
        let slots_per_process = match value.map(str::trim) {
            None | Some("1") => 1,
            Some("2") => 2,
            Some(_) => {
                return Err(format!(
                    "{ENVIRONMENT_VARIABLE_OF_EXPERIMENTAL_TRIAL_SLOTS} must be 1 (default) or 2 (experimental)."
                ));
            }
        };
        Ok(Self { slots_per_process })
    }

    /// Resolves the user/CPU Trial ceiling against the global JVM process budget.
    /// `process_capacity` deliberately allows up to one process per Trial so an uncertified
    /// workload can use an isolated JVM even when other workloads use shared-JVM slots.
    pub fn capacity_for(
        self,
        preference: PreferenceOfSimulationWorkers,
        available_parallelism: usize,
        maximum_simulation_process_count: usize,
    ) -> CapacityOfLudiiExecutionTopology {
        let requested_execution_slots = preference.effective_capacity(available_parallelism);
        let process_capacity = requested_execution_slots.min(maximum_simulation_process_count);
        let execution_slot_capacity =
            requested_execution_slots.min(process_capacity.saturating_mul(self.slots_per_process));
        CapacityOfLudiiExecutionTopology {
            process_capacity,
            execution_slot_capacity,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_to_one_slot_per_jvm() {
        assert_eq!(
            ConfigurationOfLudiiExecutionTopology::parse(None).unwrap(),
            ConfigurationOfLudiiExecutionTopology {
                slots_per_process: 1
            },
        );
    }

    #[test]
    fn accepts_the_experimental_two_slot_setting() {
        assert_eq!(
            ConfigurationOfLudiiExecutionTopology::parse(Some(" 2 ")).unwrap(),
            ConfigurationOfLudiiExecutionTopology {
                slots_per_process: 2
            },
        );
    }

    #[test]
    fn rejects_unsupported_slot_counts() {
        assert!(ConfigurationOfLudiiExecutionTopology::parse(Some("3")).is_err());
        assert!(ConfigurationOfLudiiExecutionTopology::parse(Some("0")).is_err());
    }

    #[test]
    fn process_and_execution_slot_capacities_are_resolved_independently() {
        let topology = ConfigurationOfLudiiExecutionTopology {
            slots_per_process: 2,
        };
        let capacity =
            topology.capacity_for(PreferenceOfSimulationWorkers::Limited { limit: 4 }, 16, 2);
        assert_eq!(capacity.process_capacity, 2);
        assert_eq!(capacity.execution_slot_capacity, 4);
    }

    #[test]
    fn isolated_fallback_can_keep_one_process_per_trial_with_shared_jvm_slots_enabled() {
        let topology = ConfigurationOfLudiiExecutionTopology {
            slots_per_process: 2,
        };
        let capacity =
            topology.capacity_for(PreferenceOfSimulationWorkers::Limited { limit: 4 }, 16, 4);
        assert_eq!(capacity.process_capacity, 4);
        assert_eq!(capacity.execution_slot_capacity, 4);
    }

    #[test]
    fn memory_pressure_can_reduce_both_process_and_execution_slot_capacity_to_zero() {
        let topology = ConfigurationOfLudiiExecutionTopology {
            slots_per_process: 2,
        };
        let capacity = topology.capacity_for(PreferenceOfSimulationWorkers::AllAvailable, 8, 0);
        assert_eq!(capacity.process_capacity, 0);
        assert_eq!(capacity.execution_slot_capacity, 0);
    }
}
