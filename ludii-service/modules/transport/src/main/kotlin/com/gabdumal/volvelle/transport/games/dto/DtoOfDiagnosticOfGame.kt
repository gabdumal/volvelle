package com.gabdumal.volvelle.transport.games.dto

data class DtoOfDiagnosticOfGame(
    val code: String,
    val message: String,
    val details: String? = null,
)
