package com.gabdumal.volvelle.runtime

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.string.shouldContain
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.charset.StandardCharsets.UTF_8
import java.nio.file.Files
import java.nio.file.Path
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Exercises all Ludii operation groups through one real runtime process and RPC stream. */
class IntegrationTestOfLudiiRuntimeProcess :
    FunSpec({
        test("reuses one runtime process for inspection, compilation, agent discovery, and Trials") {
            val libraryDirectory =
                Path.of(
                    requireNotNull(System.getProperty("volvelle.runtime.libraryDirectory")) {
                        "The test must run with the runtime installDist output available."
                    },
                )
            val fixture =
                Files.readString(
                    Path.of(
                        requireNotNull(System.getProperty("volvelle.runtime.fixture")) {
                            "The Tic-Tac-Toe integration fixture path was not configured."
                        },
                    ),
                )
            check(Files.isRegularFile(libraryDirectory.resolve("Ludii-1.3.14.jar"))) {
                "The installed runtime distribution does not contain Ludii-1.3.14.jar."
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
            val runtime =
                ProcessBuilder(
                    executableOfJava.toString(),
                    "-cp",
                    libraryDirectory.resolve("*").toString(),
                    "com.gabdumal.volvelle.runtime.MainKt",
                ).redirectError(ProcessBuilder.Redirect.INHERIT)
                    .start()
            val exchangeExecutor = Executors.newSingleThreadExecutor()

            try {
                val protocolInfo =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 1,
                        method = "worker.getProtocolInfo",
                        parameters = """{"clientProtocolMajorVersion":1}""",
                    )
                protocolInfo shouldContain "\"protocolMajorVersion\":1"
                protocolInfo shouldContain "\"compatible\":true"

                val incompatibleProtocolInfo =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 2,
                        method = "worker.getProtocolInfo",
                        parameters = """{"clientProtocolMajorVersion":2}""",
                    )
                incompatibleProtocolInfo shouldContain "\"compatible\":false"

                val inspectionBeforeTrials =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 3,
                        method = "game.inspect",
                        parameters = """{"contentOfSource":${fixture.asJsonString()}}""",
                    )
                inspectionBeforeTrials shouldContain "\"options\""
                inspectionBeforeTrials shouldContain "\"originDefinitions\""

                val compilation =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 4,
                        method = "game.compile",
                        parameters = """{"contentOfSource":${fixture.asJsonString()},"selections":[]}""",
                    )
                compilation shouldContain "\"successOfCompilation\":true"

                val agentsForGame =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 5,
                        method = "ludii.listAgentsForGame",
                        parameters = """{"contentOfSource":${fixture.asJsonString()},"selections":[]}""",
                    )
                agentsForGame shouldContain "\"registeredAgentNames\""
                agentsForGame shouldContain "Random"

                val inspectedAgents =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 6,
                        method = "ludii.inspectAgents",
                        parameters = """{"registeredNames":["Random"]}""",
                    )
                inspectedAgents shouldContain """"registeredName":"Random""""

                val trial =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 7,
                        method = "simulation.executeTrial",
                        parameters = trialRequest(fixture, "000000000005"),
                        timeoutSeconds = 120,
                    )
                trial shouldContain """"status":"completed""""
                trial shouldContain "\"serializedMoves\""

                val secondTrial =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 8,
                        method = "simulation.executeTrial",
                        parameters = trialRequest(fixture, "000000000006"),
                        timeoutSeconds = 120,
                    )
                secondTrial shouldContain """"status":"completed""""

                val inspectionAfterTrials =
                    exchange(
                        runtime,
                        exchangeExecutor,
                        id = 9,
                        method = "game.inspect",
                        parameters = """{"contentOfSource":${fixture.asJsonString()}}""",
                    )
                inspectionAfterTrials shouldContain "\"originDefinitions\""
            } finally {
                exchangeExecutor.shutdownNow()
                runtime.outputStream.close()
                if (!runtime.waitFor(5, TimeUnit.SECONDS)) {
                    runtime.destroy()
                }
                if (!runtime.waitFor(5, TimeUnit.SECONDS)) {
                    runtime.destroyForcibly()
                    runtime.waitFor(5, TimeUnit.SECONDS)
                }
            }
        }
    })

private fun exchange(
    runtime: Process,
    executor: ExecutorService,
    id: Int,
    method: String,
    parameters: String,
    timeoutSeconds: Long = 30,
): String =
    executor
        .submit<String> {
            val content =
                """{"jsonrpc":"2.0","id":$id,"method":"$method","params":$parameters}"""
            val contentBytes = content.toByteArray(UTF_8)
            val frame = "Content-Length: ${contentBytes.size}\r\n\r\n".toByteArray(UTF_8) + contentBytes
            runtime.outputStream.apply {
                write(frame)
                flush()
            }
            readRpcMessage(runtime.inputStream)
        }.get(timeoutSeconds, TimeUnit.SECONDS)

private fun readRpcMessage(input: InputStream): String {
    val headers = ByteArrayOutputStream()
    while (true) {
        val currentByte = input.read()
        check(currentByte >= 0) { "The Ludii runtime closed stdout before returning an RPC response." }
        headers.write(currentByte)
        val headerBytes = headers.toByteArray()
        val length = headerBytes.size
        if (
            length >= 4 &&
            headerBytes.copyOfRange(length - 4, length).contentEquals(
                byteArrayOf('\r'.code.toByte(), '\n'.code.toByte(), '\r'.code.toByte(), '\n'.code.toByte()),
            )
        ) {
            break
        }
    }
    val headerText = headers.toString(UTF_8)
    val contentLength =
        Regex("(?im)^Content-Length:\\s*(\\d+)")
            .find(headerText)
            ?.groupValues
            ?.get(1)
            ?.toInt()
            ?: error("The Ludii runtime returned an RPC frame without Content-Length: $headerText")
    val body = input.readNBytes(contentLength)
    check(body.size == contentLength) { "The Ludii runtime returned a truncated RPC response." }
    return body.toString(UTF_8)
}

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
            "leniency": null
          }
        },
        {
          "numberOfPlayer": 2,
          "slotOfAgent": 2,
          "registeredAgentName": "Random",
          "configuration": {
            "maxSecondsPerMove": null,
            "maxIterationsPerMove": null,
            "maxSearchDepthPerMove": null,
            "leniency": null
          }
        }
      ]
    }
    """.trimIndent()

private fun String.asJsonString(): String =
    buildString {
        append('"')
        for (character in this@asJsonString) {
            when (character) {
                '\\' -> append("\\\\")
                '"' -> append("\\\"")
                '\n' -> append("\\n")
                '\r' -> append("\\r")
                '\t' -> append("\\t")
                else -> append(character)
            }
        }
        append('"')
    }
