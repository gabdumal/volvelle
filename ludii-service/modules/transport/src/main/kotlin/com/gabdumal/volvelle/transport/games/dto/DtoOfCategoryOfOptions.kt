package com.gabdumal.volvelle.transport.games.dto

data class DtoOfCategoryOfOptions(
    val indexOfDeclaration: Int,
    val heading: String,
    val tag: String,
    val tagsOfArguments: List<String>,
    val choices: List<DtoOfChoiceOfOption>,
)
