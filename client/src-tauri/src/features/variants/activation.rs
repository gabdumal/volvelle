use super::model::OriginOfVariant;

/// Determines whether a generated variant should initially appear in the
/// designer's active collection.
///
/// A variant is initially active when at least one of its origins is the
/// default game configuration or a declared Ludii ruleset. Cartesian-only
/// configurations remain in the catalogue but start inactive.
pub fn is_active_by_default(origins: &[OriginOfVariant]) -> bool {
    origins
        .iter()
        .any(OriginOfVariant::qualifies_for_initial_activation)
}

#[cfg(test)]
mod tests {
    use super::is_active_by_default;
    use crate::features::variants::model::OriginOfVariant;

    #[test]
    fn default_game_origin_is_active() {
        assert!(is_active_by_default(&[OriginOfVariant::DefaultGame]));
    }

    #[test]
    fn ruleset_origin_is_active_even_without_default_origin() {
        assert!(is_active_by_default(&[OriginOfVariant::Ruleset {
            index_of_declaration: 2,
            index_of_configuration: 1,
            heading: "Tournament Rules".to_owned(),
        }]));
    }

    #[test]
    fn cartesian_only_origin_is_inactive() {
        assert!(!is_active_by_default(&[
            OriginOfVariant::CartesianCombination {
                index_of_combination: 7,
            }
        ]));
    }

    #[test]
    fn activation_uses_every_origin_not_only_the_primary_origin() {
        let origins = [
            OriginOfVariant::CartesianCombination {
                index_of_combination: 0,
            },
            OriginOfVariant::Ruleset {
                index_of_declaration: 3,
                index_of_configuration: 0,
                heading: "Named Rules".to_owned(),
            },
        ];

        assert!(is_active_by_default(&origins));
    }

    #[test]
    fn origin_order_does_not_change_initial_activation() {
        let default_first = [
            OriginOfVariant::DefaultGame,
            OriginOfVariant::CartesianCombination {
                index_of_combination: 0,
            },
        ];
        let cartesian_first = [
            OriginOfVariant::CartesianCombination {
                index_of_combination: 0,
            },
            OriginOfVariant::DefaultGame,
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
