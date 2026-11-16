//! Unicode-aware text rules and validation shared by feature domains.

use std::{fmt, marker::PhantomData};

use serde::Serialize;
use unicode_segmentation::UnicodeSegmentation;

/// Minimum and maximum lengths measured in extended grapheme clusters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphemeLengthRule {
    pub min_graphemes: usize,
    pub max_graphemes: usize,
}

/// Provides the fixed entity name used in text validation error messages.
///
/// Feature domains implement this for their own entity marker types. Keeping the
/// entity in the type parameter makes differently configured errors distinct
/// types and prevents callers from supplying the wrong entity name.
pub trait TextEntity: fmt::Debug + Clone + Copy + PartialEq + Eq + 'static {
    const SINGULAR: &'static str;
}

/// The kind of failure produced by name validation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NameValidationErrorKind {
    Empty,
    TooLong { max_graphemes: usize },
}

/// A name validation error configured for a particular domain entity.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NameValidationError<E: TextEntity> {
    kind: NameValidationErrorKind,
    _entity: PhantomData<E>,
}

impl<E: TextEntity> NameValidationError<E> {
    /// Creates the empty-name error for the entity configured by `E`.
    pub const fn empty() -> Self {
        Self {
            kind: NameValidationErrorKind::Empty,
            _entity: PhantomData,
        }
    }

    /// Creates the too-long-name error for the entity configured by `E`.
    pub const fn too_long(max_graphemes: usize) -> Self {
        Self {
            kind: NameValidationErrorKind::TooLong { max_graphemes },
            _entity: PhantomData,
        }
    }

    /// Returns the validation failure without exposing entity configuration.
    pub const fn kind(&self) -> NameValidationErrorKind {
        self.kind
    }
}

impl<E: TextEntity> fmt::Display for NameValidationError<E> {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.kind {
            NameValidationErrorKind::Empty => {
                write!(
                    formatter,
                    "The name field of the {} must not be empty.",
                    E::SINGULAR
                )
            }
            NameValidationErrorKind::TooLong { max_graphemes } => write!(
                formatter,
                "The name field of the {} must not exceed {max_graphemes} characters.",
                E::SINGULAR
            ),
        }
    }
}

impl<E: TextEntity> std::error::Error for NameValidationError<E> {}

/// A description validation error configured for a particular domain entity.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DescriptionValidationError<E: TextEntity> {
    max_graphemes: usize,
    _entity: PhantomData<E>,
}

impl<E: TextEntity> DescriptionValidationError<E> {
    /// Creates the too-long-description error for the entity configured by `E`.
    pub const fn too_long(max_graphemes: usize) -> Self {
        Self {
            max_graphemes,
            _entity: PhantomData,
        }
    }
}

impl<E: TextEntity> fmt::Display for DescriptionValidationError<E> {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "The description field of the {} must not exceed {} characters.",
            E::SINGULAR,
            self.max_graphemes
        )
    }
}

impl<E: TextEntity> std::error::Error for DescriptionValidationError<E> {}

/// Validates a required name against inclusive grapheme bounds.
pub fn validate_name<E: TextEntity>(
    value: &str,
    rule: GraphemeLengthRule,
) -> Result<(), NameValidationError<E>> {
    match validate_grapheme_length(value, rule) {
        Ok(()) => Ok(()),
        Err(GraphemeLengthError::TooShort) => Err(NameValidationError::<E>::empty()),
        Err(GraphemeLengthError::TooLong) => {
            Err(NameValidationError::<E>::too_long(rule.max_graphemes))
        }
    }
}

/// Validates an optional description against its maximum grapheme length.
pub fn validate_description<E: TextEntity>(
    value: &str,
    rule: GraphemeLengthRule,
) -> Result<(), DescriptionValidationError<E>> {
    match validate_grapheme_length(value, rule) {
        Ok(()) | Err(GraphemeLengthError::TooShort) => Ok(()),
        Err(GraphemeLengthError::TooLong) => Err(DescriptionValidationError::<E>::too_long(
            rule.max_graphemes,
        )),
    }
}

/// Failure returned by the common grapheme-length validator.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GraphemeLengthError {
    TooShort,
    TooLong,
}

/// Validates text against inclusive grapheme bounds.
pub fn validate_grapheme_length(
    value: &str,
    rule: GraphemeLengthRule,
) -> Result<(), GraphemeLengthError> {
    let count = grapheme_count(value);
    if count < rule.min_graphemes {
        return Err(GraphemeLengthError::TooShort);
    }
    if count > rule.max_graphemes {
        return Err(GraphemeLengthError::TooLong);
    }
    Ok(())
}

/// Counts user-perceived characters using Unicode grapheme boundaries.
pub fn grapheme_count(value: &str) -> usize {
    value.graphemes(true).count()
}

/// Returns whether `value` exceeds the supplied grapheme limit.
pub fn exceeds_grapheme_limit(value: &str, max_graphemes: usize) -> bool {
    grapheme_count(value) > max_graphemes
}

#[cfg(test)]
pub(crate) mod test_support {
    use std::fmt::{Debug, Display};

    use super::{DescriptionValidationError, GraphemeLengthRule, NameValidationError, TextEntity};

    /// Error behavior required by the common name value-object test contract.
    pub(crate) trait NameErrorContract: Debug + Display + PartialEq {
        const ENTITY_NAME: &'static str;

        fn empty() -> Self;
        fn too_long(max_graphemes: usize) -> Self;
    }

    impl<E: TextEntity> NameErrorContract for NameValidationError<E> {
        const ENTITY_NAME: &'static str = E::SINGULAR;

        fn empty() -> Self {
            NameValidationError::<E>::empty()
        }

        fn too_long(max_graphemes: usize) -> Self {
            NameValidationError::<E>::too_long(max_graphemes)
        }
    }

    /// Error behavior required by the common description value-object test contract.
    pub(crate) trait DescriptionErrorContract: Debug + Display + PartialEq {
        const ENTITY_NAME: &'static str;

        fn too_long(max_graphemes: usize) -> Self;
    }

    impl<E: TextEntity> DescriptionErrorContract for DescriptionValidationError<E> {
        const ENTITY_NAME: &'static str = E::SINGULAR;

        fn too_long(max_graphemes: usize) -> Self {
            DescriptionValidationError::<E>::too_long(max_graphemes)
        }
    }

    /// Runs the common behavioral and message contract for all name value objects.
    pub(crate) fn assert_name_value_object_contract<T, E>(
        create: impl Fn(String) -> Result<T, E>,
        as_str: impl for<'a> Fn(&'a T) -> &'a str,
        uniqueness_key: impl Fn(&T) -> String,
        rule: GraphemeLengthRule,
    ) where
        T: Debug + PartialEq,
        E: NameErrorContract,
    {
        let entity_name = E::ENTITY_NAME;

        let trimmed = create("  My entity  ".to_owned()).expect("valid name");
        assert_eq!(as_str(&trimmed), "My entity");

        assert_eq!(create(" \t\n".to_owned()), Err(E::empty()));

        let maximum_length = "a".repeat(rule.max_graphemes);
        assert!(create(maximum_length).is_ok());

        let over_limit = "a".repeat(rule.max_graphemes + 1);
        assert_eq!(create(over_limit), Err(E::too_long(rule.max_graphemes)));

        let combining_sequences = "e\u{301}".repeat(rule.max_graphemes);
        assert!(create(combining_sequences).is_ok());

        let joined_emoji = "👨‍👩‍👧‍👦".repeat(rule.max_graphemes);
        assert!(create(joined_emoji).is_ok());

        assert_eq!(
            E::empty().to_string(),
            format!("The name field of the {entity_name} must not be empty.")
        );
        assert_eq!(
            E::too_long(rule.max_graphemes).to_string(),
            format!(
                "The name field of the {entity_name} must not exceed {} characters.",
                rule.max_graphemes
            )
        );

        let mixed_case = create("Chess Research".to_owned()).expect("valid name");
        let lower_case = create("chess research".to_owned()).expect("valid name");
        assert_eq!(uniqueness_key(&mixed_case), uniqueness_key(&lower_case));

        let composed = create("Café".to_owned()).expect("valid name");
        let decomposed = create("Cafe\u{301}".to_owned()).expect("valid name");
        assert_eq!(uniqueness_key(&composed), uniqueness_key(&decomposed));

        let sharp_s = create("Straße".to_owned()).expect("valid name");
        let expanded = create("STRASSE".to_owned()).expect("valid name");
        assert_eq!(uniqueness_key(&sharp_s), uniqueness_key(&expanded));
    }

    /// Runs the common behavioral and message contract for all description value objects.
    pub(crate) fn assert_description_value_object_contract<T, E>(
        create: impl Fn(String) -> Result<T, E>,
        as_str: impl for<'a> Fn(&'a T) -> &'a str,
        rule: GraphemeLengthRule,
    ) where
        T: Debug + PartialEq,
        E: DescriptionErrorContract,
    {
        let entity_name = E::ENTITY_NAME;

        let empty = create(String::new()).expect("empty description is valid");
        assert_eq!(as_str(&empty), "");

        let value = "  First line\n  Second line  ";
        let preserved = create(value.to_owned()).expect("valid description");
        assert_eq!(as_str(&preserved), value);

        let maximum_length = "a".repeat(rule.max_graphemes);
        assert!(create(maximum_length).is_ok());

        let over_limit = "a".repeat(rule.max_graphemes + 1);
        assert_eq!(create(over_limit), Err(E::too_long(rule.max_graphemes)));

        let combining_sequences = "e\u{301}".repeat(rule.max_graphemes);
        assert!(create(combining_sequences).is_ok());

        assert_eq!(
            E::too_long(rule.max_graphemes).to_string(),
            format!(
                "The description field of the {entity_name} must not exceed {} characters.",
                rule.max_graphemes
            )
        );
    }
}

#[cfg(test)]
mod tests {
    use super::{exceeds_grapheme_limit, grapheme_count};

    #[test]
    fn validates_inclusive_grapheme_bounds() {
        let rule = super::GraphemeLengthRule {
            min_graphemes: 2,
            max_graphemes: 4,
        };

        assert_eq!(super::validate_grapheme_length("ab", rule), Ok(()));
        assert_eq!(super::validate_grapheme_length("abcd", rule), Ok(()));
        assert_eq!(
            super::validate_grapheme_length("a", rule),
            Err(super::GraphemeLengthError::TooShort)
        );
        assert_eq!(
            super::validate_grapheme_length("abcde", rule),
            Err(super::GraphemeLengthError::TooLong)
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
