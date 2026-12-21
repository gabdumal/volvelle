//! Maximum heap configuration for the single supervised Ludii JVM.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ConfigurationOfLudiiJvm {
    maximum_heap_mebibytes: u32,
}

impl ConfigurationOfLudiiJvm {
    pub fn new(maximum_heap_mebibytes: u32) -> Self {
        Self {
            maximum_heap_mebibytes,
        }
    }

    pub fn maximum_heap_mebibytes(self) -> u32 {
        self.maximum_heap_mebibytes
    }

    pub fn maximum_heap_argument(self) -> String {
        format!("-Xmx{}m", self.maximum_heap_mebibytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn heap_configuration_builds_the_java_argument_from_the_saved_preference() {
        let configuration = ConfigurationOfLudiiJvm::new(2_048);

        assert_eq!(configuration.maximum_heap_mebibytes(), 2_048);
        assert_eq!(configuration.maximum_heap_argument(), "-Xmx2048m");
    }
}
