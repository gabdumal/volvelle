use std::collections::{HashMap, HashSet};

use super::{dto::DtoOfInspectionOfGame, errors::ErrorOfCatalogueOfVariants};
use crate::features::variants::model::OriginOfVariant;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CandidateForCompilation {
    pub settings_of_options: Vec<String>,
    pub origins: Vec<OriginOfVariant>,
}

impl CandidateForCompilation {
    fn new(settings_of_options: Vec<String>, origin: OriginOfVariant) -> Self {
        Self {
            settings_of_options,
            origins: vec![origin],
        }
    }

    fn add_origin(&mut self, origin: OriginOfVariant) {
        if !self.origins.contains(&origin) {
            self.origins.push(origin);
            self.origins.sort_by_key(OriginOfVariant::key_of_precedence);
        }
    }
}

/// Builds Cartesian and ruleset candidates, deduplicating identical requested
/// option lists while retaining every origin that produced each candidate.
pub fn generate_compilation_candidates(
    inspection: &DtoOfInspectionOfGame,
) -> Result<Vec<CandidateForCompilation>, ErrorOfCatalogueOfVariants> {
    validate_inspection(inspection)?;

    let mut candidates = Vec::new();
    let mut indices_of_candidates_by_configuration = HashMap::new();
    let cartesian_combinations = cartesian_option_combinations(inspection)?;
    for (index_of_combination, settings_of_options) in
        cartesian_combinations.into_iter().enumerate()
    {
        let index_of_combination = to_origin_index(index_of_combination, "Cartesian combination")?;
        insert_candidate(
            &mut candidates,
            &mut indices_of_candidates_by_configuration,
            settings_of_options,
            OriginOfVariant::CartesianCombination {
                index_of_combination,
            },
        )?;
    }

    let mut rulesets = inspection.rulesets.iter().collect::<Vec<_>>();
    rulesets.sort_by_key(|ruleset| ruleset.index_of_declaration);

    for ruleset in rulesets {
        let index_of_declaration =
            to_origin_index(ruleset.index_of_declaration, "ruleset declaration")?;
        let mut configurations = ruleset.configurations.iter().collect::<Vec<_>>();
        configurations.sort_by_key(|configuration| configuration.index_of_configuration);

        for configuration in configurations {
            let index_of_configuration = to_origin_index(
                configuration.index_of_configuration,
                "ruleset configuration",
            )?;
            insert_candidate(
                &mut candidates,
                &mut indices_of_candidates_by_configuration,
                configuration.complete_settings_of_options.clone(),
                OriginOfVariant::Ruleset {
                    index_of_declaration,
                    index_of_configuration,
                    heading: ruleset.heading.clone(),
                },
            )?;
        }
    }

    for candidate in &mut candidates {
        candidate
            .origins
            .sort_by_key(OriginOfVariant::key_of_precedence);
    }

    Ok(candidates)
}

fn validate_inspection(
    inspection: &DtoOfInspectionOfGame,
) -> Result<(), ErrorOfCatalogueOfVariants> {
    let mut category_indices = HashSet::new();
    for category in &inspection.categories_of_options {
        if !category_indices.insert(category.index_of_declaration) {
            return Err(ErrorOfCatalogueOfVariants::InvalidInspection(format!(
                "Option category declaration index {} is duplicated.",
                category.index_of_declaration
            )));
        }
        if category.heading.trim().is_empty() {
            return Err(ErrorOfCatalogueOfVariants::InvalidInspection(format!(
                "Option category at declaration index {} has an empty heading.",
                category.index_of_declaration
            )));
        }

        if category.choices.is_empty() {
            return Err(ErrorOfCatalogueOfVariants::InvalidInspection(format!(
                "Option category '{}' has no choices; the Cartesian product cannot be generated.",
                category.heading
            )));
        }

        for choice in &category.choices {
            if choice.selection.trim().is_empty() {
                return Err(ErrorOfCatalogueOfVariants::InvalidInspection(format!(
                    "Option category '{}' contains a choice with an empty Ludii selection string.",
                    category.heading
                )));
            }
        }
    }

    let mut ruleset_indices = HashSet::new();
    for ruleset in &inspection.rulesets {
        if !ruleset_indices.insert(ruleset.index_of_declaration) {
            return Err(ErrorOfCatalogueOfVariants::InvalidInspection(format!(
                "Ruleset declaration index {} is duplicated.",
                ruleset.index_of_declaration
            )));
        }

        if ruleset.heading.trim().is_empty() {
            return Err(ErrorOfCatalogueOfVariants::InvalidInspection(format!(
                "Ruleset at declaration index {} has an empty heading.",
                ruleset.index_of_declaration
            )));
        }

        let mut configuration_indices = HashSet::new();
        for configuration in &ruleset.configurations {
            if !configuration_indices.insert(configuration.index_of_configuration) {
                return Err(ErrorOfCatalogueOfVariants::InvalidInspection(format!(
                    "Ruleset '{}' contains duplicate configuration index {}.",
                    ruleset.heading, configuration.index_of_configuration
                )));
            }

            if configuration
                .complete_settings_of_options
                .iter()
                .any(|setting| setting.trim().is_empty())
            {
                return Err(ErrorOfCatalogueOfVariants::InvalidInspection(format!(
                    "Ruleset '{}' contains a blank complete option setting.",
                    ruleset.heading
                )));
            }
        }
    }

    if inspection
        .default_options_in_effect
        .iter()
        .any(|setting| setting.trim().is_empty())
    {
        return Err(ErrorOfCatalogueOfVariants::InvalidInspection(
            "The default list of options in effect contains a blank selection.".to_owned(),
        ));
    }

    Ok(())
}

fn cartesian_option_combinations(
    inspection: &DtoOfInspectionOfGame,
) -> Result<Vec<Vec<String>>, ErrorOfCatalogueOfVariants> {
    if inspection.categories_of_options.is_empty() {
        // The Cartesian product of zero categories is one empty combination.
        return Ok(vec![Vec::new()]);
    }

    let mut combinations = vec![Vec::new()];
    let mut categories = inspection.categories_of_options.iter().collect::<Vec<_>>();
    categories.sort_by_key(|category| category.index_of_declaration);

    for category in categories {
        let expanded_count = combinations
            .len()
            .checked_mul(category.choices.len())
            .ok_or(ErrorOfCatalogueOfVariants::OverflowOfCandidateSpaceSize)?;
        if u32::try_from(expanded_count).is_err() {
            return Err(ErrorOfCatalogueOfVariants::OverflowOfCandidateSpaceSize);
        }
        let mut expanded = Vec::new();
        expanded
            .try_reserve_exact(expanded_count)
            .map_err(|error| {
                ErrorOfCatalogueOfVariants::FailureOfAllocationOfCandidateSpace(error.to_string())
            })?;

        for prefix in &combinations {
            for choice in &category.choices {
                let mut combination = prefix.clone();
                combination.push(choice.selection.clone());
                expanded.push(combination);
            }
        }

        combinations = expanded;
    }

    Ok(combinations)
}

fn insert_candidate(
    candidates: &mut Vec<CandidateForCompilation>,
    indices_of_candidates_by_configuration: &mut HashMap<String, usize>,
    settings_of_options: Vec<String>,
    origin: OriginOfVariant,
) -> Result<(), ErrorOfCatalogueOfVariants> {
    let key_of_requested_configuration = key_of_configuration(&settings_of_options);
    if let Some(index_of_candidate) = indices_of_candidates_by_configuration
        .get(&key_of_requested_configuration)
        .copied()
    {
        candidates[index_of_candidate].add_origin(origin);
        return Ok(());
    }

    let count_of_candidates = candidates
        .len()
        .checked_add(1)
        .ok_or(ErrorOfCatalogueOfVariants::OverflowOfCandidateSpaceSize)?;
    if u32::try_from(count_of_candidates).is_err() {
        return Err(ErrorOfCatalogueOfVariants::OverflowOfCandidateSpaceSize);
    }

    candidates.try_reserve(1).map_err(|error| {
        ErrorOfCatalogueOfVariants::FailureOfAllocationOfCandidateSpace(error.to_string())
    })?;
    indices_of_candidates_by_configuration
        .try_reserve(1)
        .map_err(|error| {
            ErrorOfCatalogueOfVariants::FailureOfAllocationOfCandidateSpace(error.to_string())
        })?;

    let index_of_candidate = candidates.len();
    candidates.push(CandidateForCompilation::new(settings_of_options, origin));
    indices_of_candidates_by_configuration
        .insert(key_of_requested_configuration, index_of_candidate);
    Ok(())
}

fn to_origin_index(value: usize, field: &'static str) -> Result<u32, ErrorOfCatalogueOfVariants> {
    u32::try_from(value)
        .map_err(|_| ErrorOfCatalogueOfVariants::IndexOfProvenanceOutOfRange { field })
}

/// An order-independent, length-prefixed key for comparing requested/in-effect settings.
pub(crate) fn key_of_configuration(settings_of_options: &[String]) -> String {
    let mut sorted_settings = settings_of_options.to_vec();
    sorted_settings.sort();

    let mut key = String::new();
    for setting in sorted_settings {
        key.push_str(&setting.len().to_string());
        key.push(':');
        key.push_str(&setting);
        key.push(';');
    }
    key
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::{generate_compilation_candidates, key_of_configuration};
    use crate::features::variants::{
        catalogue::{
            DtoOfCategoryOfOptions, DtoOfChoiceOfOption, DtoOfConfigurationOfRuleset,
            DtoOfInspectionOfGame, DtoOfMetadataOfGame, DtoOfRuleset, ErrorOfCatalogueOfVariants,
        },
        model::OriginOfVariant,
    };

    fn choice(selection: &str) -> DtoOfChoiceOfOption {
        DtoOfChoiceOfOption {
            tag: selection.to_owned(),
            headings_of_menu: vec![selection.to_owned()],
            selection: selection.to_owned(),
            description: None,
            priority: 0,
            arguments: Vec::new(),
        }
    }

    fn category(index: usize, heading: &str, selections: &[String]) -> DtoOfCategoryOfOptions {
        DtoOfCategoryOfOptions {
            index_of_declaration: index,
            heading: heading.to_owned(),
            tag: heading.to_owned(),
            tags_of_arguments: Vec::new(),
            choices: selections
                .iter()
                .map(|selection| choice(selection))
                .collect(),
        }
    }

    fn inspection(categories: Vec<DtoOfCategoryOfOptions>) -> DtoOfInspectionOfGame {
        DtoOfInspectionOfGame {
            metadata_of_game: DtoOfMetadataOfGame::default(),
            default_options_in_effect: Vec::new(),
            categories_of_options: categories,
            rulesets: Vec::new(),
        }
    }

    #[test]
    fn generates_the_expected_68_hex_cartesian_configurations() {
        let board_sizes = (3..=19)
            .map(|size| format!("Board Size/{size}x{size}"))
            .collect::<Vec<_>>();
        let inspection = inspection(vec![
            category(0, "Board Size", &board_sizes),
            category(
                1,
                "Swap Rules",
                &["Swap Rules/On".to_owned(), "Swap Rules/Off".to_owned()],
            ),
            category(
                2,
                "End Rules",
                &[
                    "End Rules/Standard".to_owned(),
                    "End Rules/Misere".to_owned(),
                ],
            ),
        ]);

        let candidates = generate_compilation_candidates(&inspection).unwrap();
        assert_eq!(candidates.len(), 68);
        assert_eq!(candidates[0].settings_of_options.len(), 3);
        assert!(matches!(
            &candidates[0].origins[0],
            OriginOfVariant::CartesianCombination {
                index_of_combination: 0
            }
        ));
    }

    #[test]
    fn adugo_end_rules_generate_both_expected_candidates() {
        let game = inspection(vec![category(
            0,
            "End Rules",
            &[
                "End Rules/Capture all the dogs".to_owned(),
                "End Rules/Capture at least five dogs".to_owned(),
            ],
        )]);

        let candidates = generate_compilation_candidates(&game).unwrap();
        assert_eq!(candidates.len(), 2);
        assert_eq!(
            candidates[0].settings_of_options,
            vec!["End Rules/Capture all the dogs".to_owned()]
        );
        assert_eq!(
            candidates[1].settings_of_options,
            vec!["End Rules/Capture at least five dogs".to_owned()]
        );
    }

    #[test]
    fn option_category_declaration_indices_define_cartesian_order() {
        let inspection = inspection(vec![
            category(1, "Board Size", &["Board Size/9x9".to_owned()]),
            category(0, "Players", &["Players/2".to_owned()]),
        ]);

        let candidates = generate_compilation_candidates(&inspection).unwrap();
        assert_eq!(
            candidates[0].settings_of_options,
            vec!["Players/2".to_owned(), "Board Size/9x9".to_owned()]
        );
    }

    #[test]
    fn zero_option_categories_still_produce_one_empty_candidate() {
        let inspection = inspection(Vec::new());
        let candidates = generate_compilation_candidates(&inspection).unwrap();
        assert_eq!(candidates.len(), 1);
        assert!(candidates[0].settings_of_options.is_empty());
        assert!(candidates[0].origins.iter().any(|origin| matches!(
            origin,
            OriginOfVariant::CartesianCombination {
                index_of_combination: 0
            }
        )));
        assert!(
            !candidates[0]
                .origins
                .contains(&OriginOfVariant::DefaultGame)
        );
    }

    #[test]
    fn deduplicates_cartesian_and_duplicate_ruleset_candidates_before_compilation() {
        let mut game = inspection(vec![category(
            0,
            "Start Rules",
            &[
                "Start Rules/13 Geese".to_owned(),
                "Start Rules/15 Geese".to_owned(),
                "Start Rules/17 Geese".to_owned(),
            ],
        )]);
        game.default_options_in_effect = vec!["Start Rules/13 Geese".to_owned()];
        game.rulesets = vec![
            ruleset(0, "Thirteen Geese", 0, vec!["Start Rules/13 Geese"]),
            ruleset(1, "Classic Geese", 0, vec!["Start Rules/13 Geese"]),
        ];

        let candidates = generate_compilation_candidates(&game).unwrap();
        assert_eq!(candidates.len(), 3);
        assert_eq!(candidates[0].origins.len(), 3);
        assert!(candidates[0].origins.iter().any(|origin| matches!(
            origin,
            OriginOfVariant::CartesianCombination {
                index_of_combination: 0
            }
        )));
        assert!(
            !candidates[0]
                .origins
                .contains(&OriginOfVariant::DefaultGame)
        );
        assert!(candidates[0].origins.contains(&OriginOfVariant::Ruleset {
            index_of_declaration: 0,
            index_of_configuration: 0,
            heading: "Thirteen Geese".to_owned(),
        }));
        assert!(candidates[0].origins.contains(&OriginOfVariant::Ruleset {
            index_of_declaration: 1,
            index_of_configuration: 0,
            heading: "Classic Geese".to_owned(),
        }));
    }

    #[test]
    fn ruleset_only_candidates_are_included_even_when_not_in_cartesian_choices() {
        let mut game = inspection(vec![category(
            0,
            "Start Rules",
            &["Start Rules/13 Geese".to_owned()],
        )]);
        game.default_options_in_effect = vec!["Start Rules/13 Geese".to_owned()];
        game.rulesets.push(ruleset(
            0,
            "Experimental Rules",
            0,
            vec!["Start Rules/99 Geese"],
        ));

        let candidates = generate_compilation_candidates(&game).unwrap();
        assert_eq!(candidates.len(), 2);
        assert_eq!(
            candidates[1].settings_of_options,
            vec!["Start Rules/99 Geese".to_owned()]
        );
    }

    #[test]
    fn configuration_key_is_order_independent_but_length_unambiguous() {
        let first = vec!["A/BC".to_owned(), "D/E".to_owned()];
        let second = vec!["D/E".to_owned(), "A/BC".to_owned()];
        let ambiguous_a = vec!["a".to_owned(), "bc".to_owned()];
        let ambiguous_b = vec!["ab".to_owned(), "c".to_owned()];

        assert_eq!(key_of_configuration(&first), key_of_configuration(&second));
        assert_ne!(
            key_of_configuration(&ambiguous_a),
            key_of_configuration(&ambiguous_b)
        );
    }

    #[test]
    fn rejects_ruleset_declaration_index_outside_the_specta_safe_range() {
        let Ok(out_of_range_index) = usize::try_from(u64::from(u32::MAX) + 1) else {
            return;
        };
        let mut game = inspection(Vec::new());
        game.rulesets.push(DtoOfRuleset {
            index_of_declaration: out_of_range_index,
            heading: "Large index".to_owned(),
            priority: 0,
            settings_of_options: Vec::new(),
            all_settings_of_options: Vec::new(),
            variations: BTreeMap::new(),
            configurations: vec![DtoOfConfigurationOfRuleset {
                index_of_configuration: 0,
                raw_settings_of_options: Vec::new(),
                complete_settings_of_options: Vec::new(),
            }],
        });

        assert!(matches!(
            generate_compilation_candidates(&game),
            Err(ErrorOfCatalogueOfVariants::IndexOfProvenanceOutOfRange {
                field: "ruleset declaration"
            })
        ));
    }

    #[test]
    fn rejects_ruleset_configuration_index_outside_the_specta_safe_range() {
        let Ok(out_of_range_index) = usize::try_from(u64::from(u32::MAX) + 1) else {
            return;
        };
        let mut game = inspection(Vec::new());
        game.rulesets.push(DtoOfRuleset {
            index_of_declaration: 0,
            heading: "Large configuration index".to_owned(),
            priority: 0,
            settings_of_options: Vec::new(),
            all_settings_of_options: Vec::new(),
            variations: BTreeMap::new(),
            configurations: vec![DtoOfConfigurationOfRuleset {
                index_of_configuration: out_of_range_index,
                raw_settings_of_options: Vec::new(),
                complete_settings_of_options: Vec::new(),
            }],
        });

        assert!(matches!(
            generate_compilation_candidates(&game),
            Err(ErrorOfCatalogueOfVariants::IndexOfProvenanceOutOfRange {
                field: "ruleset configuration"
            })
        ));
    }

    fn ruleset(
        index_of_declaration: usize,
        heading: &str,
        index_of_configuration: usize,
        settings: Vec<&str>,
    ) -> DtoOfRuleset {
        let settings = settings.into_iter().map(str::to_owned).collect::<Vec<_>>();
        DtoOfRuleset {
            index_of_declaration,
            heading: heading.to_owned(),
            priority: 0,
            settings_of_options: settings.clone(),
            all_settings_of_options: vec![settings.clone()],
            variations: BTreeMap::new(),
            configurations: vec![DtoOfConfigurationOfRuleset {
                index_of_configuration,
                raw_settings_of_options: settings.clone(),
                complete_settings_of_options: settings,
            }],
        }
    }
}
