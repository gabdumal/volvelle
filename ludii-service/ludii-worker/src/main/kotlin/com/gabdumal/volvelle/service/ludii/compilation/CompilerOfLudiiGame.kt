package com.gabdumal.volvelle.service.ludii.compilation

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.games.dto.GameDiagnostic
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import java.io.File

/** Compiles one complete Option–Item configuration through Ludii. */
class CompilerOfLudiiGame(
    private val loader: LoaderOfLudiiGame,
) {
    fun compile(
        file: File,
        selections: List<SelectionOfOption>,
    ): ResultOfGameCompilation {
        val game = loader.loadConfigured(file, selections)
        val selectionsAppliedByLudii =
            game
                .description()
                .gameOptions()
                .allOptionStrings(game.options)
                .map(::selectionFromLudiiSetting)
        val selectionsNotApplied = selections.filterNot { it in selectionsAppliedByLudii }
        val diagnostics =
            if (selectionsNotApplied.isEmpty()) {
                emptyList()
            } else {
                listOf(
                    GameDiagnostic(
                        code = "OPTION_SELECTIONS_NOT_APPLIED",
                        message = "Ludii compiled the game without applying every requested Option–Item selection.",
                        details =
                            selectionsNotApplied.joinToString { selection ->
                                "${selection.nameOfOption}: ${selection.nameOfItem}"
                            },
                    ),
                )
            }

        return ResultOfGameCompilation(diagnostics)
    }

    private fun selectionFromLudiiSetting(setting: String): SelectionOfOption {
        val nameOfOption = setting.substringBefore('/')
        val nameOfItem = setting.substringAfterLast('/', missingDelimiterValue = "")
        require(nameOfOption.isNotBlank() && nameOfItem.isNotBlank()) {
            "Ludii returned an Option setting without an Option or Item name."
        }
        return SelectionOfOption(nameOfOption, nameOfItem)
    }
}

data class ResultOfGameCompilation(
    val diagnostics: List<GameDiagnostic>,
)
