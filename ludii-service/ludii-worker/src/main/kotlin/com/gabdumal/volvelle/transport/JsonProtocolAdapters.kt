package com.gabdumal.volvelle.transport

import com.google.gson.Gson
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import com.google.gson.TypeAdapter
import com.google.gson.TypeAdapterFactory
import com.google.gson.reflect.TypeToken
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonToken
import com.google.gson.stream.JsonWriter

/** Declares the JSON fields that must be present and non-null when decoding this DTO. */
@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.RUNTIME)
annotation class RequiredJsonFields(
    vararg val names: String,
)

/** Enforces Kotlin DTO non-null constructor fields before Gson's reflective adapter populates them. */
internal class RequiredJsonFieldsTypeAdapterFactory : TypeAdapterFactory {
    override fun <T> create(
        gson: Gson,
        type: TypeToken<T>,
    ): TypeAdapter<T>? {
        val requiredFields =
            type.rawType
                .getAnnotation(RequiredJsonFields::class.java)
                ?.names
                ?.toSet()
                ?: return null
        val delegate = gson.getDelegateAdapter(this, type)

        return object : TypeAdapter<T>() {
            override fun read(input: JsonReader): T? {
                val json = JsonParser.parseReader(input)
                if (!json.isJsonObject) {
                    throw JsonParseException("Expected an object for ${type.rawType.simpleName}.")
                }

                val jsonObject = json.asJsonObject
                val missingFields =
                    requiredFields.filter { field ->
                        !jsonObject.has(field) || jsonObject.get(field).isJsonNull
                    }
                if (missingFields.isNotEmpty()) {
                    val namesOfMissingFields = missingFields.sorted().joinToString()
                    throw JsonParseException(
                        "Missing required JSON field(s) for ${type.rawType.simpleName}: " +
                            "$namesOfMissingFields.",
                    )
                }

                return delegate.fromJsonTree(json)
            }

            override fun write(
                output: JsonWriter,
                value: T?,
            ) {
                delegate.write(output, value)
            }
        }
    }
}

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
