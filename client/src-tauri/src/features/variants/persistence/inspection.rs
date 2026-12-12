use std::collections::{HashMap, HashSet};

use sqlx::{SqliteConnection, SqlitePool};

use crate::{
    features::variants::inspection::{
        InspectionOfPrototype, ItemOfOption, KindOfOriginDefinition, OptionDefinitionOfOrigin,
        OptionOfPrototype, OriginDefinitionOfPrototype, SelectionModeOfOriginDefinition,
    },
    shared::domain::ids::{IdOfOption, IdOfOptionItem, IdOfOriginDefinition, IdOfPrototype},
};

use super::{
    ErrorOfVariantPersistence,
    mapping::{
        RowOfAllowedItemOfOrigin, RowOfOption, RowOfOptionDefinitionOfOrigin, RowOfOptionItem,
        RowOfOriginDefinition, parse_id, parse_origin_kind, parse_selection_mode, parse_u32,
    },
};

/// Reconstructs the immutable inspection from normalized database rows.
pub async fn get_inspection_of_prototype(
    database: &SqlitePool,
    id_of_prototype: IdOfPrototype,
) -> Result<InspectionOfPrototype, ErrorOfVariantPersistence> {
    let mut transaction = database.begin().await?;
    let inspection =
        get_inspection_of_prototype_from_connection(&mut transaction, id_of_prototype).await?;
    transaction.commit().await?;
    Ok(inspection)
}

pub(super) async fn get_inspection_of_prototype_from_connection(
    connection: &mut SqliteConnection,
    id_of_prototype: IdOfPrototype,
) -> Result<InspectionOfPrototype, ErrorOfVariantPersistence> {
    let prototype_id = id_of_prototype.to_string();
    let prototype_exists =
        sqlx::query_scalar::<_, i64>("SELECT EXISTS(SELECT 1 FROM prototypes WHERE id = ?)")
            .bind(&prototype_id)
            .fetch_one(&mut *connection)
            .await?;
    if prototype_exists == 0 {
        return Err(ErrorOfVariantPersistence::PrototypeNotFound);
    }

    let option_rows = sqlx::query_as::<_, RowOfOption>(
        "SELECT id, id_of_prototype, name, declaration_order FROM options_of_prototype WHERE id_of_prototype = ? ORDER BY declaration_order, id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let item_rows = sqlx::query_as::<_, RowOfOptionItem>(
        "SELECT id, id_of_option, name, description, declaration_order FROM items_of_option WHERE id_of_prototype = ? ORDER BY id_of_option, declaration_order, id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let mut items_by_option = HashMap::<String, Vec<ItemOfOption>>::new();
    for row in item_rows {
        items_by_option
            .entry(row.id_of_option)
            .or_default()
            .push(ItemOfOption {
                id: parse_id::<IdOfOptionItem>(&row.id, "Option Item")?,
                name: row.name,
                description: row.description,
                declaration_order: parse_u32(row.declaration_order, "Item declaration order")?,
            });
    }

    let mut options = Vec::with_capacity(option_rows.len());
    for row in option_rows {
        let id = parse_id::<IdOfOption>(&row.id, "Option")?;
        options.push(OptionOfPrototype {
            id,
            id_of_prototype: parse_id::<IdOfPrototype>(&row.id_of_prototype, "Prototype")?,
            name: row.name,
            declaration_order: parse_u32(row.declaration_order, "Option declaration order")?,
            items: items_by_option.remove(&row.id).unwrap_or_default(),
        });
    }
    if !items_by_option.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an Item refers to an unknown Option".to_owned(),
        ));
    }

    let origin_rows = sqlx::query_as::<_, RowOfOriginDefinition>(
        "SELECT id, id_of_prototype, kind, display_name, declaration_order FROM origin_definitions_of_prototype WHERE id_of_prototype = ? ORDER BY declaration_order, id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let allowed_rows = sqlx::query_as::<_, RowOfAllowedItemOfOrigin>(
        "SELECT allowed.id_of_origin_definition, allowed.id_of_option, allowed.id_of_option_item FROM items_allowed_by_origin_option AS allowed INNER JOIN origin_definitions_of_prototype AS origin ON origin.id = allowed.id_of_origin_definition INNER JOIN options_of_prototype AS option ON option.id = allowed.id_of_option INNER JOIN items_of_option AS item ON item.id = allowed.id_of_option_item WHERE allowed.id_of_prototype = ? ORDER BY origin.declaration_order, option.declaration_order, item.declaration_order, item.id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let mut allowed_by_origin_option = HashMap::<(String, String), Vec<IdOfOptionItem>>::new();
    for row in allowed_rows {
        allowed_by_origin_option
            .entry((row.id_of_origin_definition, row.id_of_option))
            .or_default()
            .push(parse_id::<IdOfOptionItem>(
                &row.id_of_option_item,
                "allowed Option Item",
            )?);
    }

    let definition_rows = sqlx::query_as::<_, RowOfOptionDefinitionOfOrigin>(
        "SELECT definition.id_of_origin_definition, definition.id_of_option, definition.selection_mode, definition.id_of_base_item FROM options_of_origin_definition AS definition INNER JOIN origin_definitions_of_prototype AS origin ON origin.id = definition.id_of_origin_definition INNER JOIN options_of_prototype AS option ON option.id = definition.id_of_option WHERE definition.id_of_prototype = ? ORDER BY origin.declaration_order, option.declaration_order, option.id",
    )
    .bind(&prototype_id)
    .fetch_all(&mut *connection)
    .await?;
    let mut options_by_origin = HashMap::<String, Vec<OptionDefinitionOfOrigin>>::new();
    for row in definition_rows {
        let key = (
            row.id_of_origin_definition.clone(),
            row.id_of_option.clone(),
        );
        let ids_of_allowed_items = allowed_by_origin_option.remove(&key).unwrap_or_default();
        let id_of_base_item = parse_id::<IdOfOptionItem>(&row.id_of_base_item, "base Item")?;
        if !ids_of_allowed_items.contains(&id_of_base_item) {
            return Err(ErrorOfVariantPersistence::InvalidStoredData(
                "an Origin base Item is not among its allowed Items".to_owned(),
            ));
        }
        options_by_origin
            .entry(row.id_of_origin_definition)
            .or_default()
            .push(OptionDefinitionOfOrigin {
                id_of_option: parse_id::<IdOfOption>(&row.id_of_option, "Origin Option")?,
                selection_mode: parse_selection_mode(&row.selection_mode)?,
                id_of_base_item,
                ids_of_allowed_items,
            });
    }
    if !allowed_by_origin_option.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an allowed Item has no Origin Option definition".to_owned(),
        ));
    }

    let mut origin_definitions = Vec::with_capacity(origin_rows.len());
    for row in origin_rows {
        origin_definitions.push(OriginDefinitionOfPrototype {
            id: parse_id::<IdOfOriginDefinition>(&row.id, "Origin definition")?,
            id_of_prototype: parse_id::<IdOfPrototype>(&row.id_of_prototype, "Prototype")?,
            kind: parse_origin_kind(&row.kind)?,
            display_name: row.display_name,
            declaration_order: parse_u32(row.declaration_order, "Origin declaration order")?,
            options: options_by_origin.remove(&row.id).unwrap_or_default(),
        });
    }
    if !options_by_origin.is_empty() {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "an Origin Option definition refers to an unknown Origin".to_owned(),
        ));
    }

    let inspection = InspectionOfPrototype {
        options,
        origin_definitions,
    };
    validate_inspection_relationships(id_of_prototype, &inspection)?;
    Ok(inspection)
}

pub(super) fn validate_inspection_relationships(
    id_of_prototype: IdOfPrototype,
    inspection: &InspectionOfPrototype,
) -> Result<(), ErrorOfVariantPersistence> {
    if inspection
        .options
        .iter()
        .any(|option| option.id_of_prototype != id_of_prototype)
        || inspection
            .origin_definitions
            .iter()
            .any(|origin| origin.id_of_prototype != id_of_prototype)
    {
        return Err(ErrorOfVariantPersistence::InvalidRelationshipOfPrototype);
    }
    if inspection
        .origin_definitions
        .iter()
        .filter(|origin| origin.kind == KindOfOriginDefinition::DefaultGame)
        .count()
        != 1
        || inspection.origin_definitions.iter().any(|origin| {
            origin.options.len() != inspection.options.len()
                || inspection.options.iter().any(|option| {
                    origin
                        .options
                        .iter()
                        .filter(|definition| definition.id_of_option == option.id)
                        .count()
                        != 1
                })
                || origin.options.iter().any(|definition| {
                    let option = inspection
                        .options
                        .iter()
                        .find(|option| option.id == definition.id_of_option);
                    option.is_none_or(|option| {
                        !option
                            .items
                            .iter()
                            .any(|item| item.id == definition.id_of_base_item)
                            || definition
                                .ids_of_allowed_items
                                .iter()
                                .any(|id| !option.items.iter().any(|item| item.id == *id))
                            || !definition
                                .ids_of_allowed_items
                                .contains(&definition.id_of_base_item)
                            || definition
                                .ids_of_allowed_items
                                .iter()
                                .collect::<HashSet<_>>()
                                .len()
                                != definition.ids_of_allowed_items.len()
                            || (origin.kind == KindOfOriginDefinition::DefaultGame
                                && definition.selection_mode
                                    != SelectionModeOfOriginDefinition::Fixed)
                            || match definition.selection_mode {
                                SelectionModeOfOriginDefinition::Fixed => {
                                    definition.ids_of_allowed_items.as_slice()
                                        != [definition.id_of_base_item]
                                }
                                SelectionModeOfOriginDefinition::Variation => false,
                            }
                    })
                })
        })
    {
        return Err(ErrorOfVariantPersistence::InvalidStoredData(
            "the inspection must contain one Default game Origin and exactly one valid definition for every Option".to_owned(),
        ));
    }
    Ok(())
}
