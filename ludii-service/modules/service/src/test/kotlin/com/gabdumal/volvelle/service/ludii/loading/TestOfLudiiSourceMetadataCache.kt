package com.gabdumal.volvelle.service.ludii.loading

import com.gabdumal.volvelle.service.ludii.inspection.DefinitionOfLudiiItem
import com.gabdumal.volvelle.service.ludii.inspection.DefinitionOfLudiiOption
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

class TestOfLudiiSourceMetadataCache :
    FunSpec({
        test("reuses an immutable metadata entry without retaining its transient value") {
            val cache = CacheOfLudiiSourceMetadata()
            var loadCount = 0

            val first =
                cache.getOrLoad("source-a") {
                    loadCount += 1
                    metadata("source-a") to "fresh-game-a"
                }
            val second =
                cache.getOrLoad("source-a") {
                    loadCount += 1
                    metadata("source-a") to "unused-game"
                }

            loadCount shouldBe 1
            first.wasCacheHit shouldBe false
            first.transientValue shouldBe "fresh-game-a"
            second.wasCacheHit shouldBe true
            second.transientValue shouldBe null
            (second.metadata === first.metadata) shouldBe true
        }

        test("source changes and explicit invalidation both force deterministic reloads") {
            val cache = CacheOfLudiiSourceMetadata()
            var loadCount = 0

            cache.getOrLoad("source-before-change") {
                loadCount += 1
                metadata("source-before-change") to Unit
            }
            cache.getOrLoad("source-after-change") {
                loadCount += 1
                metadata("source-after-change") to Unit
            }
            cache.invalidate("source-after-change") shouldBe true
            cache.getOrLoad("source-after-change") {
                loadCount += 1
                metadata("source-after-change") to Unit
            }

            loadCount shouldBe 3
            cache.snapshot().countOfEntries shouldBe 2
        }

        test("least-recently-used entries are evicted while an active caller keeps its snapshot") {
            val cache = CacheOfLudiiSourceMetadata(maximumCountOfEntries = 2, maximumRetainedBytes = 16_384)
            val first =
                cache.getOrLoad("source-a") {
                    metadata("source-a", "active-item") to "active-game"
                }
            cache.getOrLoad("source-b") { metadata("source-b") to Unit }
            cache.getOrLoad("source-a") { metadata("source-a") to Unit }
            cache.getOrLoad("source-c") { metadata("source-c") to Unit }

            cache.snapshot().countOfEntries shouldBe 2
            first.metadata.options
                .single()
                .items
                .single()
                .name shouldBe "active-item"
            cache
                .getOrLoad("source-b") {
                    metadata("source-b") to Unit
                }.wasCacheHit shouldBe false
        }

        test("retained bytes remain bounded and oversized entries are not cached") {
            val cache = CacheOfLudiiSourceMetadata(maximumCountOfEntries = 8, maximumRetainedBytes = 1_100)

            repeat(12) { index ->
                val fingerprint = "source-$index"
                cache.getOrLoad(fingerprint) { metadata(fingerprint) to Unit }
                (cache.snapshot().retainedBytes <= 1_100L) shouldBe true
            }

            var oversizedLoadCount = 0
            repeat(2) {
                val oversized =
                    cache.getOrLoad("source-large") {
                        oversizedLoadCount += 1
                        metadata("source-large", "x".repeat(1_000)) to Unit
                    }
                oversized.wasCacheHit shouldBe false
            }
            oversizedLoadCount shouldBe 2
            (cache.snapshot().retainedBytes <= 1_100L) shouldBe true
            cache.snapshot().countOfEntries shouldBe 2
        }

        test("does not hold the cache lock while preparing metadata") {
            val cache = CacheOfLudiiSourceMetadata()
            val preparationStarted = CountDownLatch(1)
            val releasePreparation = CountDownLatch(1)
            val secondPreparationFinished = CountDownLatch(1)
            val firstThread =
                thread {
                    cache.getOrLoad("slow-source") {
                        preparationStarted.countDown()
                        check(releasePreparation.await(2, TimeUnit.SECONDS))
                        metadata("slow-source") to Unit
                    }
                }
            val secondThread =
                thread(start = false) {
                    cache.getOrLoad("fast-source") { metadata("fast-source") to Unit }
                    secondPreparationFinished.countDown()
                }
            val completedWhileFirstWasPreparing =
                try {
                    preparationStarted.await(1, TimeUnit.SECONDS) shouldBe true
                    secondThread.start()
                    secondPreparationFinished.await(1, TimeUnit.SECONDS)
                } finally {
                    releasePreparation.countDown()
                    firstThread.join(2_000)
                    secondThread.join(2_000)
                }

            completedWhileFirstWasPreparing shouldBe true
            firstThread.isAlive shouldBe false
            secondThread.isAlive shouldBe false
        }

        test("metadata snapshots and nested item lists are immutable") {
            val cache = CacheOfLudiiSourceMetadata()
            val lookup = cache.getOrLoad("source-a") { metadata("source-a") to Unit }
            val options = lookup.metadata.options as MutableList<DefinitionOfLudiiOption>
            val items =
                lookup.metadata.options
                    .single()
                    .items as MutableList<DefinitionOfLudiiItem>

            shouldThrow<UnsupportedOperationException> {
                options.add(DefinitionOfLudiiOption("mutation", emptyList()))
            }
            shouldThrow<UnsupportedOperationException> {
                items.add(DefinitionOfLudiiItem("mutation", null, "option/mutation"))
            }
        }
    }) {
    companion object {
        private fun metadata(
            fingerprint: String,
            itemName: String = "item",
        ): MetadataOfLudiiSource =
            MetadataOfLudiiSource.from(
                fingerprint,
                listOf(
                    DefinitionOfLudiiOption(
                        name = "option",
                        items =
                            listOf(
                                DefinitionOfLudiiItem(
                                    name = itemName,
                                    description = "description",
                                    selectionInLudii = "option/$itemName",
                                ),
                            ),
                    ),
                ),
            )
    }
}
