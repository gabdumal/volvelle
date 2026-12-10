package com.gabdumal.volvelle.transport.games.dto

data class ResponseOfLudiiGameCompilation(
    val successOfCompilation: Boolean,
    val diagnostics: List<GameDiagnostic>,
)
