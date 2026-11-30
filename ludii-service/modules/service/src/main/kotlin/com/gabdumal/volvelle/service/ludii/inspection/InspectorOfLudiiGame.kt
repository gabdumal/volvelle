package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.DtoOfInspectionOfGame
import game.Game

/** Coordinates the Ludii inspection mappers for a default-loaded game. */
class InspectorOfLudiiGame(
    private val extractorOfMetadataOfGame: ExtractorOfMetadataOfGame = ExtractorOfMetadataOfGame(),
    private val mapperOfOptions: MapperOfLudiiOptions = MapperOfLudiiOptions(),
    private val mapperOfRulesets: MapperOfLudiiRulesets = MapperOfLudiiRulesets(),
) {
    fun inspect(game: Game): DtoOfInspectionOfGame {
        val optionsOfGame = game.description().gameOptions()
        val defaultOptionsInEffect: List<String> =
            optionsOfGame.allOptionStrings(game.options)

        return DtoOfInspectionOfGame(
            metadataOfGame = extractorOfMetadataOfGame.extract(game),
            defaultOptionsInEffect = defaultOptionsInEffect,
            categoriesOfOptions = mapperOfOptions.map(game),
            rulesets = mapperOfRulesets.map(game),
        )
    }
}
