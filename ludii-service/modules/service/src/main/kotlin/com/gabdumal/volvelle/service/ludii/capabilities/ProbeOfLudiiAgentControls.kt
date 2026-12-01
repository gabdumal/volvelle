package com.gabdumal.volvelle.service.ludii.capabilities

import com.gabdumal.volvelle.service.ludii.loading.LoaderOfLudiiGame
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLimitsOfPlayer
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiAgentControlsProbe
import com.gabdumal.volvelle.transport.ludii.dto.DtoOfLudiiCancellationProbe
import com.gabdumal.volvelle.transport.ludii.dto.RequestToProbeLudiiSimulation
import org.apache.commons.rng.core.source64.SplitMix64
import other.AI
import other.context.Context
import other.move.Move
import other.trial.Trial
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentSkipListSet
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Probes Ludii's real Model limit-forwarding and cooperative AI-interruption behavior. */
class ProbeOfLudiiAgentControls(
    private val loader: LoaderOfLudiiGame,
) {
    fun probe(request: RequestToProbeLudiiSimulation): DtoOfLudiiAgentControlsProbe {
        val source =
            request.contentOfSource
                ?.takeIf(String::isNotBlank)
                ?: throw IllegalArgumentException("contentOfSource is required and must contain a .lud description.")
        val seed =
            request.seed ?: throw IllegalArgumentException("seed is required for the Phase 0 agent-controls probe.")

        val gameInfo = inspectLimitForwarding(source, seed)
        val limitsOfPlayersDuringPlayout = inspectPlayoutLimitForwarding(source, seed)
        val cancellation = inspectCooperativeCancellation(source, seed)

        return DtoOfLudiiAgentControlsProbe(
            version = main.Constants.LUDEME_VERSION,
            nameOfGame = gameInfo.nameOfGame,
            classOfModel = gameInfo.classOfModel,
            isAlternating = gameInfo.isAlternating,
            isSimultaneous = gameInfo.isSimultaneous,
            requestedMaxIterations = MAX_ITERATIONS,
            requestedMaxSearchDepth = MAX_SEARCH_DEPTH,
            limitsOfPlayers = gameInfo.limitsOfPlayers,
            limitsOfPlayersDuringPlayout = limitsOfPlayersDuringPlayout,
            cancellation = cancellation,
            notes =
                listOf(
                    "Model.startNewStep forwards each active player's maxSeconds value and the shared maxIterations/maxSearchDepth values to AI.selectAction.",
                    "The limit-forwarding probe uses block=true and forceNotThreaded=true so the captured calls are deterministic and complete before the response is built.",
                    "The separate game.playout probe sets AI default iteration/depth limits and demonstrates that the standard playout path still forwards -1/-1 explicitly.",
                    "The cancellation probe starts asynchronous AI thinking, then calls Model.interruptAIs; the custom probe agents poll AI.wantsInterrupt and return cooperatively.",
                    "Ludii interruption is cooperative: interruptAIs waits for live AI threads to exit and does not forcibly terminate a non-cooperative agent.",
                    "Game.playout is a different path: the standard alternating and simultaneous model playouts call selectAction with thinkingTime and -1/-1 for iteration/depth limits.",
                    "Ludii 1.3.14 exposes unpauseAgents but no symmetric public pauseAgents operation on Model.",
                ),
        )
    }

    private fun inspectLimitForwarding(
        source: String,
        seed: Long,
    ): ResultOfLimitForwarding =
        loader.withMaterializedSource(source) { file ->
            val game = loader.loadDefault(file)
            val context = newContext(game, seed)
            val countOfPlayers = game.players().count()
            val recorded = ConcurrentHashMap<Int, ObservedLimits>()
            val agents =
                (0..countOfPlayers).map { numberOfPlayer ->
                    AgentOfRecordedLimits(numberOfPlayer, recorded)
                }
            val timeLimits = DoubleArray(countOfPlayers + 1) { numberOfPlayer -> numberOfPlayer * SECONDS_PER_PLAYER }

            for (numberOfPlayer in 1..countOfPlayers) agents[numberOfPlayer].initAI(game, numberOfPlayer)

            context.model().startNewStep(
                context,
                agents,
                timeLimits,
                MAX_ITERATIONS,
                MAX_SEARCH_DEPTH,
                0.0,
                true,
                false,
                true,
                null,
                null,
            )

            ResultOfLimitForwarding(
                nameOfGame = game.name(),
                classOfModel = context.model().javaClass.name,
                isAlternating = game.isAlternatingMoveGame(),
                isSimultaneous = game.isSimultaneousMoveGame(),
                limitsOfPlayers =
                    (1..countOfPlayers).map { numberOfPlayer ->
                        val observed = recorded[numberOfPlayer]
                        DtoOfLimitsOfPlayer(
                            numberOfPlayer = numberOfPlayer,
                            requestedMaxSeconds = timeLimits[numberOfPlayer],
                            observedMaxSeconds = observed?.maxSeconds,
                            observedMaxIterations = observed?.maxIterations,
                            observedMaxSearchDepth = observed?.maxSearchDepth,
                        )
                    },
            )
        }

    private fun inspectPlayoutLimitForwarding(
        source: String,
        seed: Long,
    ): List<DtoOfLimitsOfPlayer> =
        loader.withMaterializedSource(source) { file ->
            val game = loader.loadDefault(file)
            val context = newContext(game, seed)
            val countOfPlayers = game.players().count()
            val recorded = ConcurrentHashMap<Int, ObservedLimits>()
            val agents =
                (0..countOfPlayers).map { numberOfPlayer ->
                    AgentOfRecordedLimits(numberOfPlayer, recorded).apply {
                        setMaxIterationsPerMove(MAX_ITERATIONS)
                        setMaxSearchDepthPerMove(MAX_SEARCH_DEPTH)
                    }
                }

            for (numberOfPlayer in 1..countOfPlayers) agents[numberOfPlayer].initAI(game, numberOfPlayer)

            game.playout(context, agents, PLAYOUT_THINKING_TIME, null, 0, 1, java.util.Random(seed))

            (1..countOfPlayers).map { numberOfPlayer ->
                val observed = recorded[numberOfPlayer]
                DtoOfLimitsOfPlayer(
                    numberOfPlayer = numberOfPlayer,
                    requestedMaxSeconds = PLAYOUT_THINKING_TIME,
                    observedMaxSeconds = observed?.maxSeconds,
                    observedMaxIterations = observed?.maxIterations,
                    observedMaxSearchDepth = observed?.maxSearchDepth,
                )
            }
        }

    private fun inspectCooperativeCancellation(
        source: String,
        seed: Long,
    ): DtoOfLudiiCancellationProbe =
        loader.withMaterializedSource(source) { file ->
            val game = loader.loadDefault(file)
            val context = newContext(game, seed)
            val countOfPlayers = game.players().count()
            val activePlayers =
                if (game.isSimultaneousMoveGame()) {
                    (1..countOfPlayers).filter(context::active)
                } else {
                    listOf(context.state().mover()).filter(context::active)
                }
            val entered = CountDownLatch(activePlayers.size)
            val interruptedPlayers = ConcurrentSkipListSet<Int>()
            val agents =
                (0..countOfPlayers).map { numberOfPlayer ->
                    AgentOfCooperativeInterruption(numberOfPlayer, entered, interruptedPlayers)
                }
            val timeLimits = DoubleArray(countOfPlayers + 1) { 30.0 }
            val countOfTrialMovesBefore = context.trial().numMoves()
            val model = context.model()

            model.startNewStep(
                context,
                agents,
                timeLimits,
                -1,
                -1,
                0.0,
                false,
                true,
                false,
                null,
                null,
            )

            entered.await(START_TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
            val countOfAgentsStarted = activePlayers.size - entered.count.toInt()
            val startedAt = System.nanoTime()
            model.interruptAIs()
            val durationOfInterruptInMilliseconds = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt)
            val countOfTrialMovesAfter = context.trial().numMoves()

            DtoOfLudiiCancellationProbe(
                countOfActivePlayers = activePlayers.size,
                countOfAgentsStarted = countOfAgentsStarted,
                agentsObservingInterrupt = interruptedPlayers.toList(),
                modelReadyAfterInterrupt = model.isReady(),
                modelRunningAfterInterrupt = model.isRunning(),
                countOfTrialMovesBeforeInterrupt = countOfTrialMovesBefore,
                countOfTrialMovesAfterInterrupt = countOfTrialMovesAfter,
                trialWasUnchanged = countOfTrialMovesBefore == countOfTrialMovesAfter,
                durationOfInterruptInMilliseconds = durationOfInterruptInMilliseconds,
                allActiveAgentsObservedInterrupt = interruptedPlayers.size == activePlayers.size,
            )
        }

    private fun newContext(
        game: game.Game,
        seed: Long,
    ): Context =
        Context(game, Trial(game)).also { context ->
            context.rng().restoreState(SplitMix64(seed).saveState())
            game.start(context)
        }

    private data class ObservedLimits(
        val maxSeconds: Double,
        val maxIterations: Int,
        val maxSearchDepth: Int,
    )

    private data class ResultOfLimitForwarding(
        val nameOfGame: String,
        val classOfModel: String,
        val isAlternating: Boolean,
        val isSimultaneous: Boolean,
        val limitsOfPlayers: List<DtoOfLimitsOfPlayer>,
    )

    private class AgentOfRecordedLimits(
        private val numberOfPlayer: Int,
        private val recorded: MutableMap<Int, ObservedLimits>,
    ) : AI() {
        override fun selectAction(
            game: game.Game,
            context: Context,
            maxSeconds: Double,
            maxIterations: Int,
            maxDepth: Int,
        ): Move {
            recorded[numberOfPlayer] = ObservedLimits(maxSeconds, maxIterations, maxDepth)
            return firstLegalMove(game, context, numberOfPlayer)
        }
    }

    private class AgentOfCooperativeInterruption(
        private val numberOfPlayer: Int,
        private val entered: CountDownLatch,
        private val interruptedPlayers: MutableSet<Int>,
    ) : AI() {
        override fun selectAction(
            game: game.Game,
            context: Context,
            maxSeconds: Double,
            maxIterations: Int,
            maxDepth: Int,
        ): Move {
            entered.countDown()
            while (!wantsInterrupt) {
                try {
                    Thread.sleep(1L)
                } catch (_: InterruptedException) {
                    // The supported Ludii cancellation signal is wantsInterrupt, not Thread.interrupt.
                }
            }
            interruptedPlayers.add(numberOfPlayer)
            return firstLegalMove(game, context, numberOfPlayer)
        }
    }

    private companion object {
        const val MAX_ITERATIONS = 17
        const val MAX_SEARCH_DEPTH = 9
        const val SECONDS_PER_PLAYER = 1.25
        const val PLAYOUT_THINKING_TIME = 2.5
        const val START_TIMEOUT_MILLIS = 5_000L

        fun firstLegalMove(
            game: game.Game,
            context: Context,
            numberOfPlayer: Int,
        ): Move =
            game.moves(context).moves().firstOrNull { it.mover() == numberOfPlayer }
                ?: throw IllegalStateException("Ludii supplied no legal move for player $numberOfPlayer.")
    }
}
