use std::collections::{HashMap, HashSet};

use unicode_segmentation::UnicodeSegmentation;

use crate::{
    features::variants::{model::VariantOrigin, validation::truncate_suggested_name},
    shared::domain::text::grapheme_count,
};

use super::{
    candidates::configuration_key,
    dto::{GameInspectionDto, RulesetDto},
};

/// Creates the initial user-facing name for one successfully compiled Variant.
///
/// The earliest declared ruleset origin wins over the default origin for
/// naming purposes. The default origin still controls primary provenance and
/// initial activation independently.
pub(super) fn initial_variant_name(
    origins: &[VariantOrigin],
    effective_options: &[String],
    inspection: &GameInspectionDto,
) -> String {
    initial_variant_name_with_disambiguation(origins, effective_options, inspection, false)
}

fn initial_variant_name_with_disambiguation(
    origins: &[VariantOrigin],
    effective_options: &[String],
    inspection: &GameInspectionDto,
    force_disambiguation: bool,
) -> String {
    if let Some((ruleset_declaration_index, _configuration_index, heading)) =
        earliest_ruleset_origin(origins)
    {
        let ruleset = inspection
            .rulesets
            .iter()
            .find(|ruleset| ruleset.declaration_index == ruleset_declaration_index);
        let should_append_summary =
            force_disambiguation || ruleset.is_some_and(has_multiple_distinct_configurations);

        if should_append_summary {
            let summary = ruleset
                .map(|ruleset| variation_option_summary(ruleset, effective_options, inspection))
                .filter(|summary| !summary.is_empty())
                .unwrap_or_else(|| option_summary(effective_options, inspection));

            if !summary.is_empty() {
                return append_name_suffix(heading, &summary);
            }
        }

        // Configuration index participates in earliest-origin selection, even
        // when the chosen ruleset has only one distinct configuration.
        return truncate_suggested_name(heading);
    }

    if origins
        .iter()
        .any(|origin| matches!(origin, VariantOrigin::DefaultGame))
    {
        return "Default".to_owned();
    }

    let summary = option_summary(effective_options, inspection);
    if summary.is_empty() {
        return "Variant".to_owned();
    }

    truncate_suggested_name(&summary)
}

/// Ensures the initially generated names are distinct within one Prototype.
///
/// Name collisions are possible when separate ruleset declarations reuse the
/// same heading, or when generated summaries truncate to the same 40 graphemes.
/// In those cases, append effective-option information before falling back to
/// a deterministic numeric suffix.
pub(super) fn make_initial_names_unique(
    names: &mut [String],
    origins: &[&[VariantOrigin]],
    effective_options: &[&[String]],
    inspection: &GameInspectionDto,
) {
    debug_assert_eq!(names.len(), origins.len());
    debug_assert_eq!(names.len(), effective_options.len());

    let mut name_counts = HashMap::<String, usize>::new();
    for name in names.iter() {
        *name_counts.entry(name_key(name)).or_default() += 1;
    }

    for index in 0..names.len() {
        let key = name_key(&names[index]);
        if name_counts.get(&key).copied().unwrap_or_default() > 1 {
            names[index] = initial_variant_name_with_disambiguation(
                origins[index],
                effective_options[index],
                inspection,
                true,
            );
        }
    }

    let mut post_variation_counts = HashMap::<String, usize>::new();
    for name in names.iter() {
        *post_variation_counts.entry(name_key(name)).or_default() += 1;
    }

    for index in 0..names.len() {
        if post_variation_counts
            .get(&name_key(&names[index]))
            .copied()
            .unwrap_or_default()
            > 1
        {
            let additional_summary = additional_disambiguation_summary(
                origins[index],
                effective_options[index],
                inspection,
            );
            if !additional_summary.is_empty() {
                names[index] = append_name_suffix(&names[index], &additional_summary);
            }
        }
    }

    let mut used_names = HashSet::<String>::new();
    for name in names.iter_mut() {
        let base_name = name.clone();
        let mut candidate = base_name.clone();
        let mut suffix_index = 2usize;

        while !used_names.insert(name_key(&candidate)) {
            candidate = append_name_suffix(&base_name, &suffix_index.to_string());
            suffix_index = suffix_index.saturating_add(1);
        }

        *name = candidate;
    }
}

fn earliest_ruleset_origin(origins: &[VariantOrigin]) -> Option<(usize, usize, &str)> {
    origins
        .iter()
        .filter_map(|origin| match origin {
            VariantOrigin::Ruleset {
                ruleset_declaration_index,
                configuration_index,
                heading,
            } => Some((
                *ruleset_declaration_index,
                *configuration_index,
                heading.as_str(),
            )),
            VariantOrigin::DefaultGame | VariantOrigin::CartesianCombination { .. } => None,
        })
        .min_by_key(|(ruleset_index, configuration_index, _)| {
            (*ruleset_index, *configuration_index)
        })
}

fn has_multiple_distinct_configurations(ruleset: &RulesetDto) -> bool {
    let unique_configurations = ruleset
        .configurations
        .iter()
        .map(|configuration| configuration_key(&configuration.complete_option_settings))
        .collect::<HashSet<_>>();

    unique_configurations.len() > 1
}

/// Summarizes only the settings that belong to the ruleset's variation
/// dimensions. Fixed settings are deliberately omitted unless no varying
/// setting can be recovered from the compiled effective options.
fn variation_option_summary(
    ruleset: &RulesetDto,
    effective_options: &[String],
    inspection: &GameInspectionDto,
) -> String {
    let varying_categories = ruleset.variations.keys().collect::<HashSet<_>>();
    if varying_categories.is_empty() {
        return String::new();
    }

    ordered_settings(effective_options, inspection)
        .into_iter()
        .filter_map(|setting| {
            let category_key = setting.category_key?;
            if !varying_categories
                .iter()
                .any(|variation_category| variation_category.as_str() == category_key)
            {
                return None;
            }

            Some(format!("{}: {}", setting.category_label, setting.value?))
        })
        .collect::<Vec<_>>()
        .join(" · ")
}

fn additional_disambiguation_summary(
    origins: &[VariantOrigin],
    effective_options: &[String],
    inspection: &GameInspectionDto,
) -> String {
    if let Some((ruleset_declaration_index, _, _)) = earliest_ruleset_origin(origins) {
        let Some(ruleset) = inspection
            .rulesets
            .iter()
            .find(|ruleset| ruleset.declaration_index == ruleset_declaration_index)
        else {
            // The forced initial name already includes every effective option.
            return String::new();
        };

        let variation_summary = variation_option_summary(ruleset, effective_options, inspection);
        if variation_summary.is_empty() {
            // The forced initial name fell back to the complete option summary.
            return String::new();
        }

        let varying_categories = ruleset.variations.keys().collect::<HashSet<_>>();
        return ordered_settings(effective_options, inspection)
            .into_iter()
            .filter(|setting| match setting.category_key {
                Some(category_key) => !varying_categories
                    .iter()
                    .any(|variation_category| variation_category.as_str() == category_key),
                None => true,
            })
            .map(|setting| match (setting.category_key, setting.value) {
                (Some(_), Some(value)) => format!("{}: {value}", setting.category_label),
                _ => setting.raw.to_owned(),
            })
            .collect::<Vec<_>>()
            .join(" · ");
    }

    if origins
        .iter()
        .any(|origin| matches!(origin, VariantOrigin::DefaultGame))
    {
        return option_summary(effective_options, inspection);
    }

    // Cartesian-only initial names already contain all effective options.
    String::new()
}

fn option_summary(effective_options: &[String], inspection: &GameInspectionDto) -> String {
    ordered_settings(effective_options, inspection)
        .into_iter()
        .map(|setting| match (setting.category_key, setting.value) {
            (Some(_), Some(value)) => format!("{}: {value}", setting.category_label),
            _ => setting.raw.to_owned(),
        })
        .collect::<Vec<_>>()
        .join(" · ")
}

struct DisplaySetting<'a> {
    raw: &'a str,
    category_key: Option<&'a str>,
    category_label: &'a str,
    value: Option<&'a str>,
}

fn ordered_settings<'a>(
    effective_options: &'a [String],
    inspection: &'a GameInspectionDto,
) -> Vec<DisplaySetting<'a>> {
    let category_order = inspection
        .option_categories
        .iter()
        .map(|category| {
            (
                category.tag.as_str(),
                category.heading.as_str(),
                category.declaration_index,
            )
        })
        .collect::<Vec<_>>();

    let mut settings = effective_options
        .iter()
        .enumerate()
        .map(|(original_index, raw)| {
            let (category_key, value) = raw
                .split_once('/')
                .map_or((None, None), |(category, value)| {
                    (Some(category), Some(value))
                });
            let category = category_key.and_then(|key| {
                category_order
                    .iter()
                    .find(|(tag, heading, _)| *tag == key || *heading == key)
            });

            let category_label = category
                .map(|(_, heading, _)| *heading)
                .or(category_key)
                .unwrap_or(raw);
            let declaration_order = category
                .map(|(_, _, declaration_index)| *declaration_index)
                .unwrap_or(usize::MAX);

            (
                declaration_order,
                category_key.unwrap_or(raw),
                value.unwrap_or(""),
                original_index,
                DisplaySetting {
                    raw,
                    category_key,
                    category_label,
                    value,
                },
            )
        })
        .collect::<Vec<_>>();

    settings.sort_by(|left, right| {
        (left.0, left.1, left.2, left.3).cmp(&(right.0, right.1, right.2, right.3))
    });

    settings
        .into_iter()
        .map(|(_, _, _, _, setting)| setting)
        .collect()
}

fn name_key(name: &str) -> String {
    name.trim().to_lowercase()
}

fn append_name_suffix(name: &str, suffix: &str) -> String {
    let maximum_graphemes = crate::features::variants::rules::RULES_OF_VARIANT
        .name
        .max_graphemes;
    let separator = " · ";
    let suffix = suffix.trim();

    if suffix.is_empty() {
        return truncate_suggested_name(name);
    }

    let suffix_budget = maximum_graphemes.saturating_sub(grapheme_count(separator) + 1);
    let displayed_suffix = truncate_to_graphemes(suffix, suffix_budget);
    let suffix_segment = format!("{separator}{displayed_suffix}");
    let base_budget = maximum_graphemes.saturating_sub(grapheme_count(&suffix_segment));
    let displayed_base = truncate_to_graphemes(name.trim(), base_budget);

    let combined = format!("{displayed_base}{suffix_segment}");
    truncate_suggested_name(&combined)
}

fn truncate_to_graphemes(value: &str, maximum_graphemes: usize) -> String {
    if grapheme_count(value) <= maximum_graphemes {
        return value.to_owned();
    }

    if maximum_graphemes == 0 {
        return String::new();
    }

    let prefix = value
        .graphemes(true)
        .take(maximum_graphemes.saturating_sub(1))
        .collect::<String>();
    format!("{prefix}…")
}

#[cfg(test)]
mod tests {
    use crate::features::variants::{
        catalogue::{
            GameInspectionDto, GameMetadataDto, OptionCategoryDto, RulesetConfigurationDto,
            RulesetDto,
        },
        model::VariantOrigin,
    };

    use super::{grapheme_count, initial_variant_name, make_initial_names_unique};

    fn option_category(declaration_index: usize, heading: &str, tag: &str) -> OptionCategoryDto {
        OptionCategoryDto {
            declaration_index,
            heading: heading.to_owned(),
            tag: tag.to_owned(),
            arg_tags: Vec::new(),
            choices: Vec::new(),
        }
    }

    fn ruleset(
        declaration_index: usize,
        heading: &str,
        configurations: &[&[&str]],
        variations: &[(&str, &[&str])],
    ) -> RulesetDto {
        RulesetDto {
            declaration_index,
            heading: heading.to_owned(),
            priority: 0,
            option_settings: configurations
                .first()
                .map(|settings| {
                    settings
                        .iter()
                        .map(|setting| (*setting).to_owned())
                        .collect()
                })
                .unwrap_or_default(),
            all_option_settings: configurations
                .iter()
                .map(|settings| {
                    settings
                        .iter()
                        .map(|setting| (*setting).to_owned())
                        .collect()
                })
                .collect(),
            variations: variations
                .iter()
                .map(|(category, values)| {
                    (
                        (*category).to_owned(),
                        values.iter().map(|value| (*value).to_owned()).collect(),
                    )
                })
                .collect(),
            configurations: configurations
                .iter()
                .enumerate()
                .map(|(configuration_index, settings)| RulesetConfigurationDto {
                    configuration_index,
                    raw_option_settings: settings
                        .iter()
                        .map(|setting| (*setting).to_owned())
                        .collect(),
                    complete_option_settings: settings
                        .iter()
                        .map(|setting| (*setting).to_owned())
                        .collect(),
                })
                .collect(),
        }
    }

    fn inspection(rulesets: Vec<RulesetDto>) -> GameInspectionDto {
        GameInspectionDto {
            game_metadata: GameMetadataDto::default(),
            default_effective_options: Vec::new(),
            option_categories: vec![
                option_category(0, "Board Size", "Board Size"),
                option_category(1, "Players", "Players"),
                option_category(2, "Start Rules", "Start Rules"),
            ],
            rulesets,
        }
    }

    #[test]
    fn named_ruleset_is_used_even_when_default_is_the_primary_origin() {
        let inspection = inspection(vec![ruleset(
            0,
            "Classic Rules",
            &[&["Players/2"], &["Players/3"]],
            &[("Players", &["2", "3"])],
        )]);
        let origins = vec![
            VariantOrigin::DefaultGame,
            VariantOrigin::Ruleset {
                ruleset_declaration_index: 0,
                configuration_index: 0,
                heading: "Classic Rules".to_owned(),
            },
        ];

        assert_eq!(
            initial_variant_name(&origins, &["Players/2".to_owned()], &inspection),
            "Classic Rules · Players: 2"
        );
    }

    #[test]
    fn earliest_declared_ruleset_heading_wins_regardless_of_origin_order() {
        let inspection = inspection(vec![
            ruleset(0, "Game Author's Rules", &[&["Players/2"]], &[]),
            ruleset(4, "Later Rules", &[&["Players/2"]], &[]),
        ]);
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
                ruleset_declaration_index: 0,
                configuration_index: 0,
                heading: "Game Author's Rules".to_owned(),
            },
            VariantOrigin::DefaultGame,
        ];

        assert_eq!(
            initial_variant_name(&origins, &["Players/2".to_owned()], &inspection),
            "Game Author's Rules"
        );
    }

    #[test]
    fn one_configuration_ruleset_uses_its_heading_without_a_suffix() {
        let inspection = inspection(vec![ruleset(
            0,
            "Tournament Rules",
            &[&["Players/2"]],
            &[("Players", &["2"])],
        )]);
        let origins = vec![VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: "Tournament Rules".to_owned(),
        }];

        assert_eq!(
            initial_variant_name(&origins, &["Players/2".to_owned()], &inspection),
            "Tournament Rules"
        );
    }

    #[test]
    fn multiple_configuration_ruleset_names_only_the_varying_options() {
        let inspection = inspection(vec![ruleset(
            0,
            "Classic Rules",
            &[
                &["Players/2", "Board Size/9x9"],
                &["Players/3", "Board Size/9x9"],
            ],
            &[("Players", &["2", "3"])],
        )]);
        let origins = vec![VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 1,
            heading: "Classic Rules".to_owned(),
        }];

        assert_eq!(
            initial_variant_name(
                &origins,
                &["Board Size/9x9".to_owned(), "Players/3".to_owned(),],
                &inspection,
            ),
            "Classic Rules · Players: 3"
        );
    }

    #[test]
    fn variation_summary_follows_option_declaration_order_not_map_order() {
        let inspection = inspection(vec![ruleset(
            0,
            "Expanded Rules",
            &[
                &["Start Rules/A", "Players/2"],
                &["Start Rules/B", "Players/3"],
            ],
            &[("Start Rules", &["A", "B"]), ("Players", &["2", "3"])],
        )]);
        let origins = vec![VariantOrigin::Ruleset {
            ruleset_declaration_index: 0,
            configuration_index: 0,
            heading: "Expanded Rules".to_owned(),
        }];

        assert_eq!(
            initial_variant_name(
                &origins,
                &["Players/2".to_owned(), "Start Rules/A".to_owned(),],
                &inspection,
            ),
            "Expanded Rules · Players: 2 · Start Rules: A"
        );
    }

    #[test]
    fn duplicate_ruleset_headings_are_disambiguated_by_effective_options() {
        let inspection = inspection(vec![
            ruleset(0, "Standard Rules", &[&["Players/2"]], &[]),
            ruleset(1, "Standard Rules", &[&["Players/3"]], &[]),
        ]);
        let mut names = vec![
            initial_variant_name(
                &[VariantOrigin::Ruleset {
                    ruleset_declaration_index: 0,
                    configuration_index: 0,
                    heading: "Standard Rules".to_owned(),
                }],
                &["Players/2".to_owned()],
                &inspection,
            ),
            initial_variant_name(
                &[VariantOrigin::Ruleset {
                    ruleset_declaration_index: 1,
                    configuration_index: 0,
                    heading: "Standard Rules".to_owned(),
                }],
                &["Players/3".to_owned()],
                &inspection,
            ),
        ];
        let origins = [
            vec![VariantOrigin::Ruleset {
                ruleset_declaration_index: 0,
                configuration_index: 0,
                heading: "Standard Rules".to_owned(),
            }],
            vec![VariantOrigin::Ruleset {
                ruleset_declaration_index: 1,
                configuration_index: 0,
                heading: "Standard Rules".to_owned(),
            }],
        ];
        let options = [vec!["Players/2".to_owned()], vec!["Players/3".to_owned()]];

        let origin_slices = origins.iter().map(Vec::as_slice).collect::<Vec<_>>();
        let option_slices = options.iter().map(Vec::as_slice).collect::<Vec<_>>();
        make_initial_names_unique(&mut names, &origin_slices, &option_slices, &inspection);

        assert_eq!(
            names,
            vec![
                "Standard Rules · Players: 2".to_owned(),
                "Standard Rules · Players: 3".to_owned(),
            ]
        );
    }

    #[test]
    fn duplicate_variation_names_fall_back_to_full_effective_options() {
        let inspection = inspection(vec![
            ruleset(
                0,
                "Classic Rules",
                &[
                    &["Players/2", "Board Size/9x9"],
                    &["Players/3", "Board Size/9x9"],
                ],
                &[("Players", &["2", "3"])],
            ),
            ruleset(
                1,
                "Classic Rules",
                &[
                    &["Players/2", "Board Size/11x11"],
                    &["Players/3", "Board Size/11x11"],
                ],
                &[("Players", &["2", "3"])],
            ),
        ]);
        let origins = [
            vec![VariantOrigin::Ruleset {
                ruleset_declaration_index: 0,
                configuration_index: 0,
                heading: "Classic Rules".to_owned(),
            }],
            vec![VariantOrigin::Ruleset {
                ruleset_declaration_index: 1,
                configuration_index: 0,
                heading: "Classic Rules".to_owned(),
            }],
        ];
        let options = [
            vec!["Players/2".to_owned(), "Board Size/9x9".to_owned()],
            vec!["Players/2".to_owned(), "Board Size/11x11".to_owned()],
        ];
        let mut names = vec![
            initial_variant_name(&origins[0], &options[0], &inspection),
            initial_variant_name(&origins[1], &options[1], &inspection),
        ];

        let origin_slices = origins.iter().map(Vec::as_slice).collect::<Vec<_>>();
        let option_slices = options.iter().map(Vec::as_slice).collect::<Vec<_>>();
        make_initial_names_unique(&mut names, &origin_slices, &option_slices, &inspection);

        assert_eq!(
            names,
            vec![
                "Classic Rules · Players: 2 · Board Size: 9x9".to_owned(),
                "Classic Rules · Players: 2 · Board Size: 11x11".to_owned(),
            ]
        );
    }

    #[test]
    fn unnamed_cartesian_configuration_uses_effective_options_in_declaration_order() {
        let inspection = inspection(Vec::new());
        let origins = vec![VariantOrigin::CartesianCombination {
            combination_index: 1,
        }];

        assert_eq!(
            initial_variant_name(
                &origins,
                &[
                    "Start Rules/15 Geese".to_owned(),
                    "Board Size/9x9".to_owned(),
                ],
                &inspection,
            ),
            "Board Size: 9x9 · Start Rules: 15 Geese"
        );
    }

    #[test]
    fn default_only_configuration_uses_default_even_when_options_exist() {
        let inspection = inspection(Vec::new());
        assert_eq!(
            initial_variant_name(
                &[VariantOrigin::DefaultGame],
                &["Players/2".to_owned()],
                &inspection,
            ),
            "Default"
        );
    }

    #[test]
    fn empty_cartesian_configuration_has_a_non_empty_fallback_name() {
        let inspection = inspection(Vec::new());
        assert_eq!(
            initial_variant_name(
                &[VariantOrigin::CartesianCombination {
                    combination_index: 0,
                }],
                &[],
                &inspection,
            ),
            "Variant"
        );
    }

    #[test]
    fn duplicate_names_that_differ_only_by_case_are_disambiguated() {
        let inspection = inspection(Vec::new());
        let origins = [
            vec![VariantOrigin::Ruleset {
                ruleset_declaration_index: 0,
                configuration_index: 0,
                heading: "Standard Rules".to_owned(),
            }],
            vec![VariantOrigin::Ruleset {
                ruleset_declaration_index: 1,
                configuration_index: 0,
                heading: "standard rules".to_owned(),
            }],
        ];
        let options = [vec!["Players/2".to_owned()], vec!["Players/3".to_owned()]];
        let mut names = vec!["Standard Rules".to_owned(), "standard rules".to_owned()];

        let origin_slices = origins.iter().map(Vec::as_slice).collect::<Vec<_>>();
        let option_slices = options.iter().map(Vec::as_slice).collect::<Vec<_>>();
        make_initial_names_unique(&mut names, &origin_slices, &option_slices, &inspection);

        assert_ne!(names[0].to_lowercase(), names[1].to_lowercase());
    }

    #[test]
    fn long_generated_names_respect_the_domain_grapheme_limit() {
        let inspection = inspection(Vec::new());
        let origins = vec![VariantOrigin::CartesianCombination {
            combination_index: 0,
        }];
        let long_option = format!("Start Rules/{}", "👨‍👩‍👧‍👦".repeat(60));
        let name = initial_variant_name(&origins, &[long_option], &inspection);

        assert!(grapheme_count(&name) <= 40);
        assert!(name.ends_with('…'));
    }
}
