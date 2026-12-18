package com.gabdumal.volvelle.transport

import com.google.gson.JsonParseException
import com.google.gson.TypeAdapter
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonToken
import com.google.gson.stream.JsonWriter

/** Serializes protocol enums with their explicit wire values instead of LSP4J's ordinal values. */
internal class StringEnumTypeAdapter<T : Enum<T>>(
    private val enumClass: Class<T>,
    private val valuesByWireName: Map<String, T>,
) : TypeAdapter<T>() {
    private val wireNamesByValue =
        valuesByWireName.entries.associate { (wireName, value) -> value to wireName }

    override fun write(
        out: JsonWriter,
        value: T,
    ) {
        val wireName =
            wireNamesByValue[value]
                ?: throw JsonParseException("No wire name is configured for ${enumClass.simpleName}.$value.")
        out.value(wireName)
    }

    override fun read(input: JsonReader): T {
        if (input.peek() != JsonToken.STRING) {
            throw JsonParseException("Expected a string value for ${enumClass.simpleName}.")
        }

        val wireName = input.nextString()
        return valuesByWireName[wireName]
            ?: throw JsonParseException("Unknown wire value '$wireName' for ${enumClass.simpleName}.")
    }
}
