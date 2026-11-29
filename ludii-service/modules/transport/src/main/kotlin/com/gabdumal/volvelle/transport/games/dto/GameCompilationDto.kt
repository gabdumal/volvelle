package com.gabdumal.volvelle.transport.games.dto

data class GameCompilationDto(
    val successful: Boolean,
    val requestedOptions: List<String>,
    val effectiveOptions: List<String>,
    val gameMetadata: GameMetadataDto?,
    val diagnostics: List<GameDiagnosticDto>,
)

data class GameDiagnosticDto(
    val code: String,
    val message: String,
    val details: String? = null,
)
