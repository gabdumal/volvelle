package com.gabdumal.volvelle.transport.games.dto

/** The base Item and permitted Items defined by one Origin for one Option. */
data class OptionDefinitionOfOriginInLudiiInspection(
    val nameOfOption: String,
    val selectionMode: SelectionModeOfOriginDefinitionInLudiiInspection,
    val nameOfBaseItem: String,
    val namesOfAllowedItems: List<String>,
)
