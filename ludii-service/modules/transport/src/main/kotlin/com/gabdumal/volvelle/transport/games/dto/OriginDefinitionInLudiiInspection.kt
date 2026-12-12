package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/** A named configuration source declared by the Ludii description. */
@RequiredJsonFields("kind", "displayName", "indexOfDeclaration", "options")
data class OriginDefinitionInLudiiInspection(
    val kind: KindOfOriginDefinitionInLudiiInspection,
    /** "Default game" or the exact ruleset name, independent of its allowed variations. */
    val displayName: String,
    /** Zero is reserved for the Default game definition. */
    val indexOfDeclaration: Int,
    val options: List<OptionDefinitionOfOriginInLudiiInspection>,
)
