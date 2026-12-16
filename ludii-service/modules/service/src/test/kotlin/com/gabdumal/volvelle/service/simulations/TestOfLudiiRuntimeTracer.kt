package com.gabdumal.volvelle.service.simulations

import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import java.nio.file.Files
import java.util.concurrent.TimeUnit

class TestOfLudiiRuntimeTracer :
    FunSpec({
        test("captures JVM memory samples often enough for sub-second measurement windows") {
            val directory = Files.createTempDirectory("volvelle-runtime-trace-test")
            try {
                val tracer = TracerOfLudiiRuntime(directory)
                try {
                    TimeUnit.MILLISECONDS.sleep(350)
                } finally {
                    tracer.close()
                }

                val trace =
                    Files.list(directory).use { paths ->
                        paths
                            .filter { it.fileName.toString().startsWith("runtime-") }
                            .findFirst()
                            .orElseThrow()
                    }
                val samples =
                    Files.readAllLines(trace).count { line ->
                        line.contains(""""eventType":"runtime_sample"""")
                    }

                (samples >= 3) shouldBe true
            } finally {
                Files.list(directory).use { paths ->
                    paths.forEach { path -> Files.deleteIfExists(path) }
                }
                Files.deleteIfExists(directory)
            }
        }
    })
