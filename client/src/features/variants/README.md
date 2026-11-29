# Variant frontend

The Prototype's Variants area has two nested views:

- **Included** shows only Variants currently active in the Prototype workspace. It provides search plus origin and effective-option filters.
- **Manage variants** is a full-width management view for the entire generated catalogue. It stages activation changes locally and saves them in one batch. It is intentionally not a dialog because search, filtering, bulk actions, and a catalogue table need the page's full working area.

Variant names and notes remain editable through the Variant details dialog. Effective options, fingerprints, metadata, and provenance are read-only.

## Shared table structure

The Included and Manage variants views use the shared `components/variants-table.tsx` component. Both use the **Name**, **Origins**, and **Options** columns with identical rendering; only Manage variants supplies the optional **Include** column for staged activation changes. Tables fill their available width and scroll horizontally when their minimum column widths exceed the viewport.

## Development fixture

Vite's `development` mode uses `mocks/variant.mock.ts` by default. The mock catalogue mirrors the supplied `Adugo.lud` source: one option category (`End Rules`), two choices, the first choice as the default, and no named rulesets. It therefore returns two candidates: one active default configuration and one inactive Cartesian-only configuration.

To exercise the live Tauri commands while running the development server, set `VITE_VARIANTS_DATA_SOURCE=tauri` in `.env.development.local`. The mock store is not used in test or production modes.
