package com.gabdumal.volvelle.service.ludii.loading

/**
 * Converts failures from the external Ludii API into a service-specific exception.
 * Ludii does not expose a stable typed exception hierarchy for parser/compiler failures,
 * so this narrow adapter boundary intentionally catches ordinary Exceptions. JVM Errors
 * are not caught and therefore remain fatal.
 */
@Suppress("TooGenericExceptionCaught")
internal inline fun <T> executeLudiiOperation(
    operation: String,
    block: () -> T,
): T =
    try {
        block()
    } catch (failure: Exception) {
        throw ExceptionOfLudiiOperation(operation, failure)
    }

class ExceptionOfLudiiOperation(
    operation: String,
    cause: Throwable,
) : RuntimeException("Ludii could not $operation: ${cause.message ?: cause.javaClass.name}", cause)
