use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use specta::Type;

/// Current canonical fingerprint algorithm version stored alongside each variant.
pub const VERSION_OF_CONFIGURATION_FINGERPRINT: i64 = 1;

/// Versioned identity of a variant's Ludii configuration represented by the options in effect.
///
/// The fingerprint intentionally excludes the source text, display name, notes,
/// metadata, and provenance. It identifies only the configuration in effect.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(transparent)]
pub struct FingerprintOfConfiguration(String);

impl FingerprintOfConfiguration {
    pub fn from_options_in_effect(options_in_effect: &[String]) -> Self {
        let mut canonical_options = options_in_effect.to_vec();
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

impl AsRef<str> for FingerprintOfConfiguration {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Display for FingerprintOfConfiguration {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(&self.0)
    }
}

#[cfg(test)]
mod tests {
    use super::FingerprintOfConfiguration;

    #[test]
    fn fingerprint_does_not_depend_on_order_of_options_in_effect() {
        let first = vec!["Board Size/11x11".to_owned(), "Swap Rules/On".to_owned()];
        let second = vec!["Swap Rules/On".to_owned(), "Board Size/11x11".to_owned()];

        assert_eq!(
            FingerprintOfConfiguration::from_options_in_effect(&first),
            FingerprintOfConfiguration::from_options_in_effect(&second)
        );
    }

    #[test]
    fn fingerprint_changes_when_an_option_in_effect_changes() {
        let first = vec!["Board Size/11x11".to_owned()];
        let second = vec!["Board Size/13x13".to_owned()];

        assert_ne!(
            FingerprintOfConfiguration::from_options_in_effect(&first),
            FingerprintOfConfiguration::from_options_in_effect(&second)
        );
    }

    #[test]
    fn empty_configuration_has_a_stable_fingerprint() {
        let empty: Vec<String> = Vec::new();
        assert_eq!(
            FingerprintOfConfiguration::from_options_in_effect(&empty).as_ref(),
            "sha256:v1:f1d38379be24fe7b179a648cd19ee0e0458a18375d476d3844984bedb061e7bf"
        );
    }
}
