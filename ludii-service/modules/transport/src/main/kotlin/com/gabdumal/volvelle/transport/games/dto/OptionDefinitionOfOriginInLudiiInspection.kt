package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/** The base Item and permitted Items defined by one Origin for one Option. */
@RequiredJsonFields("nameOfOption", "selectionMode", "nameOfBaseItem", "namesOfAllowedItems")
data class OptionDefinitionOfOriginInLudiiInspection(
    val nameOfOption: String,
    val selectionMode: SelectionModeOfOriginDefinitionInLudiiInspection,
    val nameOfBaseItem: String,
    val namesOfAllowedItems: List<String>,
)
