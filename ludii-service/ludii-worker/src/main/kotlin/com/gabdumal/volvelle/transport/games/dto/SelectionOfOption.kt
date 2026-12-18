package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/** A complete configuration choice expressed independently of Ludii's native setting syntax. */
@RequiredJsonFields("nameOfOption", "nameOfItem")
data class SelectionOfOption(
    val nameOfOption: String,
    val nameOfItem: String,
)
