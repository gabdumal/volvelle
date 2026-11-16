use sqlx::{QueryBuilder, Sqlite};

use super::SqliteIdentifier;

pub(crate) fn append_quoted_identifier(
    query_builder: &mut QueryBuilder<Sqlite>,
    sqlite_identifier: SqliteIdentifier,
) {
    query_builder.push("\"");
    query_builder.push(sqlite_identifier.as_str());
    query_builder.push("\"");
}
