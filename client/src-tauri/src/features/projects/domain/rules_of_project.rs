//! Business validation rules for the Project domain entity.

use serde::Serialize;

use crate::shared::domain::text::GraphemeLengthRule;

/// Validation rules for Project domain attributes.
///
/// These rules describe domain constraints only. IPC field names, HTML input
/// names, persistence identifiers, and frontend routes belong to their own
/// layers and are intentionally absent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RulesOfProject {
    pub name: GraphemeLengthRule,
    pub description: GraphemeLengthRule,
}

pub const RULES_OF_PROJECT: RulesOfProject = RulesOfProject {
    name: GraphemeLengthRule {
        min_graphemes: 1,
        max_graphemes: 120,
    },
    description: GraphemeLengthRule {
        min_graphemes: 0,
        max_graphemes: 4_000,
    },
};

#[cfg(test)]
mod tests {
    use super::RULES_OF_PROJECT;

    #[test]
    fn defines_project_attribute_length_rules() {
        assert_eq!(RULES_OF_PROJECT.name.min_graphemes, 1);
        assert_eq!(RULES_OF_PROJECT.name.max_graphemes, 120);
        assert_eq!(RULES_OF_PROJECT.description.min_graphemes, 0);
        assert_eq!(RULES_OF_PROJECT.description.max_graphemes, 4_000);
    }
}
