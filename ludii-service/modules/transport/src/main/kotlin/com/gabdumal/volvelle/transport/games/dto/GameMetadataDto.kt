package com.gabdumal.volvelle.transport.games.dto

/** Fields are nullable when the corresponding Ludii metadata is unavailable. */
data class GameMetadataDto(
    val name: String? = null,
    val playerCount: Int? = null,
    val boardSiteCount: Int? = null,
)
