package com.gabdumal.volvelle.transport.games.dto

data class OptionChoiceDto(
    val tag: String,
    val menuHeadings: List<String>,
    /** Exact Ludii selection string, e.g. "Start Rules/13 Geese". */
    val selection: String,
    val description: String?,
    val priority: Int,
    val arguments: List<OptionArgumentDto>,
)

data class OptionArgumentDto(
    val name: String,
    val expression: String,
)
