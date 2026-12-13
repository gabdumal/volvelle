use sha2::{Digest, Sha256};

use super::{
    DOMAIN_SEPARATOR_OF_LUDII_SOURCE_FINGERPRINT, DOMAIN_SEPARATOR_OF_TRIAL_SEED,
    ErrorOfSimulation, PurposeOfTrialSeed,
};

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
    format!("sha256:v1:{hexadecimal_digest}")
}

/// Generate a fresh master seed from the operating system random source.
/// This value is internal to a simulation and is never accepted from the GUI.
pub(super) fn generate_master_seed() -> Result<i64, ErrorOfSimulation> {
    let mut bytes = [0_u8; 8];
    getrandom::fill(&mut bytes)
        .map_err(|error| ErrorOfSimulation::MasterSeedGenerationFailed(error.to_string()))?;
    Ok(i64::from_be_bytes(bytes))
}

/// Derives independent, stable child seeds from a simulation's master seed,
/// trial number and random-stream purpose. Derivation is independent of worker
/// identity, execution order and entity identifiers.
pub fn derive_seed_of_trial(
    master_seed: i64,
    number_of_trial: u32,
    purpose: PurposeOfTrialSeed,
) -> i64 {
    let mut digest = Sha256::new();
    digest.update(DOMAIN_SEPARATOR_OF_TRIAL_SEED);
    digest.update(master_seed.to_be_bytes());
    digest.update(number_of_trial.to_be_bytes());
    match purpose {
        PurposeOfTrialSeed::Game => digest.update([0_u8]),
        PurposeOfTrialSeed::Playout => digest.update([1_u8]),
        PurposeOfTrialSeed::Agent { slot_of_agent } => {
            digest.update([2_u8]);
            digest.update(slot_of_agent.to_be_bytes());
        }
    }
    let digest = digest.finalize();
    i64::from_be_bytes(
        digest[..8]
            .try_into()
            .expect("SHA-256 contains at least eight bytes"),
    )
}
