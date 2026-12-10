package com.gabdumal.volvelle.transport.games.dto

/**
 * Requests compilation of one complete Option–Item selection set.
 * An empty set is valid for games without Options.
 */
data class RequestToCompileGame(
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
)
