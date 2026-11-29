package com.gabdumal.volvelle.transport.games.dto

data class OptionCategoryDto(
    val declarationIndex: Int,
    val heading: String,
    val tag: String,
    val argTags: List<String>,
    val choices: List<OptionChoiceDto>,
)
