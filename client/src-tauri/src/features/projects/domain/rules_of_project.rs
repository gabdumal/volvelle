use serde::Serialize;

use crate::shared::domain::text::RuleOfGraphemeLength;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RulesOfProject {
    pub name: RuleOfGraphemeLength,
    pub description: RuleOfGraphemeLength,
}

pub const RULES_OF_PROJECT: RulesOfProject = RulesOfProject {
    name: RuleOfGraphemeLength {
        min_graphemes: 1,
        max_graphemes: 120,
    },
    description: RuleOfGraphemeLength {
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
