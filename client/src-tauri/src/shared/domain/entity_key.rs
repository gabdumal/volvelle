use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub struct EntityKey {
    pub project: &'static str,
    pub prototype: &'static str,
}

pub const ENTITY_KEY: EntityKey = EntityKey {
    project: "project",
    prototype: "prototype",
};

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::ENTITY_KEY;

    #[test]
    fn exposes_entity_keys_as_one_stable_object_contract() {
        assert_eq!(
            serde_json::to_value(ENTITY_KEY).expect("entity keys should serialize"),
            json!({
                "PROJECT": "project",
                "PROTOTYPE": "prototype",
            })
        );
    }
}
