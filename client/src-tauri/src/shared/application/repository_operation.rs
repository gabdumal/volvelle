#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum RepositoryOperation {
    Insert,
    FindById,
    FindByName,
    FindAll,
    FindByNameInParent,
    FindAllInParent,
    Update,
    Delete,
}
