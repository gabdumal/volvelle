use crate::shared::domain::names_of_entity::NamesOfEntity;

pub fn message_of_invalid_identifier(names: NamesOfEntity) -> String {
    format!("The identifier of the {} is invalid.", names.singular)
}

pub fn message_of_name_is_required(names: NamesOfEntity) -> String {
    format!("The name of the {} is required.", names.singular)
}

pub fn message_of_name_is_too_long(names: NamesOfEntity, maximum_graphemes: usize) -> String {
    format!(
        "The name of the {} cannot exceed {maximum_graphemes} graphemes.",
        names.singular
    )
}

pub fn message_of_notes_are_too_long(names: NamesOfEntity, maximum_graphemes: usize) -> String {
    format!(
        "The notes of the {} cannot exceed {maximum_graphemes} graphemes.",
        names.singular
    )
}

pub fn message_of_name_is_duplicate(
    names: NamesOfEntity,
    names_of_scope: Option<NamesOfEntity>,
) -> String {
    match names_of_scope {
        Some(names_of_scope) => format!(
            "{} {} with this name already exists in this {}.",
            capitalize(names.indefinite_article),
            names.singular,
            names_of_scope.singular
        ),
        None => format!(
            "{} {} with this name already exists.",
            capitalize(names.indefinite_article),
            names.singular
        ),
    }
}

fn capitalize(value: &str) -> String {
    let mut characters = value.chars();
    match characters.next() {
        Some(first) => first.to_uppercase().chain(characters).collect(),
        None => String::new(),
    }
}

pub fn message_of_entity_was_not_found(names: NamesOfEntity) -> String {
    format!("The {} was not found.", names.singular)
}

pub fn message_of_entities_were_not_found(names: NamesOfEntity) -> String {
    format!("No {} were found.", names.plural)
}

pub fn message_of_entity_was_not_found_in_scope(
    names: NamesOfEntity,
    names_of_scope: NamesOfEntity,
) -> String {
    format!(
        "The {} was not found in the requested {}.",
        names.singular, names_of_scope.singular
    )
}

pub fn message_of_content_is_required(names: NamesOfEntity) -> String {
    format!("The content of the {} is required.", names.singular)
}

pub fn message_of_storage_error(names: NamesOfEntity) -> String {
    format!(
        "The {} operation could not be completed because of a storage error.",
        names.singular
    )
}

#[cfg(test)]
mod tests {
    use crate::{
        features::{
            projects::names::NAMES_OF_PROJECT, prototypes::names::NAMES_OF_PROTOTYPE,
            variants::names::NAMES_OF_VARIANT,
        },
        shared::domain::names_of_entity::NamesOfEntity,
        shared::messages::{
            message_of_entities_were_not_found, message_of_entity_was_not_found,
            message_of_entity_was_not_found_in_scope, message_of_name_is_duplicate,
        },
    };

    #[test]
    fn uses_singular_and_plural_entity_names_in_messages() {
        assert_eq!(
            message_of_entities_were_not_found(NAMES_OF_PROJECT),
            "No projects were found."
        );
        assert_eq!(
            message_of_name_is_duplicate(NAMES_OF_PROTOTYPE, Some(NAMES_OF_PROJECT)),
            "A prototype with this name already exists in this project."
        );
        assert_eq!(
            message_of_entity_was_not_found(NAMES_OF_VARIANT),
            "The variant was not found."
        );
        assert_eq!(
            message_of_entity_was_not_found_in_scope(NAMES_OF_VARIANT, NAMES_OF_PROTOTYPE),
            "The variant was not found in the requested prototype."
        );

        let names_of_object = NamesOfEntity {
            singular: "object",
            plural: "objects",
            indefinite_article: "an",
        };
        assert_eq!(
            message_of_name_is_duplicate(names_of_object, Some(NAMES_OF_PROJECT)),
            "An object with this name already exists in this project."
        );
    }
}
