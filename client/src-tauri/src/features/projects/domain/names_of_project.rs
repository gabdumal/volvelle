use crate::shared::domain::names_of_entity::NamesOfEntity;

pub type NamesOfProject = NamesOfEntity;

pub const NAMES_OF_PROJECT: NamesOfProject = NamesOfEntity {
    singular: "project",
    plural: "projects",
};
