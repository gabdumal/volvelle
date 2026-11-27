use std::collections::HashSet;

use crate::{
    features::variants::{model::VariantOrigin, validation::normalize_imported_name},
    shared::domain::canonical_name::canonical_name_key,
};

/// Returns the earliest named ruleset origin, ordered by declaration and
/// configuration indexes rather than by the input origin-vector order.
fn earliest_named_ruleset_origin(origins: &[VariantOrigin]) -> Option<(usize, usize, &str)> {
    origins
        .iter()
        .filter_map(|origin| match origin {
            VariantOrigin::Ruleset {
                ruleset_declaration_index,
                configuration_index,
                heading,
            } if !heading.trim().is_empty() => Some((
                *ruleset_declaration_index,
                *configuration_index,
                heading.as_str(),
            )),
            VariantOrigin::DefaultGame
            | VariantOrigin::Ruleset { .. }
            | VariantOrigin::CartesianCombination { .. } => None,
        })
        .min_by_key(|(ruleset_index, configuration_index, _)| {
            (*ruleset_index, *configuration_index)
        })
}

/// Returns the earliest named ruleset origin's precedence key, if this Variant
/// is eligible for an imported initial name.
pub(super) fn initial_variant_name_order_key(origins: &[VariantOrigin]) -> Option<(usize, usize)> {
    earliest_named_ruleset_origin(origins)
        .map(|(ruleset_index, configuration_index, _)| (ruleset_index, configuration_index))
}

/// Returns an optional initial name for a generated Variant.
///
/// Generated configurations are intentionally unnamed unless they originate
/// from a named Ludii ruleset. When several rulesets resolve to the same
/// effective configuration, the earliest declared non-blank heading wins.
/// Default-game and Cartesian origins never invent a display name.
pub(super) fn initial_variant_name(origins: &[VariantOrigin]) -> Option<String> {
    earliest_named_ruleset_origin(origins)
        .and_then(|(_, _, heading)| normalize_imported_name(heading))
}

/// Claims the normalized ruleset heading for one Variant, provided no earlier
/// sibling Variant has already claimed the same canonical name.
///
/// Name collisions are intentionally resolved by leaving the later Variant
/// unnamed. We never invent suffixes or option-based replacement names.
pub(super) fn claim_initial_variant_name(
    origins: &[VariantOrigin],
    claimed_name_keys: &mut HashSet<String>,
) -> Option<String> {
    let name = initial_variant_name(origins)?;
    let name_key = canonical_name_key(&name);
    claimed_name_keys.insert(name_key).then_some(name)
}

#[cfg(test)]
mod tests {
    use unicode_segmentation::UnicodeSegmentation;

    use crate::features::variants::model::VariantOrigin;

    use super::initial_variant_name;

    #[test]
    fn named_ruleset_heading_populates_the_initial_name() {
        let origins = vec![VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: "  Tournament Rules  ".to_owned(),
        }];

        assert_eq!(
            initial_variant_name(&origins).as_deref(),
            Some("Tournament Rules")
        );
    }

    #[test]
    fn earliest_named_ruleset_wins_independently_of_origin_vector_order() {
        let origins = vec![
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 4,
                configuration_index: 0,
                heading: "Later Rules".to_owned(),
            },
            VariantOrigin::CartesianCombination {
                combination_index: 0,
            },
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 1,
                configuration_index: 2,
                heading: "Earlier Configuration".to_owned(),
            },
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 1,
                configuration_index: 0,
                heading: "Earliest Configuration".to_owned(),
            },
            VariantOrigin::DefaultGame,
        ];

        assert_eq!(
            initial_variant_name(&origins).as_deref(),
            Some("Earliest Configuration")
        );
    }

    #[test]
    fn named_ruleset_takes_precedence_over_default_game_origin() {
        let origins = vec![
            VariantOrigin::DefaultGame,
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 0,
                configuration_index: 0,
                heading: "Standard Rules".to_owned(),
            },
        ];

        assert_eq!(
            initial_variant_name(&origins).as_deref(),
            Some("Standard Rules")
        );
    }

    #[test]
    fn default_only_variant_has_no_initial_name() {
        assert_eq!(initial_variant_name(&[VariantOrigin::DefaultGame]), None);
    }

    #[test]
    fn cartesian_only_variant_has_no_initial_name_even_with_many_options() {
        assert_eq!(
            initial_variant_name(&[VariantOrigin::CartesianCombination {
                combination_index: 12,
            },]),
            None
        );
    }

    #[test]
    fn blank_ruleset_heading_does_not_create_a_name() {
        let origins = vec![VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: " \t ".to_owned(),
        }];

        assert_eq!(initial_variant_name(&origins), None);
    }

    #[test]
    fn blank_earlier_heading_is_skipped_in_favor_of_earliest_named_ruleset() {
        let origins = vec![
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 0,
                configuration_index: 0,
                heading: "".to_owned(),
            },
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 1,
                configuration_index: 0,
                heading: "Named Rules".to_owned(),
            },
        ];

        assert_eq!(
            initial_variant_name(&origins).as_deref(),
            Some("Named Rules")
        );
    }

    #[test]
    fn long_heading_is_truncated_at_unicode_grapheme_boundaries() {
        let heading = "棋譜".repeat(30);
        let origins = vec![VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading,
        }];
        let name = initial_variant_name(&origins).unwrap();

        assert_eq!(name.graphemes(true).count(), 40);
        assert!(name.ends_with('…'));
    }

    #[test]
    fn later_variant_with_the_same_normalized_ruleset_name_remains_unnamed() {
        use std::collections::HashSet;

        use super::claim_initial_variant_name;

        let first = [VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: "  Classic Rules  ".to_owned(),
        }];
        let second = [VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 1,
            heading: "Classic Rules".to_owned(),
        }];
        let mut claimed_names = HashSet::new();

        assert_eq!(
            claim_initial_variant_name(&first, &mut claimed_names).as_deref(),
            Some("Classic Rules")
        );
        assert_eq!(
            claim_initial_variant_name(&second, &mut claimed_names),
            None
        );
    }

    #[test]
    fn name_claim_order_uses_ruleset_declaration_before_default_origin_precedence() {
        use super::initial_variant_name_order_key;

        let default_variant_origins = [
            VariantOrigin::DefaultGame,
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 1,
                configuration_index: 0,
                heading: "Shared Rules".to_owned(),
            },
        ];
        let earlier_ruleset_variant_origins = [VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: "Shared Rules".to_owned(),
        }];

        assert_eq!(
            initial_variant_name_order_key(&earlier_ruleset_variant_origins),
            Some((0, 0))
        );
        assert_eq!(
            initial_variant_name_order_key(&default_variant_origins),
            Some((1, 0))
        );
    }

    #[test]
    fn truncation_collisions_leave_later_imported_names_unassigned() {
        use std::collections::HashSet;

        use super::claim_initial_variant_name;

        let first = [VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: format!("{} First", "A".repeat(50)),
        }];
        let second = [VariantOrigin::Ruleset {
            ruleset_declaration_index: 1,
            configuration_index: 0,
            heading: format!("{} Second", "A".repeat(50)),
        }];
        let mut claimed_names = HashSet::new();

        let first_name = claim_initial_variant_name(&first, &mut claimed_names);
        let second_name = claim_initial_variant_name(&second, &mut claimed_names);

        assert!(first_name.is_some());
        assert_eq!(second_name, None);
    }

    #[test]
    fn name_collisions_use_case_and_unicode_normalized_keys() {
        use std::collections::HashSet;

        use super::claim_initial_variant_name;

        let upper = [VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: "Café Rules".to_owned(),
        }];
        let lower = [VariantOrigin::Ruleset {
            ruleset_declaration_index: 1,
            configuration_index: 0,
            heading: "CAFE\u{301} RULES".to_owned(),
        }];
        let mut claimed_names = HashSet::new();

        assert!(claim_initial_variant_name(&upper, &mut claimed_names).is_some());
        assert_eq!(claim_initial_variant_name(&lower, &mut claimed_names), None);
    }
}
