use std::collections::{HashMap, HashSet};

use super::{dto::GameInspectionDto, errors::ErrorOfVariantCatalogue};
use crate::features::variants::model::VariantOrigin;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CompilationCandidate {
    pub option_settings: Vec<String>,
    pub origins: Vec<VariantOrigin>,
}

impl CompilationCandidate {
    fn new(option_settings: Vec<String>, origin: VariantOrigin) -> Self {
        Self {
            option_settings,
            origins: vec![origin],
        }
    }

    fn add_origin(&mut self, origin: VariantOrigin) {
        if !self.origins.contains(&origin) {
            self.origins.push(origin);
            self.origins.sort_by_key(VariantOrigin::precedence_key);
        }
    }
}

/// Builds Cartesian and ruleset candidates, deduplicating identical requested
/// option lists while retaining every origin that produced each candidate.
pub fn generate_compilation_candidates(
    inspection: &GameInspectionDto,
) -> Result<Vec<CompilationCandidate>, ErrorOfVariantCatalogue> {
    validate_inspection(inspection)?;

    let mut candidates = Vec::new();
    let mut candidate_indices_by_configuration = HashMap::new();
    let cartesian_combinations = cartesian_option_combinations(inspection)?;
    for (combination_index, option_settings) in cartesian_combinations.into_iter().enumerate() {
        let combination_index = to_origin_index(combination_index, "Cartesian combination")?;
        insert_candidate(
            &mut candidates,
            &mut candidate_indices_by_configuration,
            option_settings,
            VariantOrigin::CartesianCombination { combination_index },
        )?;
    }

    let mut rulesets = inspection.rulesets.iter().collect::<Vec<_>>();
    rulesets.sort_by_key(|ruleset| ruleset.declaration_index);

    for ruleset in rulesets {
        let ruleset_declaration_index =
            to_origin_index(ruleset.declaration_index, "ruleset declaration")?;
        let mut configurations = ruleset.configurations.iter().collect::<Vec<_>>();
        configurations.sort_by_key(|configuration| configuration.configuration_index);

        for configuration in configurations {
            let configuration_index =
                to_origin_index(configuration.configuration_index, "ruleset configuration")?;
            insert_candidate(
                &mut candidates,
                &mut candidate_indices_by_configuration,
                configuration.complete_option_settings.clone(),
                VariantOrigin::Ruleset {
                    ruleset_declaration_index,
                    configuration_index,
                    heading: ruleset.heading.clone(),
                },
            )?;
        }
    }

    for candidate in &mut candidates {
        candidate.origins.sort_by_key(VariantOrigin::precedence_key);
    }

    Ok(candidates)
}

fn validate_inspection(inspection: &GameInspectionDto) -> Result<(), ErrorOfVariantCatalogue> {
    let mut category_indices = HashSet::new();
    for category in &inspection.option_categories {
        if !category_indices.insert(category.declaration_index) {
            return Err(ErrorOfVariantCatalogue::InvalidInspection(format!(
                "Option category declaration index {} is duplicated.",
                category.declaration_index
            )));
        }
        if category.heading.trim().is_empty() {
            return Err(ErrorOfVariantCatalogue::InvalidInspection(format!(
                "Option category at declaration index {} has an empty heading.",
                category.declaration_index
            )));
        }

        if category.choices.is_empty() {
            return Err(ErrorOfVariantCatalogue::InvalidInspection(format!(
                "Option category '{}' has no choices; the Cartesian product cannot be generated.",
                category.heading
            )));
        }

        for choice in &category.choices {
            if choice.selection.trim().is_empty() {
                return Err(ErrorOfVariantCatalogue::InvalidInspection(format!(
                    "Option category '{}' contains a choice with an empty Ludii selection string.",
                    category.heading
                )));
            }
        }
    }

    let mut ruleset_indices = HashSet::new();
    for ruleset in &inspection.rulesets {
        if !ruleset_indices.insert(ruleset.declaration_index) {
            return Err(ErrorOfVariantCatalogue::InvalidInspection(format!(
                "Ruleset declaration index {} is duplicated.",
                ruleset.declaration_index
            )));
        }

        if ruleset.heading.trim().is_empty() {
            return Err(ErrorOfVariantCatalogue::InvalidInspection(format!(
                "Ruleset at declaration index {} has an empty heading.",
                ruleset.declaration_index
            )));
        }

        let mut configuration_indices = HashSet::new();
        for configuration in &ruleset.configurations {
            if !configuration_indices.insert(configuration.configuration_index) {
                return Err(ErrorOfVariantCatalogue::InvalidInspection(format!(
                    "Ruleset '{}' contains duplicate configuration index {}.",
                    ruleset.heading, configuration.configuration_index
                )));
            }

            if configuration
                .complete_option_settings
                .iter()
                .any(|setting| setting.trim().is_empty())
            {
                return Err(ErrorOfVariantCatalogue::InvalidInspection(format!(
                    "Ruleset '{}' contains a blank complete option setting.",
                    ruleset.heading
                )));
            }
        }
    }

    if inspection
        .default_effective_options
        .iter()
        .any(|setting| setting.trim().is_empty())
    {
        return Err(ErrorOfVariantCatalogue::InvalidInspection(
            "The default effective option list contains a blank selection.".to_owned(),
        ));
    }

    Ok(())
}

fn cartesian_option_combinations(
    inspection: &GameInspectionDto,
) -> Result<Vec<Vec<String>>, ErrorOfVariantCatalogue> {
    if inspection.option_categories.is_empty() {
        // The Cartesian product of zero categories is one empty combination.
        return Ok(vec![Vec::new()]);
    }

    let mut combinations = vec![Vec::new()];
    let mut categories = inspection.option_categories.iter().collect::<Vec<_>>();
    categories.sort_by_key(|category| category.declaration_index);

    for category in categories {
        let expanded_count = combinations
            .len()
            .checked_mul(category.choices.len())
            .ok_or(ErrorOfVariantCatalogue::CandidateSpaceSizeOverflow)?;
        if u32::try_from(expanded_count).is_err() {
            return Err(ErrorOfVariantCatalogue::CandidateSpaceSizeOverflow);
        }
        let mut expanded = Vec::new();
        expanded
            .try_reserve_exact(expanded_count)
            .map_err(|error| {
                ErrorOfVariantCatalogue::CandidateSpaceAllocationFailed(error.to_string())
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
    candidates: &mut Vec<CompilationCandidate>,
    candidate_indices_by_configuration: &mut HashMap<String, usize>,
    option_settings: Vec<String>,
    origin: VariantOrigin,
) -> Result<(), ErrorOfVariantCatalogue> {
    let configuration_key = configuration_key(&option_settings);
    if let Some(candidate_index) = candidate_indices_by_configuration
        .get(&configuration_key)
        .copied()
    {
        candidates[candidate_index].add_origin(origin);
        return Ok(());
    }

    let candidate_count = candidates
        .len()
        .checked_add(1)
        .ok_or(ErrorOfVariantCatalogue::CandidateSpaceSizeOverflow)?;
    if u32::try_from(candidate_count).is_err() {
        return Err(ErrorOfVariantCatalogue::CandidateSpaceSizeOverflow);
    }

    candidates.try_reserve(1).map_err(|error| {
        ErrorOfVariantCatalogue::CandidateSpaceAllocationFailed(error.to_string())
    })?;
    candidate_indices_by_configuration
        .try_reserve(1)
        .map_err(|error| {
            ErrorOfVariantCatalogue::CandidateSpaceAllocationFailed(error.to_string())
        })?;

    let candidate_index = candidates.len();
    candidates.push(CompilationCandidate::new(option_settings, origin));
    candidate_indices_by_configuration.insert(configuration_key, candidate_index);
    Ok(())
}

fn to_origin_index(value: usize, field: &'static str) -> Result<u32, ErrorOfVariantCatalogue> {
    u32::try_from(value).map_err(|_| ErrorOfVariantCatalogue::ProvenanceIndexOutOfRange { field })
}

/// An order-independent, length-prefixed key for comparing requested/effective settings.
pub(crate) fn configuration_key(option_settings: &[String]) -> String {
    let mut sorted_settings = option_settings.to_vec();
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

    use super::{configuration_key, generate_compilation_candidates};
    use crate::features::variants::{
        catalogue::{
            ErrorOfVariantCatalogue, GameInspectionDto, GameMetadataDto, OptionCategoryDto,
            OptionChoiceDto, RulesetConfigurationDto, RulesetDto,
        },
        model::VariantOrigin,
    };

    fn choice(selection: &str) -> OptionChoiceDto {
        OptionChoiceDto {
            tag: selection.to_owned(),
            menu_headings: vec![selection.to_owned()],
            selection: selection.to_owned(),
            description: None,
            priority: 0,
            arguments: Vec::new(),
        }
    }

    fn category(index: usize, heading: &str, selections: &[String]) -> OptionCategoryDto {
        OptionCategoryDto {
            declaration_index: index,
            heading: heading.to_owned(),
            tag: heading.to_owned(),
            arg_tags: Vec::new(),
            choices: selections
                .iter()
                .map(|selection| choice(selection))
                .collect(),
        }
    }

    fn inspection(categories: Vec<OptionCategoryDto>) -> GameInspectionDto {
        GameInspectionDto {
            game_metadata: GameMetadataDto::default(),
            default_effective_options: Vec::new(),
            option_categories: categories,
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
        assert_eq!(candidates[0].option_settings.len(), 3);
        assert!(matches!(
            &candidates[0].origins[0],
            VariantOrigin::CartesianCombination {
                combination_index: 0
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
            candidates[0].option_settings,
            vec!["End Rules/Capture all the dogs".to_owned()]
        );
        assert_eq!(
            candidates[1].option_settings,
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
            candidates[0].option_settings,
            vec!["Players/2".to_owned(), "Board Size/9x9".to_owned()]
        );
    }

    #[test]
    fn zero_option_categories_still_produce_one_empty_candidate() {
        let inspection = inspection(Vec::new());
        let candidates = generate_compilation_candidates(&inspection).unwrap();
        assert_eq!(candidates.len(), 1);
        assert!(candidates[0].option_settings.is_empty());
        assert!(candidates[0].origins.iter().any(|origin| matches!(
            origin,
            VariantOrigin::CartesianCombination {
                combination_index: 0
            }
        )));
        assert!(!candidates[0].origins.contains(&VariantOrigin::DefaultGame));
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
        game.default_effective_options = vec!["Start Rules/13 Geese".to_owned()];
        game.rulesets = vec![
            ruleset(0, "Thirteen Geese", 0, vec!["Start Rules/13 Geese"]),
            ruleset(1, "Classic Geese", 0, vec!["Start Rules/13 Geese"]),
        ];

        let candidates = generate_compilation_candidates(&game).unwrap();
        assert_eq!(candidates.len(), 3);
        assert_eq!(candidates[0].origins.len(), 3);
        assert!(candidates[0].origins.iter().any(|origin| matches!(
            origin,
            VariantOrigin::CartesianCombination {
                combination_index: 0
            }
        )));
        assert!(!candidates[0].origins.contains(&VariantOrigin::DefaultGame));
        assert!(candidates[0].origins.contains(&VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: "Thirteen Geese".to_owned(),
        }));
        assert!(candidates[0].origins.contains(&VariantOrigin::Ruleset {
            ruleset_declaration_index: 1,
            configuration_index: 0,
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
        game.default_effective_options = vec!["Start Rules/13 Geese".to_owned()];
        game.rulesets.push(ruleset(
            0,
            "Experimental Rules",
            0,
            vec!["Start Rules/99 Geese"],
        ));

        let candidates = generate_compilation_candidates(&game).unwrap();
        assert_eq!(candidates.len(), 2);
        assert_eq!(
            candidates[1].option_settings,
            vec!["Start Rules/99 Geese".to_owned()]
        );
    }

    #[test]
    fn configuration_key_is_order_independent_but_length_unambiguous() {
        let first = vec!["A/BC".to_owned(), "D/E".to_owned()];
        let second = vec!["D/E".to_owned(), "A/BC".to_owned()];
        let ambiguous_a = vec!["a".to_owned(), "bc".to_owned()];
        let ambiguous_b = vec!["ab".to_owned(), "c".to_owned()];

        assert_eq!(configuration_key(&first), configuration_key(&second));
        assert_ne!(
            configuration_key(&ambiguous_a),
            configuration_key(&ambiguous_b)
        );
    }

    #[test]
    fn rejects_ruleset_declaration_indexes_outside_the_specta_safe_range() {
        let Ok(out_of_range_index) = usize::try_from(u64::from(u32::MAX) + 1) else {
            return;
        };
        let mut game = inspection(Vec::new());
        game.rulesets.push(RulesetDto {
            declaration_index: out_of_range_index,
            heading: "Large index".to_owned(),
            priority: 0,
            option_settings: Vec::new(),
            all_option_settings: Vec::new(),
            variations: BTreeMap::new(),
            configurations: vec![RulesetConfigurationDto {
                configuration_index: 0,
                raw_option_settings: Vec::new(),
                complete_option_settings: Vec::new(),
            }],
        });

        assert!(matches!(
            generate_compilation_candidates(&game),
            Err(ErrorOfVariantCatalogue::ProvenanceIndexOutOfRange {
                field: "ruleset declaration"
            })
        ));
    }

    #[test]
    fn rejects_ruleset_configuration_indexes_outside_the_specta_safe_range() {
        let Ok(out_of_range_index) = usize::try_from(u64::from(u32::MAX) + 1) else {
            return;
        };
        let mut game = inspection(Vec::new());
        game.rulesets.push(RulesetDto {
            declaration_index: 0,
            heading: "Large configuration index".to_owned(),
            priority: 0,
            option_settings: Vec::new(),
            all_option_settings: Vec::new(),
            variations: BTreeMap::new(),
            configurations: vec![RulesetConfigurationDto {
                configuration_index: out_of_range_index,
                raw_option_settings: Vec::new(),
                complete_option_settings: Vec::new(),
            }],
        });

        assert!(matches!(
            generate_compilation_candidates(&game),
            Err(ErrorOfVariantCatalogue::ProvenanceIndexOutOfRange {
                field: "ruleset configuration"
            })
        ));
    }

    fn ruleset(
        declaration_index: usize,
        heading: &str,
        configuration_index: usize,
        settings: Vec<&str>,
    ) -> RulesetDto {
        let settings = settings.into_iter().map(str::to_owned).collect::<Vec<_>>();
        RulesetDto {
            declaration_index,
            heading: heading.to_owned(),
            priority: 0,
            option_settings: settings.clone(),
            all_option_settings: vec![settings.clone()],
            variations: BTreeMap::new(),
            configurations: vec![RulesetConfigurationDto {
                configuration_index,
                raw_option_settings: settings.clone(),
                complete_option_settings: settings,
            }],
        }
    }
}
