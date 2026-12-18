package com.gabdumal.volvelle.transport

import io.kotest.core.spec.style.FunSpec
import java.io.ByteArrayOutputStream
import java.io.PrintStream
import java.nio.charset.StandardCharsets

class TestOfServerOfRpc :
    FunSpec({
        test("captures protocol stdout and redirects later startup output to stderr") {
            val previousStandardOutput = System.out
            val previousStandardError = System.err
            val protocolBytes = ByteArrayOutputStream()
            val diagnosticBytes = ByteArrayOutputStream()
            val protocolStream = PrintStream(protocolBytes, true, StandardCharsets.UTF_8)
            val diagnosticStream = PrintStream(diagnosticBytes, true, StandardCharsets.UTF_8)

            try {
                System.setOut(protocolStream)
                System.setErr(diagnosticStream)

                val capturedProtocolOutput = ServerOfRpc.redirectStandardOutputToStandardError()
                System.out.println("Ludii initialization diagnostic")

                check(capturedProtocolOutput === protocolStream)
                check(protocolBytes.size() == 0)
                check(System.out === diagnosticStream)
                check(
                    diagnosticBytes.toString(StandardCharsets.UTF_8).contains("Ludii initialization diagnostic"),
                )
            } finally {
                System.setOut(previousStandardOutput)
                System.setErr(previousStandardError)
                protocolStream.close()
                diagnosticStream.close()
            }
        }
    })
