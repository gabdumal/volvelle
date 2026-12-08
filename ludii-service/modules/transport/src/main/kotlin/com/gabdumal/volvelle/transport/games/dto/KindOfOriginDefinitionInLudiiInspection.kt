package com.gabdumal.volvelle.transport.games.dto

import com.google.gson.annotations.SerializedName

enum class KindOfOriginDefinitionInLudiiInspection {
    @SerializedName("defaultGame")
    DEFAULT_GAME,

    @SerializedName("ruleset")
    RULESET,
}
