package com.gabdumal.volvelle.transport.games.dto

data class DtoOfOptionCategory(
    val indexOfDeclaration: Int,
    val heading: String,
    val tag: String,
    val tagsOfArguments: List<String>,
    val choices: List<DtoOfOptionChoice>,
)
