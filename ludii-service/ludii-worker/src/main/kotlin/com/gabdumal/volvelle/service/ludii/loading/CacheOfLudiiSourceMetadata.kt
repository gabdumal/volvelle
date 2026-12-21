package com.gabdumal.volvelle.service.ludii.loading

import com.gabdumal.volvelle.service.ludii.inspection.DefinitionOfLudiiOption
import java.util.Collections

/** A small LRU of immutable option definitions, keyed by the source fingerprint. */
internal class CacheOfLudiiSourceMetadata(
    private val maximumCountOfEntries: Int = DEFAULT_MAXIMUM_COUNT_OF_ENTRIES,
) {
    private val lock = Any()
    private val entries = LinkedHashMap<String, MetadataOfLudiiSource>(16, 0.75f, true)

    init {
        require(maximumCountOfEntries > 0) { "The source metadata cache must allow at least one entry." }
    }

    /** Loads outside the lock; concurrent cold misses may perform the same preparation. */
    fun <Transient> getOrLoad(
        fingerprint: String,
        load: () -> Pair<MetadataOfLudiiSource, Transient>,
    ): LookupOfLudiiSourceMetadata<Transient> {
        require(fingerprint.isNotBlank()) { "A source metadata cache key must not be blank." }
        synchronized(lock) {
            entries[fingerprint]?.let { return LookupOfLudiiSourceMetadata(it, null) }
        }

        val (loadedMetadata, transientValue) = load()
        return synchronized(lock) {
            val metadata =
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
            LookupOfLudiiSourceMetadata(metadata, transientValue)
        }
    }

    companion object {
        const val DEFAULT_MAXIMUM_COUNT_OF_ENTRIES = 32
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
