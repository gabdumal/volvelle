package com.gabdumal.volvelle.transport

/** Declares the JSON fields that must be present and non-null when decoding this DTO. */
@Target(AnnotationTarget.CLASS)
@Retention(AnnotationRetention.RUNTIME)
annotation class RequiredJsonFields(
    vararg val names: String,
)
