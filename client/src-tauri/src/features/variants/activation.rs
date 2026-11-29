use super::model::VariantOrigin;

/// Determines whether a generated Variant should initially appear in the
/// designer's active collection.
///
/// A Variant is initially active when at least one of its origins is the
/// default game configuration or a declared Ludii ruleset. Cartesian-only
/// configurations remain in the catalogue but start inactive.
pub fn is_active_by_default(origins: &[VariantOrigin]) -> bool {
    origins
        .iter()
        .any(VariantOrigin::qualifies_for_initial_activation)
}

#[cfg(test)]
mod tests {
    use super::is_active_by_default;
    use crate::features::variants::model::VariantOrigin;

    #[test]
    fn default_game_origin_is_active() {
        assert!(is_active_by_default(&[VariantOrigin::DefaultGame]));
    }

    #[test]
    fn ruleset_origin_is_active_even_without_default_origin() {
        assert!(is_active_by_default(&[VariantOrigin::Ruleset {
            ruleset_declaration_index: 2,
            configuration_index: 1,
            heading: "Tournament Rules".to_owned(),
        }]));
    }

    #[test]
    fn cartesian_only_origin_is_inactive() {
        assert!(!is_active_by_default(&[
            VariantOrigin::CartesianCombination {
                combination_index: 7,
            }
        ]));
    }

    #[test]
    fn activation_uses_every_origin_not_only_the_primary_origin() {
        let origins = [
            VariantOrigin::CartesianCombination {
                combination_index: 0,
            },
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 3,
                configuration_index: 0,
                heading: "Named Rules".to_owned(),
            },
        ];

        assert!(is_active_by_default(&origins));
    }

    #[test]
    fn origin_order_does_not_change_initial_activation() {
        let default_first = [
            VariantOrigin::DefaultGame,
            VariantOrigin::CartesianCombination {
                combination_index: 0,
            },
        ];
        let cartesian_first = [
            VariantOrigin::CartesianCombination {
                combination_index: 0,
            },
            VariantOrigin::DefaultGame,
        ];

        assert_eq!(
            is_active_by_default(&default_first),
            is_active_by_default(&cartesian_first)
        );
    }

    #[test]
    fn an_empty_origin_collection_is_inactive() {
        assert!(!is_active_by_default(&[]));
    }
}
