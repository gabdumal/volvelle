use std::collections::HashSet;

use sha2::{Digest, Sha256};

use super::{DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT, ErrorOfSimulation};

/// Hashes the exact immutable `.lud` source content using a domain-separated digest.
pub fn fingerprint_of_ludii_source(content: &str) -> String {
    let mut digest = Sha256::new();
    digest.update(DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT);
    digest.update((content.len() as u64).to_be_bytes());
    digest.update(content.as_bytes());
    let hexadecimal_digest = digest
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect::<String>();
    format!("sha256:{hexadecimal_digest}")
}

/// Generates a fresh, unique signed 64-bit game seed for every trial in one Simulation.
/// Seeds come directly from the OS CSPRNG and are not derived from configuration,
/// Trial number, entity IDs, time, or runtime slot count.
pub(crate) fn generate_unique_trial_seeds(
    count_of_trials: u32,
) -> Result<Vec<i64>, ErrorOfSimulation> {
    let capacity = usize::try_from(count_of_trials)
        .map_err(|_| ErrorOfSimulation::InvalidRequestedTrialCount)?;
    let mut seeds = Vec::with_capacity(capacity);
    let mut unique_seeds = HashSet::with_capacity(capacity);

    while seeds.len() < capacity {
        let mut bytes = [0_u8; 8];
        getrandom::fill(&mut bytes)
            .map_err(|error| ErrorOfSimulation::TrialSeedGenerationFailed(error.to_string()))?;
        let seed = i64::from_be_bytes(bytes);
        if unique_seeds.insert(seed) {
            seeds.push(seed);
        }
    }

    Ok(seeds)
}
