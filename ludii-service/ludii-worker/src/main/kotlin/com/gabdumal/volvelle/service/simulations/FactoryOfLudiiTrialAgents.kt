package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.DecisionOfAgent
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import other.AI
import other.context.Context
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/** Creates one isolated Ludii AI instance per configured participant and owns its cleanup. */
internal class FactoryOfLudiiTrialAgents(
    private val resolveAgent: (String) -> AI?,
) {
    fun initialize(
        request: RequestToExecuteLudiiTrial,
        game: game.Game,
        countOfPlayers: Int,
        checkpoint: () -> Unit = {},
    ): RuntimeOfAgents {
        val metricsByAgent =
            request.agents.associate { it.numberOfAgent.toInt() to MetricsOfAgent() }
        val runtime =
            RuntimeOfAgents(
                agents = MutableList<AI?>(countOfPlayers + 1) { null },
                timeLimits = DoubleArray(countOfPlayers + 1),
                metricsByAgent = metricsByAgent,
                agentsToClose = mutableListOf(),
            )
        val initialization =
            runCatching {
                request.agents.forEach { agent ->
                    checkpoint()
                    val numberOfAgent = agent.numberOfAgent.toInt()
                    val adapter =
                        createAgentAdapter(
                            agent,
                            metricsByAgent.getValue(numberOfAgent),
                            runtime,
                        )
                    runtime.agents[numberOfAgent] = adapter
                    runtime.agentsToClose += adapter
                    adapter.initAI(game, numberOfAgent)
                    runtime.timeLimits[numberOfAgent] = adapter.nativeMaxSecondsPerMove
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
        runtime.agents.indices.forEach { numberOfAgent -> runtime.agents[numberOfAgent] = null }

        val cleanupFailure = failureOfCleanup ?: return
        if (failure != null) {
            if (failure !== cleanupFailure) {
                failure.addSuppressed(cleanupFailure)
            }
        } else {
            throw IllegalStateException("Ludii could not close all Trial agents.", cleanupFailure)
        }
    }

    private fun createAgentAdapter(
        agent: AgentForTrial,
        metrics: MetricsOfAgent,
        runtime: RuntimeOfAgents,
    ): AgentForExecution {
        val delegate =
            requireNotNull(resolveAgent(agent.registeredAgentName)) {
                "Ludii no longer registers agent '${agent.registeredAgentName}'."
            }
        return AgentForExecution(agent, delegate, metrics, runtime)
    }
}

/** Metrics and decision history belong to one agent participant in one Trial. */
internal class MetricsOfAgent {
    val totalNanos = AtomicLong(0L)
    val decisions = ConcurrentLinkedQueue<DecisionOfAgent>()
}

internal class RuntimeOfAgents(
    val agents: MutableList<AI?>,
    val timeLimits: DoubleArray,
    val metricsByAgent: Map<Int, MetricsOfAgent>,
    internal val agentsToClose: MutableList<AI>,
) {
    private val nextDecisionIndex = AtomicLong(0L)

    fun recordDecision(
        numberOfAgent: Int,
        numberOfPlayer: Int,
        context: Context,
    ) {
        val decisionIndex = nextDecisionIndex.getAndIncrement()
        val metrics =
            requireNotNull(metricsByAgent[numberOfAgent]) {
                "Ludii requested an unconfigured agent participant: $numberOfAgent."
            }
        metrics.decisions.add(
            DecisionOfAgent(
                decisionIndex = decisionIndex,
                moveIndex = context.trial().numMoves().toLong(),
                numberOfPlayer = numberOfPlayer.toLong(),
                numberOfAgent = numberOfAgent.toLong(),
            ),
        )
    }

    fun decisions(): List<DecisionOfAgent> =
        metricsByAgent.values
            .flatMap { it.decisions.toList() }
            .sortedBy(DecisionOfAgent::decisionIndex)
}

private class AgentForExecution(
    agent: AgentForTrial,
    private val delegate: AI,
    private val metrics: MetricsOfAgent,
    private val runtime: RuntimeOfAgents,
) : AI() {
    private val isClosed = AtomicBoolean(false)
    private val numberOfAgent = agent.numberOfAgent.toInt()

    init {
        setWantsCheatRNG(delegate.wantsCheatRNG())
    }

    override fun setWantsCheatRNG(value: Boolean) {
        super.setWantsCheatRNG(value)
        delegate.setWantsCheatRNG(value)
    }

    val nativeMaxSecondsPerMove: Double
        get() = delegate.maxSecondsPerMove()

    override fun initAI(
        game: game.Game,
        playerID: Int,
    ) {
        delegate.initAI(game, playerID)
        setWantsCheatRNG(delegate.wantsCheatRNG())
    }

    override fun selectAction(
        game: game.Game,
        context: Context,
        maxSeconds: Double,
        maxIterations: Int,
        maxDepth: Int,
    ): other.move.Move {
        val numberOfPlayer = DispatchOfLudiiAgents.numberOfPlayerForAgent(context, numberOfAgent)
        runtime.recordDecision(numberOfAgent, numberOfPlayer, context)
        val startedAt = System.nanoTime()
        return try {
            delegate.selectAction(game, context, maxSeconds, maxIterations, maxDepth)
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
}
