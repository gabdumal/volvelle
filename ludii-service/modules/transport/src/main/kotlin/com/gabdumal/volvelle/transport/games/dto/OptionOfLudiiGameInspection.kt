package com.gabdumal.volvelle.transport.games.dto

/** One named Option declared by the Ludii game description. */
data class OptionOfLudiiGameInspection(
    val indexOfDeclaration: Int,
    val name: String,
    val items: List<ItemOfLudiiOption>,
)
