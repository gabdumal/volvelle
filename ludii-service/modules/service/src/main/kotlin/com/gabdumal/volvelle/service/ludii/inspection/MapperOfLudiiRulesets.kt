package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.DtoOfConfigurationOfRuleset
import com.gabdumal.volvelle.transport.games.dto.DtoOfRuleset
import game.Game

/** Maps every ruleset declaration and expands its enumerated configurations. */
class MapperOfLudiiRulesets {
    fun map(game: Game): List<DtoOfRuleset> =
        game.description().rulesets().mapIndexed { indexOfDeclaration, ruleset ->
            val primarySettings = ruleset.optionSettings().toList()
            val rawConfigurations = ruleset.allOptionSettings().map { it.toList() }
            val variations =
                linkedMapOf<String, List<String>>().apply {
                    ruleset.variations().forEach { (category, values) ->
                        put(category, values.toList())
                    }
                }

            val configurations =
                rawConfigurations.mapIndexed { indexOfConfiguration, rawSettings ->
                    DtoOfConfigurationOfRuleset(
                        indexOfConfiguration = indexOfConfiguration,
                        rawSettingsOfOptions = rawSettings,
                        completeSettingsOfOptions =
                            completeRulesetSettings(
                                primarySettings = primarySettings,
                                variationSettings = rawSettings,
                                varyingCategories = variations.keys,
                            ),
                    )
                }

            DtoOfRuleset(
                indexOfDeclaration = indexOfDeclaration,
                heading = ruleset.heading(),
                priority = ruleset.priority(),
                settingsOfOptions = primarySettings,
                allSettingsOfOptions = rawConfigurations,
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
                categoryOfOption(setting) !in varyingCategories
            }

        val settingsByCategory = linkedMapOf<String, String>()
        (fixedSettings + variationSettings).forEach { setting ->
            settingsByCategory[categoryOfOption(setting)] = setting
        }

        return settingsByCategory.values.toList()
    }

    private fun categoryOfOption(setting: String): String = setting.substringBefore('/')
}
