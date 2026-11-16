use std::sync::Arc;

use crate::features::{
    projects::application::ports::RepositoryOfProject,
    prototypes::application::ports::RepositoryOfPrototype,
};

pub struct CommandStateOfPrototype {
    pub(super) repository_of_project: Arc<dyn RepositoryOfProject>,
    pub(super) repository_of_prototype: Arc<dyn RepositoryOfPrototype>,
}

impl CommandStateOfPrototype {
    pub fn new(
        repository_of_project: Arc<dyn RepositoryOfProject>,
        repository_of_prototype: Arc<dyn RepositoryOfPrototype>,
    ) -> Self {
        Self {
            repository_of_project,
            repository_of_prototype,
        }
    }
}
