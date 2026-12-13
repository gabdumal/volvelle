package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.google.gson.JsonObject
import other.AI
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

/** Creates one isolated Ludii agent adapter per assignment and owns its cleanup. */
internal class FactoryOfLudiiTrialAgents(
    private val resolveAgent: (String) -> AI?,
) {
    fun initialize(
        request: RequestToExecuteLudiiTrial,
        game: game.Game,
        countOfPlayers: Int,
        checkpoint: () -> Unit = {},
        useSeededContextCopies: Boolean = false,
    ): RuntimeOfAgents {
        val metricsByAgent =
            request.assignments.associate { it.slotOfAgent.toInt() to MetricsOfAgent() }
        val runtime =
            RuntimeOfAgents(
                agents = MutableList<AI?>(countOfPlayers + 1) { null },
                timeLimits = DoubleArray(countOfPlayers + 1),
                metricsByAgent = metricsByAgent,
                agentsToClose = mutableListOf(),
            )
        val initialization =
            runCatching {
                request.assignments.forEach { assignment ->
                    checkpoint()
                    val slot = assignment.slotOfAgent.toInt()
                    val adapter =
                        createAgentAdapter(
                            assignment,
                            metricsByAgent.getValue(slot),
                            useSeededContextCopies,
                        )
                    runtime.agents[slot] = adapter
                    runtime.agentsToClose += adapter
                    adapter.configureDelegate()
                    adapter.initAI(game, slot)
                    runtime.timeLimits[slot] =
                        assignment.configuration.maxSecondsPerMove ?: adapter.defaultMaxSecondsPerMove
                    checkpoint()
                }
            }
        try {
            initialization.getOrThrow()
        } finally {
            initialization.exceptionOrNull()?.let { failure -> close(runtime, failure) }
        }
        return runtime
    }

    fun close(
        runtime: RuntimeOfAgents,
        failure: Throwable?,
    ) {
        var failureOfCleanup: Throwable? = null
        runtime.agentsToClose.asReversed().forEach { agent ->
            runCatching { agent.closeAI() }.exceptionOrNull()?.let { caught ->
                val previousFailure = failureOfCleanup
                if (previousFailure == null) {
                    failureOfCleanup = caught
                } else if (previousFailure !== caught) {
                    previousFailure.addSuppressed(caught)
                }
            }
        }
        runtime.agentsToClose.clear()
        runtime.agents.indices.forEach { slot -> runtime.agents[slot] = null }

        val cleanupFailure = failureOfCleanup ?: return
        if (failure != null) {
            if (failure !== cleanupFailure) {
                failure.addSuppressed(cleanupFailure)
            }
        } else {
            throw IllegalStateException("Ludii could not close all trial agents.", cleanupFailure)
        }
    }

    private fun createAgentAdapter(
        assignment: AgentForTrial,
        metrics: MetricsOfAgent,
        useSeededContextCopies: Boolean,
    ): AgentForExecution {
        val parameters = assignment.configuration.parameters
        require(parameters is JsonObject && parameters.size() == 0) {
            "Agent '${assignment.registeredAgentName}' has parameters that this Ludii adapter " +
                "does not support yet."
        }
        val delegate =
            requireNotNull(resolveAgent(assignment.registeredAgentName)) {
                "Ludii no longer registers agent '${assignment.registeredAgentName}'."
            }
        return AgentForExecution(assignment, delegate, metrics, useSeededContextCopies)
    }
}

/** Metrics are shared by the agent adapter and the result mapper. */
internal class MetricsOfAgent {
    val countOfDecisions = AtomicInteger(0)
    val totalNanos = AtomicLong(0L)
}

internal class RuntimeOfAgents(
    val agents: MutableList<AI?>,
    val timeLimits: DoubleArray,
    val metricsByAgent: Map<Int, MetricsOfAgent>,
    internal val agentsToClose: MutableList<AI>,
)

private class AgentForExecution(
    private val assignment: AgentForTrial,
    private val delegate: AI,
    private val metrics: MetricsOfAgent,
    useSeededContextCopies: Boolean,
) : AI() {
    private val isClosed = AtomicBoolean(false)

    init {
        if (useSeededContextCopies) {
            // Ludii's ordinary Context copy constructor uses a process-wide static RNG. The
            // experimental same-JVM path instead asks Ludii to copy the Trial's RNG state into
            // a private Context RNG for every AI decision.
            setWantsCheatRNG(true)
        }
    }

    val defaultMaxSecondsPerMove: Double
        get() = delegate.maxSecondsPerMove()

    fun configureDelegate() {
        assignment.configuration.leniency?.let(delegate::setLeniency)
    }

    override fun initAI(
        game: game.Game,
        playerID: Int,
    ) {
        delegate.initAI(game, playerID)
    }

    override fun selectAction(
        game: game.Game,
        context: other.context.Context,
        maxSeconds: Double,
        maxIterations: Int,
        maxDepth: Int,
    ): other.move.Move {
        val configuredMaxSecondsPerMove = assignment.configuration.maxSecondsPerMove
        val configuredMaxIterationsPerMove = assignment.configuration.maxIterationsPerMove
        val configuredMaxSearchDepthPerMove = assignment.configuration.maxSearchDepthPerMove
        val seconds = configuredMaxSecondsPerMove ?: maxSeconds
        val iterations =
            configuredMaxIterationsPerMove?.toInt()
                ?: defaultLimit(delegate, "maxIterationsPerMove")
                ?: maxIterations
        val depth =
            configuredMaxSearchDepthPerMove?.toInt()
                ?: defaultLimit(delegate, "maxSearchDepthPerMove")
                ?: maxDepth
        metrics.countOfDecisions.incrementAndGet()
        val startedAt = System.nanoTime()
        return try {
            delegate.selectAction(game, context, seconds, iterations, depth)
        } finally {
            metrics.totalNanos.addAndGet(System.nanoTime() - startedAt)
        }
    }

    override fun setWantsInterrupt(value: Boolean) {
        super.setWantsInterrupt(value)
        delegate.setWantsInterrupt(value)
    }

    override fun closeAI() {
        if (isClosed.compareAndSet(false, true)) {
            delegate.closeAI()
        }
    }

    private fun defaultLimit(
        agent: AI,
        methodName: String,
    ): Int? =
        runCatching {
            AI::class.java
                .getDeclaredMethod(methodName)
                .apply { isAccessible = true }
                .invoke(agent) as Int
        }.getOrNull()
}
