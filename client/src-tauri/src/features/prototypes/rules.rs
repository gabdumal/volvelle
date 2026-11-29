use serde::Serialize;
use specta::Type;

use crate::shared::domain::text::{
    MAX_GRAPHEMES_OF_NAME, MAX_GRAPHEMES_OF_NOTES, RuleOfGraphemeLength,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RulesOfPrototype {
    pub name: RuleOfGraphemeLength,
    pub notes: RuleOfGraphemeLength,
    pub source_file_name: RuleOfGraphemeLength,
}

/// The user-facing filename limit is measured in graphemes like other text fields.
pub const MAX_GRAPHEMES_OF_SOURCE_FILE_NAME: usize = 200;

/// The normalized filename stays below common filesystem component byte limits.
pub const MAX_UTF8_BYTES_OF_NORMALIZED_SOURCE_FILE_NAME: usize = 200;

pub const RULES_OF_PROTOTYPE: RulesOfPrototype = RulesOfPrototype {
    name: RuleOfGraphemeLength {
        min_graphemes: 1,
        max_graphemes: MAX_GRAPHEMES_OF_NAME,
    },
    notes: RuleOfGraphemeLength {
        min_graphemes: 0,
        max_graphemes: MAX_GRAPHEMES_OF_NOTES,
    },
    source_file_name: RuleOfGraphemeLength {
        min_graphemes: 1,
        max_graphemes: MAX_GRAPHEMES_OF_SOURCE_FILE_NAME,
    },
};
