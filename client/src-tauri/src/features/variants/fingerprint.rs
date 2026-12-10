use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use specta::Type;

use super::inspection::OptionSelection;

/// Current canonical Option–Item configuration fingerprint version.
pub const VERSION_OF_CONFIGURATION_FINGERPRINT: i64 = 2;

/// Versioned identity derived only from the complete set of Option–Item pairs.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
#[serde(transparent)]
pub struct FingerprintOfConfiguration(String);

impl FingerprintOfConfiguration {
    pub fn from_selections(selections: &[OptionSelection]) -> Self {
        let mut canonical_selections = selections.to_vec();
        canonical_selections.sort_by_key(|selection| {
            (
                selection.id_of_option.to_string(),
                selection.id_of_option_item.to_string(),
            )
        });

        let mut hasher = Sha256::new();
        hasher.update(b"volvelle-variant-configuration-v2\0");
        hasher.update((canonical_selections.len() as u64).to_be_bytes());
        for selection in canonical_selections {
            let id_of_option = selection.id_of_option.to_string();
            let id_of_item = selection.id_of_option_item.to_string();
            hash_value(&mut hasher, id_of_option.as_bytes());
            hash_value(&mut hasher, id_of_item.as_bytes());
        }

        let digest = hasher.finalize();
        let hexadecimal_digest = digest
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>();
        Self(format!("sha256:v2:{hexadecimal_digest}"))
    }
}

fn hash_value(hasher: &mut Sha256, value: &[u8]) {
    hasher.update((value.len() as u64).to_be_bytes());
    hasher.update(value);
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
    use crate::shared::domain::ids::{IdOfOption, IdOfOptionItem};

    use super::{FingerprintOfConfiguration, VERSION_OF_CONFIGURATION_FINGERPRINT};
    use crate::features::variants::inspection::OptionSelection;

    fn selection(id_of_option: IdOfOption, id_of_item: IdOfOptionItem) -> OptionSelection {
        OptionSelection {
            id_of_option,
            id_of_option_item: id_of_item,
        }
    }

    #[test]
    fn fingerprint_v2_is_independent_of_selection_order() {
        let first = selection(IdOfOption::new_v4(), IdOfOptionItem::new_v4());
        let second = selection(IdOfOption::new_v4(), IdOfOptionItem::new_v4());
        assert_eq!(
            FingerprintOfConfiguration::from_selections(&[first.clone(), second.clone()]),
            FingerprintOfConfiguration::from_selections(&[second, first]),
        );
        assert_eq!(VERSION_OF_CONFIGURATION_FINGERPRINT, 2);
    }

    #[test]
    fn changing_an_option_item_changes_the_fingerprint() {
        let id_of_option = IdOfOption::new_v4();
        let original = selection(id_of_option, IdOfOptionItem::new_v4());
        let changed = selection(id_of_option, IdOfOptionItem::new_v4());
        assert_ne!(
            FingerprintOfConfiguration::from_selections(&[original]),
            FingerprintOfConfiguration::from_selections(&[changed]),
        );
    }
}
