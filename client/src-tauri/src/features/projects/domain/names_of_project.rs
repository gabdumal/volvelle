//! Backend-owned names used in Project messages and frontend copy.

use crate::shared::domain::names_of_entity::NamesOfEntity;

pub type NamesOfProject = NamesOfEntity;

pub const NAMES_OF_PROJECT: NamesOfProject = NamesOfEntity {
    singular: "project",
    plural: "projects",
};
