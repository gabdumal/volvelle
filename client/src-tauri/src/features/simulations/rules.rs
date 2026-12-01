use serde::Serialize;
use specta::Type;

use crate::shared::domain::text::{
    MAX_GRAPHEMES_OF_NAME, MAX_GRAPHEMES_OF_NOTES, RuleOfGraphemeLength,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RulesOfSimulation {
    pub name: RuleOfGraphemeLength,
    pub notes: RuleOfGraphemeLength,
}

pub const RULES_OF_SIMULATION: RulesOfSimulation = RulesOfSimulation {
    name: RuleOfGraphemeLength {
        min_graphemes: 1,
        max_graphemes: MAX_GRAPHEMES_OF_NAME,
    },
    notes: RuleOfGraphemeLength {
        min_graphemes: 0,
        max_graphemes: MAX_GRAPHEMES_OF_NOTES,
    },
};
