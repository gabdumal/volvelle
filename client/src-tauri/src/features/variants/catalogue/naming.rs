use std::collections::HashSet;

use crate::{
    features::variants::{model::OriginOfVariant, validation::normalize_imported_name},
    shared::domain::canonical_name::key_of_canonical_name,
};

/// Returns the earliest named ruleset origin, ordered by declaration and
/// configuration indexes rather than by the input origin-vector order.
fn origin_of_earliest_named_ruleset(origins: &[OriginOfVariant]) -> Option<(u32, u32, &str)> {
    origins
        .iter()
        .filter_map(|origin| match origin {
            OriginOfVariant::Ruleset {
                index_of_declaration,
                index_of_configuration,
                heading,
            } if !heading.trim().is_empty() => Some((
                *index_of_declaration,
                *index_of_configuration,
                heading.as_str(),
            )),
            OriginOfVariant::DefaultGame
            | OriginOfVariant::Ruleset { .. }
            | OriginOfVariant::CartesianCombination { .. } => None,
        })
        .min_by_key(|(index_of_declaration, index_of_configuration, _)| {
            (*index_of_declaration, *index_of_configuration)
        })
}

/// Returns the earliest named ruleset origin's precedence key, if this Variant
/// is eligible for an imported initial name.
pub(super) fn order_key_for_name_of_initial_variant(
    origins: &[OriginOfVariant],
) -> Option<(u32, u32)> {
    origin_of_earliest_named_ruleset(origins).map(
        |(index_of_declaration, index_of_configuration, _)| {
            (index_of_declaration, index_of_configuration)
        },
    )
}

/// Returns an optional initial name for a generated Variant.
///
/// Generated configurations are intentionally unnamed unless they originate
/// from a named Ludii ruleset. When several rulesets resolve to the same
/// configuration in effect, the earliest declared non-blank heading wins.
/// Default-game and Cartesian origins never invent a display name.
pub(super) fn name_of_initial_variant(origins: &[OriginOfVariant]) -> Option<String> {
    origin_of_earliest_named_ruleset(origins)
        .and_then(|(_, _, heading)| normalize_imported_name(heading))
}

/// Claims the normalized ruleset heading for one Variant, provided no earlier
/// sibling Variant has already claimed the same canonical name.
///
/// Name collisions are intentionally resolved by leaving the later Variant
/// unnamed. We never invent suffixes or option-based replacement names.
pub(super) fn claim_name_of_initial_variant(
    origins: &[OriginOfVariant],
    claimed_keys_of_name: &mut HashSet<String>,
) -> Option<String> {
    let name = name_of_initial_variant(origins)?;
    let key_of_name = key_of_canonical_name(&name);
    claimed_keys_of_name.insert(key_of_name).then_some(name)
}

#[cfg(test)]
mod tests {
    use unicode_segmentation::UnicodeSegmentation;

    use crate::features::variants::model::OriginOfVariant;

    use super::name_of_initial_variant;

    #[test]
    fn named_ruleset_heading_populates_the_initial_name() {
        let origins = vec![OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 0,
            heading: "  Tournament Rules  ".to_owned(),
        }];

        assert_eq!(
            name_of_initial_variant(&origins).as_deref(),
            Some("Tournament Rules")
        );
    }

    #[test]
    fn earliest_named_ruleset_wins_independently_of_origin_vector_order() {
        let origins = vec![
            OriginOfVariant::Ruleset {
                index_of_declaration: 4,
                index_of_configuration: 0,
                heading: "Later Rules".to_owned(),
            },
            OriginOfVariant::CartesianCombination {
                index_of_combination: 0,
            },
            OriginOfVariant::Ruleset {
                index_of_declaration: 1,
                index_of_configuration: 2,
                heading: "Earlier Configuration".to_owned(),
            },
            OriginOfVariant::Ruleset {
                index_of_declaration: 1,
                index_of_configuration: 0,
                heading: "Earliest Configuration".to_owned(),
            },
            OriginOfVariant::DefaultGame,
        ];

        assert_eq!(
            name_of_initial_variant(&origins).as_deref(),
            Some("Earliest Configuration")
        );
    }

    #[test]
    fn named_ruleset_takes_precedence_over_default_game_origin() {
        let origins = vec![
            OriginOfVariant::DefaultGame,
            OriginOfVariant::Ruleset {
                index_of_declaration: 0,
                index_of_configuration: 0,
                heading: "Standard Rules".to_owned(),
            },
        ];

        assert_eq!(
            name_of_initial_variant(&origins).as_deref(),
            Some("Standard Rules")
        );
    }

    #[test]
    fn default_only_variant_has_no_initial_name() {
        assert_eq!(
            name_of_initial_variant(&[OriginOfVariant::DefaultGame]),
            None
        );
    }

    #[test]
    fn cartesian_only_variant_has_no_initial_name_even_with_many_options() {
        assert_eq!(
            name_of_initial_variant(&[OriginOfVariant::CartesianCombination {
                index_of_combination: 12,
            },]),
            None
        );
    }

    #[test]
    fn blank_ruleset_heading_does_not_create_a_name() {
        let origins = vec![OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 0,
            heading: " \t ".to_owned(),
        }];

        assert_eq!(name_of_initial_variant(&origins), None);
    }

    #[test]
    fn blank_earlier_heading_is_skipped_in_favor_of_earliest_named_ruleset() {
        let origins = vec![
            OriginOfVariant::Ruleset {
                index_of_declaration: 0,
                index_of_configuration: 0,
                heading: "".to_owned(),
            },
            OriginOfVariant::Ruleset {
                index_of_declaration: 1,
                index_of_configuration: 0,
                heading: "Named Rules".to_owned(),
            },
        ];

        assert_eq!(
            name_of_initial_variant(&origins).as_deref(),
            Some("Named Rules")
        );
    }

    #[test]
    fn long_heading_is_truncated_at_unicode_grapheme_boundaries() {
        let heading = "棋譜".repeat(30);
        let origins = vec![OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 0,
            heading,
        }];
        let name = name_of_initial_variant(&origins).unwrap();

        assert_eq!(name.graphemes(true).count(), 40);
        assert!(name.ends_with('…'));
    }

    #[test]
    fn later_variant_with_the_same_normalized_ruleset_name_remains_unnamed() {
        use std::collections::HashSet;

        use super::claim_name_of_initial_variant;

        let first = [OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 0,
            heading: "  Classic Rules  ".to_owned(),
        }];
        let second = [OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 1,
            heading: "Classic Rules".to_owned(),
        }];
        let mut claimed_names = HashSet::new();

        assert_eq!(
            claim_name_of_initial_variant(&first, &mut claimed_names).as_deref(),
            Some("Classic Rules")
        );
        assert_eq!(
            claim_name_of_initial_variant(&second, &mut claimed_names),
            None
        );
    }

    #[test]
    fn name_claim_order_uses_ruleset_declaration_before_default_origin_precedence() {
        use super::order_key_for_name_of_initial_variant;

        let origins_of_default_variant = [
            OriginOfVariant::DefaultGame,
            OriginOfVariant::Ruleset {
                index_of_declaration: 1,
                index_of_configuration: 0,
                heading: "Shared Rules".to_owned(),
            },
        ];
        let origins_of_earlier_ruleset_variant = [OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 0,
            heading: "Shared Rules".to_owned(),
        }];

        assert_eq!(
            order_key_for_name_of_initial_variant(&origins_of_earlier_ruleset_variant),
            Some((0, 0))
        );
        assert_eq!(
            order_key_for_name_of_initial_variant(&origins_of_default_variant),
            Some((1, 0))
        );
    }

    #[test]
    fn truncation_collisions_leave_later_imported_names_unassigned() {
        use std::collections::HashSet;

        use super::claim_name_of_initial_variant;

        let first = [OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 0,
            heading: format!("{} First", "A".repeat(50)),
        }];
        let second = [OriginOfVariant::Ruleset {
            index_of_declaration: 1,
            index_of_configuration: 0,
            heading: format!("{} Second", "A".repeat(50)),
        }];
        let mut claimed_names = HashSet::new();

        let first_name = claim_name_of_initial_variant(&first, &mut claimed_names);
        let second_name = claim_name_of_initial_variant(&second, &mut claimed_names);

        assert!(first_name.is_some());
        assert_eq!(second_name, None);
    }

    #[test]
    fn name_collisions_use_case_and_unicode_normalized_keys() {
        use std::collections::HashSet;

        use super::claim_name_of_initial_variant;

        let upper = [OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 0,
            heading: "Café Rules".to_owned(),
        }];
        let lower = [OriginOfVariant::Ruleset {
            index_of_declaration: 1,
            index_of_configuration: 0,
            heading: "CAFE\u{301} RULES".to_owned(),
        }];
        let mut claimed_names = HashSet::new();

        assert!(claim_name_of_initial_variant(&upper, &mut claimed_names).is_some());
        assert_eq!(
            claim_name_of_initial_variant(&lower, &mut claimed_names),
            None
        );
    }
}
