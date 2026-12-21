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
        test("reuses immutable metadata without retaining the first caller's game") {
            val cache = CacheOfLudiiSourceMetadata()
            var loadCount = 0

            val first =
                cache.getOrLoad("source-a") {
                    loadCount += 1
                    metadata() to "fresh-game-a"
                }
            val second =
                cache.getOrLoad("source-a") {
                    loadCount += 1
                    metadata() to "unused-game"
                }

            loadCount shouldBe 1
            first.transientValue shouldBe "fresh-game-a"
            second.transientValue shouldBe null
            (second.metadata === first.metadata) shouldBe true
        }

        test("evicts the least recently used source when the entry limit is reached") {
            val cache = CacheOfLudiiSourceMetadata(maximumCountOfEntries = 2)
            cache.getOrLoad("source-a") { metadata() to Unit }
            cache.getOrLoad("source-b") { metadata() to Unit }
            cache.getOrLoad("source-a") { metadata() to Unit }
            cache.getOrLoad("source-c") { metadata() to Unit }

            var loadCount = 0
            cache.getOrLoad("source-b") {
                loadCount += 1
                metadata() to Unit
            }
            loadCount shouldBe 1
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
                        metadata() to Unit
                    }
                }
            val secondThread =
                thread(start = false) {
                    cache.getOrLoad("fast-source") { metadata() to Unit }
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

        test("metadata and nested item definitions are immutable") {
            val lookup = CacheOfLudiiSourceMetadata().getOrLoad("source-a") { metadata() to Unit }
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
        private fun metadata(): MetadataOfLudiiSource =
            MetadataOfLudiiSource.from(
                listOf(
                    DefinitionOfLudiiOption(
                        name = "option",
                        items =
                            listOf(
                                DefinitionOfLudiiItem(
                                    name = "item",
                                    description = "description",
                                    selectionInLudii = "option/item",
                                ),
                            ),
                    ),
                ),
            )
    }
}
