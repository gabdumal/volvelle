#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct LudemeOfPrototype(String);

impl LudemeOfPrototype {
    pub fn new(source: impl Into<String>) -> Self {
        Self(source.into())
    }
}

impl AsRef<str> for LudemeOfPrototype {
    fn as_ref(&self) -> &str {
        &self.0
    }
}

impl From<String> for LudemeOfPrototype {
    fn from(source: String) -> Self {
        Self::new(source)
    }
}

impl From<&str> for LudemeOfPrototype {
    fn from(source: &str) -> Self {
        Self::new(source)
    }
}

#[cfg(test)]
mod tests {
    use super::LudemeOfPrototype;

    #[test]
    fn preserves_source_exactly() {
        let original_source = "  (game \"Example\")\\n\\t";
        assert_eq!(
            LudemeOfPrototype::new(original_source).as_ref(),
            original_source
        );
    }
}
