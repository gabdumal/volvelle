use serde::Serialize;

use crate::shared::domain::text::RuleOfGraphemeLength;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RulesOfPrototype {
    pub name: RuleOfGraphemeLength,
    pub description: RuleOfGraphemeLength,
}

pub const RULES_OF_PROTOTYPE: RulesOfPrototype = RulesOfPrototype {
    name: RuleOfGraphemeLength {
        min_graphemes: 1,
        max_graphemes: 120,
    },
    description: RuleOfGraphemeLength {
        min_graphemes: 0,
        max_graphemes: 4_000,
    },
};
