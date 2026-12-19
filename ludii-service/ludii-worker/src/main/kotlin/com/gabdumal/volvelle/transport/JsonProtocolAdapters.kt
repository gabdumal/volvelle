package com.gabdumal.volvelle.transport

import com.google.gson.Gson
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import com.google.gson.TypeAdapter
import com.google.gson.TypeAdapterFactory
import com.google.gson.annotations.SerializedName
import com.google.gson.reflect.TypeToken
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonToken
import com.google.gson.stream.JsonWriter
import java.lang.reflect.Modifier

/** Declares required fields; all other JSON properties must match a declared DTO field. */
@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.RUNTIME)
annotation class RequiredJsonFields(
    vararg val names: String,
)

/** Enforces the strict declared DTO object shape before Gson's reflective adapter populates a DTO. */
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
        val declaredFields =
            type.rawType.declaredFields
                .filterNot {
                    it.isSynthetic || Modifier.isStatic(it.modifiers) || Modifier.isTransient(it.modifiers)
                }
        // Only the primary serialized name is accepted; SerializedName.alternate is a legacy alias.
        val acceptedFields =
            declaredFields
                .map { field -> field.getAnnotation(SerializedName::class.java)?.value ?: field.name }
                .toSet()
        val undeclaredRequiredFields = requiredFields - acceptedFields
        require(undeclaredRequiredFields.isEmpty()) {
            "Required JSON field(s) ${undeclaredRequiredFields.sorted().joinToString()} " +
                "are not declared by ${type.rawType.simpleName}."
        }
        val delegate = gson.getDelegateAdapter(this, type)

        return object : TypeAdapter<T>() {
            override fun read(input: JsonReader): T? {
                val json = JsonParser.parseReader(input)
                val jsonObject = requireJsonObject(json, type.rawType.simpleName)
                validateFields(jsonObject, acceptedFields, requiredFields, type.rawType.simpleName)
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

private fun requireJsonObject(
    json: JsonElement,
    typeName: String,
): JsonObject {
    if (!json.isJsonObject) {
        throw JsonParseException("Expected an object for $typeName.")
    }
    return json.asJsonObject
}

private fun validateFields(
    jsonObject: JsonObject,
    acceptedFields: Set<String>,
    requiredFields: Set<String>,
    typeName: String,
) {
    val unknownFields = jsonObject.keySet() - acceptedFields
    if (unknownFields.isNotEmpty()) {
        throw JsonParseException(
            "Unknown JSON field(s) for $typeName: ${unknownFields.sorted().joinToString()}.",
        )
    }

    val missingFields =
        requiredFields.filter { field ->
            !jsonObject.has(field) || jsonObject.get(field).isJsonNull
        }
    if (missingFields.isNotEmpty()) {
        throw JsonParseException(
            "Missing required JSON field(s) for $typeName: ${missingFields.sorted().joinToString()}.",
        )
    }
}
