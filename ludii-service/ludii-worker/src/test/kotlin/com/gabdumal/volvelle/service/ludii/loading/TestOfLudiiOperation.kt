package com.gabdumal.volvelle.service.ludii.loading

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import java.util.concurrent.CancellationException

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

        test("propagates cancellation without wrapping it") {
            val cancellation = CancellationException("The trial was cancelled.")

            val thrown =
                shouldThrow<CancellationException> {
                    executeLudiiOperation("execute a trial") {
                        throw cancellation
                    }
                }

            thrown shouldBe cancellation
        }

        test("restores the interrupt flag when an operation is interrupted") {
            val interruption = InterruptedException("The operation was interrupted.")

            try {
                val thrown =
                    shouldThrow<InterruptedException> {
                        executeLudiiOperation("execute a trial") {
                            throw interruption
                        }
                    }

                thrown shouldBe interruption
                Thread.currentThread().isInterrupted shouldBe true
            } finally {
                Thread.interrupted()
            }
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
