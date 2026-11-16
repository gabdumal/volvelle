use std::sync::Arc;

use crate::features::projects::application::ports::RepositoryOfProject;

pub struct CommandStateOfProject {
    pub(super) repository_of_project: Arc<dyn RepositoryOfProject>,
}

impl CommandStateOfProject {
    pub fn new(repository_of_project: Arc<dyn RepositoryOfProject>) -> Self {
        Self {
            repository_of_project,
        }
    }
}
