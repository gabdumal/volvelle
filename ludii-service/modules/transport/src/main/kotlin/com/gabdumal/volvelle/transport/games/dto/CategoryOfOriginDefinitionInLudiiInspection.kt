package com.gabdumal.volvelle.transport.games.dto

/** Selections that one Origin Definition permits for one Ludii option category. */
data class CategoryOfOriginDefinitionInLudiiInspection(
    val headingOfOptionCategory: String,
    /** Wire values are "fixed" and "variation". */
    val selectionMode: String,
    val selectionOfBase: String,
    /** Exact full Ludii selection strings, including the category heading. */
    val selections: List<String>,
)
