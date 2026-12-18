package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/** One named Option declared by the Ludii game description. */
@RequiredJsonFields("indexOfDeclaration", "name", "items")
data class OptionOfLudiiGameInspection(
    val indexOfDeclaration: Int,
    val name: String,
    val items: List<ItemOfLudiiOption>,
)
