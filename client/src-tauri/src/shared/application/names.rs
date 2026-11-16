use std::future::Future;

pub async fn ensure_name_is_available<Id, LookupError, Error>(
    name_lookup: impl Future<Output = Result<Option<Id>, LookupError>>,
    excluded_id: Option<Id>,
    duplicate_name_error: Error,
) -> Result<(), Error>
where
    Id: PartialEq,
    Error: From<LookupError>,
{
    if let Some(existing_id) = name_lookup.await?
        && Some(existing_id) != excluded_id
    {
        return Err(duplicate_name_error);
    }

    Ok(())
}
