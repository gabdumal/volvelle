use std::{fmt, marker::PhantomData};

use serde::Serialize;
use unicode_segmentation::UnicodeSegmentation;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuleOfGraphemeLength {
    pub min_graphemes: usize,
    pub max_graphemes: usize,
}

pub trait TextValidationEntity: fmt::Debug + Clone + Copy + PartialEq + Eq + 'static {
    const ENTITY_SINGULAR_NAME: &'static str;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KindOfValidationErrorOfName {
    Empty,
    TooLong { max_graphemes: usize },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ValidationErrorOfName<Entity: TextValidationEntity> {
    kind: KindOfValidationErrorOfName,
    _entity: PhantomData<Entity>,
}

impl<Entity: TextValidationEntity> ValidationErrorOfName<Entity> {
    pub const fn empty() -> Self {
        Self {
            kind: KindOfValidationErrorOfName::Empty,
            _entity: PhantomData,
        }
    }

    pub const fn too_long(max_graphemes: usize) -> Self {
        Self {
            kind: KindOfValidationErrorOfName::TooLong { max_graphemes },
            _entity: PhantomData,
        }
    }

    pub const fn kind(&self) -> KindOfValidationErrorOfName {
        self.kind
    }
}

impl<Entity: TextValidationEntity> fmt::Display for ValidationErrorOfName<Entity> {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.kind {
            KindOfValidationErrorOfName::Empty => {
                write!(
                    formatter,
                    "The name field of the {} must not be empty.",
                    Entity::ENTITY_SINGULAR_NAME
                )
            }
            KindOfValidationErrorOfName::TooLong { max_graphemes } => write!(
                formatter,
                "The name field of the {} must not exceed {max_graphemes} characters.",
                Entity::ENTITY_SINGULAR_NAME
            ),
        }
    }
}

impl<Entity: TextValidationEntity> std::error::Error for ValidationErrorOfName<Entity> {}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ValidationErrorOfDescription<Entity: TextValidationEntity> {
    max_graphemes: usize,
    _entity: PhantomData<Entity>,
}

impl<Entity: TextValidationEntity> ValidationErrorOfDescription<Entity> {
    pub const fn too_long(max_graphemes: usize) -> Self {
        Self {
            max_graphemes,
            _entity: PhantomData,
        }
    }
}

impl<Entity: TextValidationEntity> fmt::Display for ValidationErrorOfDescription<Entity> {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "The description field of the {} must not exceed {} characters.",
            Entity::ENTITY_SINGULAR_NAME,
            self.max_graphemes
        )
    }
}

impl<Entity: TextValidationEntity> std::error::Error for ValidationErrorOfDescription<Entity> {}

pub fn validate_name<Entity: TextValidationEntity>(
    name_text: &str,
    length_rule: RuleOfGraphemeLength,
) -> Result<(), ValidationErrorOfName<Entity>> {
    match validate_grapheme_length(name_text, length_rule) {
        Ok(()) => Ok(()),
        Err(ErrorOfGraphemeLength::TooShort) => Err(ValidationErrorOfName::<Entity>::empty()),
        Err(ErrorOfGraphemeLength::TooLong) => Err(ValidationErrorOfName::<Entity>::too_long(
            length_rule.max_graphemes,
        )),
    }
}

pub fn validate_description<Entity: TextValidationEntity>(
    description_text: &str,
    length_rule: RuleOfGraphemeLength,
) -> Result<(), ValidationErrorOfDescription<Entity>> {
    match validate_grapheme_length(description_text, length_rule) {
        Ok(()) | Err(ErrorOfGraphemeLength::TooShort) => Ok(()),
        Err(ErrorOfGraphemeLength::TooLong) => Err(
            ValidationErrorOfDescription::<Entity>::too_long(length_rule.max_graphemes),
        ),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErrorOfGraphemeLength {
    TooShort,
    TooLong,
}

pub fn validate_grapheme_length(
    text_to_validate: &str,
    length_rule: RuleOfGraphemeLength,
) -> Result<(), ErrorOfGraphemeLength> {
    let grapheme_length = grapheme_count(text_to_validate);
    if grapheme_length < length_rule.min_graphemes {
        return Err(ErrorOfGraphemeLength::TooShort);
    }
    if grapheme_length > length_rule.max_graphemes {
        return Err(ErrorOfGraphemeLength::TooLong);
    }
    Ok(())
}

pub fn grapheme_count(text_to_count: &str) -> usize {
    text_to_count.graphemes(true).count()
}

pub fn exceeds_grapheme_limit(text_to_check: &str, max_graphemes: usize) -> bool {
    grapheme_count(text_to_check) > max_graphemes
}

#[cfg(test)]
pub(crate) mod test_support {
    use std::fmt::{Debug, Display};

    use super::{
        RuleOfGraphemeLength, TextValidationEntity, ValidationErrorOfDescription,
        ValidationErrorOfName,
    };

    pub(crate) trait ContractOfValidationErrorOfName: Debug + Display + PartialEq {
        const ENTITY_SINGULAR_NAME: &'static str;

        fn empty() -> Self;
        fn too_long(max_graphemes: usize) -> Self;
    }

    impl<Entity: TextValidationEntity> ContractOfValidationErrorOfName
        for ValidationErrorOfName<Entity>
    {
        const ENTITY_SINGULAR_NAME: &'static str = Entity::ENTITY_SINGULAR_NAME;

        fn empty() -> Self {
            ValidationErrorOfName::<Entity>::empty()
        }

        fn too_long(max_graphemes: usize) -> Self {
            ValidationErrorOfName::<Entity>::too_long(max_graphemes)
        }
    }

    pub(crate) trait ContractOfValidationErrorOfDescription:
        Debug + Display + PartialEq
    {
        const ENTITY_SINGULAR_NAME: &'static str;

        fn too_long(max_graphemes: usize) -> Self;
    }

    impl<Entity: TextValidationEntity> ContractOfValidationErrorOfDescription
        for ValidationErrorOfDescription<Entity>
    {
        const ENTITY_SINGULAR_NAME: &'static str = Entity::ENTITY_SINGULAR_NAME;

        fn too_long(max_graphemes: usize) -> Self {
            ValidationErrorOfDescription::<Entity>::too_long(max_graphemes)
        }
    }

    pub(crate) fn assert_contract_of_name_of_value_object<ValueObject, ValidationError>(
        create_value_object: impl Fn(String) -> Result<ValueObject, ValidationError>,
        value_object_text: impl for<'a> Fn(&'a ValueObject) -> &'a str,
        canonical_key: impl Fn(&ValueObject) -> String,
        length_rule: RuleOfGraphemeLength,
    ) where
        ValueObject: Debug + PartialEq,
        ValidationError: ContractOfValidationErrorOfName,
    {
        let entity_singular_name = ValidationError::ENTITY_SINGULAR_NAME;

        let trimmed_name = create_value_object("  My entity  ".to_owned()).expect("valid name");
        assert_eq!(value_object_text(&trimmed_name), "My entity");
        assert_eq!(
            create_value_object(" \t\n".to_owned()),
            Err(ValidationError::empty())
        );

        let maximum_length_name = "a".repeat(length_rule.max_graphemes);
        assert!(create_value_object(maximum_length_name).is_ok());

        let over_limit_name = "a".repeat(length_rule.max_graphemes + 1);
        assert_eq!(
            create_value_object(over_limit_name),
            Err(ValidationError::too_long(length_rule.max_graphemes))
        );

        let combining_mark_name = "e\u{301}".repeat(length_rule.max_graphemes);
        assert!(create_value_object(combining_mark_name).is_ok());

        let joined_emoji_name = "👨‍👩‍👧‍👦".repeat(length_rule.max_graphemes);
        assert!(create_value_object(joined_emoji_name).is_ok());

        assert_eq!(
            ValidationError::empty().to_string(),
            format!("The name field of the {entity_singular_name} must not be empty.")
        );
        assert_eq!(
            ValidationError::too_long(length_rule.max_graphemes).to_string(),
            format!(
                "The name field of the {entity_singular_name} must not exceed {} characters.",
                length_rule.max_graphemes
            )
        );

        let mixed_case_name = create_value_object("Chess Research".to_owned()).expect("valid name");
        let lower_case_name = create_value_object("chess research".to_owned()).expect("valid name");
        assert_eq!(
            canonical_key(&mixed_case_name),
            canonical_key(&lower_case_name)
        );

        let composed_name = create_value_object("Café".to_owned()).expect("valid name");
        let decomposed_name = create_value_object("Cafe\u{301}".to_owned()).expect("valid name");
        assert_eq!(
            canonical_key(&composed_name),
            canonical_key(&decomposed_name)
        );

        let sharp_s_name = create_value_object("Straße".to_owned()).expect("valid name");
        let expanded_name = create_value_object("STRASSE".to_owned()).expect("valid name");
        assert_eq!(canonical_key(&sharp_s_name), canonical_key(&expanded_name));
    }

    pub(crate) fn assert_contract_of_description_of_value_object<ValueObject, ValidationError>(
        create_value_object: impl Fn(String) -> Result<ValueObject, ValidationError>,
        value_object_text: impl for<'a> Fn(&'a ValueObject) -> &'a str,
        length_rule: RuleOfGraphemeLength,
    ) where
        ValueObject: Debug + PartialEq,
        ValidationError: ContractOfValidationErrorOfDescription,
    {
        let entity_singular_name = ValidationError::ENTITY_SINGULAR_NAME;

        let empty_description =
            create_value_object(String::new()).expect("empty description is valid");
        assert_eq!(value_object_text(&empty_description), "");

        let description_with_whitespace = "  First line\n  Second line  ";
        let preserved_description =
            create_value_object(description_with_whitespace.to_owned()).expect("valid description");
        assert_eq!(
            value_object_text(&preserved_description),
            description_with_whitespace
        );

        let maximum_length_description = "a".repeat(length_rule.max_graphemes);
        assert!(create_value_object(maximum_length_description).is_ok());

        let over_limit_description = "a".repeat(length_rule.max_graphemes + 1);
        assert_eq!(
            create_value_object(over_limit_description),
            Err(ValidationError::too_long(length_rule.max_graphemes))
        );

        let combining_mark_description = "e\u{301}".repeat(length_rule.max_graphemes);
        assert!(create_value_object(combining_mark_description).is_ok());

        assert_eq!(
            ValidationError::too_long(length_rule.max_graphemes).to_string(),
            format!(
                "The description field of the {entity_singular_name} must not exceed {} characters.",
                length_rule.max_graphemes
            )
        );
    }
}

#[cfg(test)]
mod tests {
    use super::{exceeds_grapheme_limit, grapheme_count};

    #[test]
    fn validates_inclusive_grapheme_bounds() {
        let length_rule = super::RuleOfGraphemeLength {
            min_graphemes: 2,
            max_graphemes: 4,
        };

        assert_eq!(super::validate_grapheme_length("ab", length_rule), Ok(()));
        assert_eq!(super::validate_grapheme_length("abcd", length_rule), Ok(()));
        assert_eq!(
            super::validate_grapheme_length("a", length_rule),
            Err(super::ErrorOfGraphemeLength::TooShort)
        );
        assert_eq!(
            super::validate_grapheme_length("abcde", length_rule),
            Err(super::ErrorOfGraphemeLength::TooLong)
        );
    }

    #[test]
    fn counts_ascii_characters() {
        assert_eq!(grapheme_count("Volvelle"), 8);
    }

    #[test]
    fn counts_a_combining_sequence_as_one_grapheme() {
        assert_eq!(grapheme_count("e\u{301}"), 1);
    }

    #[test]
    fn counts_a_joined_emoji_sequence_as_one_grapheme() {
        assert_eq!(grapheme_count("👨‍👩‍👧‍👦"), 1);
    }

    #[test]
    fn counts_a_flag_as_one_grapheme() {
        assert_eq!(grapheme_count("🇧🇷"), 1);
    }

    #[test]
    fn only_exceeds_the_limit_when_count_is_greater() {
        assert!(!exceeds_grapheme_limit("abc", 3));
        assert!(exceeds_grapheme_limit("abcd", 3));
    }
}
