# Playtest execution follow-up

[Architecture](architecture.md) is the source of truth for the current playtest model, Trial ownership, and randomness policy. This plan covers the next change only: explicit participant and player-role attribution. It does not redesign the current initial agent assignment.

## Participant and role attribution

1. Record the actual initial mover immediately after `game.start(context)`; do not infer it from player number.
2. Record each decision with both the Ludii player role and the agent slot returned by the current `State.playerToAgent(player)` mapping immediately before that decision. For simultaneous-move games, record every active player/agent pair for the step.
3. Preserve the Ludii move representation with the structured attribution. Do not parse display strings to infer who acted.
4. Keep player-role outcomes as the primary playtest statistics. Derive participant-level outcomes and behavior as supplementary views using the mapping active at the relevant time.
5. Validate the behavior with a swap game such as ConHex: the role-to-agent mapping changes after the swap, while participant identity and prior action history remain intact.

The current initial assignment remains unchanged during this work. Ludii continues to own role swaps and turn selection; Volvelle must not implement a separate swap state machine.

## Later: procedural personas

Procedural personas are future gameplay strategies with different decision preferences, not player roles or agent slots. Their mutable session and search state must belong to their per-Trial agent instances. Behavioral measures should complement win/loss outcomes; persona-specific objectives must not be embedded in the generic Simulation scheduler.
