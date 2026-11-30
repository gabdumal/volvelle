package com.gabdumal.volvelle.transport.games.dto

data class DtoOfChoiceOfOption(
    val tag: String,
    val headingsOfMenu: List<String>,
    /** Exact Ludii selection string, e.g. "Start Rules/13 Geese". */
    val selection: String,
    val description: String?,
    val priority: Int,
    val arguments: List<DtoOfArgumentOfOption>,
)
