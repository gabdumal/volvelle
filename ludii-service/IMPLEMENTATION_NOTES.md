# Inspection and single-configuration compilation implementation notes

## RPC contract

The Kotlin service exposes the exact JSON-RPC method names `game.inspect` and `game.compile`, plus the existing `ping` health request. The names are pinned using explicit LSP4J `@JsonRequest` values and covered by a method-registration test.

### `game.inspect`

Request:

```json
{
  "contentOfSource": "(game ...)"
}
```

Response fields:

- `metadataOfGame`: name, `countOfPlayers`, and optional `countOfBoardSites`.
- `defaultOptionsInEffect`: the list of options in effect returned by `GameOptions.allOptionStrings(game.options())` after loading with no overrides.
- `categoriesOfOptions`: `indexOfDeclaration`, heading, tag, `tagsOfArguments`, and choice metadata (including `headingsOfMenu`).
- `rulesets`: `indexOfDeclaration`, heading, priority, `settingsOfOptions`, `allSettingsOfOptions`, variations, and completed configurations (`indexOfConfiguration`, `rawSettingsOfOptions`, and `completeSettingsOfOptions`).

### `game.compile`

Request:

```json
{
  "contentOfSource": "(game ...)",
  "settingsOfOptions": ["Start Rules/13 Geese"]
}
```

`settingsOfOptions` may be an empty list. The method compiles only that candidate and returns `successOfCompilation`, `optionsOfRequest`, `optionsInEffect`, `metadataOfGame`, and `diagnostics`.

A candidate failure is a normal response with `successOfCompilation: false`; it does not terminate the service. Invalid request shapes are JSON-RPC `InvalidParams` errors. Inspection load failures are JSON-RPC errors with a stable `data.code` such as `GAME_LOAD_FAILED`.

## Ruleset variation composition

The mapper does not enumerate variations itself. It uses Ludii's `allOptionSettings()` enumeration, filters primary settings for varying categories, and overlays each enumerated configuration by category. This preserves fixed primary settings while allowing the enumerated variation to replace its varying category. The raw Ludii structures remain in the response for transparency.

## Source transfer and temporary files

The contract uses `contentOfSource`, consistent with Rust's Prototype source-content ownership. Each request materializes the exact UTF-8 source string into its own temporary `.lud` file. The directory is removed after inspection/compilation, including error paths.

This first contract does not transfer companion assets. A `.lud` file with relative references to external images or resources will require a future managed asset-transfer convention; arbitrary client-provided filesystem paths are deliberately not accepted.

## Runtime behavior

- All direct Ludii calls are under `service/ludii/`.
- `GameLoader` calls are centralized in `LoaderOfLudiiGame`.
- Inspection and compilation handlers run asynchronously away from the LSP4J message-reader thread.
- A single-thread executor serializes Ludii work until concurrency safety is established.
- stdout remains exclusively for LSP4J Content-Length-framed JSON-RPC; diagnostics go to stderr.
- The process entry point remains `com.gabdumal.volvelle.app.MainKt`.

## Verification status of this handoff

The ZIP used for this implementation does not contain `modules/service/libs/Ludii-1.3.14.jar`, and this execution environment provides Java 21 while the project requests Java 25. The Gradle wrapper also could not download Gradle because network name resolution is unavailable in this environment. Therefore the build and Ludii integration tests have not been executed here. The source archive intentionally retains the required-JAR build check; restore the JAR and run `./gradlew test` with JDK 25+ in the development environment.

## Ludii exception boundary

Failures from the external Ludii API are converted to `ExceptionOfLudiiOperation` at the integration boundary. The original cause is retained. JVM `Error` instances are rethrown rather than converted into ordinary candidate failures. This lets `game.compile` return a structured failure for expected Ludii exceptions without using broad exception catches in the JSON-RPC handlers.

## Option-selection verification

`game.compile` now verifies that every explicitly requested option setting appears in the
compiled game's list of options in effect. This is a subset check rather than full-list equality:
callers may intentionally override only some categories, while Ludii supplies defaults for
unmentioned categories. A request that Ludii does not apply is returned as a failed candidate
with diagnostic code `OPTIONS_NOT_IN_EFFECT`; the returned options in effect are retained
for debugging.

The Rust catalogue generator repeats this check defensively. A candidate with requested selections not in effect
settings is counted as failed and is not assigned a fingerprint, merged into another Variant, or
allowed to claim the default-game origin.

The service integration fixtures cover parameterized choices (Adugo), multi-argument options
(Bajr and Chisolo), independent categories (Gavalata), multiple choices (Fox and Geese),
and parameterless/toggle options with a large choice list (Hex). The integration tests compile
individual choices and a combined non-default configuration against the real Ludii loader.
