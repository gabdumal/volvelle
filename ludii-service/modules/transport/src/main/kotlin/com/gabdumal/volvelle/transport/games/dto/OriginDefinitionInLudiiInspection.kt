package com.gabdumal.volvelle.transport.games.dto

/** A named configuration source declared by the Ludii description. */
data class OriginDefinitionInLudiiInspection(
    /** Wire values are "defaultGame" and "ruleset". */
    val kind: String,
    /** "Default Game" or the exact ruleset name, independent of its allowed variations. */
    val displayName: String,
    /** Zero is reserved for the Default Game definition. */
    val indexOfDeclaration: Int,
    val priority: Int,
    val categories: List<CategoryOfOriginDefinitionInLudiiInspection>,
)
