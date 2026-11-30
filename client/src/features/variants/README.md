# Variant frontend

The Prototype's Variants area has two nested views:

- **Included** shows only Variants currently active in the Prototype workspace. It provides search plus origin and effective-option filters.
- **Manage variants** is a full-width management view for the entire generated catalogue. It stages activation changes locally and saves them in one batch. It provides search plus inclusion-status, origin, and effective-option filters.

Both views use the same shared TanStack DataTable engine and the same Variant column factory. They share the **Name**, **Origins**, and **Options** columns with identical rendering. Manage variants adds the optional **Include** column and bulk activation actions. The table fills its available width and scrolls horizontally when its minimum column widths exceed the viewport. The Variants workspace and both tab panels use `min-w-0` so the wide table remains constrained to the page instead of expanding its flex ancestors.

Variant names are regular TanStack Router links. Selecting a Variant opens its nested Detail route at `/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant`. The Detail page presents its annotations, effective options, fingerprint, game metadata, and provenance. The nested Edit route at `/projects/$idOfProject/prototypes/$idOfPrototype/variants/$idOfVariant/edit` edits the optional name and notes. Effective options, fingerprints, metadata, and provenance remain read-only. Both routes resolve the Variant from the parent Prototype catalogue; there is no standalone Variant read command. The parent Prototype route owns workspace state, preserving the selected Included/Manage view and staged activation changes while navigating to Variant Detail/Edit pages and back.

## Shared table system

The shared collection DataTable owns sorting, column filters, pagination, search state, and row rendering. Its composable toolbar, filter controls, table/mobile views, results, and pagination are reused by Projects, Prototypes, Included variants, and Manage variants. Feature-specific column factories and filter functions remain with their respective features.

The Variant tab headings use the shared `Section` component with its `data-table` CVA variant, keeping heading, description, and optional section actions consistent.

## Development fixture

Vite's `development` mode uses `mocks/variant.mock.ts` by default. The mock catalogue mirrors the supplied `Adugo.lud` source: one option category (`End Rules`), two choices, the first choice as the default, and no named rulesets. It therefore returns two candidates: one active default configuration and one inactive Cartesian-only configuration.

To exercise the live Tauri commands while running the development server, set `VITE_VARIANTS_DATA_SOURCE=tauri` in `.env.development.local`. The mock store is not used in test or production modes.

## Detail-page semantics

Resource Detail pages use a shared `ResourceDetailsSection` for annotations. Notes are always represented in the Details description list; an empty notes value is presented explicitly instead of removing the section. `DescriptionList` and `DescriptionListItem` provide the shared semantic `<dl>`, `<dt>`, and `<dd>` structure for read-only metadata. Variant-specific compiled metadata is rendered by `VariantConfigurationSection`.

`HeadingBlock` is a presentational heading-and-subtitle component and does not render a semantic section. `Section` renders the actual `<section>` landmark and a child `<header>`, with an H2 default heading level and support for H3–H6 when a nested heading hierarchy is needed.

## Responsive layout conventions

Page-contained layouts use the named Page container queries (`@md/page` and `@2xl/page`) instead of viewport breakpoints. This keeps responsive changes aligned with the actual content width, including standard-width and full-width Pages.

Variant origin and option badges wrap both between badges and within an individual badge. Long labels therefore remain readable on narrow screens without forcing horizontal overflow in the Detail page.
\n