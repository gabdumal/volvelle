package com.gabdumal.volvelle.service.ludii.loading

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe

class TestOfLudiiOperation :
    FunSpec({
        test("wraps ordinary Ludii failures with operation context and preserves the cause") {
            val cause = IllegalArgumentException("invalid option")

            val exception =
                shouldThrow<ExceptionOfLudiiOperation> {
                    executeLudiiOperation("compile a candidate") {
                        throw cause
                    }
                }

            exception.message shouldBe "Ludii could not compile a candidate: invalid option"
            exception.cause shouldBe cause
        }

        test("does not convert JVM errors into candidate failures") {
            val fatalError = AssertionError("fatal JVM-level failure")

            val thrown =
                shouldThrow<AssertionError> {
                    executeLudiiOperation("compile a candidate") {
                        throw fatalError
                    }
                }

            thrown shouldBe fatalError
        }
    })
