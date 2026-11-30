# Volvelle Ludii Service — Technical Background and Kotlin Implementation Brief

> **Document purpose:** This is the implementation brief for an AI coding agent responsible for implementing the Kotlin Ludii sidecar used by Volvelle.
>
> **Audience:** An AI software-engineering agent working inside the existing `ludii-service` Gradle project and integrating with the existing Rust/Tauri backend.
>
> **Document status:** Architecture and behavior specification. It distinguishes the repository state that was inspected from proposed implementation work and from Ludii behavior experimentally verified against Ludii 1.3.14.
>
> **Last updated:** 2026-11-26

---

## 0. How to read this document

### Implementation handoff update — 2026-11-26

The repository now includes the Kotlin inspection/compilation implementation and the first Rust Variant catalogue/persistence workflow. In addition to the original Project and Prototype features, Rust now:

- Owns the sibling `features/variants/` domain feature, including Variant identity, option-in-effect fingerprints, provenance, initial naming, activation policy, and candidate catalogue generation.
- Calls the Kotlin `game.inspect` and `game.compile` JSON-RPC methods from Prototype creation. Each compile request contains one candidate configuration.
- Persists the inspection, unique Variants, ordered origins, activation defaults, and candidate diagnostics through the single canonical `0001_initial_schema.sql` migration.
- Generates and compiles the catalogue before opening the SQLite write transaction, then atomically inserts the Prototype and all catalogue records.
- Leaves compiled configuration and provenance immutable while keeping Variant name, notes, and activation editable.

The Kotlin service implements source-content materialization into isolated temporary `.lud` files, default option-in-effect extraction, option category/choice mapping, ruleset metadata mapping, complete ruleset variation configuration expansion, and single-candidate compilation with optionsOfRequest/optionsInEffect reporting and structured diagnostics. It retains the `MainKt` entry point and Content-Length transport.

The simulation sections remain proposed work. The source-only handoff does not include `Ludii-1.3.14.jar`; restore that required local dependency before building or running the Ludii integration tests.

The following labels distinguish evidence from plans:

- **[CURRENT]** — present in the repository being inspected.
- **[VERIFIED]** — observed in project experiments against Ludii 1.3.14; this label does not mean the behavior has already been implemented in Volvelle.
- **[PROPOSED]** — target design that has not yet been implemented.
- **[OPEN]** — an implementation detail that still needs investigation or an explicit decision.

**Current implementation at a glance:** Rust provides Project and Prototype CRUD, a sibling Variant domain feature, catalogue generation, SQLite persistence, and atomic Variant population during Prototype creation. Tauri starts and manages the persistent Kotlin sidecar. Kotlin implements game inspection and single-configuration compilation. Simulation execution and its persistence remain proposed work unless marked otherwise.

The implementation agent must preserve the ownership boundaries in this document. The Kotlin process is **not** a second Volvelle backend; it is a specialized Ludii execution service.

### 0.1 Normative language

- **MUST** means required for architectural or behavioral correctness.
- **SHOULD** means the recommended design unless the existing code or an experiment demonstrates a reason to differ.
- **MAY** means optional or future functionality.

### 0.2 Source material considered

The repository-specific observations are based on the current source under `client/src-tauri/` and `ludii-service/`. Ludii API observations are based on project experiments against Ludii 1.3.14, including Hex, Fox and Geese, equal-ruleset, ruleset-variation, and game-catalogue cases. Those experiment results are recorded project evidence, not implementation already present in this repository. Official Ludii references are listed at the end of this document.

The required Ludii JAR is a local file dependency at `ludii-service/modules/service/libs/Ludii-1.3.14.jar`. It is intentionally absent from source-only handoff archives, so restore it locally before building the Kotlin service. Its omission from an archive does **not** make Ludii an optional dependency of the service build.

---

# Part I — System Context and Ownership

## 1. What the Ludii Service is for

Volvelle is a local desktop application for tabletop and card-game designers. The main application backend is Rust, hosted by Tauri. Rust owns Volvelle's application concepts and workflows. Kotlin exists because Ludii is a Java-based game system and its Java APIs are required to interpret and execute `.lud` game descriptions.

The Kotlin service is responsible for operations that require Ludii:

1. Load a `.lud` game description.
2. Inspect the loaded game's metadata, option categories, option choices, rulesets, and variation definitions.
3. Compile a requested configuration of a game.
4. Run simulations through Ludii.
5. Return structured data and diagnostics to Rust.

The Kotlin service MUST NOT take ownership of Volvelle's persistent domain model or application workflows.

## 2. Responsibility boundary: Rust versus Kotlin

### 2.1 Rust owns Volvelle

Rust is the source of truth for:

- Projects and Prototypes.
- Prototype source content and its lifecycle.
- Persistence and SQLite.
- Import workflows and user-facing validation.
- Option/ruleset metadata as stored Volvelle data.
- Cartesian-product generation across option categories.
- Volvelle Variant identity and configuration fingerprints.
- Variant deduplication.
- Variant provenance and primary-origin selection.
- Default-Variant identification and catalogue invariants.
- Simulation records, execution configuration, history, and persistence.
- Tauri commands and frontend-facing DTOs.

### 2.2 Kotlin owns Ludii execution

Kotlin owns:

- Loading `.lud` descriptions through Ludii.
- Mapping Ludii's in-memory game model into transport DTOs.
- Extracting option and ruleset data from Ludii APIs.
- Expanding Ludii ruleset variation settings into complete settings lists.
- Compiling one requested option configuration at a time.
- Running a Ludii simulation and extracting its results.
- Returning Ludii-specific failures and diagnostics.

### 2.3 Concepts that MUST NOT be implemented as Kotlin domain concepts

The Kotlin service MUST NOT define its own persistent or authoritative versions of:

- `Project`
- `Prototype`
- `Variant`
- `CatalogueOfGeneratedVariants`
- `OriginOfVariant`
- `FingerprintOfConfiguration`
- Volvelle import state or persistence repositories

Those are Rust/Volvelle concepts. Kotlin may use transport DTOs such as `DtoOfInspectionOfGame` and `DtoOfCompilationOfGame`, but those DTOs are not substitutes for Rust domain entities.

### 2.4 Why this boundary matters

A Ludii game configuration and a Volvelle Variant are related but not identical concepts:

- Ludii can load and compile a game using a set of option settings.
- Volvelle decides whether the resulting configuration in effect is a unique Variant.
- Multiple sources (default game, Cartesian combination, one or more ruleset declarations) can resolve to the same configuration in effect.
- Rust deduplicates that configuration and preserves all its origins.

Kotlin MUST report the requested selections and the options in effect. It MUST NOT deduplicate results or select a primary provenance record.

## 3. High-level integration flow

```mermaid
flowchart TD
    UI[React frontend] --> TAURI[Tauri commands]
    TAURI --> RUST[Rust feature/application code]
    RUST --> DB[(SQLite / application data)]
    RUST --> RPC[Existing JSON-RPC peer]
    RPC <--> JAVA[Kotlin Ludii sidecar]
    JAVA --> LUDII[Ludii 1.3.14 JAR]
    LUDII --> GAME[Loaded / compiled game]
    GAME --> SIM[Simulation execution]
    JAVA -->|Structured RPC responses| RPC
    RPC --> RUST
    RUST --> DB
```

The Rust process starts the Kotlin/JVM service. The sidecar remains available for multiple requests until the desktop application exits or the process fails.

---

# Part II — Ludii Fundamentals

## 4. What Ludii is

Ludii is a general game system for describing, playing, evaluating, and designing a broad range of games, including board games, card games, dice games, puzzles, and other abstract games. Games are represented using **ludemes**: structured units of game-related information.

A ludeme represents a concept used to describe some part of a game. Ludemes can be combined into larger nested expressions. The Ludii game-description language is tied to the ludeme classes available in the Ludii implementation; the `.lud` language grammar is therefore not an arbitrary text format that Volvelle should parse independently.

Official sources:

- [Ludii Portal](https://ludii.games/) — overview of Ludii and the Ludeme-based system.
- [Ludii tutorials: Writing `.lud` Descriptions — Basics](https://github.com/Ludeme/LudiiTutorials/blob/master/docs/lud_format_basics.rst) — syntax and examples.
- [Ludii Downloads and Documentation](https://ludii.games/download.php) — version downloads, language reference, game logic guide, and tutorials.

## 5. What a `.lud` file contains

A `.lud` file is a text representation of one game description. The outermost expression is normally a `game` ludeme. Its arguments are nested ludemes and primitive values.

A basic expression has this general form:

```lud
(ludemeName arg1 arg2 arg3 ...)
```

The language supports, among other things:

- Other ludemes as arguments, producing nested expression trees.
- Strings, written in double quotes.
- Boolean values (`true` and `false`).
- Integer values.
- Floating-point values.

### 5.1 Example: Tic-Tac-Toe

The official Ludii tutorial gives a compact Tic-Tac-Toe description with the following overall structure:

```lud
(game "Tic-Tac-Toe"
    (players 2)
    (equipment
        {
            (board (square 3))
            (piece "Disc" P1)
            (piece "Cross" P2)
        }
    )
    (rules
        (play (move Add (to (sites Empty))))
        (end (if (is Line 3) (result Mover Win)))
    )
)
```

This example illustrates three important parts:

1. **Players** — how many players participate.
2. **Equipment** — the board, pieces, and other game equipment.
3. **Rules** — how play proceeds and how the game ends.

Actual descriptions can be much larger and include many nested ludemes. The agent MUST treat the source as a Ludii language document, not as a set of ad hoc strings to be edited or interpreted by Volvelle.

### 5.2 Game description versus loaded game

The `.lud` file is the declarative source. Ludii parses and interprets it to produce an in-memory game model, represented by `game.Game`.

The service should use Ludii's public loading APIs to obtain that model. It should not build its own parser for the full `.lud` grammar.

The distinction is:

```text
.lud source text
      |
      v
Ludii GameLoader
      |
      v
Ludii game.Game instance
      |
      +--> Description / options / rulesets
      |
      +--> game metadata
      |
      +--> compiled configuration
      |
      +--> simulation execution
```

## 6. Loading games with Ludii

The relevant loader class used in the project diagnostics is `other.GameLoader`.

### 6.1 Confirmed loading methods

The public methods observed in Ludii 1.3.14 include:

```java
public static game.Game loadGameFromFile(java.io.File file)
public static game.Game loadGameFromFile(java.io.File file, java.util.List<java.lang.String> options)
public static game.Game loadGameFromName(java.lang.String name)
public static game.Game loadGameFromName(java.lang.String name, java.util.List<java.lang.String> options)
```

Other overloads exist, including `String`-based overloads, but the file and `List<String>` forms above are the verified path for Volvelle's external `.lud` source and candidate-option compilation.

### 6.2 Intended use

- Load an imported `.lud` without an explicit options list to obtain its actual default game configuration.
- Load the same `.lud` with a requested `List<String>` of option selections to compile a candidate configuration.
- Inspect the resulting `Game` and read its option in effect selections.

The service SHOULD centralize all loader calls in `LoaderOfLudiiGame`. Feature handlers and RPC code MUST NOT call `GameLoader` in scattered locations.

### 6.3 Built-in games versus external descriptions

Ludii also supports loading built-in games by name. That is useful for diagnostics and tests, but Volvelle's import workflow receives external `.lud` descriptions. The primary production path is therefore file-based loading.

---

# Part III — Ludii Options, Rulesets, and Variations

## 7. Option categories and choices

Options let one game description expose multiple selectable configurations. The same underlying `.lud` game can therefore compile into different playable configurations without requiring a separate source file for every configuration.

An option selection has a category and a choice. Examples from the tested Fox and Geese description are:

```text
Start Rules/13 Geese
Start Rules/15 Geese
Start Rules/17 Geese
```

The category is `Start Rules`; each option choice selects a different starting setup.

Other common categories in Ludii games include `Board Size`, `Swap Rules`, `End Rules`, `Play Rules`, `Players`, and `Turn Limit`. These are conventions, not a closed enumeration. The service MUST discover categories from each loaded game's description instead of hard-coding known category names.

## 8. Relevant Ludii option API

The option metadata is accessed through:

```kotlin
val description = game.description()
val optionsOfGame = description.optionsOfGame()
```

### 8.1 `GameOptions`

Relevant methods observed in Ludii 1.3.14:

```java
List<OptionCategory> categories()
int numCategories()
List<Option> activeOptionObjects(List<String> options)
List<String> allOptionStrings(List<String> options)
int[] computeOptionSelections(List<String> options)
boolean optionsLoaded()
boolean optionExists(String option)
```

What they are used for:

| API | Meaning / intended use |
|---|---|
| `categories()` | Enumerate option categories declared for the game. |
| `numCategories()` | Number of declared categories. |
| `activeOptionObjects(settings)` | Get option objects active for a given selection set. |
| `allOptionStrings(settings)` | Return the options in effect strings, including default selections. |
| `computeOptionSelections(settings)` | Convert a selection list into Ludii's category-selection representation. |
| `optionsLoaded()` | Report whether option data has been loaded. |
| `optionExists(setting)` | Check whether a selection string exists. |

### 8.2 `OptionCategory`

Relevant methods:

```java
String heading()
String tag()
List<String> argTags()
List<Option> options()
```

The service should expose at least the category heading and stable Ludii tag, as well as the available choices in the category.

### 8.3 `Option`

Relevant methods:

```java
List<OptionArgument> arguments()
String description()
List<String> menuHeadings()
int priority()
String tag()
```

The service should preserve the source metadata useful to Volvelle:

- Choice/tag identifier.
- Display/menu heading(s).
- Description, if present.
- Priority, if present or meaningful in the loaded description.
- Category membership.
- Exact Ludii selection string used for compilation.

The diagnostic harness successfully used an option's `menuHeadings()` joined with `/` to construct the choice text associated with its category. The complete selection is represented in the form `Category heading/Choice heading`, for example `Start Rules/13 Geese`.

Do not assume category names or choice labels are globally unique. Keep the category association and raw Ludii identifiers in the DTO.

### 8.4 `OptionArgument`

Relevant methods:

```java
String expression()
String name()
```

These can be retained as technical metadata if useful, but the first inspection DTO need not expose every low-level argument unless a Rust feature requires it. The agent should avoid bloating the API with fields that are not needed to identify, display, select, or explain an option.

## 9. Explicit selections versus options in effect

This is one of the most important Ludii discoveries.

A `Game` exposes:

```java
List<String> getOptions()
```

In Kotlin, this is commonly accessed as `game.options()` or through the corresponding Java getter/property syntax, depending on the compiler view.

**`game.getOptions()` represents explicit selections.** It can be empty even when the loaded game has default options in effect.

To obtain the actual options in effect, use:

```kotlin
val optionsInEffect =
    game.description()
        .optionsOfGame()
        .allOptionStrings(game.options())
```

### 9.1 Verified example: Hex

The default Hex game returned:

```text
Game.getOptions(): []

Options in effect:
- Board Size/11x11
- Swap Rules/On
- End Rules/Standard
```

Therefore, an empty explicit option list does **not** mean the game has no selected options.

### 9.2 Implementation rule

The service MUST distinguish:

- The options explicitly passed or stored by Ludii.
- The complete options in effect after Ludii applies defaults.

Every inspection and compilation response SHOULD include options in effect. Compilation responses SHOULD also include optionsOfRequest so Rust can compare them.

The service MUST NOT attempt to reproduce Ludii's default-selection logic itself. Read it from the loaded game through `allOptionStrings(...)`.

## 10. Default option behavior and priority

Ludii option descriptions can declare default choices; the game logic guide also documents priority-based behavior for option items when no explicit choice is supplied.

However, Volvelle MUST NOT infer the default Variant from `Option.priority()` or from the first option in a category. The authoritative default is the options in effect returned by loading the game without explicit option selections.

Preserve option priority as metadata, but let Ludii determine the default options in effect.

## 11. Rulesets

A ruleset is a named declaration that describes a configuration of a game's options. It is not itself a unique compiled game configuration, nor is it equivalent to a Volvelle Variant.

A `.lud` description may declare zero or more rulesets. A ruleset can describe a named combination of options, often to represent a known or conventional version of the game.

### 11.1 Ruleset API

Rulesets are accessed through:

```kotlin
val rulesets = game.description().rulesets()
```

Relevant methods observed in Ludii 1.3.14:

```java
String heading()
List<String> optionSettings()
List<List<String>> allOptionSettings()
int priority()
Map<String, List<String>> variations()
```

| Method | Meaning / intended use |
|---|---|
| `heading()` | Declared ruleset heading/name. |
| `optionSettings()` | Primary option settings declared for the ruleset. |
| `allOptionSettings()` | Enumerated settings for the ruleset and its declared variations. |
| `priority()` | Ruleset priority metadata. Preserve it; do not use it to infer the game's default. |
| `variations()` | Declared variation dimensions and their possible values. |

### 11.2 Ruleset metadata is provenance, not identity

For a ruleset with no variations, `allOptionSettings()` can return a single configuration containing its primary settings. For an empty ruleset, this can be `[[]]`, representing one empty settings configuration rather than no configurations.

Different ruleset declarations can resolve to the exact same configuration of options in effect. They must remain separate ruleset declarations in the inspection metadata, but Rust must be able to associate both declarations with one unique Variant after compilation and deduplication.

Kotlin MUST return declaration order/index and all declared ruleset information faithfully. It MUST NOT collapse identical rulesets.

## 12. Ruleset variations

A ruleset may define one or more variation dimensions. Each dimension offers multiple values. Ludii's `allOptionSettings()` enumerates configurations derived from those dimensions.

A variation may modify only some categories; the primary ruleset settings can contain other fixed categories.

### 12.1 Critical observed behavior

`allOptionSettings()` does **not always return a fully expanded list of every setting** for each variation configuration.

For the tested games, it could return only the settings for the categories that vary. The fixed selections still needed to be taken from the primary `optionSettings()` list.

Therefore, the Kotlin service MUST construct complete settings for each ruleset variation by merging:

1. Primary ruleset settings for categories that do not vary.
2. The settings supplied for the current variation combination.

### 12.2 Verified composition algorithm

The diagnostic implementation used this logic:

```kotlin
private fun completeRulesetSettings(
    primarySettings: List<String>,
    variationSettings: List<String>,
    varyingCategories: Set<String>,
): List<String> {
    val fixedSettings = primarySettings.filter { setting ->
        categoryOfOption(setting) !in varyingCategories
    }

    val settingsByCategory = linkedMapOf<String, String>()

    (fixedSettings + variationSettings).forEach { setting ->
        settingsByCategory[categoryOfOption(setting)] = setting
    }

    return settingsByCategory.values.toList()
}
```

This was validated against Bajr, Chisolo, and Gavalata.

The production implementation SHOULD:

- Encapsulate this logic in `MapperOfLudiiRulesets` or a focused ruleset-configuration mapper.
- Retain the original Ludii values in the DTO fields `settingsOfOptions`, `allSettingsOfOptions`, and `variations` for transparency/debugging.
- Return a separate list of complete configurations.
- Preserve the ruleset declaration index and configuration index.
- Avoid mutating the raw Ludii structures.

### 12.3 Variation examples found in the catalogue scan

The scan across the Ludii analysis catalogue found examples such as:

| Game | Variation dimensions | Generated configurations |
|---|---|---:|
| Ashta-kashte | Players: 2, 3, 4 | 3 |
| Ghingskoot | Start Rules: 2 values; Players: 2, 3, 4 | 6 |
| Gavalata | Start Rules: 2 values; Dice: 4, 5; Players: 4, 2 | 8 |
| Nama | Board Size combined with Players | 255 |

The product of variation values determines the configuration count when all dimensions are independent in that ruleset declaration.

The agent MUST use Ludii's `allOptionSettings()` rather than independently inventing a second variation enumeration algorithm. The agent's job is to complete each enumerated setting list with the fixed settings, not to reinterpret the Ludii variation model.

## 13. Ruleset APIs are not reliable for default identity

Several diagnostics established that ruleset selection helpers cannot safely identify the default game configuration.

### 13.1 `Game.getRuleset()` may be null

Observed cases include:

- A game with no declared rulesets.
- A ruleset with empty option settings.
- Some variation alternatives beyond the primary ruleset settings.

### 13.2 `Description.autoSelectRuleset(...)` may return `-1`

Observed cases include:

- A game with no rulesets.
- Certain games whose only/selected ruleset has empty settings.

### 13.3 Identical ruleset declarations

When two rulesets have identical option settings, `Game.getRuleset()` identified the first matching declaration. Reordering the declarations changed which one was identified. Increasing the priority of the second declaration did not make it win the duplicate-settings case.

### 13.4 Ruleset priority is not the game's default selector

In Fox and Geese, the declared 17 Geese ruleset could have a higher priority while the default configuration in effect remained 13 Geese.

### 13.5 Mandatory rule

**The default game configuration MUST be identified using the options in effect of the game loaded with no explicit option selections.**

Do not use:

- `Game.getRuleset()`
- `Description.autoSelectRuleset(...)`
- Ruleset priority
- Declaration order

as the authoritative default-configuration selector.

---

# Part IV — Confirmed Experiments and Derived Requirements

## 14. Game-loading API experiments

The following behaviors were tested with Ludii 1.3.14.

### 14.1 Tic-Tac-Toe

- No option categories.
- No declared rulesets.
- Options in effect are an empty list.
- `activeOptionObjects(emptyList())` returns an empty list.
- `allOptionStrings(emptyList())` returns an empty list.
- `computeOptionSelections(emptyList())` returns an empty array.
- `autoSelectRuleset(emptyList())` returns `-1`.
- `Game.getRuleset()` returns `null`.

**Consequence:** A game with no option categories still represents one valid configuration. Rust's Cartesian-product generator must produce exactly one empty combination (`[[]]`), not zero combinations. Kotlin must be able to compile that empty selection list.

### 14.2 Hex

Hex exposed:

- 3 option categories.
- 17 Board Size choices.
- 2 Swap Rules choices.
- 2 End Rules choices.
- No declared rulesets.

Cartesian product:

```text
17 × 2 × 2 = 68 configurations
```

Observed test result:

- 68 combinations generated.
- 68/68 compiled successfully.
- Every requested selection list matched the options-in-effect list.
- 68 unique configuration in effects.
- No duplicate groups.
- The default configuration appeared exactly once.
- Default settings in effect were Board Size/11x11, Swap Rules/On, End Rules/Standard.
- Board site counts agreed with the selected board size in the tested examples (3x3 => 9; 19x19 => 361).

**Consequence:** A game without named rulesets can still have a nontrivial Variant catalogue. Named rulesets are not a prerequisite for configuration generation.

### 14.3 Fox and Geese

The external `.lud` fixture contained:

- One category: Start Rules.
- Three options: 13 Geese, 15 Geese, 17 Geese.
- Two declared rulesets in the ordinary fixture.
- Default settings in effect: Start Rules/13 Geese.

All three Cartesian candidates compiled successfully:

| Candidate | Requested settings | Settings in effect | Result |
|---|---|---|---|
| 0 | Start Rules/13 Geese | Start Rules/13 Geese | Success |
| 1 | Start Rules/15 Geese | Start Rules/15 Geese | Success |
| 2 | Start Rules/17 Geese | Start Rules/17 Geese | Success |

The ruleset configurations also compiled. Deduplication produced three unique configuration in effects:

- 13 Geese: default origin, Cartesian origin, and matching declared-ruleset origin(s).
- 15 Geese: Cartesian origin.
- 17 Geese: Cartesian origin.

**Consequence:** A valid option combination does not need to be named by a declared ruleset to become a Variant.

### 14.4 Two equal rulesets

The special fixture `Fox and Geese-Two-Equal-Rulesets.lud` declared two differently named rulesets with the same Start Rules/13 Geese setting.

Observed final catalogue:

- 3 unique Variants total.
- The 13 Geese Variant had 4 origins:
  - Default game configuration.
  - Declared ruleset at declaration index 0.
  - Declared ruleset at declaration index 1.
  - Cartesian combination 0.
- 15 Geese had one Cartesian origin.
- 17 Geese had one Cartesian origin.
- 0 compilation failures.

**Consequence:** Keep both ruleset declarations as provenance, but create only one Variant for their shared configuration in effect.

### 14.5 Ruleset-variation scan

A scan using `GameLoader.allAnalysisGameRulesetNames()` found:

- 3,046 catalogue entries.
- 1,407 unique game paths.
- 2,013 rulesets across those unique paths.
- 108 rulesets with more than one `allOptionSettings()` configuration.
- The same 108 rulesets had non-empty `variations()`.
- 0 game-load failures during this scan.

**Caveat:** `allAnalysisGameRulesetNames()` is a Ludii analysis catalogue enumeration API. Do not claim that its result necessarily covers every game distributed with Ludii. It was used as a broad test corpus, not as the source of a production import catalogue.

### 14.6 Variation expansion validation

The complete-setting merge was tested successfully on:

- Bajr: fixed settings retained while two player variations compiled.
- Chisolo: multiple board-size variations compiled while fixed Start Rules/Phase/Capture settings remained.
- Gavalata: all 8 variation configurations compiled.

This supports implementing the merge once in the Ludii adapter and reusing it for all rulesets.

## 15. Domain rules implied by these experiments

Although these are primarily Rust responsibilities, the Kotlin implementation must return enough correct data for Rust to enforce them.

1. A successful Ludii compilation is a candidate configuration, not automatically a new unique Variant.
2. The options-in-effect list is the basis for identifying what was actually compiled.
3. One configuration in effect can have many origins.
4. A declared ruleset is a source of a configuration; it is not a Variant identity.
5. A Cartesian combination can be valid even if no declared ruleset refers to it.
6. A default game configuration must match one candidate by options in effect.
7. The full Cartesian product includes every choice from every option category. The default configuration is expected to be one of those candidates because each category contributes its effective default choice.
8. Rust should attach the `DEFAULT_GAME` origin to the matching Cartesian candidate. It must not create a synthetic extra Variant for the default game.
9. If the default configuration in effect does not match any successfully compiled Cartesian candidate, treat this as an import consistency anomaly/diagnostic. Do not silently create a separate default Variant.
10. A game with no option categories still has one empty configuration candidate.
11. Failed compilations should become import diagnostics in Rust, not Variant records.
12. The sidecar should return enough detail for Rust to diagnose optionsOfRequest-versus-optionsInEffect mismatches.
13. When multiple origins resolve to one Variant, preserve every origin. Rust selects the primary origin deterministically: default-game origin first; otherwise declared ruleset origin ordered by ruleset declaration index and configuration index; Cartesian origin last.

---

# Part V — Existing Repositories and Service Structure

## 16. Current Rust/Tauri backend structure [CURRENT]

The Rust backend is in `client/src-tauri/`. It is feature-oriented and uses SQLite for persistence.

```text
client/src-tauri/
├── Cargo.toml
├── tauri.conf.json
├── migrations/
│   └── 0001_initial_schema.sql
└── src/
    ├── app/                 # startup, managed state, commands, Specta export
    ├── features/
    │   ├── projects/        # Project domain and persistence
    │   ├── prototypes/      # Prototype lifecycle and atomic catalogue creation
    │   └── variants/        # Variant domain, catalogue, naming, activation, persistence
    ├── infrastructure/    # database and logging
    ├── integrations/       # Ludii sidecar process/RPC
    └── shared/             # IDs, domain helpers, messages
```

### 16.1 Current Rust responsibilities

- `app/`: application setup, managed state, command registration, and Specta TypeScript binding export.
- `features/projects/`, `features/prototypes/`, and `features/variants/`: sibling domain features with their own models, commands/operations, validation, rules, persistence, and errors as their workflows require. Variant catalogue generation and its persistence are owned by `features/variants/`; Prototype creation orchestrates that workflow.
- `infrastructure/`: SQLite connection/migration setup and logging.
- `integrations/ludii.rs`: starts and supervises the Java sidecar and establishes JSON-RPC transport.
- `shared/domain/`: typed IDs, canonical-name handling, entity names, and text validation.

Rust owns validation, relationships, and persistence. Tauri commands are typed IPC boundaries, and Specta generates the frontend contracts.

### 16.2 Current Projects and Prototypes

- A Project has a name and notes.
- A Prototype belongs to a Project and has a name, notes, and exact source content.
- A Prototype owns one generated Variant catalogue. Each Variant belongs to its Prototype through `id_of_prototype` but is owned by the sibling Variants feature.
- Prototype creation inspects the Ludii source, generates and compiles candidates through the Kotlin sidecar, and atomically persists the Prototype with the successful unique Variants, origins, activation defaults, and candidate diagnostics.
- Prototype metadata updates cannot change source content and do not regenerate the Variant catalogue.
- Prototype get/update/delete operations require both Project and Prototype IDs.
- Project deletion cascades to Prototypes and their Variant catalogues; Prototype deletion cascades to its catalogue, Variants, origins, activation records, and diagnostics.
- Project names are globally unique; Prototype names are unique within a Project; Variant names are unique within a Prototype.

These are existing Rust domain concepts. Do not recreate them in Kotlin.

## 17. Current Rust-to-Kotlin process integration [CURRENT]

The current Rust integration is in `client/src-tauri/src/integrations/ludii.rs`.

### 17.1 Process constants

The inspected Rust code defines:

```rust
const SERVICE_RESOURCE_LIB: &str = "resources/ludii-service/lib";
const SERVICE_MAIN_CLASS: &str = "com.gabdumal.volvelle.app.MainKt";
const LUDII_JAR_NAME: &str = "Ludii-1.3.14.jar";
const MINIMUM_JAVA_MAJOR_VERSION: u32 = 25;
const RPC_REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
```

These are current integration contracts. Do not change package or main-class names without updating the Rust launcher.

### 17.2 How Rust starts Kotlin

The current integration:

1. Resolves the bundled resource directory `resources/ludii-service/lib`.
2. Verifies that `Ludii-1.3.14.jar` exists there.
3. Finds a Java executable through `JAVA_HOME` or `PATH` (and a macOS system candidate where applicable).
4. Verifies Java major version 25 or newer.
5. Creates/resolves Volvelle's application-data directory and uses it as the process working directory.
6. Launches Java with `-cp` followed by the wildcard classpath for the `lib` directory.
7. Executes `com.gabdumal.volvelle.app.MainKt`.
8. Captures stdout as raw JSON-RPC transport bytes and stderr as logs.
9. Terminates the child process when the application exits or the process integration fails.

The local Gradle dependency is expected at:

```text
ludii-service/modules/service/libs/Ludii-1.3.14.jar
```

The prepared runtime copy is placed inside the staged/bundled `resources/ludii-service/lib/` directory.

### 17.3 RPC framing

Rust uses `rpc-io` with `Framing::ContentLength` and a 30-second request timeout.

This is Content-Length-framed JSON-RPC, not newline-delimited JSON (JSONL).

```text
Content-Length: <number-of-UTF-8-bytes>\r\n
\r\n
<JSON payload bytes>
```

The Content-Length is a byte count, not a character count.

### 17.4 stdout and stderr rules

- stdout MUST contain only correctly framed JSON-RPC messages.
- Diagnostics, logs, startup messages, stack traces, and debug output MUST go to stderr.
- Never use `println()` or other stdout logging in the service process.
- The current `Main.kt` correctly writes its startup message to `System.err`.

### 17.5 Process lifecycle

Tauri starts `LudiiRuntime` during application setup and stores it as managed state. If the service is unavailable, the app logs a warning and continues. On application exit, the service is shut down.

The sidecar is intended to be a persistent process that can handle multiple requests, not a one-shot JVM invocation for each game operation.

### 17.6 Build and resource staging

`client/src-tauri/tauri.conf.json` configures both `beforeDevCommand` and `beforeBuildCommand` to run these steps in order:

1. `client/prepare-ludii-service.sh` builds the Gradle application distribution with `:app:installDist`.
2. The script verifies that the distribution contains `Ludii-1.3.14.jar`.
3. It recreates `client/src-tauri/resources/ludii-service/lib/` and copies the distribution's runtime JARs there.
4. Tauri runs the Rust Specta binding exporter, then the frontend dev or build command.

The preparation script is present in the repository. It skips sidecar packaging only when the Kotlin Gradle wrapper is absent; in the normal repository checkout, the wrapper exists and the required local Ludii JAR must be available for the Gradle build.

### 17.7 Current integration is not yet a feature integration

The Rust setup starts and manages the sidecar, but Projects and Prototypes do not call it. `LudiiRuntime` creates and retains an RPC peer, but no game-inspection, game-compilation, or simulation Tauri commands are registered. The Kotlin RPC server currently exposes only the ping request.

---

# Part VI — Existing Kotlin Project and Proposed Target

## 18. Current Kotlin Gradle project [CURRENT]

The repository contains a three-module Gradle project:

```text
ludii-service/
├── build.gradle.kts
├── settings.gradle.kts
├── gradle.properties
├── gradle/libs.versions.toml
└── modules/
    ├── app/
    │   ├── build.gradle.kts
    │   └── src/main/kotlin/com/gabdumal/volvelle/app/Main.kt
    ├── transport/
    │   ├── build.gradle.kts
    │   └── src/
    │       ├── main/kotlin/com/gabdumal/volvelle/transport/
    │       │   ├── ServiceOfHost.kt
    │       │   ├── ServiceOfPing.kt
    │       │   ├── ImplementationOfServiceOfPing.kt
    │       │   └── ServerOfRpc.kt
    │       └── test/kotlin/com/gabdumal/volvelle/transport/TestOfServiceOfPing.kt
    └── service/
        └── build.gradle.kts
```

The required local Ludii JAR is expected under `modules/service/libs/`; it is not included in source-only handoff archives.

### 18.1 Root Gradle configuration

The root build:

- Uses Kotlin/JVM for all subprojects.
- Configures a Java/Kotlin toolchain of 25.
- Applies ktlint and detekt to subprojects.
- Configures JUnit Platform tests.
- Adds shared Kotest test dependencies.

The version catalogue contains Kotlin, ktlint, detekt, Kotest, coroutines, and Eclipse LSP4J JSON-RPC versions. Preserve the existing version catalogue and conventions unless implementation requires a deliberate change.

### 18.2 `:app` module

The app module applies Gradle's `application` plugin and depends on `:transport`, `:service`, and Kotlin coroutines.

Its current application main class is:

```text
com.gabdumal.volvelle.app.MainKt
```

Current `Main.kt`:

```kotlin
package com.gabdumal.volvelle.app

import com.gabdumal.volvelle.transport.ServerOfRpc

fun main() {
    System.err.println("Started Ludii service")
    ServerOfRpc.start()
}
```

The package and main class MUST remain compatible with the Rust constant unless both are intentionally changed together.

### 18.3 `:transport` module

The transport module currently depends on `org.eclipse.lsp4j:org.eclipse.lsp4j.jsonrpc`.

| Class | Current behavior |
|---|---|
| `ServiceOfHost` | Declares a JSON-RPC notification `log(message: String)` for Kotlin-to-host communication. |
| `ServiceOfPing` | Declares a JSON-RPC request `ping()` returning `CompletableFuture<String>`. |
| `ImplementationOfServiceOfPing` | Returns `"pong"`. |
| `ServerOfRpc` | Creates and starts an LSP4J launcher over `System.in` and `System.out`. |

`ServerOfRpc` currently registers `ImplementationOfServiceOfPing` and declares `ServiceOfHost` as its remote interface. Rust does not yet route host callbacks, so the callback is not end-to-end available.

The transport test verifies that `ImplementationOfServiceOfPing().ping().get()` returns `"pong"`.

### 18.4 `:service` module

The service module currently contains no Kotlin implementation source. Its `build.gradle.kts` checks that:

```text
modules/service/libs/Ludii-1.3.14.jar
```

exists and adds it as a file dependency. The JAR is required for building the service; do not remove the check or make Ludii a user-selected runtime dependency.

### 18.5 Current implementation gaps

The following are not implemented:

- Game inspection RPC interface or DTOs.
- Game compilation RPC interface or DTOs.
- Ludii game loader wrapper.
- Option and ruleset mapping.
- Ruleset variation expansion.
- Simulation RPC interface or implementation.
- Simulation job lifecycle.
- Ludii integration tests.

The only working RPC request is the ping operation. The host logging callback is declared but not connected end to end.

# Part VII — Proposed Kotlin Architecture

## 19. Design principles

The target Kotlin project should preserve its existing three Gradle modules.

1. `:app` is the composition root and executable.
2. `:transport` defines RPC interfaces and transport DTOs.
3. `:service` implements the RPC interfaces and contains all Ludii-specific code.

The Kotlin code should be small and feature-oriented. Avoid introducing a second domain/application architecture with Projects, Prototypes, Variants, repositories, or SQL.

### 19.1 Proposed dependency graph

```mermaid
flowchart TD
    APP[":app — executable / composition root"]
    TRANSPORT[":transport — RPC interfaces and DTOs"]
    SERVICE[":service — handlers and Ludii implementation"]
    LSP4J["Eclipse LSP4J JSON-RPC"]
    LUDII["Bundled Ludii 1.3.14 JAR"]

    APP --> TRANSPORT
    APP --> SERVICE
    SERVICE --> TRANSPORT
    TRANSPORT --> LSP4J
    SERVICE --> LUDII
```

Recommended Gradle dependencies:

- `:transport` depends on LSP4J JSON-RPC.
- `:service` depends on `:transport` and the bundled Ludii JAR; add coroutines only if needed for the implementation.
- `:app` depends on `:transport` and `:service` and owns application startup/composition.

Do not make `:transport` depend on `:service`.

## 20. Proposed package/file tree

The following is a target structure, not the current tree. Implement incrementally; do not create empty placeholder files merely to match the diagram.

```text
ludii-service/
├── build.gradle.kts
├── settings.gradle.kts
├── gradle.properties
├── gradle/libs.versions.toml
│
└── modules/
    ├── app/
    │   ├── build.gradle.kts
    │   └── src/main/kotlin/com/gabdumal/volvelle/app/
    │       ├── Main.kt
    │       └── ApplicationOfService.kt
    │
    ├── transport/
    │   ├── build.gradle.kts
    │   └── src/
    │       ├── main/kotlin/com/gabdumal/volvelle/transport/
    │       │   ├── ServerOfRpc.kt
    │       │   ├── ServiceOfHost.kt
    │       │   ├── ServiceOfPing.kt
    │       │   ├── games/
    │       │   │   ├── ServiceOfGame.kt
    │       │   │   └── dto/
    │       │   │       ├── RequestToInspectGame.kt
    │       │   │       ├── DtoOfInspectionOfGame.kt
    │       │   │       ├── DtoOfMetadataOfGame.kt
    │       │   │       ├── DtoOfCategoryOfOptions.kt
    │       │   │       ├── DtoOfChoiceOfOption.kt
    │       │   │       ├── DtoOfRuleset.kt
    │       │   │       ├── DtoOfConfigurationOfRuleset.kt
    │       │   │       ├── RequestToCompileGame.kt
    │       │   │       └── DtoOfCompilationOfGame.kt
    │       │   └── simulations/
    │       │       ├── ServiceOfSimulation.kt
    │       │       └── dto/
    │       │           ├── RequestToStartSimulation.kt
    │       │           ├── ResponseToStartSimulation.kt
    │       │           ├── DtoOfStatusOfSimulation.kt
    │       │           ├── DtoOfProgressOfSimulation.kt
    │       │           └── DtoOfResultOfSimulation.kt
    │       └── test/kotlin/com/gabdumal/volvelle/transport/
    │           ├── TestOfServiceOfPing.kt
    │           └── TestOfContractOfRpc.kt
    │
    └── service/
        ├── build.gradle.kts
        ├── libs/
        │   └── Ludii-1.3.14.jar
        └── src/
            ├── main/kotlin/com/gabdumal/volvelle/service/
            │   ├── games/
            │   │   ├── ImplementationOfServiceOfGame.kt
            │   │   ├── HandlerOfInspectionOfGame.kt
            │   │   └── HandlerOfCompilationOfGame.kt
            │   ├── ludii/
            │   │   ├── loading/
            │   │   │   └── LoaderOfLudiiGame.kt
            │   │   ├── inspection/
            │   │   │   ├── InspectorOfLudiiGame.kt
            │   │   │   ├── ExtractorOfMetadataOfGame.kt
            │   │   │   ├── MapperOfLudiiOptions.kt
            │   │   │   └── MapperOfLudiiRulesets.kt
            │   │   ├── compilation/
            │   │   │   └── CompilerOfLudiiGame.kt
            │   │   └── simulation/
            │   │       ├── RunnerOfLudiiSimulation.kt
            │   │       └── MapperOfResultOfLudiiSimulation.kt
            │   └── simulations/
            │       ├── ImplementationOfServiceOfSimulation.kt
            │       ├── CoordinatorOfSimulation.kt
            │       └── ExecutionOfSimulation.kt
            └── test/
                ├── kotlin/com/gabdumal/volvelle/service/
                │   ├── games/
                │   ├── ludii/
                │   └── simulations/
                └── resources/games/
                    ├── Fox and Geese.lud
                    ├── Fox and Geese-Two-Equal-Rulesets.lud
                    └── Hex.lud
```

## 21. `:app` — executable and composition root

### `Main.kt`

- Retain package `com.gabdumal.volvelle.app`.
- Retain top-level `main()` so the executable remains `com.gabdumal.volvelle.app.MainKt`.
- Keep stdout clean.
- Delegate service construction and startup to `ApplicationOfService`.

### `ApplicationOfService.kt`

Responsibilities:

1. Construct the shared Ludii loader/compiler/inspector/simulation dependencies.
2. Construct service implementations from `:service`.
3. Compose the RPC-exposed service object.
4. Start the RPC server.
5. Handle process shutdown and release resources/executors/temp files.

It should not contain Ludii API calls or game-specific algorithms.

The application should remain a persistent process. It should not exit after one request.

## 22. `:transport` — public RPC contract

This module is the wire-contract boundary between Rust and Kotlin.

It should contain:

- LSP4J service interfaces annotated with `@JsonRequest` and `@JsonNotification`.
- Request and response DTOs.
- The JSON-RPC server/launcher abstraction.
- Host callback interfaces.
- RPC-level errors or error DTOs, as appropriate.

Transport DTOs MUST contain only serializable data. Do not put `game.Game`, `File`, `Path`, Ludii `Option`, Ludii `Ruleset`, Java collections with non-serializable values, or internal service objects in DTOs.

### 22.1 Game service contract

Proposed interface concept:

```kotlin
interface ServiceOfGame {
    @JsonRequest
    fun inspectGame(request: RequestToInspectGame): CompletableFuture<DtoOfInspectionOfGame>

    @JsonRequest
    fun compileGame(request: RequestToCompileGame): CompletableFuture<DtoOfCompilationOfGame>
}
```

The exact JSON-RPC method strings MUST be verified by a wire-level contract test against the Rust client. Do not rely on an assumed naming transformation from Kotlin method names to wire method names.

Logical operations:

- `game.inspect`
- `game.compile`

These are logical operation names; the exact wire representation must be pinned by implementation and contract tests.

### 22.2 Simulation service contract

Proposed interface concept:

```kotlin
interface ServiceOfSimulation {
    @JsonRequest
    fun startSimulation(request: RequestToStartSimulation): CompletableFuture<ResponseToStartSimulation>

    @JsonRequest
    fun getSimulationStatus(executionId: String): CompletableFuture<DtoOfStatusOfSimulation>

    @JsonRequest
    fun getSimulationResult(executionId: String): CompletableFuture<DtoOfResultOfSimulation>

    @JsonRequest
    fun cancelSimulation(executionId: String): CompletableFuture<Boolean>
}
```

Logical operations:

- `simulation.start`
- `simulation.status`
- `simulation.result`
- `simulation.cancel`

The simulation method signatures and exact field names can be refined after investigating the supported Ludii simulation APIs. Keep the lifecycle asynchronous even if the first implementation only supports one active simulation.

### 22.3 Host callback

The current `ServiceOfHost` defines:

```kotlin
interface ServiceOfHost {
    @JsonNotification
    fun log(message: String)
}
```

This represents a callback from Kotlin to the Rust host. The current Rust endpoint is initialized with an empty router, and the current Kotlin launcher does not use the returned remote proxy. Therefore, do not assume that host callbacks are already end-to-end wired. Add Rust-side routing before relying on progress notifications or callbacks.

Keep stderr logging functional regardless of host callback availability.

### 22.4 Ping

Retain a simple ping/health request for smoke testing and diagnostics. The current `ServiceOfPing`/`ImplementationOfServiceOfPing` is an existing working example of LSP4J service exposure. Its implementation can be relocated out of `:transport` if needed to keep transport limited to contracts, but the wire behavior should remain stable.

## 23. `:service` — handlers and Ludii adapter

This module implements the transport interfaces and owns direct Ludii dependencies.

### 23.1 Feature handlers

| Class | Responsibility |
|---|---|
| `ImplementationOfServiceOfGame` | Implements `ServiceOfGame` and delegates to inspection/compilation handlers. |
| `HandlerOfInspectionOfGame` | Coordinates loading a default game and constructing its inspection DTO. |
| `HandlerOfCompilationOfGame` | Coordinates loading one requested option configuration and constructing its compilation DTO. |
| `ImplementationOfServiceOfSimulation` | Implements simulation RPC operations. |
| `CoordinatorOfSimulation` | Tracks and controls active simulation executions. |
| `ExecutionOfSimulation` | Holds one running/completed/failed/cancelled execution state. |

These handlers must coordinate work, not contain large blocks of raw Ludii API mapping logic.

### 23.2 Ludii adapter packages

| Class | Responsibility |
|---|---|
| `LoaderOfLudiiGame` | The single gateway to `GameLoader.loadGameFromFile(...)` and other loading methods. |
| `InspectorOfLudiiGame` | Coordinates extraction from a loaded `Game` and its `Description`. |
| `ExtractorOfMetadataOfGame` | Extracts name, player count, board/site metadata, and other confirmed fields. |
| `MapperOfLudiiOptions` | Maps `GameOptions`, `OptionCategory`, `Option`, and `OptionArgument` to DTOs. |
| `MapperOfLudiiRulesets` | Maps ruleset metadata and creates complete variation settings. |
| `CompilerOfLudiiGame` | Compiles one requested option-settings list and reads the resulting settings in effect. |
| `RunnerOfLudiiSimulation` | Runs the requested simulation using Ludii's actual simulation APIs. |
| `MapperOfResultOfLudiiSimulation` | Converts Ludii simulation outputs into transport DTOs. |

All direct references to Ludii classes should be concentrated under `service/ludii/`.

---

# Part VIII — Required RPC Behavior

## 24. `game.inspect`

### 24.1 Purpose

Load an imported `.lud` game without explicit option overrides and return enough structured information for Rust to build the option catalogue and ruleset candidate list.

### 24.2 Request

The exact source-transfer mechanism is **[OPEN]**. The candidate contract could accept either:

- `contentOfSource`: the exact `.lud` text, which Kotlin materializes into a temporary file for `GameLoader`; or
- `sourcePath`: a path to a managed/staged `.lud` file created by Rust.

The implementation agent MUST inspect the existing Rust storage model and choose one contract with the project owner if necessary. Do not accept arbitrary untrusted filesystem paths without a deliberate security and lifecycle design.

A source-content request is a reasonable default because Rust stores exact Prototype content. If using source content, preserve it exactly when writing the temporary file.

### 24.3 Response content

`DtoOfInspectionOfGame` SHOULD include:

```text
DtoOfInspectionOfGame
├── metadataOfGame
│   ├── name
│   ├── countOfPlayers
│   └── countOfBoardSites (nullable where unavailable)
├── defaultOptionsInEffect[]
├── categoriesOfOptions[]
│   ├── indexOfDeclaration
│   ├── heading
│   ├── tag
│   ├── tagsOfArguments[]
│   └── choices[]
│       ├── tag
│       ├── headingsOfMenu[]
│       ├── selection
│       ├── description
│       ├── priority
│       └── arguments[] (optional)
└── rulesets[]
    ├── indexOfDeclaration
    ├── heading
    ├── priority
    ├── settingsOfOptions[]
    ├── allSettingsOfOptions[][]
    ├── variations
    └── configurations[]
        ├── indexOfConfiguration
        ├── rawSettingsOfOptions[]
        └── completeSettingsOfOptions[]
```

Requirements:

1. Preserve declaration order for option categories and rulesets.
2. Include default options in effect from `allOptionStrings(game.options())`.
3. Preserve raw primary ruleset settings and raw `allOptionSettings()` values.
4. Include complete ruleset variation configurations produced by the fixed/variable merge.
5. Keep the distinction between metadata and compiled game configurations.
6. Do not create Volvelle Variants in the inspection response.

## 25. `game.compile`

### 25.1 Purpose

Compile exactly one requested selection list for a source `.lud` description.

Rust generates the candidates. Kotlin compiles them.

### 25.2 Request

Conceptual fields:

```text
RequestToCompileGame
├── contentOfSource
└── settingsOfOptions[]
```

The `settingsOfOptions` list contains Ludii selection strings, for example:

```json
["Start Rules/13 Geese"]
```

For a game with no option categories, the request contains an empty list.

### 25.3 Response

Conceptual fields:

```text
DtoOfCompilationOfGame
├── successOfCompilation
├── optionsOfRequest[]
├── optionsInEffect[]
├── metadataOfGame (where useful)
└── diagnostics[]
    ├── code
    ├── message
    └── details (optional)
```

A compilation failure for one candidate is an expected domain outcome of import, not a reason to terminate the sidecar process.

The response must distinguish:

- Invalid request/protocol failure.
- Source loading failure.
- Ludii candidate compilation failure.
- Successful compilation.

For a successful compilation, always return the options in effect as read from the compiled game. Tests so far observed that `optionsOfRequest` and `optionsInEffect` matched for all tested candidate configurations. Still return both values so Rust can validate mismatches rather than assuming equality.

### 25.4 No catalogue generation in Kotlin

Do not add methods that generate the full Cartesian product or deduplicate configurations in Kotlin. Those are Rust workflows.

---

# Part IX — Simulation Service

## 26. Simulation lifecycle

Simulations can run longer than the Rust integration's current 30-second RPC request timeout. They should not be implemented as a single blocking request that waits until all trials finish.

Recommended lifecycle:

1. Rust sends `simulation.start`.
2. Kotlin creates an execution ID and schedules the job.
3. Kotlin immediately returns the execution ID.
4. Rust polls `simulation.status` or receives a future host notification when Rust callback routing exists.
5. Rust requests `simulation.result` after completion.
6. Rust persists the simulation record and results.
7. Rust may request `simulation.cancel` while it is active.

### 26.1 Responsibilities

- `RunnerOfLudiiSimulation` performs the actual Ludii simulation.
- `CoordinatorOfSimulation` manages execution lifecycle and active jobs.
- `ExecutionOfSimulation` tracks status, timestamps, progress, errors, and final result data.
- `ImplementationOfServiceOfSimulation` exposes the RPC operations.

### 26.2 Concurrency

**[OPEN]** Ludii thread-safety and safe parallel game-instance execution have not been established by the experiments in this project.

Until verified:

- Do not share a mutable Ludii `Game` instance between concurrent simulations.
- Create the game/initial state required by each execution independently.
- Prefer a single-worker execution strategy initially.
- Do not assume Ludii classes or global caches are thread-safe.
- Add concurrency tests before increasing parallelism.

### 26.3 Simulation result schema

The exact result DTO is **[OPEN]** until the relevant Ludii 1.3.14 simulation APIs are inspected and tested.

Do not invent metrics such as win rate, average duration, branching factor, or agent strength without confirming that the chosen Ludii APIs produce them and defining their semantics. Make the first result model reflect actual Ludii outputs and the simulation configuration sent by Rust.

### 26.4 Agents and simulation settings

The detailed agent-selection and trial-configuration contract is not yet specified in the repository. Before implementation, inspect the Ludii 1.3.14 API and coordinate the request schema with Rust. Keep game loading/compilation separate from trial execution so both can be tested independently.

---

# Part X — Source Files, Errors, and Process Safety

## 27. Source materialization

Ludii's tested external loading API accepts a `java.io.File`. The Rust Prototype model stores exact `.lud` source content.

The Kotlin service therefore needs a controlled bridge between RPC input and `File`:

- If Rust passes source content, write it unchanged to a temporary `.lud` file.
- Use a unique, controlled temporary directory or filename for concurrent requests.
- Avoid using the original user filename directly as a filesystem path.
- Clean up temporary files when safe.
- Preserve enough source identity to reuse/materialize the same content for compilation and simulation if that is useful.

**[OPEN]** Verify whether imported game descriptions rely on relative external resources such as images or other files. If they do, source-content-only materialization may not be sufficient; the import contract may need to include a managed asset directory. Do not silently assume all `.lud` files are self-contained.

## 28. Error handling

Use structured failures at the RPC boundary.

Recommended categories:

- `INVALID_REQUEST`
- `SOURCE_MATERIALIZATION_FAILED`
- `GAME_LOAD_FAILED`
- `GAME_COMPILATION_FAILED`
- `SIMULATION_NOT_FOUND`
- `SIMULATION_ALREADY_FINISHED`
- `SIMULATION_CANCELLED`
- `SIMULATION_EXECUTION_FAILED`
- `INTERNAL_SERVICE_ERROR`

These are proposed names, not an existing Rust error contract. Coordinate stable codes with Rust before finalizing them.

Rules:

1. One bad game candidate must not crash the service process.
2. Expected compilation failures should be returned as structured game-compilation outcomes when possible.
3. Malformed JSON-RPC requests should use JSON-RPC protocol errors.
4. Unexpected internal exceptions should be logged to stderr and translated into a safe RPC error; do not expose full stack traces to the frontend.
5. Keep detailed Ludii diagnostics available to Rust for import feedback/logging.

## 29. Process I/O safety

- stdout is protocol-only.
- stderr is for startup logs, diagnostics, warnings, and stack traces.
- `Main.kt` and every class must avoid accidental stdout output.
- Do not run a shell command or child process from inside the sidecar for ordinary Ludii loading/compilation.
- Keep one persistent JVM process for the lifetime managed by Tauri.
- Ensure `ServerOfRpc` closes and execution workers stop cleanly when the input stream closes or the process is terminated.

## 30. RPC timeout considerations

Rust currently configures a 30-second request timeout.

- Ping and health requests should be immediate.
- Inspection and single-game compilation are request/response operations, but the implementation should measure their duration.
- Simulation execution must be asynchronous.
- If a single inspection or compile can exceed the timeout on realistic source files, either introduce a job lifecycle for that operation or coordinate a timeout change in Rust. Do not silently block the RPC reader indefinitely.

---

# Part XI — Packaging and Runtime

## 31. Bundled Ludii dependency

The service uses Ludii 1.3.14 as a required local file dependency:

```text
modules/service/libs/Ludii-1.3.14.jar
```

The project owner confirmed the JAR exists locally; it was omitted from the ZIP attachment solely to reduce upload size.

The `:service` Gradle build currently checks for that file and fails with a helpful message if it is absent. Preserve this behavior.

## 32. Runtime distribution

The Rust launcher expects a directory containing the service JARs and all runtime dependency JARs:

```text
src-tauri/resources/ludii-service/lib/
```

The directory must include at least:

- The Kotlin app/service/transport runtime artifacts.
- LSP4J JSON-RPC and its runtime dependencies.
- Kotlin runtime libraries required at runtime.
- Coroutines runtime if used by the application.
- `Ludii-1.3.14.jar`.

The Rust launcher uses a wildcard classpath for this directory:

```text
java -cp "<resource-lib-directory>/*" com.gabdumal.volvelle.app.MainKt
```

The exact filenames are generated by Gradle; do not hand-maintain a list of JAR names in Rust if the wildcard classpath remains the chosen contract.

## 33. Gradle packaging recommendation

Use the existing `:app` Application plugin and its runtime distribution output (`installDist`) as the staging source, provided it includes all runtime dependencies from `:service` and `:transport`.

`client/prepare-ludii-service.sh` already implements this staging flow: it runs `:app:installDist`, checks for `Ludii-1.3.14.jar`, recreates `client/src-tauri/resources/ludii-service/lib/`, and copies the runtime JARs. Preserve that behavior when changing packaging.

## 34. Java runtime

The Rust integration currently requires Java 25 or newer and searches `JAVA_HOME` and `PATH` for an executable.

The agent MUST preserve compatibility with that runtime contract. Do not change the JVM toolchain or Java requirement without coordinating the Kotlin build and Rust launcher.

---

# Part XII — Testing Plan

## 35. Test layers

### 35.1 Pure mapper tests

No Ludii JAR interaction should be necessary for tests of pure DTO construction or helper functions where practical.

Test:

- Option category mapping.
- Choice label/selection mapping.
- Ruleset metadata mapping.
- Fixed/variable ruleset setting merge.
- Stable declaration and configuration indices.
- DTO serialization compatibility.

### 35.2 Ludii integration tests

These tests use the bundled Ludii JAR and `.lud` fixtures.

Recommended fixture locations:

```text
modules/service/src/test/resources/games/
├── Fox and Geese.lud
├── Fox and Geese-Two-Equal-Rulesets.lud
└── Hex.lud
```

The initial three fixtures cover the most important observed cases.

### 35.3 RPC contract tests

Run the service through the same LSP4J/Content-Length transport shape used by Rust. Do not test only direct method invocations.

Verify:

- Exact wire method names.
- Content-Length framing.
- JSON field names and types.
- Correlation of request IDs and responses.
- Multiple sequential requests in one process.
- Error response encoding.
- No stdout log pollution.

### 35.4 End-to-end tests through Rust

Once Rust adds the feature calls, verify the complete path:

```text
Rust request -> JSON-RPC -> Kotlin handler -> Ludii 1.3.14 -> response -> Rust
```

Do not consider a direct Kotlin unit test sufficient to prove the process/transport integration works.

## 36. Required behavior regression matrix

| Fixture | Required assertion |
|---|---|
| Tic-Tac-Toe (built-in or test fixture) | No option categories; empty options compile as one valid configuration. |
| Hex | 3 categories; 68 Cartesian candidates generated by Rust; every candidate compiles; options in effect match requested settings; default values are correct. |
| Fox and Geese | Three choices; 13/15/17 Geese compile; two rulesets are mapped; default is 13 Geese. |
| Fox and Geese with two equal rulesets | Both ruleset declarations remain separately visible in inspection metadata; both compile to the same configuration in effect; Rust can preserve both origins on one Variant. |
| Bajr | Fixed settings are retained across variation expansion. |
| Chisolo | Fixed settings are retained across multiple board-size variation configurations. |
| Gavalata | All eight ruleset variation configurations compile. |

The first four are the main integration regression fixtures. Bajr/Chisolo/Gavalata validate variation-composition behavior.

---

# Part XIII — Implementation Sequence for the AI Agent

## 37. Recommended milestones

Do not attempt to implement all features at once. Use the following order and keep each milestone testable.

### Milestone 1 — Preserve and clarify the current RPC server

- Keep the existing `MainKt` package and executable name.
- Keep Content-Length JSON-RPC framing.
- Keep stdout free of logs.
- Keep the current ping request working.
- Add `ApplicationOfService` as the composition root.
- Refactor `ServerOfRpc` so application code can register a composed local service object and obtain/use the host remote proxy if required.

**Exit criterion:** Rust can start the bundled Kotlin process and successfully issue ping over the existing process transport.

### Milestone 2 — Add the game-inspection transport contract

- Add `ServiceOfGame` and request/response DTOs to `:transport`.
- Add an explicit RPC wire-name contract test.
- Add `ImplementationOfServiceOfGame` to `:service`.
- Add `LoaderOfLudiiGame` and `InspectorOfLudiiGame`.

**Exit criterion:** A Rust request can inspect Fox and Geese or Hex and receive metadata as JSON-RPC data.

### Milestone 3 — Implement options and rulesets correctly

- Implement `MapperOfLudiiOptions`.
- Implement `MapperOfLudiiRulesets`.
- Include explicit and options in effect distinctly.
- Implement complete ruleset variation configuration merging.
- Preserve ruleset declaration and variation indices.

**Exit criterion:** Hex, Fox and Geese, duplicate-ruleset, Bajr, Chisolo, and Gavalata mapping tests pass.

### Milestone 4 — Implement single-candidate compilation

- Add `RequestToCompileGame` and `DtoOfCompilationOfGame`.
- Implement `CompilerOfLudiiGame`.
- Compile exactly the settings provided by Rust.
- Return `optionsOfRequest` and `optionsInEffect`.
- Return structured compilation diagnostics without killing the process.

**Exit criterion:** All 68 Hex candidate configurations and all three Fox and Geese Cartesian candidates can be compiled through the service API.

### Milestone 5 — Implement simulation execution

- Inspect the actual Ludii 1.3.14 simulation APIs before designing details.
- Implement runner/coordinator/job lifecycle.
- Return an execution ID immediately.
- Add status/result/cancel operations.
- Keep concurrency conservative until verified safe.

**Exit criterion:** At least one deterministic test simulation can be started, observed, completed, and retrieved through JSON-RPC.

### Milestone 6 — Validate staging and packaged runtime

- Run the actual preparation script.
- Confirm the full runtime classpath includes the Ludii JAR and all Kotlin dependencies.
- Launch using the Rust launcher.
- Verify ping, inspection, compilation, and a test simulation from the packaged distribution.

**Exit criterion:** The packaged desktop app can communicate with the bundled Ludii service without relying on Gradle's development classpath.

---

# Part XIV — Rules the Implementation Agent Must Not Violate

## 38. Non-negotiable rules

1. **Do not move Volvelle domain ownership into Kotlin.** Projects, Prototypes, Variants, and persistence remain Rust responsibilities.
2. **Do not introduce SQL or repositories into the Kotlin service.** Kotlin is an execution sidecar.
3. **Do not remove the bundled Ludii JAR.** `Ludii-1.3.14.jar` is required and bundled.
4. **Do not change the main class casually.** Rust currently launches `com.gabdumal.volvelle.app.MainKt`.
5. **Do not change the transport framing to JSON Lines.** The existing Rust transport uses Content-Length framing.
6. **Do not write logs to stdout.** stdout is reserved for RPC frames.
7. **Do not parse `.lud` descriptions with a custom parser.** Load them with Ludii.
8. **Do not infer the default game from ruleset methods or priorities.** Read the default options in effect using `allOptionStrings(game.options())`.
9. **Do not treat explicit `game.options()` as complete options in effect.** It may be empty while defaults are active.
10. **Do not assume `allOptionSettings()` contains complete rule settings.** Merge variable settings with fixed primary settings.
11. **Do not treat ruleset declarations as unique Variants.** Preserve each declaration's metadata; Rust deduplicates compiled configuration in effects.
12. **Do not generate the Cartesian product in Kotlin.** Rust owns that workflow.
13. **Do not decide the default Variant in Kotlin.** Rust matches the default game's option in effect list to a candidate.
14. **Do not allow one failed candidate compilation to terminate the service.** Return a structured failure.
15. **Do not assume simulation APIs, result metrics, or thread safety.** Inspect and test the exact Ludii 1.3.14 API first.
16. **Do not rely solely on direct method tests.** Add wire-level and Rust-to-sidecar integration tests.

## 39. Open questions to resolve explicitly

The agent must document any decision made for these items rather than silently guessing:

1. **Source transfer:** Will Rust send `.lud` source content or a path to a managed staged file?
2. **External assets:** Do supported `.lud` sources need relative asset files alongside the description?
3. **RPC wire names:** What exact method strings will LSP4J emit, and how will `rpc-io` call them? Verify with a contract test.
4. **RPC DTO encoding:** Confirm that Kotlin DTOs serialize with the exact JSON field naming and null/optional semantics Rust expects.
5. **Host callbacks:** Does Rust need Kotlin-to-host logging/progress notifications, and when will Rust's currently empty router be extended?
6. **Compilation duration:** Are all expected single-game compilation calls safely below the current 30-second timeout? If not, introduce an asynchronous compile lifecycle or coordinate a timeout change.
7. **Simulation API:** Which Ludii classes and methods implement trials, agents, and the requested statistics in version 1.3.14?
8. **Concurrency:** Which Ludii objects can safely be created or used concurrently? Start conservatively until proven.
9. **Temporary-source cleanup:** When can materialized files be safely removed, especially when a simulation continues after the request returns?
10. **Error contract:** Finalize stable error codes and which errors are returned as normal compilation outcomes versus JSON-RPC errors.

---

# Part XV — References

## 40. Project-local source and experiment references

- `client/src-tauri/` — Rust/Tauri backend, process integration, database migration, and IPC contracts.
- `client/prepare-ludii-service.sh` and `client/src-tauri/tauri.conf.json` — sidecar build and resource-staging workflow.
- `ludii-service/` — current three-module Kotlin Gradle project.
- Project experiment records for Ludii 1.3.14 — GameLoader signatures, option/ruleset API observations, ruleset-variation scans, and regression cases.

## 41. Official Ludii documentation and resources

1. [Ludii Portal](https://ludii.games/) — Ludii overview and ludeme-based game modelling.
2. [Ludii Downloads](https://ludii.games/download.php) — Ludii 1.3.14 downloads and official documentation.
3. [Ludii Language Reference](https://ludii.games/downloads/LudiiLanguageReference.pdf) — detailed reference for the `.lud` game-description language.
4. [Ludii Game Logic Guide](https://ludii.games/downloads/LudiiGameLogicGuide.pdf) — game logic, options, defaults, and rulesets.
5. [Ludii Tutorials: `.lud` Format Basics](https://github.com/Ludeme/LudiiTutorials/blob/master/docs/lud_format_basics.rst) — text syntax, top-level game expression, argument types, and a Tic-Tac-Toe example.

---

# Appendix A — Compact API Reference for Implementation

## A.1 Game loading

```kotlin
// Default configuration
val defaultGame = GameLoader.loadGameFromFile(file)

// Explicit candidate configuration
val configuredGame = GameLoader.loadGameFromFile(file, optionSettings)
```

## A.2 Default options in effect

```kotlin
val optionsInEffect =
    game.description()
        .optionsOfGame()
        .allOptionStrings(game.options())
```

## A.3 Option categories

```kotlin
val optionsOfGame = game.description().optionsOfGame()

for (category in optionsOfGame.categories()) {
    val heading = category.heading()
    val tag = category.tag()

    for (option in category.options()) {
        val optionTag = option.tag()
        val menuHeadings = option.menuHeadings()
        val description = option.description()
        val priority = option.priority()
    }
}
```

## A.4 Rulesets

```kotlin
val rulesets = game.description().rulesets()

for ((indexOfDeclaration, ruleset) in rulesets.withIndex()) {
    val heading = ruleset.heading()
    val priority = ruleset.priority()
    val primarySettings = ruleset.optionSettings()
    val allSettings = ruleset.allOptionSettings()
    val variations = ruleset.variations()
}
```

## A.5 Default-selection warning

Do not use `Game.getRuleset()` or `Description.autoSelectRuleset(...)` as the authority for the default Variant. Both were observed to be insufficient in valid cases. Use the options in effect of the game loaded with no explicit option settings:

```kotlin
val defaultOptionsInEffect =
    game.description().optionsOfGame().allOptionStrings(game.options())
```

---

# Appendix B — Expected First RPC Smoke Test

Once `game.inspect` is implemented, the first useful end-to-end check should be:

1. Start Volvelle so Rust launches the Kotlin service.
2. Send the existing ping request and verify `pong`.
3. Send `game.inspect` for the Fox and Geese fixture.
4. Assert that the response reports one option category named `Start Rules`.
5. Assert the three choice selection strings are `Start Rules/13 Geese`, `Start Rules/15 Geese`, and `Start Rules/17 Geese`.
6. Assert the default options in effect contain `Start Rules/13 Geese`.
7. Assert both declared rulesets and their declaration indices are present.
8. Verify that stdout contains only framed RPC messages and logs appear on stderr.

This is the best first milestone because it validates the Kotlin module boundaries, Ludii integration, DTO serialization, JSON-RPC framing, Rust process launcher, and the most important domain metadata without prematurely implementing simulations.
