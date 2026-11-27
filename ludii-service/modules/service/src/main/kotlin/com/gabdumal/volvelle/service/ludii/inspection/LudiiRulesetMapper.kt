package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.RulesetConfigurationDto
import com.gabdumal.volvelle.transport.games.dto.RulesetDto
import game.Game

/** Maps every ruleset declaration and expands its enumerated configurations. */
class LudiiRulesetMapper {
    fun map(game: Game): List<RulesetDto> =
        game.description().rulesets().mapIndexed { rulesetIndex, ruleset ->
            val primarySettings = ruleset.optionSettings().toList()
            val rawConfigurations = ruleset.allOptionSettings().map { it.toList() }
            val variations =
                linkedMapOf<String, List<String>>().apply {
                    ruleset.variations().forEach { (category, values) ->
                        put(category, values.toList())
                    }
                }

            val configurations =
                rawConfigurations.mapIndexed { configurationIndex, rawSettings ->
                    RulesetConfigurationDto(
                        configurationIndex = configurationIndex,
                        rawOptionSettings = rawSettings,
                        completeOptionSettings =
                            completeRulesetSettings(
                                primarySettings = primarySettings,
                                variationSettings = rawSettings,
                                varyingCategories = variations.keys,
                            ),
                    )
                }

            RulesetDto(
                declarationIndex = rulesetIndex,
                heading = ruleset.heading(),
                priority = ruleset.priority(),
                optionSettings = primarySettings,
                allOptionSettings = rawConfigurations,
                variations = variations,
                configurations = configurations,
            )
        }

    internal fun completeRulesetSettings(
        primarySettings: List<String>,
        variationSettings: List<String>,
        varyingCategories: Set<String>,
    ): List<String> {
        val fixedSettings =
            primarySettings.filter { setting ->
                optionCategory(setting) !in varyingCategories
            }

        val settingsByCategory = linkedMapOf<String, String>()
        (fixedSettings + variationSettings).forEach { setting ->
            settingsByCategory[optionCategory(setting)] = setting
        }

        return settingsByCategory.values.toList()
    }

    private fun optionCategory(setting: String): String = setting.substringBefore('/')
}
