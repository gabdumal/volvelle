use crate::shared::domain::names_of_entity::NamesOfEntity;

pub type NamesOfPrototype = NamesOfEntity;

pub const NAMES_OF_PROTOTYPE: NamesOfPrototype = NamesOfEntity {
    singular: "prototype",
    plural: "prototypes",
};
