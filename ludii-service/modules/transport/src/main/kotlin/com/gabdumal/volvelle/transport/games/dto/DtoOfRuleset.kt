package com.gabdumal.volvelle.transport.games.dto

data class DtoOfRuleset(
    val indexOfDeclaration: Int,
    val heading: String,
    val priority: Int,
    /** Raw primary settings declared by Ludii. */
    val settingsOfOptions: List<String>,
    /** Raw configuration lists returned by Ludii, before fixed-setting completion. */
    val allSettingsOfOptions: List<List<String>>,
    /** Variation dimension/category and its declared values, preserving iteration order. */
    val variations: Map<String, List<String>>,
    /** Complete settings that Rust can compile, one entry per Ludii configuration. */
    val configurations: List<DtoOfConfigurationOfRuleset>,
)
