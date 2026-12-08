-- Normalize relationship-table names so the relationship is read from the row's
-- owning entity outward, consistently with the rest of the schema.
ALTER TABLE origin_definition_categories RENAME TO categories_of_origin_definition;
ALTER TABLE origin_definition_items RENAME TO items_of_origin_definition;
ALTER TABLE variant_option_selections RENAME TO option_selections_of_variant;

-- Keep named schema objects aligned with their renamed tables. SQLite updates the
-- trigger bodies and foreign-key targets during ALTER TABLE, but does not rename
-- the trigger or index identifiers themselves.
DROP TRIGGER prevent_insert_of_origin_definition_category_after_inspection;
DROP TRIGGER prevent_insert_of_origin_definition_item_after_inspection;
DROP TRIGGER prevent_update_of_origin_definition_category;
DROP TRIGGER prevent_update_of_origin_definition_item;
DROP TRIGGER prevent_direct_deletion_of_origin_definition_category;
DROP TRIGGER prevent_direct_deletion_of_origin_definition_item;
DROP TRIGGER prevent_update_of_variant_option_selection;
DROP TRIGGER prevent_direct_deletion_of_variant_option_selection;
DROP INDEX ux_one_base_item_per_origin_definition_category;

CREATE TRIGGER prevent_insert_of_category_of_origin_definition_after_inspection
BEFORE INSERT ON categories_of_origin_definition
WHEN EXISTS (SELECT 1 FROM inspection_of_prototype WHERE id_of_prototype = NEW.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definition categories are immutable after Prototype inspection'); END;

CREATE TRIGGER prevent_insert_of_item_of_origin_definition_after_inspection
BEFORE INSERT ON items_of_origin_definition
WHEN EXISTS (SELECT 1 FROM inspection_of_prototype WHERE id_of_prototype = NEW.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definition selections are immutable after Prototype inspection'); END;

CREATE TRIGGER prevent_update_of_category_of_origin_definition
BEFORE UPDATE ON categories_of_origin_definition
BEGIN SELECT RAISE(ABORT, 'Origin Definition categories are immutable'); END;

CREATE TRIGGER prevent_update_of_item_of_origin_definition
BEFORE UPDATE ON items_of_origin_definition
BEGIN SELECT RAISE(ABORT, 'Origin Definition selections are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_category_of_origin_definition
BEFORE DELETE ON categories_of_origin_definition
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definition categories can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_direct_deletion_of_item_of_origin_definition
BEFORE DELETE ON items_of_origin_definition
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin Definition selections can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_update_of_option_selection_of_variant
BEFORE UPDATE ON option_selections_of_variant
BEGIN SELECT RAISE(ABORT, 'Variant option selections are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_selection_of_variant
BEFORE DELETE ON option_selections_of_variant
WHEN EXISTS (SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant)
BEGIN SELECT RAISE(ABORT, 'Variant selections can only be deleted with their Variant'); END;

CREATE UNIQUE INDEX ux_one_base_item_per_category_of_origin_definition
    ON items_of_origin_definition (id_of_origin_definition, id_of_option_category)
    WHERE is_base_selection = 1;
