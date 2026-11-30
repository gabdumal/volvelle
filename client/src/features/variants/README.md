# Variant frontend

The Prototype's Variants area has two views:

- **Included** shows only Variants that are currently active in the Prototype. It provides search plus origin and option-in-effect filters.
- **Manage variants** shows the complete generated catalogue. It stages activation changes locally and applies them in one batch. It provides search plus inclusion-status, origin, and option-in-effect filters.

Both views use the shared DataTable engine and the same Variant column factory. They share the **Name**, **Origins**, and **Options** columns with identical rendering. Manage variants adds the optional **Include** column and bulk activation actions. The table uses horizontal scrolling when its column minimum widths exceed the available page width.

## Navigation and workspace state

Variant names are normal TanStack Router links to the nested Detail route:

`/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant`

The nested Edit route adds `/edit` and edits only the optional name and notes. Options in effect, fingerprints, game metadata, and provenance remain read-only. Both routes resolve the Variant from the owning Prototype catalogue; there is no standalone Variant read command.

The parent Prototype route owns the workspace state provider. It retains only two pieces of UI state while navigating to a Variant and back:

- `activationByIdOfVariant`: the staged Include/Hide draft. Discard clears the draft; Apply submits only changed IDs in one batch.
- `viewOfVariantWorkspace`: the currently selected Included or Manage view.

The Variant Detail/Edit pages do not consume or modify this workspace state.

## Development fixture

Vite's `development` mode uses `mocks/mock-of-variant.ts` by default. The mock catalogue mirrors the supplied `Adugo.lud` source: one option category (`End Rules`), two choices, the first choice as the default, and no named rulesets. It returns two candidates: an active default configuration and an inactive Cartesian-only configuration.

To exercise live Tauri commands while running the development server, set `VITE_VARIANTS_DATA_SOURCE=tauri` in `.env.development.local`. The mock store is not used in test or production modes.

For shared table behavior, responsive modes, and table composition, see the [DataTable guide](../../shared/components/collections/data-table/README.md). General page and Detail semantics are documented in [client architecture](../../../docs/architecture.md).
