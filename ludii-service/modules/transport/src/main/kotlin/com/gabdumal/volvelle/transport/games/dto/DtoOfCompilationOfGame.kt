package com.gabdumal.volvelle.transport.games.dto

data class DtoOfCompilationOfGame(
    val successOfCompilation: Boolean,
    val optionsOfRequest: List<String>,
    val optionsInEffect: List<String>,
    val metadataOfGame: DtoOfMetadataOfGame?,
    val diagnostics: List<DtoOfDiagnosticOfGame>,
)
