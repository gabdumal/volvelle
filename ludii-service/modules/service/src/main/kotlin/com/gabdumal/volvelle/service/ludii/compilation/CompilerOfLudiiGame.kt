package com.gabdumal.volvelle.service.ludii.compilation

import com.gabdumal.volvelle.service.ludii.inspection.ExtractorOfMetadataOfGame
import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfDiagnosticOfGame
import com.gabdumal.volvelle.transport.games.dto.DtoOfMetadataOfGame
import java.io.File

/** Compiles exactly one requested option-settings list through Ludii. */
class CompilerOfLudiiGame(
    private val loader: LoaderOfLudiiGame,
    private val extractorOfMetadataOfGame: ExtractorOfMetadataOfGame = ExtractorOfMetadataOfGame(),
) {
    fun compile(
        file: File,
        settingsOfOptions: List<String>,
    ): ResultOfGameCompilation {
        val game =
            requireNotNull(loader.loadConfigured(file, settingsOfOptions)) {
                "Ludii returned no compiled game for the requested option settings."
            }
        val optionsInEffect: List<String> =
            game
                .description()
                .gameOptions()
                .allOptionStrings(game.options)

        val optionsNotInEffect = settingsOfOptions.filterNot { it in optionsInEffect }
        val diagnostics =
            if (optionsNotInEffect.isEmpty()) {
                emptyList()
            } else {
                listOf(
                    DtoOfDiagnosticOfGame(
                        code = "OPTIONS_NOT_IN_EFFECT",
                        message = "Ludii compiled the game without applying every requested option selection.",
                        details =
                            "Requested but not in effect: ${optionsNotInEffect.joinToString()}; " +
                                "options in effect: ${optionsInEffect.joinToString()}",
                    ),
                )
            }

        return ResultOfGameCompilation(
            optionsInEffect = optionsInEffect,
            metadataOfGame = extractorOfMetadataOfGame.extract(game),
            diagnostics = diagnostics,
        )
    }
}

data class ResultOfGameCompilation(
    val optionsInEffect: List<String>,
    val metadataOfGame: DtoOfMetadataOfGame,
    val diagnostics: List<DtoOfDiagnosticOfGame>,
)
