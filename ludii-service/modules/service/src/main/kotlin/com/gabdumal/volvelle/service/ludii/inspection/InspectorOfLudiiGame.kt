package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import game.Game

/** Coordinates the Ludii inspection mappers for a default-loaded game. */
class InspectorOfLudiiGame(
    private val extractorOfGameMetadata: ExtractorOfGameMetadata = ExtractorOfGameMetadata(),
    private val mapperOfOptions: MapperOfLudiiOptions = MapperOfLudiiOptions(),
    private val mapperOfRulesets: MapperOfLudiiRulesets = MapperOfLudiiRulesets(),
) {
    fun inspect(game: Game): ResponseOfLudiiGameInspection {
        val optionsOfGame = game.description().gameOptions()
        val defaultOptionsInEffect: List<String> =
            optionsOfGame.allOptionStrings(game.options)

        return ResponseOfLudiiGameInspection(
            metadataOfGame = extractorOfGameMetadata.extract(game),
            defaultOptionsInEffect = defaultOptionsInEffect,
            categoriesOfOptions = mapperOfOptions.map(game),
            originDefinitions = mapperOfRulesets.map(game),
        )
    }
}
