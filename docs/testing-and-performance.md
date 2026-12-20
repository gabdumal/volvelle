# Architectural review and validation

Architecture follows product requirements, lifecycle guarantees, component ownership, and the capabilities of the libraries already in use. Tests, fixtures, benchmarks, and historical implementation choices are not architectural specifications.

Do not add test suites, synthetic fixtures, benchmarks, profiling campaigns, or experiments to choose an architecture unless the user explicitly asks for them. When an implementation is removed, remove tests whose only purpose was to preserve that implementation. Do not retain abstractions solely for compatibility with obsolete behavior.

For each change, inspect the ownership path and ask:

- What state must be durable, and what can be derived?
- Which component owns each state transition and resource lifecycle?
- What must happen during startup, normal operation, shutdown, and recovery?
- Which existing library already provides the required behavior?
- Is the complexity required by a product guarantee, or left over from a previous implementation?

Do not optimize hypothetical performance problems. Add a performance mechanism only when there is a concrete user-facing cost and a clear explanation of how it addresses it. Do not introduce workload catalogues, calibration data, benchmark approval metadata, speculative in-memory aggregates, or adaptive controllers as safeguards.

The current system boundaries and Trial execution guarantees are defined in [Architecture](architecture.md). Use that document as the single source of truth rather than copying execution details into checklists or feature documentation.

Formatting, linting, and type-checking are mechanical feedback when the required toolchains are available. They do not determine product requirements or justify architectural complexity. Follow the repository's [Development](development.md) commands and never weaken configured checks.
