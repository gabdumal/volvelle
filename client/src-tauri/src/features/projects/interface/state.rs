use std::sync::Arc;

use crate::features::projects::application::ports::RepositoryOfProject;

pub struct CommandStateOfProject {
    pub(super) repository: Arc<dyn RepositoryOfProject>,
}

impl CommandStateOfProject {
    pub fn new(repository: Arc<dyn RepositoryOfProject>) -> Self {
        Self { repository }
    }
}
