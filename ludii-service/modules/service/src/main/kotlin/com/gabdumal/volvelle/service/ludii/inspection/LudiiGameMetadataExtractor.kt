package com.gabdumal.volvelle.service.ludii.inspection

import com.gabdumal.volvelle.transport.games.dto.GameMetadataDto
import game.Game

/** Extracts metadata through Ludii's public Game, Players, and Board APIs. */
class LudiiGameMetadataExtractor {
    fun extract(game: Game): GameMetadataDto {
        val boardSiteCount =
            try {
                game.board().numSites()
            } catch (_: RuntimeException) {
                // Some games do not have a conventional board. Keep this metadata optional.
                null
            }

        return GameMetadataDto(
            name = game.name(),
            playerCount = game.players().count(),
            boardSiteCount = boardSiteCount,
        )
    }
}
