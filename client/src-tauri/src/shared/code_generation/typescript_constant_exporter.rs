use std::{fs, io, path::Path};

use serde::Serialize;

pub fn write_typescript_constant<T: Serialize>(
    output_path: &Path,
    export_name: &str,
    serializable_value: &T,
) -> io::Result<()> {
    if !is_typescript_identifier(export_name) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "export name must be a valid ASCII TypeScript identifier",
        ));
    }

    if let Some(parent) = output_path.parent()
        && !parent.as_os_str().is_empty()
    {
        fs::create_dir_all(parent)?;
    }

    let serialized_value = serde_json::to_string_pretty(serializable_value)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    let typescript = format!(
        "// Generated from Rust. Do not edit manually.\n\n\
         const {export_name} = {serialized_value} as const;\n\n\
         export {{ {export_name} }};\n"
    );

    fs::write(output_path, typescript)
}

fn is_typescript_identifier(identifier: &str) -> bool {
    const RESERVED_WORDS: &[&str] = &[
        "abstract",
        "any",
        "arguments",
        "as",
        "asserts",
        "async",
        "await",
        "bigint",
        "boolean",
        "break",
        "case",
        "catch",
        "class",
        "const",
        "constructor",
        "continue",
        "debugger",
        "declare",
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
        "from",
        "function",
        "get",
        "global",
        "if",
        "implements",
        "import",
        "in",
        "infer",
        "instanceof",
        "interface",
        "is",
        "keyof",
        "let",
        "module",
        "namespace",
        "never",
        "new",
        "null",
        "number",
        "object",
        "of",
        "package",
        "private",
        "protected",
        "public",
        "readonly",
        "require",
        "return",
        "set",
        "static",
        "string",
        "super",
        "switch",
        "symbol",
        "this",
        "throw",
        "true",
        "try",
        "type",
        "typeof",
        "undefined",
        "unique",
        "unknown",
        "var",
        "void",
        "while",
        "with",
        "yield",
    ];

    let mut identifier_bytes = identifier.bytes();

    let Some(first_identifier_byte) = identifier_bytes.next() else {
        return false;
    };

    if (!first_identifier_byte.is_ascii_alphabetic()
        && first_identifier_byte != b'_'
        && first_identifier_byte != b'$')
        || !identifier_bytes
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'$')
    {
        return false;
    }

    !RESERVED_WORDS.contains(&identifier)
}

#[cfg(test)]
mod tests {
    use std::{fs, io};

    use serde::Serialize;

    use super::write_typescript_constant;

    #[derive(Debug, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct ExampleSettings {
        enabled: bool,
        max_items: usize,
        labels: Vec<&'static str>,
    }

    #[test]
    fn exports_any_serializable_value_as_a_typescript_constant() {
        let example_settings = ExampleSettings {
            enabled: true,
            max_items: 8,
            labels: vec!["primary", "secondary"],
        };
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let output_path = temporary_directory.path().join("example-settings.ts");

        write_typescript_constant(&output_path, "settingsOfExample", &example_settings)
            .expect("serializable values should be exported");

        let generated_typescript =
            fs::read_to_string(output_path).expect("generated file should be readable");
        let expected_typescript = r#"// Generated from Rust. Do not edit manually.

const settingsOfExample = {
  "enabled": true,
  "maxItems": 8,
  "labels": [
    "primary",
    "secondary"
  ]
} as const;

export { settingsOfExample };
"#;

        assert_eq!(generated_typescript, expected_typescript);
    }

    #[test]
    fn rejects_invalid_or_reserved_export_names() {
        let temporary_directory = tempfile::tempdir().expect("temporary directory");
        let output_path = temporary_directory.path().join("example.ts");
        let example_settings = ExampleSettings {
            enabled: true,
            max_items: 8,
            labels: vec![],
        };

        for export_name in ["", "bad-name", "2settings", "default"] {
            let export_result =
                write_typescript_constant(&output_path, export_name, &example_settings);

            assert_eq!(
                export_result
                    .expect_err("invalid identifiers should fail")
                    .kind(),
                io::ErrorKind::InvalidInput
            );
            assert!(!output_path.exists());
        }
    }
}
