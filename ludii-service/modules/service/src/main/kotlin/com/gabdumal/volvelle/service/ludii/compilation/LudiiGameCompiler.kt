package com.gabdumal.volvelle.service.ludii.compilation

import com.gabdumal.volvelle.service.ludii.inspection.LudiiGameMetadataExtractor
import com.gabdumal.volvelle.service.ludii.loading.LudiiGameLoader
import com.gabdumal.volvelle.transport.games.dto.GameMetadataDto
import java.io.File

/** Compiles exactly one requested option-settings list through Ludii. */
class LudiiGameCompiler(
    private val loader: LudiiGameLoader,
    private val metadataExtractor: LudiiGameMetadataExtractor = LudiiGameMetadataExtractor(),
) {
    fun compile(
        file: File,
        optionSettings: List<String>,
    ): CompiledGame {
        val game =
            requireNotNull(loader.loadConfigured(file, optionSettings)) {
                "Ludii returned no compiled game for the requested option settings."
            }
        val effectiveOptions: List<String> =
            game
                .description()
                .gameOptions()
                .allOptionStrings(game.options)

        return CompiledGame(
            effectiveOptions = effectiveOptions,
            metadata = metadataExtractor.extract(game),
        )
    }
}

data class CompiledGame(
    val effectiveOptions: List<String>,
    val metadata: GameMetadataDto,
)
