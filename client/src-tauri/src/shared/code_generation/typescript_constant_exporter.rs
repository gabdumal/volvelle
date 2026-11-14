//! Generic exporter for serializable Rust values as TypeScript constants.

use std::{fs, io, path::Path};

use serde::Serialize;

/// Writes a serializable Rust value as an exported TypeScript constant.
///
/// The exporter is deliberately unaware of application layers and domain
/// structures. Callers choose the output path and exported binding name; the
/// value only needs to implement [`Serialize`]. JSON is a valid subset of
/// JavaScript object-literal syntax, so no domain-specific TypeScript type is
/// required in the generated module.
pub fn write_typescript_constant<T: Serialize>(
    output_path: &Path,
    export_name: &str,
    value: &T,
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

    let serialized_value = serde_json::to_string_pretty(value)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    let typescript = format!(
        "// This file is generated from Rust.\n\
         // Do not edit manually; run `pnpm tauri:bindings` to regenerate it.\n\n\
         const {export_name} = {serialized_value} as const;\n\n\
         export {{ {export_name} }};\n"
    );

    fs::write(output_path, typescript)
}

fn is_typescript_identifier(value: &str) -> bool {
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
        let value = ExampleSettings {
            enabled: true,
            max_items: 8,
            labels: vec!["primary", "secondary"],
        };
        let directory = tempfile::tempdir().expect("temporary directory");
        let output = directory.path().join("example-settings.ts");

        write_typescript_constant(&output, "settingsOfExample", &value)
            .expect("serializable values should be exported");

        let generated = fs::read_to_string(output).expect("generated file should be readable");
        let expected = r#"// This file is generated from Rust.
// Do not edit manually; run `pnpm tauri:bindings` to regenerate it.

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

        assert_eq!(generated, expected);
    }

    #[test]
    fn rejects_invalid_or_reserved_export_names() {
        let directory = tempfile::tempdir().expect("temporary directory");
        let output = directory.path().join("example.ts");
        let value = ExampleSettings {
            enabled: true,
            max_items: 8,
            labels: vec![],
        };

        for export_name in ["", "bad-name", "2settings", "default"] {
            let result = write_typescript_constant(&output, export_name, &value);

            assert_eq!(
                result.expect_err("invalid identifiers should fail").kind(),
                io::ErrorKind::InvalidInput
            );
            assert!(!output.exists());
        }
    }
}
