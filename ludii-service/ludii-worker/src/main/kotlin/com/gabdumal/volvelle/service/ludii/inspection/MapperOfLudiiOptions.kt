package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.ItemOfLudiiOption
import com.gabdumal.volvelle.transport.games.dto.OptionOfLudiiGameInspection
import game.Game

/** Adapts Ludii's option declaration API to Volvelle's Option and Item vocabulary. */
class MapperOfLudiiOptions {
    fun map(game: Game): List<OptionOfLudiiGameInspection> =
        mapDefinitions(game).mapIndexed { indexOfDeclaration, option ->
            OptionOfLudiiGameInspection(
                indexOfDeclaration = indexOfDeclaration,
                name = option.name,
                items = option.items.map { item -> ItemOfLudiiOption(item.name, item.description) },
            )
        }

    internal fun mapDefinitions(game: Game): List<DefinitionOfLudiiOption> {
        val optionDeclarations = game.description().gameOptions().categories()

        val options =
            optionDeclarations.map { optionDeclaration ->
                val nameOfOption = optionDeclaration.heading()
                require(nameOfOption.isNotBlank()) { "Ludii declared an Option without a name." }
                val items =
                    optionDeclaration.options().map { ludiiOption ->
                        val headingsOfMenu = ludiiOption.menuHeadings().toList()
                        val nameOfItem =
                            headingsOfMenu.lastOrNull()?.takeIf(String::isNotBlank)
                                ?: error("Ludii Option '$nameOfOption' contains an Item without a name.")
                        val headingsOfSelection =
                            if (headingsOfMenu.firstOrNull() == nameOfOption) {
                                headingsOfMenu
                            } else {
                                listOf(nameOfOption) + headingsOfMenu
                            }

                        DefinitionOfLudiiItem(
                            name = nameOfItem,
                            description = ludiiOption.description()?.takeIf(String::isNotBlank),
                            selectionInLudii = headingsOfSelection.joinToString("/"),
                        )
                    }

                require(items.isNotEmpty()) { "Ludii Option '$nameOfOption' does not declare any Items." }
                require(items.map(DefinitionOfLudiiItem::name).distinct().size == items.size) {
                    "Ludii Option '$nameOfOption' contains duplicate Item names, which cannot be represented " +
                        "unambiguously."
                }

                DefinitionOfLudiiOption(name = nameOfOption, items = items)
            }

        require(options.map(DefinitionOfLudiiOption::name).distinct().size == options.size) {
            "Ludii declared duplicate Option names, which cannot be represented unambiguously."
        }
        return options
    }
}

internal data class DefinitionOfLudiiOption(
    val name: String,
    val items: List<DefinitionOfLudiiItem>,
)

internal data class DefinitionOfLudiiItem(
    val name: String,
    val description: String?,
    val selectionInLudii: String,
)
