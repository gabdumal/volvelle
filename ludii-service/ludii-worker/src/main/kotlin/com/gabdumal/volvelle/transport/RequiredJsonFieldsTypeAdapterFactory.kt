package com.gabdumal.volvelle.transport

import com.google.gson.Gson
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import com.google.gson.TypeAdapter
import com.google.gson.TypeAdapterFactory
import com.google.gson.reflect.TypeToken
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonWriter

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
