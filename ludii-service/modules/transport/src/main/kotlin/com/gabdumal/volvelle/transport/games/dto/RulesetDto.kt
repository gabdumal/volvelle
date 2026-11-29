package com.gabdumal.volvelle.transport.games.dto

data class RulesetDto(
    val declarationIndex: Int,
    val heading: String,
    val priority: Int,
    /** Raw primary settings declared by Ludii. */
    val optionSettings: List<String>,
    /** Raw configuration lists returned by Ludii, before fixed-setting completion. */
    val allOptionSettings: List<List<String>>,
    /** Variation dimension/category and its declared values, preserving iteration order. */
    val variations: Map<String, List<String>>,
    /** Complete settings that Rust can compile, one entry per Ludii configuration. */
    val configurations: List<RulesetConfigurationDto>,
)

data class RulesetConfigurationDto(
    val configurationIndex: Int,
    val rawOptionSettings: List<String>,
    val completeOptionSettings: List<String>,
)
