//! Generic TypeScript exporter for cross-layer entity registry entries.

use std::{fs, io, path::Path};

use serde::Serialize;

use super::DefinitionsOfDomain;

const TYPESCRIPT_DEFINITIONS_TYPE_IMPORT: &str = "@/lib/definitions-of-domain";

/// Writes any serializable entity registry entry as a typed TypeScript
/// constant.
///
/// The concrete field record is intentionally generic: the exporter only
/// requires `Serialize`, so feature-owned entities can expose different
/// metadata for each field without changing this module.
pub fn write_typescript_definitions<F: Serialize>(
    output_path: &Path,
    export_name: &str,
    definitions: &DefinitionsOfDomain<F>,
) -> io::Result<()> {
    if !is_typescript_identifier(export_name) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "export name must be a valid ASCII TypeScript identifier",
        ));
    }

    if let Some(parent) = output_path.parent() {
        fs::create_dir_all(parent)?;
    }

    let serialized_definitions = serde_json::to_string_pretty(definitions)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    let typescript = format!(
        "// This file is generated from Rust entity registry definitions.\n\
         // Do not edit manually; run `pnpm tauri:bindings` to regenerate it.\n\n\
         import type {{ DefinitionsOfDomain }} from \"{TYPESCRIPT_DEFINITIONS_TYPE_IMPORT}\";\n\n\
         const {export_name} = {serialized_definitions} as const satisfies DefinitionsOfDomain;\n\n\
         export {{ {export_name} }};\n"
    );

    fs::write(output_path, typescript)
}

fn is_typescript_identifier(value: &str) -> bool {
    const RESERVED_WORDS: &[&str] = &[
        "arguments",
        "await",
        "break",
        "case",
        "catch",
        "class",
        "const",
        "continue",
        "debugger",
        "default",
        "delete",
        "do",
        "else",
        "enum",
        "eval",
        "export",
        "extends",
        "false",
        "finally",
        "for",
        "function",
        "if",
        "implements",
        "import",
        "in",
        "instanceof",
        "interface",
        "let",
        "new",
        "null",
        "package",
        "private",
        "protected",
        "public",
        "return",
        "static",
        "super",
        "switch",
        "this",
        "throw",
        "true",
        "try",
        "typeof",
        "var",
        "void",
        "while",
        "with",
        "yield",
    ];

    let mut bytes = value.bytes();

    let Some(first) = bytes.next() else {
        return false;
    };

    if (!first.is_ascii_alphabetic() && first != b'_' && first != b'$')
        || !bytes.all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'$')
    {
        return false;
    }

    !RESERVED_WORDS.contains(&value)
}

#[cfg(test)]
mod tests {
    use std::{fs, io};

    use serde::Serialize;

    use crate::shared::registry::{
        DefinitionsOfDomain, EntityDefinition, NameOfEntity, SafeIdentifier,
    };

    use super::write_typescript_definitions;

    #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct FieldsOfExample {
        tags: DefinitionsOfTags,
        title: DefinitionsOfTitle,
    }

    #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct DefinitionsOfTags {
        name: &'static str,
        max_items: usize,
    }

    #[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct DefinitionsOfTitle {
        name: &'static str,
        max_graphemes: usize,
        min_graphemes: usize,
    }

    #[test]
    fn exports_arbitrary_feature_owned_field_records() {
        let definitions = DefinitionsOfDomain {
            entity: EntityDefinition {
                name: NameOfEntity {
                    singular: "example",
                    plural: "examples",
                },
                fields: FieldsOfExample {
                    tags: DefinitionsOfTags {
                        name: "tags",
                        max_items: 8,
                    },
                    title: DefinitionsOfTitle {
                        name: "title",
                        max_graphemes: 80,
                        min_graphemes: 1,
                    },
                },
            },
            table_name: SafeIdentifier::new("examples"),
            route_name: SafeIdentifier::new("examples"),
        };
        let directory = tempfile::tempdir().expect("temporary directory");
        let output = directory.path().join("example-definitions.ts");

        write_typescript_definitions(&output, "definitionsOfExample", &definitions)
            .expect("generic TypeScript definitions should be exported");

        let generated = fs::read_to_string(output).expect("generated file should be readable");
        let expected = r#"// This file is generated from Rust entity registry definitions.
// Do not edit manually; run `pnpm tauri:bindings` to regenerate it.

import type { DefinitionsOfDomain } from "@/lib/definitions-of-domain";

const definitionsOfExample = {
  "entity": {
    "name": {
      "singular": "example",
      "plural": "examples"
    },
    "fields": {
      "tags": {
        "name": "tags",
        "maxItems": 8
      },
      "title": {
        "name": "title",
        "maxGraphemes": 80,
        "minGraphemes": 1
      }
    }
  },
  "tableName": "examples",
  "routeName": "examples"
} as const satisfies DefinitionsOfDomain;

export { definitionsOfExample };
"#;

        assert_eq!(generated, expected);
    }

    #[test]
    fn rejects_invalid_typescript_export_names() {
        let definitions = DefinitionsOfDomain {
            entity: EntityDefinition {
                name: NameOfEntity {
                    singular: "example",
                    plural: "examples",
                },
                fields: FieldsOfExample {
                    tags: DefinitionsOfTags {
                        name: "tags",
                        max_items: 8,
                    },
                    title: DefinitionsOfTitle {
                        name: "title",
                        max_graphemes: 80,
                        min_graphemes: 1,
                    },
                },
            },
            table_name: SafeIdentifier::new("examples"),
            route_name: SafeIdentifier::new("examples"),
        };
        let directory = tempfile::tempdir().expect("temporary directory");
        let output = directory.path().join("example-definitions.ts");

        let result = write_typescript_definitions(&output, "bad-name", &definitions);

        assert_eq!(
            result.expect_err("invalid identifier should fail").kind(),
            io::ErrorKind::InvalidInput
        );
        assert!(!output.exists());

        let reserved_word = write_typescript_definitions(&output, "default", &definitions);
        assert_eq!(
            reserved_word
                .expect_err("reserved words cannot be exported bindings")
                .kind(),
            io::ErrorKind::InvalidInput
        );
        assert!(!output.exists());
    }
}
