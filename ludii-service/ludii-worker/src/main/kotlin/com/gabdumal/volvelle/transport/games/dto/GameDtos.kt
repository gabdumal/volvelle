package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/** The only Ludii-derived item data retained by Volvelle. */
@RequiredJsonFields("name")
data class ItemOfLudiiOption(
    val name: String,
    val description: String?,
)

/** A complete configuration choice expressed independently of Ludii's native setting syntax. */
@RequiredJsonFields("nameOfOption", "nameOfItem")
data class SelectionOfOption(
    val nameOfOption: String,
    val nameOfItem: String,
)

/** One named option declared by the Ludii game description. */
@RequiredJsonFields("indexOfDeclaration", "name", "items")
data class OptionOfLudiiGameInspection(
    val indexOfDeclaration: Int,
    val name: String,
    val items: List<ItemOfLudiiOption>,
)

/** A named configuration source declared by the Ludii description. */
@RequiredJsonFields("kind", "displayName", "indexOfDeclaration", "options")
data class OriginDefinitionInLudiiInspection(
    val kind: KindOfOriginDefinitionInLudiiInspection,
    /** "Default game" or the exact ruleset name, independent of its allowed variations. */
    val displayName: String,
    /** Zero is reserved for the Default game definition. */
    val indexOfDeclaration: Int,
    val options: List<OptionDefinitionOfOriginInLudiiInspection>,
)

/** The base item and permitted items defined by one origin for one option. */
@RequiredJsonFields("nameOfOption", "selectionMode", "nameOfBaseItem", "namesOfAllowedItems")
data class OptionDefinitionOfOriginInLudiiInspection(
    val nameOfOption: String,
    val selectionMode: SelectionModeOfOriginDefinitionInLudiiInspection,
    val nameOfBaseItem: String,
    val namesOfAllowedItems: List<String>,
)

@RequiredJsonFields("code", "message")
data class GameDiagnostic(
    val code: String,
    val message: String,
    val details: String? = null,
)

/** Exact, required source text of the imported .lud description. */
@RequiredJsonFields("contentOfSource")
data class RequestToInspectGame(
    val contentOfSource: String,
)

/** Requests compilation of one complete option–item selection set. */
@RequiredJsonFields("contentOfSource", "selections")
data class RequestToCompileGame(
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
)

@RequiredJsonFields("successOfCompilation", "diagnostics")
data class ResponseOfLudiiGameCompilation(
    val successOfCompilation: Boolean,
    val diagnostics: List<GameDiagnostic>,
)

/** Immutable option, item, and origin vocabulary extracted from a default-loaded game. */
@RequiredJsonFields("options", "originDefinitions")
data class ResponseOfLudiiGameInspection(
    val options: List<OptionOfLudiiGameInspection>,
    val originDefinitions: List<OriginDefinitionInLudiiInspection>,
)

enum class KindOfOriginDefinitionInLudiiInspection {
    DEFAULT_GAME,

    RULESET,
}

enum class SelectionModeOfOriginDefinitionInLudiiInspection {
    FIXED,

    VARIATION,
}
