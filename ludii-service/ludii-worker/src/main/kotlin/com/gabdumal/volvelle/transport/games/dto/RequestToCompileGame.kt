package com.gabdumal.volvelle.transport.games.dto

import com.gabdumal.volvelle.transport.RequiredJsonFields

/**
 * Requests compilation of one complete Option–Item selection set.
 * An empty set is valid for games without Options.
 */
@RequiredJsonFields("contentOfSource", "selections")
data class RequestToCompileGame(
    val contentOfSource: String,
    val selections: List<SelectionOfOption>,
)
