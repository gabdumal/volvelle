package com.gabdumal.volvelle.transport.stdio

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import java.io.InputStream
import java.io.OutputStream

class StdioTransport(
    private val requestHandler: RequestHandler,
    input: InputStream = System.`in`,
    output: OutputStream = System.out,
) {
    private val reader = input.bufferedReader(Charsets.UTF_8)
    private val writer = output.bufferedWriter(Charsets.UTF_8)

    private val json =
        Json {
            explicitNulls = false
            encodeDefaults = true
        }

    suspend fun run() {
        while (true) {
            val line =
                withContext(Dispatchers.IO) {
                    reader.readLine()
                } ?: break

            if (line.isBlank()) {
                continue
            }

            val response = handleLine(line)

            withContext(Dispatchers.IO) {
                writer.write(json.encodeToString(response))
                writer.newLine()
                writer.flush()
            }
        }
    }

    private suspend fun handleLine(line: String): StdioResponse {
        val request =
            try {
                json.decodeFromString<StdioRequest>(line)
            } catch (exception: SerializationException) {
                System.err.println(
                    "Invalid stdio request: ${exception.message}",
                )

                return StdioResponse(
                    id = null,
                    error =
                        StdioError(
                            code = "invalid_request",
                            message = "The request could not be parsed.",
                        ),
                )
            }

        return try {
            requestHandler.handle(request)
        } catch (exception: CancellationException) {
            throw exception
        } catch (exception: Exception) {
            System.err.println(
                "Request handler failed: ${exception.message}",
            )
            exception.printStackTrace(System.err)

            StdioResponse(
                id = request.id,
                error =
                    StdioError(
                        code = "internal_error",
                        message = "An internal error occurred.",
                    ),
            )
        }
    }
}
