package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.GameInspectionDto
import game.Game

/** Coordinates the Ludii inspection mappers for a default-loaded game. */
class LudiiGameInspector(
    private val metadataExtractor: LudiiGameMetadataExtractor = LudiiGameMetadataExtractor(),
    private val optionMapper: LudiiOptionMapper = LudiiOptionMapper(),
    private val rulesetMapper: LudiiRulesetMapper = LudiiRulesetMapper(),
) {
    fun inspect(game: Game): GameInspectionDto {
        val gameOptions = game.description().gameOptions()
        val defaultEffectiveOptions: List<String> =
            gameOptions.allOptionStrings(game.options)

        return GameInspectionDto(
            gameMetadata = metadataExtractor.extract(game),
            defaultEffectiveOptions = defaultEffectiveOptions,
            optionCategories = optionMapper.map(game),
            rulesets = rulesetMapper.map(game),
        )
    }
}
