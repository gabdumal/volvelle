package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.OptionArgument
import com.gabdumal.volvelle.transport.games.dto.OptionCategory
import com.gabdumal.volvelle.transport.games.dto.OptionChoice
import game.Game

/** Maps Ludii's declared option categories and their choices without hard-coded category names. */
class MapperOfLudiiOptions {
    fun map(game: Game): List<OptionCategory> {
        val categories = game.description().gameOptions().categories()

        return categories.mapIndexed { indexOfDeclaration, category ->
            val headingOfCategory = category.heading()

            OptionCategory(
                indexOfDeclaration = indexOfDeclaration,
                heading = headingOfCategory,
                tag = category.tag(),
                tagsOfArguments = category.argTags().toList(),
                choices =
                    category.options().map { option ->
                        val headingsOfMenu = option.menuHeadings().toList()
                        // Ludii may include the category heading in headingsOfMenu already.
                        // Prefix it only when it is not already the first path segment.
                        val headingsOfSelection =
                            if (headingsOfMenu.firstOrNull() == headingOfCategory) {
                                headingsOfMenu
                            } else {
                                listOf(headingOfCategory) + headingsOfMenu
                            }
                        val selection = headingsOfSelection.joinToString("/")

                        OptionChoice(
                            headingsOfMenu = headingsOfMenu,
                            selection = selection,
                            description = option.description()?.takeIf(String::isNotBlank),
                            priority = option.priority(),
                            arguments =
                                option.arguments().map { argument ->
                                    OptionArgument(
                                        name = argument.name(),
                                        expression = argument.expression(),
                                    )
                                },
                        )
                    },
            )
        }
    }
}
