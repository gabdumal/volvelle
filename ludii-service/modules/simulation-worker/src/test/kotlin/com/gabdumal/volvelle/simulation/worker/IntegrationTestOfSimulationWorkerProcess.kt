package com.gabdumal.volvelle.simulation.worker

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.charset.StandardCharsets.UTF_8
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Starts the same dedicated JVM entry point that Rust launches and exercises its real
 * Content-Length JSON-RPC boundary. This catches classpath, process-entry-point, framing,
 * serialization, and Ludii execution regressions that executor-only tests cannot detect.
 */
class IntegrationTestOfSimulationWorkerProcess :
    FunSpec({
        test("reuses one dedicated worker process for sequential trials over JSON-RPC") {
            val libraryDirectory =
                Path.of(
                    requireNotNull(System.getProperty("volvelle.simulationWorker.libraryDirectory")) {
                        "The test must run with the simulation-worker installDist output available."
                    },
                )
            val fixture =
                Files.readString(
                    Path.of(
                        requireNotNull(System.getProperty("volvelle.simulationWorker.fixture")) {
                            "The Tic-Tac-Toe integration fixture path was not configured."
                        },
                    ),
                )
            val executableOfJava =
                Path.of(
                    System.getProperty("java.home"),
                    "bin",
                    if (System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
                        "java.exe"
                    } else {
                        "java"
                    },
                )
            check(Files.isRegularFile(libraryDirectory.resolve("Ludii-1.3.14.jar"))) {
                "The installed worker distribution does not contain Ludii-1.3.14.jar."
            }

            val worker =
                ProcessBuilder(
                    executableOfJava.toString(),
                    "-cp",
                    libraryDirectory.resolve("*").toString(),
                    "com.gabdumal.volvelle.simulation.worker.MainKt",
                ).redirectError(ProcessBuilder.Redirect.INHERIT)
                    .start()

            try {
                val trialResponse =
                    exchangeWithWorker(
                        worker,
                        id = 1,
                        method = "simulation.executeTrial",
                        parameters =
                            """
                            {
                              "idOfSimulation": "00000000-0000-4000-8000-000000000001",
                              "idOfTrial": "00000000-0000-4000-8000-000000000002",
                              "numberOfTrial": 1,
                              "expectedLudiiVersion": "1.3.14",
                              "expectedJavaVersion": "${System.getProperty("java.version")}",
                              "contentOfSource": ${fixture.asJsonString()},
                              "selections": [],
                              "seedOfGame": 1234,
                              "seedOfPlayout": 5678,
                              "maxTurnsPerPlayer": null,
                              "mappingsOfPlayersToAgentsAtInitialization": [
                                { "numberOfPlayer": 1, "slotOfAgent": 1 },
                                { "numberOfPlayer": 2, "slotOfAgent": 2 }
                              ],
                              "assignments": [
                                {
                                  "numberOfPlayer": 1,
                                  "slotOfAgent": 1,
                                  "registeredAgentName": "Random",
                                  "configuration": {
                                    "maxSecondsPerMove": null,
                                    "maxIterationsPerMove": null,
                                    "maxSearchDepthPerMove": null,
                                    "leniency": null,
                                    "parameters": {}
                                  },
                                  "seed": 1001
                                },
                                {
                                  "numberOfPlayer": 2,
                                  "slotOfAgent": 2,
                                  "registeredAgentName": "Random",
                                  "configuration": {
                                    "maxSecondsPerMove": null,
                                    "maxIterationsPerMove": null,
                                    "maxSearchDepthPerMove": null,
                                    "leniency": null,
                                    "parameters": {}
                                  },
                                  "seed": 1002
                                }
                              ]
                            }
                            """.trimIndent(),
                    )

                trialResponse shouldContain """"status":"completed""""
                trialResponse shouldContain "\"mappingsOfPlayersToAgentsAtInitialization\""
                trialResponse shouldContain "\"mappingsOfPlayersToAgentsAtCompletion\""
                trialResponse shouldContain "\"timingsOfAgents\""
                trialResponse shouldContain "\"turnsOfPlayers\""
                trialResponse shouldContain "\"serializedMoves\""
                trialResponse shouldContain "\"numberOfPlayer\""
                trialResponse shouldContain "\"slotOfAgent\""
                trialResponse shouldContain "\"totalThinkingTimeInMilliseconds\""
                trialResponse shouldNotContain "\"winnerPlayerNumber\""
                trialResponse shouldNotContain "\"playerNumber\""
                trialResponse shouldNotContain "\"agentSlot\""
                trialResponse shouldNotContain "\"totalThinkingTimeMilliseconds\""
                trialResponse shouldNotContain "\"initialPlayerToAgent\""
                trialResponse shouldNotContain "\"finalPlayerToAgent\""
                trialResponse shouldNotContain "\"turnsByPlayer\""

                // The executor closes the previous trial's AIs before responding. The same
                // worker process must remain reusable for another independent trial afterward.
                val subsequentTrialResponse =
                    exchangeWithWorker(
                        worker,
                        id = 2,
                        method = "simulation.executeTrial",
                        parameters = trialRequest(fixture, "000000000003"),
                    )
                subsequentTrialResponse shouldContain """"status":"completed""""
                subsequentTrialResponse shouldContain "\"serializedMoves\""
            } finally {
                worker.outputStream.close()
                if (!worker.waitFor(5, TimeUnit.SECONDS)) {
                    worker.destroy()
                }
                if (!worker.waitFor(5, TimeUnit.SECONDS)) {
                    worker.destroyForcibly()
                    worker.waitFor(5, TimeUnit.SECONDS)
                }
            }
        }

        test("multiplexes two allowlisted Trials through one experimental two-slot JVM") {
            val libraryDirectory =
                Path.of(
                    requireNotNull(System.getProperty("volvelle.simulationWorker.libraryDirectory")) {
                        "The test must run with the simulation-worker installDist output available."
                    },
                )
            val fixture =
                Files.readString(
                    Path.of(
                        requireNotNull(System.getProperty("volvelle.simulationWorker.fixture")) {
                            "The Tic-Tac-Toe integration fixture path was not configured."
                        },
                    ),
                )
            val executableOfJava =
                Path.of(
                    System.getProperty("java.home"),
                    "bin",
                    if (System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
                        "java.exe"
                    } else {
                        "java"
                    },
                )
            val worker =
                ProcessBuilder(
                    executableOfJava.toString(),
                    "-cp",
                    libraryDirectory.resolve("*").toString(),
                    "com.gabdumal.volvelle.simulation.worker.MainKt",
                ).apply {
                    environment()[
                        ConfigurationOfSimulationWorker.ENVIRONMENT_VARIABLE_OF_EXPERIMENTAL_TRIAL_SLOTS,
                    ] = "2"
                }.redirectError(ProcessBuilder.Redirect.INHERIT)
                    .start()

            try {
                val firstFrame =
                    rpcRequestFrame(
                        id = 101,
                        method = "simulation.executeTrial",
                        parameters = trialRequest(fixture, "000000000101"),
                    )
                val secondFrame =
                    rpcRequestFrame(
                        id = 102,
                        method = "simulation.executeTrial",
                        parameters = trialRequest(fixture, "000000000102"),
                    )
                worker.outputStream.apply {
                    write(firstFrame.toByteArray(UTF_8))
                    write(secondFrame.toByteArray(UTF_8))
                    flush()
                }

                val responses =
                    listOf(
                        readRpcMessage(worker.inputStream),
                        readRpcMessage(worker.inputStream),
                    )
                val responsesById =
                    responses.associateBy { response ->
                        Regex(""""id"\s*:\s*(\d+)""")
                            .find(response)
                            ?.groupValues
                            ?.get(1)
                            ?.toInt()
                            ?: error("JSON-RPC response omitted its numeric request ID: $response")
                    }

                responsesById.keys shouldBe setOf(101, 102)
                responsesById.values.forEach { response ->
                    response shouldContain """"status":"completed""""
                    response shouldContain "\"serializedMoves\""
                }
            } finally {
                stopWorker(worker)
            }
        }

        test("executes trials concurrently in separate isolated worker processes") {
            val libraryDirectory =
                Path.of(
                    requireNotNull(System.getProperty("volvelle.simulationWorker.libraryDirectory")) {
                        "The test must run with the simulation-worker installDist output available."
                    },
                )
            val fixture =
                Files.readString(
                    Path.of(
                        requireNotNull(System.getProperty("volvelle.simulationWorker.fixture")) {
                            "The Tic-Tac-Toe integration fixture path was not configured."
                        },
                    ),
                )
            check(Files.isRegularFile(libraryDirectory.resolve("Ludii-1.3.14.jar"))) {
                "The installed worker distribution does not contain Ludii-1.3.14.jar."
            }
            val executableOfJava =
                Path.of(
                    System.getProperty("java.home"),
                    "bin",
                    if (System.getProperty("os.name").startsWith("Windows", ignoreCase = true)) {
                        "java.exe"
                    } else {
                        "java"
                    },
                )

            val workers = mutableListOf<Process>()
            val executor = Executors.newFixedThreadPool(2)

            try {
                repeat(2) {
                    workers +=
                        ProcessBuilder(
                            executableOfJava.toString(),
                            "-cp",
                            libraryDirectory.resolve("*").toString(),
                            "com.gabdumal.volvelle.simulation.worker.MainKt",
                        ).redirectError(ProcessBuilder.Redirect.INHERIT).start()
                }

                val responses =
                    workers
                        .mapIndexed { index, worker ->
                            executor.submit<String> {
                                val identifier = (index + 10).toString().padStart(12, '0')
                                exchangeWithWorkerDirectly(
                                    worker,
                                    id = index + 1,
                                    method = "simulation.executeTrial",
                                    parameters = trialRequest(fixture, identifier),
                                )
                            }
                        }.map { it.get(120, TimeUnit.SECONDS) }

                responses.forEach { response ->
                    response shouldContain """"status":"completed""""
                    response shouldContain "\"serializedMoves\""
                }
            } finally {
                executor.shutdownNow()
                workers.forEach(::stopWorker)
            }
        }
    })

private fun trialRequest(
    fixture: String,
    suffix: String,
): String =
    """
    {
      "idOfSimulation": "10000000-0000-4000-8000-$suffix",
      "idOfTrial": "20000000-0000-4000-8000-$suffix",
      "numberOfTrial": 1,
      "expectedLudiiVersion": "1.3.14",
      "expectedJavaVersion": "${System.getProperty("java.version")}",
      "contentOfSource": ${fixture.asJsonString()},
      "selections": [],
      "seedOfGame": 1234,
      "seedOfPlayout": 5678,
      "maxTurnsPerPlayer": null,
      "mappingsOfPlayersToAgentsAtInitialization": [
        { "numberOfPlayer": 1, "slotOfAgent": 1 },
        { "numberOfPlayer": 2, "slotOfAgent": 2 }
      ],
      "assignments": [
        {
          "numberOfPlayer": 1,
          "slotOfAgent": 1,
          "registeredAgentName": "Random",
          "configuration": {
            "maxSecondsPerMove": null,
            "maxIterationsPerMove": null,
            "maxSearchDepthPerMove": null,
            "leniency": null,
            "parameters": {}
          },
          "seed": 1001
        },
        {
          "numberOfPlayer": 2,
          "slotOfAgent": 2,
          "registeredAgentName": "Random",
          "configuration": {
            "maxSecondsPerMove": null,
            "maxIterationsPerMove": null,
            "maxSearchDepthPerMove": null,
            "leniency": null,
            "parameters": {}
          },
          "seed": 1002
        }
      ]
    }
    """.trimIndent()

private fun stopWorker(worker: Process) {
    worker.outputStream.close()
    if (!worker.waitFor(5, TimeUnit.SECONDS)) {
        worker.destroy()
    }
    if (!worker.waitFor(5, TimeUnit.SECONDS)) {
        worker.destroyForcibly()
        worker.waitFor(5, TimeUnit.SECONDS)
    }
}

private fun rpcRequestFrame(
    id: Int,
    method: String,
    parameters: String,
): String {
    val message =
        """{"jsonrpc":"2.0","id":$id,"method":${method.asJsonString()},"params":$parameters}"""
    val bytes = message.toByteArray(UTF_8)
    return "Content-Length: ${bytes.size}\r\n\r\n$message"
}

private fun exchangeWithWorkerDirectly(
    worker: Process,
    id: Int,
    method: String,
    parameters: String?,
): String {
    val parametersClause = parameters?.let { ",\"params\":$it" }.orEmpty()
    val message =
        """{"jsonrpc":"2.0","id":$id,"method":${method.asJsonString()}$parametersClause}"""
    val bytes = message.toByteArray(UTF_8)
    worker.outputStream.apply {
        write("Content-Length: ${bytes.size}\r\n\r\n".toByteArray(UTF_8))
        write(bytes)
        flush()
    }

    return readRpcMessage(worker.inputStream)
}

private fun exchangeWithWorker(
    worker: Process,
    id: Int,
    method: String,
    parameters: String?,
): String {
    val parametersClause = parameters?.let { ",\"params\":$it" }.orEmpty()
    val message =
        """{"jsonrpc":"2.0","id":$id,"method":${method.asJsonString()}$parametersClause}"""
    val bytes = message.toByteArray(UTF_8)
    worker.outputStream.apply {
        write("Content-Length: ${bytes.size}\r\n\r\n".toByteArray(UTF_8))
        write(bytes)
        flush()
    }

    return CompletableFuture
        .supplyAsync { readRpcMessage(worker.inputStream) }
        .get(120, TimeUnit.SECONDS)
}

private fun readRpcMessage(input: InputStream): String {
    var contentLength: Int? = null
    while (true) {
        val line = readAsciiLine(input)
        if (line.isEmpty()) break
        val separator = line.indexOf(':')
        require(separator > 0) { "Malformed JSON-RPC response header: $line" }
        if (line.substring(0, separator).equals("Content-Length", ignoreCase = true)) {
            contentLength = line.substring(separator + 1).trim().toInt()
        }
    }

    val length = requireNotNull(contentLength) { "JSON-RPC response omitted Content-Length." }
    require(length > 0) { "JSON-RPC response had an empty payload." }
    val payload = ByteArray(length)
    var offset = 0
    while (offset < payload.size) {
        val count = input.read(payload, offset, payload.size - offset)
        check(count >= 0) { "Worker exited before the JSON-RPC response was complete." }
        offset += count
    }
    return payload.toString(UTF_8)
}

private fun readAsciiLine(input: InputStream): String {
    val line = ByteArrayOutputStream()
    while (true) {
        val nextByte = input.read()
        check(nextByte >= 0) { "Worker exited before completing a JSON-RPC response header." }
        if (nextByte == '\r'.code) {
            check(input.read() == '\n'.code) { "JSON-RPC headers must use CRLF line endings." }
            return line.toString(UTF_8)
        }
        line.write(nextByte)
    }
}

private fun String.asJsonString(): String =
    buildString(length + 2) {
        append('"')
        this@asJsonString.forEach { character ->
            when (character) {
                '\\' -> {
                    append("\\\\")
                }

                '"' -> {
                    append("\\\"")
                }

                '\b' -> {
                    append("\\b")
                }

                '\u000C' -> {
                    append("\\f")
                }

                '\n' -> {
                    append("\\n")
                }

                '\r' -> {
                    append("\\r")
                }

                '\t' -> {
                    append("\\t")
                }

                else -> {
                    if (character.code < 0x20) {
                        append("\\u%04x".format(character.code))
                    } else {
                        append(character)
                    }
                }
            }
        }
        append('"')
    }
