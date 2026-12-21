package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import game.Game

/** Resolves Volvelle option–item names to Ludii's native setting syntax at the integration boundary. */
class MapperOfLudiiOptionSelections(
    private val mapperOfOptions: MapperOfLudiiOptions = MapperOfLudiiOptions(),
) {
    fun map(
        game: Game,
        selections: List<SelectionOfOption>,
    ): List<String> = map(mapperOfOptions.mapDefinitions(game), selections)

    internal fun map(
        options: List<DefinitionOfLudiiOption>,
        selections: List<SelectionOfOption>,
    ): List<String> {
        require(selections.all { it.nameOfOption.isNotBlank() && it.nameOfItem.isNotBlank() }) {
            "Every option selection must include a non-blank option name and item name."
        }
        require(selections.map(SelectionOfOption::nameOfOption).distinct().size == selections.size) {
            "A configuration must select at most one item for each option."
        }

        val selectionsByOptionName = selections.associateBy(SelectionOfOption::nameOfOption)
        val namesOfOptions = options.map(DefinitionOfLudiiOption::name).toSet()
        val namesOfSelectedOptions = selectionsByOptionName.keys
        val unknownOptions = namesOfSelectedOptions - namesOfOptions
        val missingOptions = namesOfOptions - namesOfSelectedOptions

        require(unknownOptions.isEmpty()) {
            "The configuration selects unknown options: ${unknownOptions.sorted().joinToString()}."
        }
        require(missingOptions.isEmpty()) {
            "The configuration does not select an item for every option: ${missingOptions.sorted().joinToString()}."
        }

        return options.map { option ->
            val selection = requireNotNull(selectionsByOptionName[option.name])
            requireNotNull(option.items.singleOrNull { item -> item.name == selection.nameOfItem }) {
                "Item '${selection.nameOfItem}' does not belong to option '${option.name}'."
            }.selectionInLudii
        }
    }
}
