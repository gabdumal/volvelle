package com.gabdumal.volvelle.service.ludii.loading

import com.gabdumal.volvelle.service.ludii.inspection.MapperOfLudiiOptionSelections
import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import other.GameLoader
import java.io.File
import java.io.IOException
import java.io.UncheckedIOException
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path

/**
 * The only gateway to Ludii's file-based GameLoader API.
 * Source content is written verbatim to an isolated temporary .lud file per request.
 */
class LoaderOfLudiiGame(
    private val mapperOfOptionSelections: MapperOfLudiiOptionSelections = MapperOfLudiiOptionSelections(),
) {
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

    fun loadDefault(file: File) =
        synchronized(LOCK_OF_LUDII_GAME_COMPILATION) {
            requireNotNull(GameLoader.loadGameFromFile(file)) {
                "Ludii returned no game when loading the source without option overrides."
            }
        }

    fun loadConfigured(
        file: File,
        selections: List<SelectionOfOption>,
    ): game.Game =
        synchronized(LOCK_OF_LUDII_GAME_COMPILATION) {
            val defaultGame = loadDefault(file)
            val nativeSettings = mapperOfOptionSelections.map(defaultGame, selections)
            if (nativeSettings.isEmpty()) {
                return@synchronized defaultGame
            }
            requireNotNull(GameLoader.loadGameFromFile(file, nativeSettings)) {
                "Ludii returned no game when compiling the requested Option–Item selections."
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
        /**
         * Ludii 1.3.14's GameLoader/Compiler entry points are static and their compilation
         * internals include process-wide registries/class-loader state. Keep compilation
         * serialized while allowing already-created, Trial-owned Game instances to execute
         * concurrently on separate service slots.
         */
        val LOCK_OF_LUDII_GAME_COMPILATION = Any()
    }
}

class ExceptionOfSourceMaterialization(
    message: String,
    cause: Throwable,
) : RuntimeException(message, cause)
