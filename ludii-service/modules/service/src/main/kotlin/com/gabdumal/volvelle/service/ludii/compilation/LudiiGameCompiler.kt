package com.gabdumal.volvelle.service.ludii.compilation

import com.gabdumal.volvelle.service.ludii.inspection.LudiiGameMetadataExtractor
import com.gabdumal.volvelle.service.ludii.loading.LudiiGameLoader
import com.gabdumal.volvelle.transport.games.dto.GameDiagnosticDto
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

        val unappliedOptions = optionSettings.filterNot { it in effectiveOptions }
        val diagnostics =
            if (unappliedOptions.isEmpty()) {
                emptyList()
            } else {
                listOf(
                    GameDiagnosticDto(
                        code = "OPTION_SETTINGS_NOT_APPLIED",
                        message = "Ludii compiled the game without applying every requested option selection.",
                        details =
                            "Requested but not effective: ${unappliedOptions.joinToString()}; " +
                                "effective options: ${effectiveOptions.joinToString()}",
                    ),
                )
            }

        return CompiledGame(
            effectiveOptions = effectiveOptions,
            metadata = metadataExtractor.extract(game),
            diagnostics = diagnostics,
        )
    }
}

data class CompiledGame(
    val effectiveOptions: List<String>,
    val metadata: GameMetadataDto,
    val diagnostics: List<GameDiagnosticDto>,
)
