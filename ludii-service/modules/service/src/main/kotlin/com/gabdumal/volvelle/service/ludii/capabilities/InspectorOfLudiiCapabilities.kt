package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiCapabilities
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiClass
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiRandomSource
import game.Game
import other.AI
import java.io.File
import java.lang.reflect.Modifier
import java.net.URI
import java.util.jar.JarFile

/** Reflection inventory based on the classes that actually ship in the Ludii runtime. */
class InspectorOfLudiiCapabilities(
    private val classLoader: ClassLoader =
        Thread.currentThread().contextClassLoader ?: InspectorOfLudiiCapabilities::class.java.classLoader,
) {
    fun inspect(game: Game? = null): DtoOfLudiiCapabilities {
        val candidates =
            listOf(
                "other.GameLoader",
                "game.Game",
                "other.AI",
                "other.context.Context",
                "other.trial.Trial",
                "other.model.Model",
                "other.ThinkingThread",
                "game.players.Players",
                "utils.AIRegistry",
                "utils.AIFactory",
                "other.model.AlternatingMove",
                "other.model.SimultaneousMove",
                "other.state.State",
                "other.move.Move",
                "other.action.Action",
                "other.RankUtils",
                "org.apache.commons.rng.core.source64.SplitMix64",
                "main.Status",
                "main.Constants",
                "java.util.Random",
                "java.util.concurrent.ThreadLocalRandom",
            )

        val inspected = candidates.map(::describeClass)
        val agents =
            discoverAgentClassNames()
                .mapNotNull { name ->
                    val type = loadClass(name) ?: return@mapNotNull null
                    if (!AI::class.java.isAssignableFrom(type) || type == AI::class.java) return@mapNotNull null
                    describeAgent(type, game)
                }.sortedBy(DtoOfLudiiClass::name)

        return DtoOfLudiiCapabilities(
            version = versionOfLudii(),
            javaVersion = System.getProperty("java.version") ?: "unknown",
            classes = inspected,
            discoveredAgents = agents,
            randomSources =
                listOf(
                    DtoOfLudiiRandomSource(
                        source = "Ludii Context rules RNG",
                        seedControl = "Supported through Context.rng().restoreState(SplitMix64(seed).saveState())",
                        details =
                            "Context.rng() returns the live SplitMix64 instance." +
                                " Context has no public setSeed method.",
                    ),
                    DtoOfLudiiRandomSource(
                        source = "Game.playout random fallback",
                        seedControl = "Supported through the final java.util.Random argument",
                        details =
                            "Passing null falls back to ThreadLocalRandom.current();" +
                                " pass a seeded java.util.Random instead.",
                    ),
                    DtoOfLudiiRandomSource(
                        source = "utils.RandomAI",
                        seedControl = "Not supported by its public API",
                        details =
                            "Ludii 1.3.14 RandomAI selects with ThreadLocalRandom.current()" +
                                " and exposes no seed setter.",
                    ),
                    DtoOfLudiiRandomSource(
                        source = "Interactive Model.randomStep fallback",
                        seedControl = "Not controlled by Context.rng() or Game.playout's Random argument",
                        details =
                            "AlternatingMove, SimultaneousMove, and SimulationMove use ThreadLocalRandom for" +
                                " interactive randomStep fallbacks. The standard Game.playout paths instead receive the supplied Random for uniform fallback choices.",
                    ),
                    DtoOfLudiiRandomSource(
                        source = "Built-in search agents and playout strategies",
                        seedControl = "No shared seed injection API",
                        details =
                            "The 1.3.14 source uses ThreadLocalRandom in FlatMonteCarlo, MCTS selection/final-move" +
                                " and playout components, AlphaBetaSearch, BRSPlus, UBFM-family search, RandomAI," +
                                " and supporting policies. Audit the complete configured strategy path; an AI class name alone is insufficient.",
                    ),
                ),
            notes =
                listOf(
                    "Version is read from main.Constants.LUDEME_VERSION because the Ludii JAR manifest has no implementation version.",
                    "The discoveredAgents class scan is a runtime inventory; use ludii.agentsForGame for the user-selectable names returned by utils.AIRegistry.generateValidAgentNames(game).",
                    "supportsGame is reported only when a Game was supplied to inspect(game).",
                    "A seed must be propagated independently to Context.rng(), Game.playout's java.util.Random, and every selected agent/strategy random source.",
                    "This is a Phase 0 diagnostic inventory, not a promise that every third-party or dynamically loaded AI has been discovered.",
                ),
        )
    }

    private fun describeClass(name: String): DtoOfLudiiClass {
        val type = loadClass(name) ?: return DtoOfLudiiClass(name = name, present = false)
        return describeType(type)
    }

    private fun describeAgent(
        type: Class<*>,
        game: Game?,
    ): DtoOfLudiiClass {
        val base = describeType(type)
        val hasPublicNoArgumentConstructor = type.constructors.any { it.parameterCount == 0 }
        if (!hasPublicNoArgumentConstructor || Modifier.isAbstract(type.modifiers)) {
            return base.copy(hasPublicNoArgumentConstructor = hasPublicNoArgumentConstructor)
        }

        return runCatching {
            val agent = type.getConstructor().newInstance() as AI
            base.copy(
                friendlyName = agent.friendlyName(),
                isAbstract = false,
                hasPublicNoArgumentConstructor = true,
                supportsGame = game?.let(agent::supportsGame),
                defaultMaxSecondsPerMove = agent.maxSecondsPerMove(),
                defaultMaxIterationsPerMove = readIntLimit(agent, "maxIterationsPerMove"),
                defaultMaxSearchDepthPerMove = readIntLimit(agent, "maxSearchDepthPerMove"),
            )
        }.getOrElse { failure ->
            base.copy(
                hasPublicNoArgumentConstructor = true,
                error = "Could not instantiate for inspection: ${failure.cause?.message ?: failure.message}",
            )
        }
    }

    private fun describeType(type: Class<*>): DtoOfLudiiClass =
        try {
            DtoOfLudiiClass(
                name = type.name,
                present = true,
                constructors =
                    type.constructors
                        .map { constructor ->
                            "${constructor.modifiers.toModifierText()} ${type.simpleName}" +
                                "(${constructor.parameterTypes.joinToString {
                                    it.typeName
                                }})"
                        }.sorted(),
                methods =
                    type.methods
                        .map { method ->
                            buildString {
                                append(method.modifiers.toModifierText())
                                append(' ')
                                append(method.returnType.typeName)
                                append(' ')
                                append(method.name)
                                append('(')
                                append(method.parameterTypes.joinToString { it.typeName })
                                append(')')
                                if (method.isVarArgs) append(" [varargs]")
                            }
                        }.distinct()
                        .sorted(),
                fields =
                    type.fields
                        .map { field -> "${field.modifiers.toModifierText()} ${field.type.typeName} ${field.name}" }
                        .sorted(),
                isAbstract = Modifier.isAbstract(type.modifiers),
            )
        } catch (failure: SecurityException) {
            DtoOfLudiiClass(name = type.name, present = true, error = failure.message ?: "Access denied")
        } catch (failure: LinkageError) {
            DtoOfLudiiClass(name = type.name, present = true, error = failure.message ?: failure.javaClass.name)
        }

    private fun discoverAgentClassNames(): Set<String> {
        val location =
            AI::class.java.protectionDomain
                ?.codeSource
                ?.location ?: return emptySet()
        val file = runCatching { File(URI(location.toString())) }.getOrNull() ?: return emptySet()
        val names = linkedSetOf<String>()

        if (file.isFile && file.extension.equals("jar", ignoreCase = true)) {
            runCatching {
                JarFile(file).use { jar ->
                    val entries = jar.entries()
                    while (entries.hasMoreElements()) {
                        val entryName = entries.nextElement().name
                        if (entryName.endsWith(".class") && !entryName.contains('$')) {
                            names += entryName.removeSuffix(".class").replace('/', '.')
                        }
                    }
                }
            }
        } else if (file.isDirectory) {
            file
                .walkTopDown()
                .filter { it.isFile && it.extension == "class" && !it.nameWithoutExtension.contains('$') }
                .forEach { classFile ->
                    names +=
                        classFile
                            .relativeTo(file)
                            .invariantSeparatorsPath
                            .removeSuffix(".class")
                            .replace('/', '.')
                }
        }
        return names
    }

    private fun loadClass(name: String): Class<*>? =
        try {
            Class.forName(name, false, classLoader)
        } catch (_: ClassNotFoundException) {
            null
        } catch (_: LinkageError) {
            null
        } catch (_: SecurityException) {
            null
        }

    private fun versionOfLudii(): String =
        loadClass("main.Constants")?.let { constants ->
            runCatching { constants.getField("LUDEME_VERSION").get(null).toString() }.getOrNull()
        } ?: "unknown"

    private fun readIntLimit(
        agent: AI,
        methodName: String,
    ): Int? =
        runCatching {
            AI::class.java
                .getDeclaredMethod(methodName)
                .apply { isAccessible = true }
                .invoke(agent) as Int
        }.getOrNull()

    private fun Int.toModifierText(): String = Modifier.toString(this)
}
