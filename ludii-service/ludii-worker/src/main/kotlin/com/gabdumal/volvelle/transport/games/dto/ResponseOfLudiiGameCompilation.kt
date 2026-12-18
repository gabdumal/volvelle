package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

@RequiredJsonFields("successOfCompilation", "diagnostics")
data class ResponseOfLudiiGameCompilation(
    val successOfCompilation: Boolean,
    val diagnostics: List<GameDiagnostic>,
)
