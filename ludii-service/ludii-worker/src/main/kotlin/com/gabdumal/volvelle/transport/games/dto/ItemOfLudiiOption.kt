package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/** The only Ludii-derived Item data retained by Volvelle. */
@RequiredJsonFields("name")
data class ItemOfLudiiOption(
    val name: String,
    val description: String?,
)
