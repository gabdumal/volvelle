package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.KindOfOriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.OptionDefinitionOfOriginInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.OriginDefinitionInLudiiInspection
import com.gabdumal.volvelle.transport.games.dto.SelectionModeOfOriginDefinitionInLudiiInspection
import game.Game

/** Maps Ludii's Default game and named rulesets to persistent origin definitions. */
class MapperOfLudiiOrigins(
    private val mapperOfOptions: MapperOfLudiiOptions = MapperOfLudiiOptions(),
) {
    fun map(game: Game): List<OriginDefinitionInLudiiInspection> {
        val options = mapperOfOptions.mapDefinitions(game)
        val namesOfOptions = options.map(DefinitionOfLudiiOption::name).toSet()
        val defaultSettings = game.description().gameOptions().allOptionStrings(game.options)
        val defaultItemsByOptionName = defaultSettings.associateBy(::nameOfOptionInSelection)
        require(defaultItemsByOptionName.size == defaultSettings.size) {
            "Ludii resolved more than one default item for an option."
        }
        require(defaultItemsByOptionName.keys == namesOfOptions) {
            "Ludii's default configuration does not resolve exactly one item for every option."
        }

        val defaultOrigin =
            OriginDefinitionInLudiiInspection(
                kind = KindOfOriginDefinitionInLudiiInspection.DEFAULT_GAME,
                displayName = "Default game",
                indexOfDeclaration = 0,
                options =
                    options.map { option ->
                        val nameOfBaseItem =
                            defaultItemsByOptionName[option.name]?.let(::nameOfItemInSelection)
                                ?: error("Ludii did not resolve a default item for option '${option.name}'.")
                        requireItem(option, nameOfBaseItem)
                        OptionDefinitionOfOriginInLudiiInspection(
                            nameOfOption = option.name,
                            selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.FIXED,
                            nameOfBaseItem = nameOfBaseItem,
                            namesOfAllowedItems = listOf(nameOfBaseItem),
                        )
                    },
            )

        val rulesetOrigins =
            game.description().rulesets().mapIndexed { indexOfDeclaration, ruleset ->
                val primarySettings = ruleset.optionSettings()
                val primaryItemsByOptionName = primarySettings.associateBy(::nameOfOptionInSelection)
                require(primaryItemsByOptionName.size == primarySettings.size) {
                    "Ruleset '${ruleset.heading()}' defines more than one base item for an option."
                }
                val variationsByOptionName = ruleset.variations()
                val unknownOptions =
                    (primaryItemsByOptionName.keys + variationsByOptionName.keys) - namesOfOptions
                require(unknownOptions.isEmpty()) {
                    "Ruleset '${ruleset.heading()}' refers to unknown options: " +
                        "${unknownOptions.sorted().joinToString()}."
                }

                val optionDefinitions =
                    options.map { option ->
                        val primaryItem =
                            primaryItemsByOptionName[option.name]?.let(::nameOfItemInSelection)
                        val defaultItem = defaultItemsByOptionName[option.name]?.let(::nameOfItemInSelection)
                        val declaredVariationItems = variationsByOptionName[option.name]

                        if (declaredVariationItems == null) {
                            val nameOfBaseItem =
                                primaryItem ?: defaultItem
                                    ?: error("No base item is available for option '${option.name}'.")
                            requireItem(option, nameOfBaseItem)
                            OptionDefinitionOfOriginInLudiiInspection(
                                nameOfOption = option.name,
                                selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.FIXED,
                                nameOfBaseItem = nameOfBaseItem,
                                namesOfAllowedItems = listOf(nameOfBaseItem),
                            )
                        } else {
                            val nameOfBaseItem =
                                primaryItem
                                    ?: defaultItem?.takeIf { it in declaredVariationItems }
                                    ?: declaredVariationItems.firstOrNull()
                                    ?: error(
                                        "Ruleset '${ruleset.heading()}' declares an empty variation " +
                                            "for '${option.name}'.",
                                    )
                            val allowedItems =
                                option.items
                                    .map(DefinitionOfLudiiItem::name)
                                    .filter { it == nameOfBaseItem || it in declaredVariationItems }
                                    .distinct()
                            require(allowedItems.isNotEmpty()) {
                                "Ruleset '${ruleset.heading()}' has no permitted items for option '${option.name}'."
                            }
                            requireItem(option, nameOfBaseItem)
                            require(declaredVariationItems.all { name -> option.items.any { it.name == name } }) {
                                "Ruleset '${ruleset.heading()}' declares an unknown item for option '${option.name}'."
                            }
                            OptionDefinitionOfOriginInLudiiInspection(
                                nameOfOption = option.name,
                                selectionMode = SelectionModeOfOriginDefinitionInLudiiInspection.VARIATION,
                                nameOfBaseItem = nameOfBaseItem,
                                namesOfAllowedItems = allowedItems,
                            )
                        }
                    }

                OriginDefinitionInLudiiInspection(
                    kind = KindOfOriginDefinitionInLudiiInspection.RULESET,
                    displayName = ruleset.heading().removePrefix("Ruleset/"),
                    indexOfDeclaration = indexOfDeclaration + 1,
                    options = optionDefinitions,
                )
            }

        return listOf(defaultOrigin) + rulesetOrigins
    }

    private fun requireItem(
        option: DefinitionOfLudiiOption,
        nameOfItem: String,
    ) {
        require(option.items.any { it.name == nameOfItem }) {
            "Ludii origin refers to unknown item '$nameOfItem' for option '${option.name}'."
        }
    }

    private fun nameOfOptionInSelection(selectionInLudii: String): String = selectionInLudii.substringBefore('/')

    private fun nameOfItemInSelection(selectionInLudii: String): String =
        selectionInLudii
            .substringAfterLast('/', missingDelimiterValue = "")
            .also { name ->
                require(name.isNotEmpty()) { "Ludii returned a selection without an item name." }
            }
}
