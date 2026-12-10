package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import game.Game

/** Coordinates the Ludii inspection mappers for a default-loaded game. */
class InspectorOfLudiiGame(
    private val mapperOfOptions: MapperOfLudiiOptions = MapperOfLudiiOptions(),
    private val mapperOfOrigins: MapperOfLudiiOrigins = MapperOfLudiiOrigins(mapperOfOptions),
) {
    fun inspect(game: Game): ResponseOfLudiiGameInspection =
        ResponseOfLudiiGameInspection(
            options = mapperOfOptions.map(game),
            originDefinitions = mapperOfOrigins.map(game),
        )
}
