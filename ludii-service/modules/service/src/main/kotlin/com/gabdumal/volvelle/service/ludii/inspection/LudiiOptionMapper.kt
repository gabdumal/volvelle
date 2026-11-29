package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.OptionArgumentDto
import com.gabdumal.volvelle.transport.games.dto.OptionCategoryDto
import com.gabdumal.volvelle.transport.games.dto.OptionChoiceDto
import game.Game

/** Maps Ludii's declared option categories and their choices without hard-coded category names. */
class LudiiOptionMapper {
    fun map(game: Game): List<OptionCategoryDto> {
        val categories = game.description().gameOptions().categories()

        return categories.mapIndexed { categoryIndex, category ->
            val categoryHeading = category.heading()

            OptionCategoryDto(
                declarationIndex = categoryIndex,
                heading = categoryHeading,
                tag = category.tag(),
                argTags = category.argTags().toList(),
                choices =
                    category.options().map { option ->
                        val menuHeadings = option.menuHeadings().toList()
                        // Ludii may include the category heading in menuHeadings already.
                        // Prefix it only when it is not already the first path segment.
                        val selectionHeadings =
                            if (menuHeadings.firstOrNull() == categoryHeading) {
                                menuHeadings
                            } else {
                                listOf(categoryHeading) + menuHeadings
                            }
                        val selection = selectionHeadings.joinToString("/")

                        OptionChoiceDto(
                            tag = option.tag(),
                            menuHeadings = menuHeadings,
                            selection = selection,
                            description = option.description()?.takeIf(String::isNotBlank),
                            priority = option.priority(),
                            arguments =
                                option.arguments().map { argument ->
                                    OptionArgumentDto(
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
