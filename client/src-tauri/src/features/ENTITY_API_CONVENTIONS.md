# Entity construction and change conventions

All persisted feature entities use named parameter objects for construction and
multi-field mutations.

## Construction

- `Entity::build(attributes)` creates a new entity and assigns its identifier.
- `Entity::reconstitute(id, attributes)` restores an entity with its persisted identifier.
- Both methods consume the same `*Attributes` type, so persisted and newly built
  entities pass through the same validation rules.

## Changes

- Multi-field edits are represented by an entity-specific `*Changes` value.
- `Entity::update(changes)` validates all proposed values before mutating the entity.
- Immutable identity, relationships, and source content are excluded from change objects.
- Narrow changes with a distinct domain meaning may use a descriptive parameter object,
  such as `VariantAnnotations` for `Variant::update_annotations`.
- Single scalar controls such as `Variant::set_active(bool)` remain scalar operations.

Current implementations:

| Entity | Construction | Editable changes |
| --- | --- | --- |
| `Project` | `ProjectAttributes` | `ProjectChanges` |
| `Prototype` | `PrototypeAttributes` | `PrototypeChanges` |
| `Variant` | `VariantAttributes` | `VariantAnnotations` and activation |

Persistence adapters use the same attribute objects when reconstituting stored
entities. Application operations and transport DTOs remain responsible for mapping
external inputs into these domain objects.
