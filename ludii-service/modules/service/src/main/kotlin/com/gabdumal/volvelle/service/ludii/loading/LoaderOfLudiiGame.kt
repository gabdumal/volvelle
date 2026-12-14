package com.gabdumal.volvelle.service.ludii.loading

import com.gabdumal.volvelle.service.ludii.inspection.MapperOfLudiiOptionSelections
import com.gabdumal.volvelle.service.ludii.inspection.MapperOfLudiiOptions
import com.gabdumal.volvelle.service.simulations.ObserverOfLudiiTrialExecution
import com.gabdumal.volvelle.service.simulations.PhaseOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import game.Game
import other.GameLoader
import java.io.File
import java.io.IOException
import java.io.UncheckedIOException
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest

/**
 * The only gateway to Ludii's file-based GameLoader API.
 * Source content is written verbatim to an isolated temporary .lud file per request.
 * Only immutable source metadata is reused across requests; each call returns a fresh Game.
 */
class LoaderOfLudiiGame(
    private val mapperOfOptionSelections: MapperOfLudiiOptionSelections = MapperOfLudiiOptionSelections(),
    private val mapperOfOptions: MapperOfLudiiOptions = MapperOfLudiiOptions(),
) {
    private val cacheOfSourceMetadata = CacheOfLudiiSourceMetadata()

    fun <T> withMaterializedSource(
        contentOfSource: String,
        operation: (File) -> T,
    ): T {
        requireNonBlankSource(contentOfSource)
        val directoryOfTemporaryFiles = createTemporaryDirectory()

        return try {
            val fileOfSource = materializeSource(directoryOfTemporaryFiles, contentOfSource)
            operation(fileOfSource)
        } finally {
            deleteTemporaryDirectory(directoryOfTemporaryFiles)
        }
    }

    fun loadDefault(file: File): Game =
        synchronized(LOCK_OF_LUDII_GAME_COMPILATION) {
            loadDefaultWithoutLock(file)
        }

    /**
     * Prepares one fresh configured Game while reusing only immutable Option definitions.
     * A default Game loaded on a metadata-cache miss is returned to that caller when no
     * selections are required; it is never stored in the cache or exposed to another Trial.
     */
    internal fun prepareConfigured(
        file: File,
        selections: List<SelectionOfOption>,
        observer: ObserverOfLudiiTrialExecution? = null,
    ): ResultOfLudiiGamePreparation {
        val startedAtSourceMetadataPreparation = System.nanoTime()
        observer?.phaseStarted(PhaseOfLudiiTrialExecution.SOURCE_METADATA_PREPARATION)
        var durationOfDefaultGameCompilation = 0L
        val lookup =
            try {
                val fingerprint = fingerprintOf(file)
                cacheOfSourceMetadata.getOrLoad(fingerprint) {
                    val startedAtDefaultGameCompilation = System.nanoTime()
                    observer?.phaseStarted(PhaseOfLudiiTrialExecution.GAME_COMPILATION)
                    val game =
                        try {
                            loadDefault(file)
                        } finally {
                            durationOfDefaultGameCompilation =
                                System.nanoTime() - startedAtDefaultGameCompilation
                            observer?.record(
                                PhaseOfLudiiTrialExecution.GAME_COMPILATION,
                                durationOfDefaultGameCompilation,
                            )
                        }
                    MetadataOfLudiiSource.from(fingerprint, mapperOfOptions.mapDefinitions(game)) to game
                }
            } finally {
                observer?.record(
                    PhaseOfLudiiTrialExecution.SOURCE_METADATA_PREPARATION,
                    System.nanoTime() - startedAtSourceMetadataPreparation,
                )
            }
        val durationOfSourceMetadataPreparation =
            System.nanoTime() - startedAtSourceMetadataPreparation - durationOfDefaultGameCompilation

        val startedAtOptionConfiguration = System.nanoTime()
        observer?.phaseStarted(PhaseOfLudiiTrialExecution.OPTION_CONFIGURATION)
        val nativeSettings =
            try {
                mapperOfOptionSelections.map(lookup.metadata.options, selections)
            } finally {
                observer?.record(
                    PhaseOfLudiiTrialExecution.OPTION_CONFIGURATION,
                    System.nanoTime() - startedAtOptionConfiguration,
                )
            }
        val durationOfOptionConfiguration = System.nanoTime() - startedAtOptionConfiguration

        var durationOfGameCompilation = durationOfDefaultGameCompilation
        val game =
            if (nativeSettings.isEmpty() && lookup.transientValue != null) {
                lookup.transientValue
            } else {
                val startedAtGameCompilation = System.nanoTime()
                observer?.phaseStarted(PhaseOfLudiiTrialExecution.GAME_COMPILATION)
                val compiledGame =
                    try {
                        if (nativeSettings.isEmpty()) {
                            loadDefault(file)
                        } else {
                            loadGameWithNativeSettings(file, nativeSettings)
                        }
                    } finally {
                        val duration = System.nanoTime() - startedAtGameCompilation
                        durationOfGameCompilation += duration
                        observer?.record(PhaseOfLudiiTrialExecution.GAME_COMPILATION, duration)
                    }
                compiledGame
            }

        return ResultOfLudiiGamePreparation(
            game = game,
            wasSourceMetadataCacheHit = lookup.wasCacheHit,
            durationOfSourceMetadataPreparationNanoseconds = durationOfSourceMetadataPreparation,
            durationOfOptionConfigurationNanoseconds = durationOfOptionConfiguration,
            durationOfGameCompilationNanoseconds = durationOfGameCompilation,
        )
    }

    fun loadConfigured(
        file: File,
        selections: List<SelectionOfOption>,
    ): Game = prepareConfigured(file, selections).game

    private fun loadDefaultWithoutLock(file: File): Game =
        requireNotNull(GameLoader.loadGameFromFile(file)) {
            "Ludii returned no game when loading the source without option overrides."
        }

    private fun loadGameWithNativeSettings(
        file: File,
        nativeSettings: List<String>,
    ): Game =
        synchronized(LOCK_OF_LUDII_GAME_COMPILATION) {
            requireNotNull(GameLoader.loadGameFromFile(file, nativeSettings)) {
                "Ludii returned no game when compiling the requested Option–Item selections."
            }
        }

    private fun fingerprintOf(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        try {
            Files.newInputStream(file.toPath()).use { stream ->
                val buffer = ByteArray(SOURCE_FINGERPRINT_BUFFER_SIZE)
                while (true) {
                    val countOfBytes = stream.read(buffer)
                    if (countOfBytes < 0) {
                        break
                    }
                    digest.update(buffer, 0, countOfBytes)
                }
            }
        } catch (exception: IOException) {
            throw ExceptionOfSourceMaterialization("Could not read the materialized .lud source.", exception)
        } catch (exception: SecurityException) {
            throw ExceptionOfSourceMaterialization("Could not read the materialized .lud source.", exception)
        }
        return digest.digest().joinToString("") { byte ->
            (byte.toInt() and UNSIGNED_BYTE_MASK).toString(HEXADECIMAL_RADIX).padStart(2, '0')
        }
    }

    private fun requireNonBlankSource(contentOfSource: String) {
        require(contentOfSource.isNotBlank()) {
            "The .lud source content must not be blank."
        }
    }

    private fun createTemporaryDirectory(): Path =
        try {
            Files.createTempDirectory("volvelle-ludii-")
        } catch (exception: IOException) {
            throw ExceptionOfSourceMaterialization("Could not create a temporary source directory.", exception)
        } catch (exception: SecurityException) {
            throw ExceptionOfSourceMaterialization("Could not create a temporary source directory.", exception)
        }

    private fun materializeSource(
        directory: Path,
        contentOfSource: String,
    ): File {
        val fileOfSource = directory.resolve("prototype.lud")
        try {
            Files.writeString(fileOfSource, contentOfSource, StandardCharsets.UTF_8)
        } catch (exception: IOException) {
            throw ExceptionOfSourceMaterialization("Could not materialize the .lud source content.", exception)
        } catch (exception: SecurityException) {
            throw ExceptionOfSourceMaterialization("Could not materialize the .lud source content.", exception)
        }
        return fileOfSource.toFile()
    }

    private fun deleteTemporaryDirectory(directory: Path) {
        try {
            Files.walk(directory).use { paths ->
                paths.sorted(Comparator.reverseOrder()).forEach { path ->
                    Files.deleteIfExists(path)
                }
            }
        } catch (exception: IOException) {
            logCleanupFailure(directory, exception)
        } catch (exception: UncheckedIOException) {
            logCleanupFailure(directory, exception)
        } catch (exception: SecurityException) {
            logCleanupFailure(directory, exception)
        }
    }

    private fun logCleanupFailure(
        directory: Path,
        exception: Exception,
    ) {
        // Cleanup failures must not hide the actual inspection/compilation result.
        System.err.println(
            "Could not completely remove temporary Ludii source directory '$directory': ${exception.message}",
        )
    }

    private companion object {
        const val SOURCE_FINGERPRINT_BUFFER_SIZE = 8 * 1024
        const val UNSIGNED_BYTE_MASK = 0xFF
        const val HEXADECIMAL_RADIX = 16

        /**
         * Ludii 1.3.14's GameLoader/Compiler entry points are static and their compilation
         * internals include process-wide registries/class-loader state. Keep compilation
         * serialized while allowing already-created, Trial-owned Game instances to execute
         * concurrently on separate service slots.
         */
        private val LOCK_OF_LUDII_GAME_COMPILATION = Any()
    }
}

internal data class ResultOfLudiiGamePreparation(
    val game: Game,
    val wasSourceMetadataCacheHit: Boolean,
    val durationOfSourceMetadataPreparationNanoseconds: Long,
    val durationOfOptionConfigurationNanoseconds: Long,
    val durationOfGameCompilationNanoseconds: Long,
)

class ExceptionOfSourceMaterialization(
    message: String,
    cause: Throwable,
) : RuntimeException(message, cause)
