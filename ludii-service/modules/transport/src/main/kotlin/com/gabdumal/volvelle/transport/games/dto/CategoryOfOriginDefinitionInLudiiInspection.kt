package com.gabdumal.volvelle.transport.games.dto

/** Selections that one Origin Definition permits for one Ludii option category. */
data class CategoryOfOriginDefinitionInLudiiInspection(
    val headingOfOptionCategory: String,
    val selectionMode: SelectionModeOfOriginDefinitionInLudiiInspection,
    val selectionOfBase: String,
    /** Exact full Ludii selection strings, including the category heading. */
    val selections: List<String>,
)
