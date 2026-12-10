package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import game.Game

/** Coordinates the Ludii inspection mappers for a default-loaded game. */
class InspectorOfLudiiGame(
    private val mapperOfOptions: MapperOfLudiiOptions = MapperOfLudiiOptions(),
    private val mapperOfRulesets: MapperOfLudiiRulesets = MapperOfLudiiRulesets(),
) {
    fun inspect(game: Game): ResponseOfLudiiGameInspection =
        ResponseOfLudiiGameInspection(
            categoriesOfOptions = mapperOfOptions.map(game),
            originDefinitions = mapperOfRulesets.map(game),
        )
}
