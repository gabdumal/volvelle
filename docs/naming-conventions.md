# Naming conventions

Use one domain vocabulary throughout Volvelle. Rust DTOs, generated TypeScript bindings, frontend models, Kotlin JSON-RPC messages, SQLite records, tests, fixtures, and documentation describe the same concepts with the casing required by each language. A transport or persistence boundary does not justify a different domain term, a compatibility alias, or a translation between synonymous fields.

## Prose capitalization

Domain concepts are common nouns, not proper names. In prose, capitalize them only when ordinary grammar calls for capitalization, especially at the beginning of a sentence. Do not capitalize a concept merely to emphasize that it is part of Volvelle's domain. Use sentence case for headings, UI labels, accessible names, descriptions, validation and error messages, logs, comments, test descriptions, and documentation: capitalize the first word and genuine proper names, but lowercase domain terms such as player, participant, agent, simulation, trial, variant, prototype, project, option, item, and origin elsewhere in the sentence. Apply the same rule to plural, possessive, and hyphenated forms (for example, player-to-participant mapping).

This prose rule applies only to human-readable prose. It does not change source identifiers, type names, API properties, protocol keys, SQL identifiers, enum variants, or exact code symbols; keep those in their language-specific casing. Do not lowercase arbitrary string literals as though they were prose: preserve exact values in file paths, command names, protocol payloads, fixture data, game-provided labels, and other machine-readable or externally defined strings. When prose contains an embedded exact value, change only the surrounding prose. Use code formatting when discussing an exact identifier. Genuine proper names, product names, acronyms, and source-defined names (including a game's own ruleset or option labels) retain their established spelling.

## Domain vocabulary

- A **player** is a role defined by the game (for example, Blue or Red). Player numbers identify game roles.
- A **participant** is a contestant in a simulation. Participant identity and number remain stable throughout a trial, even when Ludii changes which player role that participant controls.
- An **agent** is the technical software that automatically makes decisions. A **registered agent strategy** is a strategy implementation exposed by Ludii's registry and selected to perform a participant's play.
- An **AI instance** is the mutable Ludii `AI` object created from a registered agent strategy for one participant in one trial. Each participant receives an independent instance per trial, even when multiple participants select the same strategy.
- A **player-to-participant mapping** identifies which participant controls each player role at a particular point in a trial. The mapping may change; participant identities do not.

Use `Player` only for a game role, `Participant` only for a simulation contestant, and `Agent` only for the automatic decision-making software or its registered strategy. Never model a participant as an agent or a player. A participant selects a registered agent strategy; that strategy's per-trial AI instance makes decisions on the participant's behalf. Results must identify whether a statistic belongs to a player role or a participant.

## Cross-layer names

Keep semantic names identical across boundaries. Casing changes are mechanical, not translations:

| Concept | Rust | JSON, TypeScript, Kotlin | SQLite representation |
| --- | --- | --- | --- |
| Participants collection | `participants` | `participants` | `simulations.json_of_configuration` JSON |
| Participant number | `number_of_participant` | `numberOfParticipant` | `trial_participant_outcomes.number_of_participant`; `trial_decisions.number_of_participant` |
| Registered strategy | `registered_agent_strategy_name` | `registeredAgentStrategyName` | `simulations.json_of_configuration` JSON |
| Player number | `number_of_player` | `numberOfPlayer` | `trial_player_outcomes.number_of_player`; `trial_decisions.number_of_player` |
| Player-to-participant mapping | `mappings_of_players_to_participants` | `mappingsOfPlayersToParticipants` | `trial_result_payloads.json_of_result` JSON |
| Participant decisions | `decisions_of_participants` | `decisionsOfParticipants` | `trial_result_payloads.json_of_result` JSON; normalized in `trial_decisions` |
| Participant timings | `timings_of_participants` | `timingsOfParticipants` | `trial_result_payloads.json_of_result` JSON |
| Player turns | `turns_of_players` | `turnsOfPlayers` | `trial_result_payloads.json_of_result` JSON |

Use Rust `snake_case`, Kotlin and TypeScript `lowerCamelCase` for properties and functions, PascalCase for types, and SQLite `snake_case`. Rust DTOs use their normal `serde(rename_all = "camelCase")` contract so Specta generates the matching TypeScript shape. Kotlin JSON-RPC DTOs use the same lower-camel property names. SQL identifiers preserve the same domain nouns in snake case. Participant configuration is stored in `simulations.json_of_configuration`; trial outcome tables use relational participant and player columns. Configuration and detailed result properties stored in JSON retain the same lower-camel keys. Relational outcome and decision tables use the corresponding domain nouns in snake case.

Simulation creation requests contain `participants`, each with `numberOfParticipant` and `registeredAgentStrategyName`. Simulation summaries contain separate `players` and `participants` collections; their statistics use `numberOfPlayer` and `numberOfParticipant` respectively. The same names are used in Rust DTOs, generated TypeScript bindings, frontend form requests, Kotlin trial requests and responses, and persisted trial outcomes. Do not substitute agent terminology for participant terminology in request, summary, persistence, or execution data.

Agent terminology remains appropriate where the value is actually an agent or registered agent strategy, such as Ludii's strategy registry, compatible-strategy discovery, `registeredAgentStrategyNames`, and the create-simulation control where the user chooses an agent strategy for each participant. These names do not refer to participants.

## Identifiers and quantities

Start a name with the value being identified, followed by its relation:

- `idOfSimulation`, `numberOfParticipant`, `countOfPlayers`, `rankOfPlayer`.
- `nameOfLudiiGame`, `versionOfLudii`, `versionOfJava`, `registeredAgentStrategyName`.
- `metricsByParticipantNumber`, `participantNumberByPlayer`, `optionsOfRegisteredAgentStrategies`.
- `mappingsOfPlayersToParticipants`, `decisionsOfParticipants`, `turnsOfPlayers`.

Prefer `countOf...` for cardinalities, `numberOf...` for an ordinal/domain number, `idOf...` for identifiers, and `...By...` for maps or grouped values. Prefer a domain noun over generic names such as `item` or `record` when the value has a specific role. Use an index only when position in an ordered collection is the concept being described.

## Booleans and operations

Boolean names should read as predicates, normally starting with `is`, `has`, `can`, `should`, or `was`, for example `isClosed` and `wasTruncated`. Functions should state their operation and subject, for example `createRequestOfSimulation`, `mappingsOfPlayersToParticipants`, and `recordDecisionOfParticipant`.

## Files and components

Use filenames that describe the exported component or the domain object it represents. Keep file, component, prop, and type names aligned; for example, `field-set-of-participant-of-simulation.tsx` exports `FieldSetOfParticipantOfSimulation`, and `section-of-participants-of-simulation.tsx` exports `SectionOfParticipantsOfSimulation`. In Kotlin, name adapters for the responsibility they actually own: `MapperOfPlayerToParticipantInLudii` observes Ludii dispatch rather than dispatching moves, and `FactoryOfLudiiAIInstancesForParticipants` creates per-trial AI instances rather than participant identities. Avoid filenames that describe only a vague collection or its position in a workflow when a domain noun is available.

Declare components and types normally, then consolidate named exports at the bottom of each TypeScript or TSX file. Use separate value and type exports:

```typescript
export { ComponentA, ComponentB };
export type { PropsOfComponentA };
```

Only export types that are part of that file's intended module API; keep implementation-only props and helpers private. Do not mix inline `export` modifiers into declarations when the repository's bottom-of-file export convention applies.
