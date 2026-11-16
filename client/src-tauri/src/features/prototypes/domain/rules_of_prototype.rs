use serde::Serialize;

use crate::shared::domain::text::GraphemeLengthRule;

/// Validation constraints for Prototype name and description.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RulesOfPrototype {
    pub name: GraphemeLengthRule,
    pub description: GraphemeLengthRule,
}

/// Prototype text constraints mirror Project's current rules.
pub const RULES_OF_PROTOTYPE: RulesOfPrototype = RulesOfPrototype {
    name: GraphemeLengthRule { min_graphemes: 1, max_graphemes: 120 },
    description: GraphemeLengthRule { min_graphemes: 0, max_graphemes: 4_000 },
};
