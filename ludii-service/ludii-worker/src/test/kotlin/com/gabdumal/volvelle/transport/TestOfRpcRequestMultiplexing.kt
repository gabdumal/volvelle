package com.gabdumal.volvelle.transport

import com.gabdumal.volvelle.transport.dto.RequestToGetWorkerProtocolInfo
import com.gabdumal.volvelle.transport.dto.ResponseOfWorkerProtocolInfo
import com.gabdumal.volvelle.transport.games.dto.RequestToCompileGame
import com.gabdumal.volvelle.transport.games.dto.RequestToInspectGame
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameCompilation
import com.gabdumal.volvelle.transport.games.dto.ResponseOfLudiiGameInspection
import com.gabdumal.volvelle.transport.ludii.dto.LudiiAgentsForGame
import com.gabdumal.volvelle.transport.ludii.dto.LudiiRegisteredAgent
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgentConfigurations
import com.gabdumal.volvelle.transport.ludii.dto.RequestToInspectLudiiAgents
import com.gabdumal.volvelle.transport.simulations.dto.OutcomeOfLudiiTrialExecution
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.gabdumal.volvelle.transport.simulations.dto.ResponseOfLudiiTrialExecution
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.shouldBe
import org.eclipse.lsp4j.jsonrpc.Launcher
import java.io.PipedInputStream
import java.io.PipedOutputStream
import java.io.PrintStream
import java.nio.charset.StandardCharsets.UTF_8
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

class TestOfRpcRequestMultiplexing :
    FunSpec({
        test("exposes every Ludii method group and correlates out-of-order response identifiers") {
            val inputOfServer = PipedInputStream()
            val outputOfClient = PipedOutputStream(inputOfServer)
            val inputOfClient = PipedInputStream()
            val outputOfServer = PipedOutputStream(inputOfClient)
            val responsesByTrial = ConcurrentHashMap<String, CompletableFuture<ResponseOfLudiiTrialExecution>>()
            val requestsReceived = CountDownLatch(3)
            val serverFailure = AtomicReference<Throwable?>()
            val clientFailure = AtomicReference<Throwable?>()
            val service =
                object : ServiceOfVolvelle {
                    override fun getWorkerProtocolInfo(request: RequestToGetWorkerProtocolInfo) =
                        CompletableFuture.completedFuture(
                            ResponseOfWorkerProtocolInfo(
                                protocolMajorVersion = WORKER_PROTOCOL_MAJOR_VERSION,
                                compatible = request.clientProtocolMajorVersion == WORKER_PROTOCOL_MAJOR_VERSION,
                            ),
                        )

                    override fun inspectGame(request: RequestToInspectGame) =
                        CompletableFuture.completedFuture(ResponseOfLudiiGameInspection(emptyList(), emptyList()))

                    override fun compileGame(request: RequestToCompileGame) =
                        CompletableFuture.completedFuture(ResponseOfLudiiGameCompilation(true, emptyList()))

                    override fun listLudiiAgentsForGame(request: RequestToInspectLudiiAgents) =
                        CompletableFuture.completedFuture(
                            LudiiAgentsForGame(
                                version = "1.3.14",
                                javaVersion = "25",
                                nameOfGame = "Test",
                                countOfPlayers = 2,
                                isAlternating = true,
                                isSimultaneous = false,
                                isStochastic = false,
                                gameRandomnessSeedability = "seedable",
                                gameRandomnessSeedabilityDetails = "test fixture",
                                registeredAgentNames = listOf("Random"),
                                notes = emptyList(),
                            ),
                        )

                    override fun inspectLudiiAgents(request: RequestToInspectLudiiAgentConfigurations) =
                        CompletableFuture.completedFuture(
                            listOf(
                                LudiiRegisteredAgent(
                                    registeredName = "Random",
                                    className = "other.AI",
                                    friendlyName = "Random",
                                    defaultMaxSecondsPerMove = null,
                                    defaultMaxIterationsPerMove = null,
                                    defaultMaxSearchDepthPerMove = null,
                                    defaultLeniency = null,
                                    seedability = "unknown",
                                    seedabilityDetails = "test fixture",
                                ),
                            ),
                        )

                    override fun executeLudiiTrial(
                        request: RequestToExecuteLudiiTrial,
                    ): CompletableFuture<ResponseOfLudiiTrialExecution> {
                        val response = CompletableFuture<ResponseOfLudiiTrialExecution>()
                        check(responsesByTrial.putIfAbsent(request.idOfTrial, response) == null)
                        requestsReceived.countDown()
                        return response
                    }
                }
            val serverThread =
                Thread {
                    try {
                        ServerOfRpc.start(service, inputOfServer, PrintStream(outputOfServer, true, UTF_8))
                    } catch (failure: Throwable) {
                        serverFailure.set(failure)
                    }
                }.apply { name = "test-json-rpc-server" }
            val clientLauncher =
                Launcher.createLauncher(
                    object : ServiceOfHost {
                        override fun log(message: String) = Unit
                    },
                    ServiceOfVolvelle::class.java,
                    inputOfClient,
                    outputOfClient,
                )
            val clientListener =
                Thread {
                    try {
                        clientLauncher.startListening().get()
                    } catch (failure: Throwable) {
                        clientFailure.set(failure)
                    }
                }.apply { name = "test-json-rpc-client-listener" }

            try {
                serverThread.start()
                clientListener.start()
                val remoteService = clientLauncher.remoteProxy

                val protocolInfo =
                    remoteService
                        .getWorkerProtocolInfo(RequestToGetWorkerProtocolInfo(WORKER_PROTOCOL_MAJOR_VERSION))
                        .get(5, TimeUnit.SECONDS)
                protocolInfo.protocolMajorVersion shouldBe WORKER_PROTOCOL_MAJOR_VERSION
                protocolInfo.compatible shouldBe true

                remoteService.inspectGame(RequestToInspectGame("test source")).get(5, TimeUnit.SECONDS).options shouldBe
                    emptyList()
                remoteService
                    .compileGame(RequestToCompileGame("test source", emptyList()))
                    .get(5, TimeUnit.SECONDS)
                    .successOfCompilation shouldBe true
                remoteService
                    .listLudiiAgentsForGame(RequestToInspectLudiiAgents("test source", emptyList()))
                    .get(5, TimeUnit.SECONDS)
                    .registeredAgentNames shouldBe listOf("Random")
                remoteService
                    .inspectLudiiAgents(RequestToInspectLudiiAgentConfigurations(listOf("Random")))
                    .get(5, TimeUnit.SECONDS)
                    .single()
                    .registeredName shouldBe "Random"

                val slowResponse = remoteService.executeLudiiTrial(request("slow"))
                val fastResponse = remoteService.executeLudiiTrial(request("fast"))
                val failedResponse = remoteService.executeLudiiTrial(request("failure"))

                requestsReceived.await(5, TimeUnit.SECONDS) shouldBe true

                responsesByTrial.getValue("fast").complete(response("fast"))
                fastResponse.get(5, TimeUnit.SECONDS).outcome shouldBe OutcomeOfLudiiTrialExecution.Failed("fast")
                slowResponse.isDone shouldBe false

                responsesByTrial
                    .getValue("failure")
                    .completeExceptionally(IllegalStateException("controlled RPC failure"))
                shouldThrow<ExecutionException> { failedResponse.get(5, TimeUnit.SECONDS) }
                failedResponse.isCompletedExceptionally shouldBe true

                responsesByTrial.getValue("slow").complete(response("slow"))
                slowResponse.get(5, TimeUnit.SECONDS).outcome shouldBe OutcomeOfLudiiTrialExecution.Failed("slow")
            } finally {
                outputOfClient.close()
                serverThread.join(5_000)
                outputOfServer.close()
                clientListener.join(5_000)
                inputOfServer.close()
                inputOfClient.close()
            }

            serverThread.isAlive shouldBe false
            clientListener.isAlive shouldBe false
            serverFailure.get() shouldBe null
            clientFailure.get() shouldBe null
        }
    })

private fun request(id: String): RequestToExecuteLudiiTrial =
    RequestToExecuteLudiiTrial(
        idOfSimulation = "simulation-$id",
        idOfTrial = id,
        numberOfTrial = 1L,
        expectedLudiiVersion = "1.3.14",
        expectedJavaVersion = "25",
        contentOfSource = "",
        selections = emptyList(),
        seedOfGame = 1L,
        maxTurnsPerPlayer = null,
        mappingsOfPlayersToAgentsAtInitialization = emptyList(),
        assignments = emptyList(),
    )

private fun response(message: String): ResponseOfLudiiTrialExecution =
    ResponseOfLudiiTrialExecution(OutcomeOfLudiiTrialExecution.Failed(message))
