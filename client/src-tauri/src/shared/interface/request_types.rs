#[macro_export]
macro_rules! define_request_types_of_entity {
    (
        $field_enum:ident,
        $create_request:ident {
            $($create_field:ident: $create_type:ty),+ $(,)?
        },
        $update_request:ident {
            $($update_field:ident: $update_type:ty),+ $(,)?
        },
        fields {
            $($variant:ident),+ $(,)?
        }
    ) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
        #[serde(rename_all = "camelCase")]
        pub enum $field_enum {
            $($variant),+
        }

        #[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize, specta::Type)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        pub struct $create_request {
            $(pub $create_field: $create_type),+
        }

        #[derive(Debug, Clone, PartialEq, Eq, serde::Deserialize, specta::Type)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        pub struct $update_request {
            pub id: String,
            $(pub $update_field: $update_type),+
        }
    };
}
