package com.gabdumal.volvelle.service.ludii.loading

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
class LudiiGameLoader {
    fun <T> withMaterializedSource(
        sourceContent: String,
        operation: (File) -> T,
    ): T {
        requireNonBlankSource(sourceContent)
        val temporaryDirectory = createTemporaryDirectory()

        return try {
            val sourceFile = materializeSource(temporaryDirectory, sourceContent)
            operation(sourceFile)
        } finally {
            deleteTemporaryDirectory(temporaryDirectory)
        }
    }

    fun loadDefault(file: File) =
        requireNotNull(GameLoader.loadGameFromFile(file)) {
            "Ludii returned no game when loading the source without option overrides."
        }

    fun loadConfigured(
        file: File,
        optionSettings: List<String>,
    ) = requireNotNull(GameLoader.loadGameFromFile(file, optionSettings)) {
        "Ludii returned no game when compiling the requested option settings."
    }

    private fun requireNonBlankSource(sourceContent: String) {
        require(sourceContent.isNotBlank()) {
            "The .lud source content must not be blank."
        }
    }

    private fun createTemporaryDirectory(): Path =
        try {
            Files.createTempDirectory("volvelle-ludii-")
        } catch (exception: IOException) {
            throw SourceMaterializationException("Could not create a temporary source directory.", exception)
        } catch (exception: SecurityException) {
            throw SourceMaterializationException("Could not create a temporary source directory.", exception)
        }

    private fun materializeSource(
        directory: Path,
        sourceContent: String,
    ): File {
        val sourceFile = directory.resolve("prototype.lud")
        try {
            Files.writeString(sourceFile, sourceContent, StandardCharsets.UTF_8)
        } catch (exception: IOException) {
            throw SourceMaterializationException("Could not materialize the .lud source content.", exception)
        } catch (exception: SecurityException) {
            throw SourceMaterializationException("Could not materialize the .lud source content.", exception)
        }
        return sourceFile.toFile()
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
}

class SourceMaterializationException(
    message: String,
    cause: Throwable,
) : RuntimeException(message, cause)
