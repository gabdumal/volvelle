package com.gabdumal.volvelle.transport.games.dto

data class DtoOfGameCompilation(
    val successOfCompilation: Boolean,
    val optionsOfRequest: List<String>,
    val optionsInEffect: List<String>,
    val metadataOfGame: DtoOfGameMetadata?,
    val diagnostics: List<DtoOfGameDiagnostic>,
)
