package com.gabdumal.volvelle.transport.games.dto

/** Fields are nullable when the corresponding Ludii metadata is unavailable. */
data class DtoOfGameMetadata(
    val name: String? = null,
    val countOfPlayers: Int? = null,
    val countOfBoardSites: Int? = null,
)
