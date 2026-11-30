# Shared DataTable

All collection tables use one TanStack Table engine. Feature folders define their row data, columns, and domain-specific filters; shared collection components own table state, controls, and presentation.

## Structure

- `core/` owns the TanStack instance, enabled features, state, and shared types.
- `columns/` contains reusable column factories and sortable headers.
- `controls/` contains search, filters, bulk actions, result counts, and pagination.
- `views/` renders the shadcn table, optional mobile-card view, and loading skeleton.
- `layout/` contains the shared bordered, width-constrained, horizontally scrollable frame.

## Responsibilities

`DataTable` owns sorting, pagination, column filters, and local or controlled search state. Search is represented by a hidden `search` column so it participates in the same filtering model as feature-specific filters.

Feature-specific column factories define visible columns and hidden filter columns. They also provide domain-specific filter functions; the shared engine does not know what a Project, Prototype, or Variant represents.

`DataTableOfEntities` is a thin adapter for tables that share Name/Notes columns and a mobile-row renderer. Projects and Prototypes use it rather than duplicating table composition.

The responsive view can render a mobile-card representation or retain a table with horizontal overflow. The table frame constrains width to its parent so a wide table does not expand the page. Page-contained responsive behavior uses the `@md/page` and `@2xl/page` container queries.

For Variant-specific columns, filters, staged activation behavior, and workspace state, see the [Variant frontend guide](../../../../features/variants/README.md).
