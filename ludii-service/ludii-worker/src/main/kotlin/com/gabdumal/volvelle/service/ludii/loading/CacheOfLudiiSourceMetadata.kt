package com.gabdumal.volvelle.service.ludii.loading

import com.gabdumal.volvelle.service.ludii.inspection.DefinitionOfLudiiOption
import java.util.Collections

/** A small LRU of immutable option definitions, keyed by the source fingerprint. */
internal class CacheOfLudiiSourceMetadata(
    private val maximumCountOfEntries: Int = DEFAULT_MAXIMUM_COUNT_OF_ENTRIES,
) {
    private val lock = Any()
    private val entries = LinkedHashMap<String, MetadataOfLudiiSource>(16, 0.75f, true)
    private val preparations = HashMap<String, PreparationOfSourceMetadata>()

    init {
        require(maximumCountOfEntries > 0) { "The source metadata cache must allow at least one entry." }
    }

    /**
     * Coalesces cold preparation for the same source while allowing different sources to prepare independently.
     * Only the caller that prepares a source receives its transient game; waiters receive immutable metadata.
     */
    fun <Transient> getOrLoad(
        fingerprint: String,
        load: () -> Pair<MetadataOfLudiiSource, Transient>,
    ): LookupOfLudiiSourceMetadata<Transient> {
        require(fingerprint.isNotBlank()) { "A source metadata cache key must not be blank." }

        val preparation =
            synchronized(lock) {
                entries[fingerprint]?.let { return LookupOfLudiiSourceMetadata(it, null) }
                preparations.getOrPut(fingerprint) { PreparationOfSourceMetadata() }.also {
                    it.countOfUsers += 1
                }
            }

        try {
            return synchronized(preparation.lock) {
                preparation.metadata?.let { return@synchronized LookupOfLudiiSourceMetadata(it, null) }
                preparation.failure?.let { throw it }

                val cachedMetadata = synchronized(lock) { entries[fingerprint] }
                if (cachedMetadata != null) {
                    preparation.metadata = cachedMetadata
                    LookupOfLudiiSourceMetadata(cachedMetadata, null)
                } else {
                    val (loadedMetadata, transientValue) =
                        runCatching(load)
                            .onFailure { preparation.failure = it }
                            .getOrThrow()
                    val metadata =
                        synchronized(lock) {
                            entries[fingerprint] ?: loadedMetadata.also {
                                entries[fingerprint] = it
                                if (entries.size > maximumCountOfEntries) {
                                    val eldestKey =
                                        entries.entries
                                            .iterator()
                                            .next()
                                            .key
                                    entries.remove(eldestKey)
                                }
                            }
                        }
                    preparation.metadata = metadata
                    LookupOfLudiiSourceMetadata(metadata, transientValue)
                }
            }
        } finally {
            synchronized(lock) {
                preparation.countOfUsers -= 1
                if (preparation.countOfUsers == 0 && preparations[fingerprint] === preparation) {
                    preparations.remove(fingerprint)
                }
            }
        }
    }

    companion object {
        const val DEFAULT_MAXIMUM_COUNT_OF_ENTRIES = 32
    }

    private class PreparationOfSourceMetadata {
        val lock = Any()
        var countOfUsers = 0
        var metadata: MetadataOfLudiiSource? = null
        var failure: Throwable? = null
    }
}

internal data class LookupOfLudiiSourceMetadata<Transient>(
    val metadata: MetadataOfLudiiSource,
    val transientValue: Transient?,
)

internal data class MetadataOfLudiiSource(
    val options: List<DefinitionOfLudiiOption>,
) {
    companion object {
        fun from(options: List<DefinitionOfLudiiOption>): MetadataOfLudiiSource {
            val immutableOptions =
                Collections.unmodifiableList(
                    options.map { option ->
                        option.copy(
                            items = Collections.unmodifiableList(option.items.map { item -> item.copy() }),
                        )
                    },
                )
            return MetadataOfLudiiSource(immutableOptions)
        }
    }
}
