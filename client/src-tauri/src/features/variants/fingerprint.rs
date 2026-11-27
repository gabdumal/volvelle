use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use specta::Type;

/// Current canonical fingerprint algorithm version stored alongside each Variant.
pub const CONFIGURATION_FINGERPRINT_VERSION: i64 = 1;

/// Versioned identity of a Variant's effective Ludii option configuration.
///
/// The fingerprint intentionally excludes the source text, display name, notes,
/// metadata, and provenance. It identifies only the effective configuration.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(transparent)]
pub struct ConfigurationFingerprint(String);

impl ConfigurationFingerprint {
    pub fn from_effective_options(effective_options: &[String]) -> Self {
        let mut canonical_options = effective_options.to_vec();
        canonical_options.sort();

        let mut hasher = Sha256::new();
        hasher.update(b"volvelle-variant-configuration-v1\0");
        hasher.update((canonical_options.len() as u64).to_be_bytes());

        for option in canonical_options {
            let option_bytes = option.as_bytes();
            hasher.update((option_bytes.len() as u64).to_be_bytes());
            hasher.update(option_bytes);
        }

        let digest = hasher.finalize();
        let hexadecimal_digest = digest
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>();

        Self(format!("sha256:v1:{hexadecimal_digest}"))
    }
}

impl AsRef<str> for ConfigurationFingerprint {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Display for ConfigurationFingerprint {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.0)
    }
}

#[cfg(test)]
mod tests {
    use super::ConfigurationFingerprint;

    #[test]
    fn fingerprint_does_not_depend_on_effective_option_order() {
        let first = vec!["Board Size/11x11".to_owned(), "Swap Rules/On".to_owned()];
        let second = vec!["Swap Rules/On".to_owned(), "Board Size/11x11".to_owned()];

        assert_eq!(
            ConfigurationFingerprint::from_effective_options(&first),
            ConfigurationFingerprint::from_effective_options(&second)
        );
    }

    #[test]
    fn fingerprint_changes_when_an_effective_option_changes() {
        let first = vec!["Board Size/11x11".to_owned()];
        let second = vec!["Board Size/13x13".to_owned()];

        assert_ne!(
            ConfigurationFingerprint::from_effective_options(&first),
            ConfigurationFingerprint::from_effective_options(&second)
        );
    }

    #[test]
    fn empty_configuration_has_a_stable_fingerprint() {
        let empty: Vec<String> = Vec::new();
        assert_eq!(
            ConfigurationFingerprint::from_effective_options(&empty).as_ref(),
            "sha256:v1:f1d38379be24fe7b179a648cd19ee0e0458a18375d476d3844984bedb061e7bf"
        );
    }
}
