package com.gabdumal.volvelle.service.ludii.loading

import com.gabdumal.volvelle.service.ludii.inspection.DefinitionOfLudiiOption
import java.util.Collections

/**
 * A bounded, JVM-local LRU containing only immutable metadata derived from a Ludii source.
 * The transient value returned by [getOrLoad] is never retained by this cache.
 */
internal class CacheOfLudiiSourceMetadata(
    private val maximumCountOfEntries: Int = DEFAULT_MAXIMUM_COUNT_OF_ENTRIES,
    private val maximumRetainedBytes: Long = DEFAULT_MAXIMUM_RETAINED_BYTES,
) {
    private val lock = Any()
    private val entries = LinkedHashMap<String, MetadataOfLudiiSource>(16, 0.75f, true)
    private var retainedBytes = 0L

    init {
        require(maximumCountOfEntries > 0) { "The source metadata cache must allow at least one entry." }
        require(maximumRetainedBytes > 0) { "The source metadata cache byte limit must be positive." }
    }

    /**
     * Reuses immutable metadata while keeping Ludii loading outside the cache lock. Concurrent
     * cold misses may prepare the same source more than once; each caller keeps its own transient
     * value, and only one immutable metadata snapshot is retained.
     */
    fun <Transient> getOrLoad(
        fingerprint: String,
        load: () -> Pair<MetadataOfLudiiSource, Transient>,
    ): LookupOfLudiiSourceMetadata<Transient> {
        require(fingerprint.isNotBlank()) { "A source metadata cache key must not be blank." }
        synchronized(lock) {
            entries[fingerprint]?.let { metadata ->
                return LookupOfLudiiSourceMetadata(
                    metadata = metadata,
                    transientValue = null,
                    wasCacheHit = true,
                )
            }
        }

        val (loadedMetadata, transientValue) = load()
        require(loadedMetadata.fingerprint == fingerprint) {
            "The prepared source metadata fingerprint does not match its cache key."
        }

        return synchronized(lock) {
            val metadata = entries[fingerprint]
            if (metadata != null) {
                LookupOfLudiiSourceMetadata(
                    metadata = metadata,
                    transientValue = transientValue,
                    wasCacheHit = true,
                )
            } else {
                retain(loadedMetadata)
                LookupOfLudiiSourceMetadata(
                    metadata = loadedMetadata,
                    transientValue = transientValue,
                    wasCacheHit = false,
                )
            }
        }
    }

    fun invalidate(fingerprint: String): Boolean =
        synchronized(lock) {
            val removed = entries.remove(fingerprint) ?: return@synchronized false
            retainedBytes -= removed.estimatedRetainedBytes
            true
        }

    fun clear() {
        synchronized(lock) {
            entries.clear()
            retainedBytes = 0L
        }
    }

    internal fun snapshot(): SnapshotOfLudiiSourceMetadataCache =
        synchronized(lock) {
            SnapshotOfLudiiSourceMetadataCache(
                countOfEntries = entries.size,
                retainedBytes = retainedBytes,
                maximumCountOfEntries = maximumCountOfEntries,
                maximumRetainedBytes = maximumRetainedBytes,
            )
        }

    private fun retain(metadata: MetadataOfLudiiSource) {
        val weight = metadata.estimatedRetainedBytes
        if (weight > maximumRetainedBytes) {
            return
        }

        while (entries.size >= maximumCountOfEntries || retainedBytes > maximumRetainedBytes - weight) {
            val eldestKey =
                entries.entries
                    .iterator()
                    .next()
                    .key
            val eldest = requireNotNull(entries.remove(eldestKey))
            retainedBytes -= eldest.estimatedRetainedBytes
        }

        entries[metadata.fingerprint] = metadata
        retainedBytes += weight
    }

    companion object {
        const val DEFAULT_MAXIMUM_COUNT_OF_ENTRIES = 32
        const val DEFAULT_MAXIMUM_RETAINED_BYTES = 4L * 1024L * 1024L
    }
}

internal data class LookupOfLudiiSourceMetadata<Transient>(
    val metadata: MetadataOfLudiiSource,
    val transientValue: Transient?,
    val wasCacheHit: Boolean,
)

internal data class MetadataOfLudiiSource(
    val fingerprint: String,
    val options: List<DefinitionOfLudiiOption>,
    val estimatedRetainedBytes: Long,
) {
    companion object {
        fun from(
            fingerprint: String,
            options: List<DefinitionOfLudiiOption>,
        ): MetadataOfLudiiSource {
            val immutableOptions =
                Collections.unmodifiableList(
                    options.map { option ->
                        option.copy(
                            items =
                                Collections.unmodifiableList(
                                    option.items.map { item -> item.copy() },
                                ),
                        )
                    },
                )
            return MetadataOfLudiiSource(
                fingerprint = fingerprint,
                options = immutableOptions,
                estimatedRetainedBytes = estimateRetainedBytes(fingerprint, immutableOptions),
            )
        }

        private fun estimateRetainedBytes(
            fingerprint: String,
            options: List<DefinitionOfLudiiOption>,
        ): Long {
            var estimate = ENTRY_OVERHEAD_BYTES + bytesOf(fingerprint)
            options.forEach { option ->
                estimate = addSaturated(estimate, OPTION_OVERHEAD_BYTES + bytesOf(option.name))
                option.items.forEach { item ->
                    estimate = addSaturated(estimate, ITEM_OVERHEAD_BYTES)
                    estimate = addSaturated(estimate, bytesOf(item.name))
                    estimate = addSaturated(estimate, bytesOf(item.description.orEmpty()))
                    estimate = addSaturated(estimate, bytesOf(item.selectionInLudii))
                }
            }
            return estimate
        }

        private fun bytesOf(value: String): Long = value.length.toLong() * BYTES_PER_CHARACTER

        private fun addSaturated(
            left: Long,
            right: Long,
        ): Long =
            if (Long.MAX_VALUE - left < right) {
                Long.MAX_VALUE
            } else {
                left + right
            }

        private const val ENTRY_OVERHEAD_BYTES = 256L
        private const val OPTION_OVERHEAD_BYTES = 96L
        private const val ITEM_OVERHEAD_BYTES = 80L
        private const val BYTES_PER_CHARACTER = 2L
    }
}

internal data class SnapshotOfLudiiSourceMetadataCache(
    val countOfEntries: Int,
    val retainedBytes: Long,
    val maximumCountOfEntries: Int,
    val maximumRetainedBytes: Long,
)
