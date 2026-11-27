use crate::features::variants::{model::VariantOrigin, validation::truncate_suggested_name};

use super::dto::GameInspectionDto;

pub(super) fn initial_variant_name(
    origins: &[VariantOrigin],
    effective_options: &[String],
    inspection: &GameInspectionDto,
) -> String {
    if let Some(ruleset_origin) = origins
        .iter()
        .filter_map(|origin| match origin {
            VariantOrigin::Ruleset {
                ruleset_declaration_index,
                configuration_index,
                heading,
            } => Some((*ruleset_declaration_index, *configuration_index, heading)),
            _ => None,
        })
        .min_by_key(|(ruleset_index, configuration_index, _)| {
            (*ruleset_index, *configuration_index)
        })
    {
        let (ruleset_index, _, heading) = ruleset_origin;
        let ruleset = inspection
            .rulesets
            .iter()
            .find(|ruleset| ruleset.declaration_index == ruleset_index);

        if let Some(ruleset) = ruleset
            && ruleset.configurations.len() > 1
        {
            let variation_categories = ruleset.variations.keys().collect::<Vec<_>>();
            let variation_summary = effective_options
                .iter()
                .filter_map(|setting| {
                    let (category, value) = setting.split_once('/')?;
                    variation_categories
                        .iter()
                        .any(|variation_category| variation_category.as_str() == category)
                        .then_some(value)
                })
                .collect::<Vec<_>>();

            if !variation_summary.is_empty() {
                return truncate_suggested_name(&format!(
                    "{} · {}",
                    heading,
                    variation_summary.join(" · ")
                ));
            }

            let option_summary = option_summary(effective_options);
            if !option_summary.is_empty() {
                return truncate_suggested_name(&format!("{} · {option_summary}", heading));
            }
        }

        return truncate_suggested_name(heading);
    }

    if origins
        .iter()
        .any(|origin| matches!(origin, VariantOrigin::DefaultGame))
    {
        return "Default".to_owned();
    }

    let option_summary = option_summary(effective_options);
    if option_summary.is_empty() {
        return "Variant".to_owned();
    }

    truncate_suggested_name(&option_summary)
}

fn option_summary(effective_options: &[String]) -> String {
    effective_options
        .iter()
        .map(|setting| match setting.split_once('/') {
            Some((category, value)) => format!("{category}: {value}"),
            None => setting.clone(),
        })
        .collect::<Vec<_>>()
        .join(" · ")
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use crate::features::variants::{
        catalogue::{
            GameInspectionDto, GameMetadataDto, OptionCategoryDto, RulesetConfigurationDto,
            RulesetDto,
        },
        model::VariantOrigin,
    };

    use super::initial_variant_name;

    fn inspection_with_ruleset() -> GameInspectionDto {
        GameInspectionDto {
            game_metadata: GameMetadataDto::default(),
            default_effective_options: Vec::new(),
            option_categories: vec![OptionCategoryDto {
                declaration_index: 0,
                heading: "Players".to_owned(),
                tag: "Players".to_owned(),
                arg_tags: Vec::new(),
                choices: Vec::new(),
            }],
            rulesets: vec![RulesetDto {
                declaration_index: 0,
                heading: "Classic Rules".to_owned(),
                priority: 0,
                option_settings: vec!["Players/2".to_owned()],
                all_option_settings: vec![
                    vec!["Players/2".to_owned()],
                    vec!["Players/3".to_owned()],
                ],
                variations: BTreeMap::from([(
                    "Players".to_owned(),
                    vec!["2".to_owned(), "3".to_owned()],
                )]),
                configurations: vec![
                    RulesetConfigurationDto {
                        configuration_index: 0,
                        raw_option_settings: vec!["Players/2".to_owned()],
                        complete_option_settings: vec!["Players/2".to_owned()],
                    },
                    RulesetConfigurationDto {
                        configuration_index: 1,
                        raw_option_settings: vec!["Players/3".to_owned()],
                        complete_option_settings: vec!["Players/3".to_owned()],
                    },
                ],
            }],
        }
    }

    #[test]
    fn named_ruleset_is_used_even_when_default_is_the_primary_origin() {
        let inspection = inspection_with_ruleset();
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
            "Classic Rules · 2"
        );
    }

    #[test]
    fn unnamed_cartesian_configuration_uses_its_effective_options() {
        let inspection = inspection_with_ruleset();
        let origins = vec![VariantOrigin::CartesianCombination {
            combination_index: 1,
        }];

        assert_eq!(
            initial_variant_name(
                &origins,
                &[
                    "Board Size/9x9".to_owned(),
                    "Start Rules/15 Geese".to_owned(),
                ],
                &inspection,
            ),
            "Board Size: 9x9 · Start Rules: 15 Geese"
        );
    }

    #[test]
    fn default_only_configuration_is_named_default() {
        let inspection = inspection_with_ruleset();
        assert_eq!(
            initial_variant_name(&[VariantOrigin::DefaultGame], &[], &inspection),
            "Default"
        );
    }
}
