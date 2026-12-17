package com.gabdumal.volvelle.service.simulations

import com.gabdumal.volvelle.transport.games.dto.SelectionOfOption
import com.gabdumal.volvelle.transport.simulations.dto.AgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.ConfigurationOfAgentForTrial
import com.gabdumal.volvelle.transport.simulations.dto.MappingOfPlayerToAgent
import com.gabdumal.volvelle.transport.simulations.dto.RequestToExecuteLudiiTrial
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import java.io.InputStreamReader
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

/** Exact player-to-agent assignment loaded from the canonical campaign workload catalogue. */
internal data class AssignmentOfLudiiWorkloadProfile(
    val numberOfPlayer: Long,
    val registeredAgentName: String,
    val configuration: ConfigurationOfAgentForTrial,
)

/** A reviewed workload definition from scripts/backend-validation/workload-catalogue.json. */
internal data class ProfileOfLudiiWorkload(
    val id: String,
    val gameName: String,
    val sourcePath: String,
    val sourceSha256: String,
    val ludiiVersion: String,
    val status: String,
    val concurrencyPolicy: String,
    val maximumConcurrentTrials: Int,
    val certificationMaximumConcurrentTrials: Int,
    val memoryCalibrationKinds: List<String>,
    val selections: List<SelectionOfOption>,
    val maxTurnsPerPlayer: Int,
    val maxPossibleMoves: Long,
    val assignments: List<AssignmentOfLudiiWorkloadProfile>,
) {
    val fixtureResource: String
        get() = "/" + sourcePath.substringAfter("src/main/resources/")

    val agentNamesByPlayer: List<String>
        get() =
            assignments
                .sortedBy(AssignmentOfLudiiWorkloadProfile::numberOfPlayer)
                .map(AssignmentOfLudiiWorkloadProfile::registeredAgentName)

    fun matches(request: RequestToExecuteLudiiTrial): Boolean = matches(request, includePreparedProfiles = false)

    internal fun matchesForCertification(request: RequestToExecuteLudiiTrial): Boolean =
        matches(request, includePreparedProfiles = true)

    private fun matches(
        request: RequestToExecuteLudiiTrial,
        includePreparedProfiles: Boolean,
    ): Boolean {
        if (!matchesRuntimePolicy(includePreparedProfiles)) return false
        if (!matchesRequestMetadata(request)) return false
        if (!matchesPlayerMappings(request)) return false
        return matchesAgentAssignments(request)
    }

    private fun matchesRuntimePolicy(includePreparedProfiles: Boolean): Boolean =
        (status == "verified" || (includePreparedProfiles && status == "prepared")) &&
            concurrencyPolicy == "bounded-concurrent" &&
            maximumConcurrentTrials > 1

    private fun matchesRequestMetadata(request: RequestToExecuteLudiiTrial): Boolean =
        matchesSourceAndRuntime(request) &&
            matchesSelectionsAndLimits(request) &&
            request.assignments.size == assignments.size

    private fun matchesSourceAndRuntime(request: RequestToExecuteLudiiTrial): Boolean =
        fingerprint(request.contentOfSource) == sourceSha256 &&
            request.expectedLudiiVersion == ludiiVersion

    private fun matchesSelectionsAndLimits(request: RequestToExecuteLudiiTrial): Boolean =
        request.selections == selections && request.maxTurnsPerPlayer == maxTurnsPerPlayer

    private fun matchesPlayerMappings(request: RequestToExecuteLudiiTrial): Boolean {
        val expectedMappings = assignments.map { MappingOfPlayerToAgent(it.numberOfPlayer, it.numberOfPlayer) }
        return request.mappingsOfPlayersToAgentsAtInitialization.sortedBy(
            MappingOfPlayerToAgent::numberOfPlayer,
        ) == expectedMappings.sortedBy(MappingOfPlayerToAgent::numberOfPlayer)
    }

    private fun matchesAgentAssignments(request: RequestToExecuteLudiiTrial): Boolean {
        val actualAssignments = request.assignments.sortedBy(AgentForTrial::numberOfPlayer)
        val expectedAssignments = assignments.sortedBy(AssignmentOfLudiiWorkloadProfile::numberOfPlayer)
        return expectedAssignments.indices.all { index ->
            matchesAgentAssignment(actualAssignments[index], expectedAssignments[index])
        }
    }

    private fun matchesAgentAssignment(
        actual: AgentForTrial,
        expected: AssignmentOfLudiiWorkloadProfile,
    ): Boolean = matchesAgentIdentity(actual, expected) && actual.configuration == expected.configuration

    private fun matchesAgentIdentity(
        actual: AgentForTrial,
        expected: AssignmentOfLudiiWorkloadProfile,
    ): Boolean =
        actual.numberOfPlayer == expected.numberOfPlayer &&
            actual.slotOfAgent == expected.numberOfPlayer &&
            actual.registeredAgentName == expected.registeredAgentName

    fun matchesCompiledGame(game: game.Game): Boolean =
        game.name() == gameName && game.players().count() == assignments.size && !game.isStochasticGame()

    companion object {
        private const val SHA_256_BYTE_MASK = 0xff
        private const val SHA_256_HEX_WIDTH = 2
        private const val SHA_256_HEX_RADIX = 16
        private const val SHA_256_HEX_PADDING_CHARACTER = '0'

        fun fingerprint(source: String): String =
            MessageDigest
                .getInstance("SHA-256")
                .digest(
                    source.replace("\r\n", "\n").replace('\r', '\n').toByteArray(StandardCharsets.UTF_8),
                ).joinToString("") { byte ->
                    (byte.toInt() and SHA_256_BYTE_MASK)
                        .toString(SHA_256_HEX_RADIX)
                        .padStart(SHA_256_HEX_WIDTH, SHA_256_HEX_PADDING_CHARACTER)
                }
    }
}

/**
 * The campaign configuration is the single source of truth for workload fingerprints,
 * options, limits, and assignments. It is packaged as a service resource and also consumed
 * by the Rust admission gate and Python campaign runner.
 */
internal object ProfilesOfLudiiWorkloads {
    private const val RESOURCE_OF_WORKLOAD_CATALOGUE = "/workload-catalogue.json"

    val all: List<ProfileOfLudiiWorkload> by lazy(::loadProfiles)

    fun matching(request: RequestToExecuteLudiiTrial): ProfileOfLudiiWorkload? = all.firstOrNull { it.matches(request) }

    internal fun matchingForCertification(request: RequestToExecuteLudiiTrial): ProfileOfLudiiWorkload? =
        all.firstOrNull { it.matchesForCertification(request) }

    private fun loadProfiles(): List<ProfileOfLudiiWorkload> {
        val stream =
            requireNotNull(javaClass.getResourceAsStream(RESOURCE_OF_WORKLOAD_CATALOGUE)) {
                "The canonical benchmark workload catalogue is missing: $RESOURCE_OF_WORKLOAD_CATALOGUE"
            }
        val root =
            InputStreamReader(stream, StandardCharsets.UTF_8).use { reader ->
                JsonParser.parseReader(reader).asJsonObject
            }
        return root.getAsJsonArray("workloads").map { element ->
            val workload = element.asJsonObject
            val assignments =
                workload
                    .getAsJsonArray("assignments")
                    .map { assignmentElement ->
                        val assignment = assignmentElement.asJsonObject
                        AssignmentOfLudiiWorkloadProfile(
                            numberOfPlayer = assignment.get("numberOfPlayer").asLong,
                            registeredAgentName = assignment.get("registeredAgentName").asString,
                            configuration = configurationFrom(assignment.getAsJsonObject("configuration")),
                        )
                    }.sortedBy(AssignmentOfLudiiWorkloadProfile::numberOfPlayer)
            ProfileOfLudiiWorkload(
                id = workload.get("id").asString,
                gameName = workload.get("gameName").asString,
                sourcePath = workload.get("sourcePath").asString,
                sourceSha256 = workload.get("sourceSha256").asString,
                ludiiVersion = workload.get("ludiiVersion").asString,
                status = workload.get("status").asString,
                concurrencyPolicy = workload.get("concurrencyPolicy").asString,
                maximumConcurrentTrials = workload.get("maximumConcurrentTrials").asInt,
                certificationMaximumConcurrentTrials =
                    workload.get("certificationMaximumConcurrentTrials").asInt,
                memoryCalibrationKinds =
                    workload.getAsJsonArray("memoryCalibrationKinds").map { it.asString },
                selections =
                    workload.getAsJsonArray("optionSelections").map { selectionElement ->
                        val selection = selectionElement.asJsonObject
                        SelectionOfOption(
                            nameOfOption = selection.get("nameOfOption").asString,
                            nameOfItem = selection.get("nameOfItem").asString,
                        )
                    },
                maxTurnsPerPlayer = workload.get("maxTurnsPerPlayer").asInt,
                maxPossibleMoves = workload.get("maxPossibleMoves").asLong,
                assignments = assignments,
            )
        }
    }

    private fun configurationFrom(configuration: JsonObject): ConfigurationOfAgentForTrial =
        ConfigurationOfAgentForTrial(
            maxSecondsPerMove = configuration.get("maxSecondsPerMove").asNullableDouble(),
            maxIterationsPerMove = configuration.get("maxIterationsPerMove").asNullableInt(),
            maxSearchDepthPerMove = configuration.get("maxSearchDepthPerMove").asNullableInt(),
            leniency = configuration.get("leniency").asNullableDouble(),
        )

    private fun com.google.gson.JsonElement.asNullableDouble(): Double? = takeUnless { isJsonNull }?.asDouble

    private fun com.google.gson.JsonElement.asNullableInt(): Int? = takeUnless { isJsonNull }?.asInt
}
