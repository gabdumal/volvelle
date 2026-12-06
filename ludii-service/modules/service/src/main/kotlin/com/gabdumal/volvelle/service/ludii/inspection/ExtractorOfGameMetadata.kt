package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.DtoOfGameMetadata
import game.Game

/** Extracts metadata through Ludii's public game, Players, and Board APIs. */
class ExtractorOfGameMetadata {
    fun extract(game: Game): DtoOfGameMetadata {
        val countOfBoardSites =
            try {
                game.board().numSites()
            } catch (_: RuntimeException) {
                // Some games do not have a conventional board. Keep this metadata optional.
                null
            }

        return DtoOfGameMetadata(
            name = game.name(),
            countOfPlayers = game.players().count(),
            countOfBoardSites = countOfBoardSites,
        )
    }
}
