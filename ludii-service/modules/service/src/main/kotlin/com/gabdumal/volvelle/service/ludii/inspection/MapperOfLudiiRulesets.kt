package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.CategoryOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.OriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionModeOfOriginDefinitionInLudiiInspection
import game.Game
import main.options.OptionCategory

/** Maps Ludii's named rulesets to persistent origin definition descriptions. */
class MapperOfLudiiRulesets {
    fun map(game: Game): List<OriginDefinitionInLudiiInspection> {
        val optionCategories = game.description().gameOptions().categories()
        val defaultSelections = game.description().gameOptions().allOptionStrings(game.options)
        val defaultSelectionsByHeading = defaultSelections.associateBy(::headingOfSelection)

        val defaultOrigin =
            OriginDefinitionInLudiiInspection(
                kind = KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME,
                displayName = "Default game",
                indexOfDeclaration = 0,
                priority = 0,
                categories =
                    optionCategories.map { category ->
                        val selection =
                            defaultSelectionsByHeading[category.heading()]
                                ?: error("Ludii did not resolve a default selection for '${category.heading()}'.")
                        CategoryOfOriginDefinitionInLudiiInspection(
                            headingOfOptionCategory = category.heading(),
                            selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.FIXED,
                            selectionOfBase = selection,
                            selections = listOf(selection),
                        )
                    },
            )

        val rulesetOrigins =
            game.description().rulesets().mapIndexed { indexOfDeclaration, ruleset ->
                val primarySelections = ruleset.optionSettings().associateBy(::headingOfSelection)
                val variationsByHeading = ruleset.variations()

                val categories =
                    optionCategories.map { category ->
                        val heading = category.heading()
                        val primarySelection =
                            primarySelections[heading]?.let { setting ->
                                selectionForRulesetSetting(category, setting)
                            }
                        val defaultSelection = defaultSelectionsByHeading[heading]
                        val declaredVariationItems = variationsByHeading[heading]

                        if (declaredVariationItems == null) {
                            val fixedSelection =
                                primarySelection ?: defaultSelection
                                    ?: error("No base selection is available for option category '$heading'.")
                            CategoryOfOriginDefinitionInLudiiInspection(
                                headingOfOptionCategory = heading,
                                selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.FIXED,
                                selectionOfBase = fixedSelection,
                                selections = listOf(fixedSelection),
                            )
                        } else {
                            val declaredSelections =
                                declaredVariationItems.map { itemHeading ->
                                    selectionForItemHeading(category, itemHeading)
                                }
                            val baseSelection =
                                primarySelection
                                    ?: defaultSelection?.takeIf { it in declaredSelections }
                                    ?: declaredSelections.firstOrNull()
                                    ?: error(
                                        "Ruleset '${ruleset.heading()}' declares an empty variation for '$heading'.",
                                    )
                            val selections =
                                category
                                    .options()
                                    .map { option -> selectionForOption(category, option.menuHeadings().toList()) }
                                    .filter { it == baseSelection || it in declaredSelections }

                            CategoryOfOriginDefinitionInLudiiInspection(
                                headingOfOptionCategory = heading,
                                selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION,
                                selectionOfBase = baseSelection,
                                selections = selections.distinct(),
                            )
                        }
                    }

                OriginDefinitionInLudiiInspection(
                    kind = KindOfOriginDefinitionInLudiiInspection.RULESET,
                    displayName = ruleset.heading().removePrefix("Ruleset/"),
                    indexOfDeclaration = indexOfDeclaration + 1,
                    priority = ruleset.priority(),
                    categories = categories,
                )
            }

        return listOf(defaultOrigin) + rulesetOrigins
    }

    private fun headingOfSelection(selection: String): String = selection.substringBefore('/')

    private fun selectionForRulesetSetting(
        category: OptionCategory,
        setting: String,
    ): String {
        require(headingOfSelection(setting) == category.heading()) {
            "Ruleset setting '$setting' does not identify category '${category.heading()}'."
        }
        val itemHeading = setting.substringAfter('/', missingDelimiterValue = "")
        require(itemHeading.isNotEmpty()) { "Ruleset setting '$setting' is missing its item heading." }
        return selectionForItemHeading(category, itemHeading)
    }

    private fun selectionForItemHeading(
        category: OptionCategory,
        itemHeading: String,
    ): String {
        val option =
            category.options().firstOrNull { it.menuHeadings().lastOrNull() == itemHeading }
                ?: error("Ludii option '${category.heading()}/$itemHeading' was not found during inspection.")
        return selectionForOption(category, option.menuHeadings().toList())
    }

    private fun selectionForOption(
        category: OptionCategory,
        menuHeadings: List<String>,
    ): String {
        val headings =
            if (menuHeadings.firstOrNull() == category.heading()) {
                menuHeadings
            } else {
                listOf(category.heading()) + menuHeadings
            }
        return headings.joinToString("/")
    }
}
