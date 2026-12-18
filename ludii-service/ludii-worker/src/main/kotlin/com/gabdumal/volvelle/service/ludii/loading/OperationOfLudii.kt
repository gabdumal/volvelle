package com.gabdumal.volvelle.service.ludii.loading

import java.util.concurrent.CancellationException

/**
 * Converts failures from Ludii's external API into a service-specific exception.
 * Ludii does not expose a stable typed hierarchy for engine and agent failures, so this
 * adapter boundary catches ordinary Exceptions. Cancellation and JVM Errors remain fatal.
 */
@Suppress("TooGenericExceptionCaught")
internal inline fun <T> executeLudiiOperation(
    operation: String,
    block: () -> T,
): T =
    try {
        block()
    } catch (failure: CancellationException) {
        throw failure
    } catch (failure: InterruptedException) {
        Thread.currentThread().interrupt()
        throw failure
    } catch (failure: Exception) {
        throw ExceptionOfLudiiOperation(operation, failure)
    }

class ExceptionOfLudiiOperation(
    operation: String,
    cause: Throwable,
) : RuntimeException("Ludii could not $operation: ${cause.message ?: cause.javaClass.name}", cause)
