# Entity construction and change conventions

Persisted feature entities use named parameter objects for construction and multi-field mutations. This keeps call sites explicit and makes validation consistent between newly built and reconstituted entities.

## Construction

- `Entity::build(attributes)` creates an entity and assigns its identifier.
- `Entity::reconstitute(id, attributes)` restores an entity with its persisted identifier.
- Both methods consume the same `AttributesOfEntity` type, so new and persisted entities pass through the same validation rules.

## Changes

- Multi-field edits use an entity-specific `ChangesOfEntity` value.
- `Entity::update(changes)` validates all proposed values before mutating the entity.
- Immutable identity, relationships, and source content are excluded from change objects.
- Narrow changes with a distinct domain meaning may use a descriptive parameter object, such as `AnnotationsOfVariant` for `Variant::update_annotations`.
- Single scalar controls such as `Variant::set_active(bool)` remain scalar operations.

Current implementations:

| Entity | Construction | Editable changes |
| --- | --- | --- |
| `Project` | `AttributesOfProject` | `ChangesOfProject` |
| `Prototype` | `AttributesOfPrototype` | `ChangesOfPrototype` |
| `Variant` | `AttributesOfVariant` | `AnnotationsOfVariant` and activation |

Persistence adapters use the same attribute objects when reconstituting stored entities. Application operations and transport DTOs map external inputs into these domain objects.
