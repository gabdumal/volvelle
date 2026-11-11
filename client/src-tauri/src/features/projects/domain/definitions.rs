//! Authoritative definitions for the Project domain.

/// Human-readable entity name used by Project domain messages.
pub const PROJECT_ENTITY_NAME: &str = "Project";

/// Maximum number of extended grapheme clusters in a Project name.
pub const MAX_PROJECT_NAME_GRAPHEMES: usize = 120;

/// Maximum number of extended grapheme clusters in a Project description.
pub const MAX_PROJECT_DESCRIPTION_GRAPHEMES: usize = 4_000;
