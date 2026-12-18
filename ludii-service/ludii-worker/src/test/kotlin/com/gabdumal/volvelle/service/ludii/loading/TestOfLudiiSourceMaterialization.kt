package com.gabdumal.volvelle.service.ludii.loading

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import java.nio.file.Files
import java.nio.file.Path

class TestOfLudiiSourceMaterialization :
    FunSpec({
        val loader = LoaderOfLudiiGame()

        test("removes the materialized source directory after a successful operation") {
            var directory: Path? = null

            loader.withMaterializedSource("(game \"test\")") { file ->
                directory = file.parentFile.toPath()
                Files.isRegularFile(file.toPath()) shouldBe true
                Files.isDirectory(requireNotNull(directory)) shouldBe true
            }

            Files.exists(requireNotNull(directory)) shouldBe false
        }

        test("removes the materialized source directory after a failed operation") {
            var directory: Path? = null
            val expectedFailure = IllegalStateException("The test operation failed.")

            val thrown =
                shouldThrow<IllegalStateException> {
                    loader.withMaterializedSource("(game \"test\")") { file ->
                        directory = file.parentFile.toPath()
                        throw expectedFailure
                    }
                }

            thrown shouldBe expectedFailure
            Files.exists(requireNotNull(directory)) shouldBe false
        }
    })
