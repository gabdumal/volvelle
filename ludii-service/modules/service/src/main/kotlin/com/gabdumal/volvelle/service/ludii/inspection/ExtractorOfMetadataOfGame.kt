package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.DtoOfMetadataOfGame
import game.Game

/** Extracts metadata through Ludii's public Game, Players, and Board APIs. */
class ExtractorOfMetadataOfGame {
    fun extract(game: Game): DtoOfMetadataOfGame {
        val countOfBoardSites =
            try {
                game.board().numSites()
            } catch (_: RuntimeException) {
                // Some games do not have a conventional board. Keep this metadata optional.
                null
            }

        return DtoOfMetadataOfGame(
            name = game.name(),
            countOfPlayers = game.players().count(),
            countOfBoardSites = countOfBoardSites,
        )
    }
}
