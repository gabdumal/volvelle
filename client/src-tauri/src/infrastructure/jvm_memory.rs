//! Bounded heap configuration for the single supervised Ludii JVM.

use std::env;

pub const ENV_OF_JVM_MAX_HEAP_MEBIBYTES: &str = "VOLVELLE_JVM_MAX_HEAP_MIB";
pub const DEFAULT_JVM_MAX_HEAP_MEBIBYTES: u64 = 1_536;
const MINIMUM_JVM_MAX_HEAP_MEBIBYTES: u64 = 512;
const MAXIMUM_JVM_MAX_HEAP_MEBIBYTES: u64 = 65_536;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ConfigurationOfLudiiJvm {
    maximum_heap_mebibytes: u64,
}

impl ConfigurationOfLudiiJvm {
    pub fn from_environment() -> Self {
        let Some(value) = env::var(ENV_OF_JVM_MAX_HEAP_MEBIBYTES).ok() else {
            return Self::default();
        };

        match parse_maximum_heap_mebibytes(&value) {
            Ok(maximum_heap_mebibytes) => Self {
                maximum_heap_mebibytes,
            },
            Err(error) => {
                tracing::warn!(
                    configured_value = %value,
                    %error,
                    default_heap_mebibytes = DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
                    "Invalid JVM maximum heap configuration; using the documented default"
                );
                Self::default()
            }
        }
    }

    pub fn maximum_heap_mebibytes(self) -> u64 {
        self.maximum_heap_mebibytes
    }

    pub fn maximum_heap_argument(self) -> String {
        format!("-Xmx{}m", self.maximum_heap_mebibytes)
    }
}

impl Default for ConfigurationOfLudiiJvm {
    fn default() -> Self {
        Self {
            maximum_heap_mebibytes: DEFAULT_JVM_MAX_HEAP_MEBIBYTES,
        }
    }
}

fn parse_maximum_heap_mebibytes(value: &str) -> Result<u64, String> {
    let maximum_heap_mebibytes = value
        .trim()
        .parse::<u64>()
        .map_err(|_| "The value must be a whole number of MiB.".to_owned())?;

    if !(MINIMUM_JVM_MAX_HEAP_MEBIBYTES..=MAXIMUM_JVM_MAX_HEAP_MEBIBYTES)
        .contains(&maximum_heap_mebibytes)
    {
        return Err(format!(
            "The heap size must be between {MINIMUM_JVM_MAX_HEAP_MEBIBYTES} and {MAXIMUM_JVM_MAX_HEAP_MEBIBYTES} MiB."
        ));
    }

    Ok(maximum_heap_mebibytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn heap_configuration_builds_a_bounded_java_argument() {
        let configuration = ConfigurationOfLudiiJvm {
            maximum_heap_mebibytes: 2_048,
        };

        assert_eq!(configuration.maximum_heap_mebibytes(), 2_048);
        assert_eq!(configuration.maximum_heap_argument(), "-Xmx2048m");
    }

    #[test]
    fn heap_configuration_rejects_values_outside_the_supported_range() {
        assert!(parse_maximum_heap_mebibytes("511").is_err());
        assert!(parse_maximum_heap_mebibytes("65537").is_err());
        assert!(parse_maximum_heap_mebibytes("not-a-number").is_err());
        assert_eq!(parse_maximum_heap_mebibytes(" 2048 ").unwrap(), 2_048);
    }
}
