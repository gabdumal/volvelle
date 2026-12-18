-- Workspace schema: stable design-time data only.

CREATE TABLE projects (
    id          TEXT NOT NULL PRIMARY KEY,
    name        TEXT NOT NULL,
    key_of_name TEXT NOT NULL UNIQUE,
    notes       TEXT NOT NULL
);

CREATE TABLE prototypes (
    id                  TEXT NOT NULL PRIMARY KEY,
    id_of_project       TEXT NOT NULL,
    name                TEXT NOT NULL,
    key_of_name         TEXT NOT NULL,
    notes               TEXT NOT NULL,
    name_of_source_file TEXT NOT NULL,
    content             TEXT NOT NULL,
    FOREIGN KEY (id_of_project)
        REFERENCES projects(id)
        ON DELETE CASCADE
);

-- Imported Ludii source is immutable; only prototype metadata can be edited.
CREATE TRIGGER prevent_update_of_prototype_content
BEFORE UPDATE OF content ON prototypes
WHEN NEW.content <> OLD.content
BEGIN
    SELECT RAISE(ABORT, 'Prototype source content is immutable');
END;

CREATE TABLE options_of_prototype (
    id                TEXT NOT NULL PRIMARY KEY,
    id_of_prototype   TEXT NOT NULL,
    name              TEXT NOT NULL,
    declaration_order INTEGER NOT NULL CHECK (declaration_order >= 0),
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, name),
    UNIQUE (id_of_prototype, declaration_order),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE TABLE items_of_option (
    id                TEXT NOT NULL PRIMARY KEY,
    id_of_option      TEXT NOT NULL,
    id_of_prototype   TEXT NOT NULL,
    name              TEXT NOT NULL,
    description       TEXT,
    declaration_order INTEGER NOT NULL CHECK (declaration_order >= 0),
    UNIQUE (id, id_of_option, id_of_prototype),
    UNIQUE (id_of_option, name),
    UNIQUE (id_of_option, declaration_order),
    FOREIGN KEY (id_of_option, id_of_prototype)
        REFERENCES options_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE origin_definitions_of_prototype (
    id                TEXT NOT NULL PRIMARY KEY,
    id_of_prototype   TEXT NOT NULL,
    kind              TEXT NOT NULL CHECK (kind IN ('defaultGame', 'ruleset')),
    display_name      TEXT NOT NULL,
    declaration_order INTEGER NOT NULL CHECK (declaration_order >= 0),
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, declaration_order),
    UNIQUE (id_of_prototype, kind, display_name),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE TABLE options_of_origin_definition (
    id_of_origin_definition TEXT NOT NULL,
    id_of_option            TEXT NOT NULL,
    id_of_prototype         TEXT NOT NULL,
    selection_mode          TEXT NOT NULL CHECK (selection_mode IN ('fixed', 'variation')),
    id_of_base_item         TEXT NOT NULL,
    PRIMARY KEY (id_of_origin_definition, id_of_option),
    UNIQUE (id_of_origin_definition, id_of_option, id_of_prototype),
    FOREIGN KEY (id_of_origin_definition, id_of_prototype)
        REFERENCES origin_definitions_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option, id_of_prototype)
        REFERENCES options_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_base_item, id_of_option, id_of_prototype)
        REFERENCES items_of_option(id, id_of_option, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE items_allowed_by_origin_option (
    id_of_origin_definition TEXT NOT NULL,
    id_of_option            TEXT NOT NULL,
    id_of_option_item       TEXT NOT NULL,
    id_of_prototype         TEXT NOT NULL,
    PRIMARY KEY (id_of_origin_definition, id_of_option, id_of_option_item),
    FOREIGN KEY (id_of_origin_definition, id_of_option, id_of_prototype)
        REFERENCES options_of_origin_definition(
            id_of_origin_definition, id_of_option, id_of_prototype
        ) ON DELETE CASCADE,
    FOREIGN KEY (id_of_option_item, id_of_option, id_of_prototype)
        REFERENCES items_of_option(id, id_of_option, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE variants_of_prototype (
    id                     TEXT NOT NULL PRIMARY KEY,
    id_of_prototype        TEXT NOT NULL,
    name                   TEXT,
    key_of_name            TEXT,
    notes                  TEXT NOT NULL,
    fingerprint            TEXT NOT NULL,
    is_active               INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
    CHECK (
        (name IS NULL AND key_of_name IS NULL)
        OR (name IS NOT NULL AND key_of_name IS NOT NULL AND trim(name) <> '')
    ),
    UNIQUE (id, id_of_prototype),
    UNIQUE (id_of_prototype, fingerprint),
    FOREIGN KEY (id_of_prototype) REFERENCES prototypes(id) ON DELETE CASCADE
);

CREATE TABLE option_selections_of_variant (
    id_of_variant     TEXT NOT NULL,
    id_of_option      TEXT NOT NULL,
    id_of_option_item TEXT NOT NULL,
    id_of_prototype   TEXT NOT NULL,
    PRIMARY KEY (id_of_variant, id_of_option),
    FOREIGN KEY (id_of_variant, id_of_prototype)
        REFERENCES variants_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option, id_of_prototype)
        REFERENCES options_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_option_item, id_of_option, id_of_prototype)
        REFERENCES items_of_option(id, id_of_option, id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE origins_of_variant (
    id_of_variant          TEXT NOT NULL,
    id_of_origin_definition TEXT NOT NULL,
    id_of_prototype        TEXT NOT NULL,
    PRIMARY KEY (id_of_variant, id_of_origin_definition),
    FOREIGN KEY (id_of_variant, id_of_prototype)
        REFERENCES variants_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE,
    FOREIGN KEY (id_of_origin_definition, id_of_prototype)
        REFERENCES origin_definitions_of_prototype(id, id_of_prototype)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_prototypes_id_of_project_key_of_name
    ON prototypes (id_of_project, key_of_name);

CREATE UNIQUE INDEX ux_single_default_game_origin_definition
    ON origin_definitions_of_prototype (id_of_prototype)
    WHERE kind = 'defaultGame';

CREATE UNIQUE INDEX ux_variants_of_prototype_id_of_prototype_key_of_name
    ON variants_of_prototype (id_of_prototype, key_of_name)
    WHERE key_of_name IS NOT NULL;

CREATE INDEX ix_options_of_prototype_declaration_order
    ON options_of_prototype (id_of_prototype, declaration_order, id);

CREATE INDEX ix_items_of_option_declaration_order
    ON items_of_option (id_of_option, declaration_order, id);

CREATE INDEX ix_origin_definitions_of_prototype_declaration_order
    ON origin_definitions_of_prototype (id_of_prototype, declaration_order, id);

CREATE INDEX ix_options_of_origin_definition_id_of_option
    ON options_of_origin_definition (id_of_option, id_of_origin_definition);

CREATE INDEX ix_items_allowed_by_origin_option_id_of_option_item
    ON items_allowed_by_origin_option (id_of_option_item, id_of_origin_definition);

CREATE INDEX ix_variants_of_prototype_id_of_prototype_created
    ON variants_of_prototype (id_of_prototype, id);

CREATE INDEX ix_option_selections_of_variant_id_of_option_item
    ON option_selections_of_variant (id_of_option, id_of_option_item, id_of_variant);

CREATE INDEX ix_origins_of_variant_id_of_origin_definition
    ON origins_of_variant (id_of_origin_definition, id_of_variant);

CREATE TRIGGER prevent_insert_of_option_after_origin_inspection
BEFORE INSERT ON options_of_prototype
WHEN EXISTS (
    SELECT 1 FROM origin_definitions_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Options cannot be added after origin inspection');
END;

CREATE TRIGGER prevent_update_of_option_of_prototype
BEFORE UPDATE ON options_of_prototype
BEGIN SELECT RAISE(ABORT, 'Options are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_of_prototype
BEFORE DELETE ON options_of_prototype
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Options can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_insert_of_item_after_origin_inspection
BEFORE INSERT ON items_of_option
WHEN EXISTS (
    SELECT 1 FROM origin_definitions_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Items cannot be added after origin inspection');
END;

CREATE TRIGGER prevent_update_of_item_of_option
BEFORE UPDATE ON items_of_option
BEGIN SELECT RAISE(ABORT, 'Items are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_item_of_option
BEFORE DELETE ON items_of_option
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Items can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_insert_of_origin_definition_after_variant_creation
BEFORE INSERT ON origin_definitions_of_prototype
WHEN EXISTS (
    SELECT 1 FROM variants_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Origin definitions cannot be added after variant creation');
END;

CREATE TRIGGER prevent_update_of_origin_definition
BEFORE UPDATE ON origin_definitions_of_prototype
BEGIN SELECT RAISE(ABORT, 'Origin definitions are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_origin_definition
BEFORE DELETE ON origin_definitions_of_prototype
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin definitions can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_insert_of_option_definition_after_variant_creation
BEFORE INSERT ON options_of_origin_definition
WHEN EXISTS (
    SELECT 1 FROM variants_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Origin option definitions cannot be added after variant creation');
END;

CREATE TRIGGER prevent_variation_in_default_game_origin
BEFORE INSERT ON options_of_origin_definition
WHEN NEW.selection_mode = 'variation'
    AND (
        SELECT kind
        FROM origin_definitions_of_prototype
        WHERE id = NEW.id_of_origin_definition
    ) = 'defaultGame'
BEGIN
    SELECT RAISE(ABORT, 'The Default game Origin must use fixed Items');
END;

CREATE TRIGGER insert_base_item_into_allowed_items
AFTER INSERT ON options_of_origin_definition
BEGIN
    INSERT INTO items_allowed_by_origin_option (
        id_of_origin_definition,
        id_of_option,
        id_of_option_item,
        id_of_prototype
    ) VALUES (
        NEW.id_of_origin_definition,
        NEW.id_of_option,
        NEW.id_of_base_item,
        NEW.id_of_prototype
    );
END;

CREATE TRIGGER prevent_insert_of_non_base_item_for_fixed_origin_option
BEFORE INSERT ON items_allowed_by_origin_option
WHEN (
    SELECT selection_mode
    FROM options_of_origin_definition
    WHERE id_of_origin_definition = NEW.id_of_origin_definition
        AND id_of_option = NEW.id_of_option
) = 'fixed'
AND NEW.id_of_option_item <> (
    SELECT id_of_base_item
    FROM options_of_origin_definition
    WHERE id_of_origin_definition = NEW.id_of_origin_definition
        AND id_of_option = NEW.id_of_option
)
BEGIN
    SELECT RAISE(ABORT, 'A fixed origin option can only allow its base item');
END;

CREATE TRIGGER prevent_insert_of_allowed_item_after_variant_creation
BEFORE INSERT ON items_allowed_by_origin_option
WHEN EXISTS (
    SELECT 1
    FROM origin_definitions_of_prototype AS origin
    INNER JOIN variants_of_prototype AS variant
        ON variant.id_of_prototype = origin.id_of_prototype
    WHERE origin.id = NEW.id_of_origin_definition
)
BEGIN
    SELECT RAISE(ABORT, 'Allowed Items cannot be added after variant creation');
END;

CREATE TRIGGER prevent_update_of_option_definition_of_origin
BEFORE UPDATE ON options_of_origin_definition
BEGIN SELECT RAISE(ABORT, 'Origin option definitions are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_definition_of_origin
BEFORE DELETE ON options_of_origin_definition
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN SELECT RAISE(ABORT, 'Origin option definitions can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_update_of_allowed_item_of_origin_option
BEFORE UPDATE ON items_allowed_by_origin_option
BEGIN SELECT RAISE(ABORT, 'Allowed origin items are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_allowed_item_of_origin_option
BEFORE DELETE ON items_allowed_by_origin_option
WHEN EXISTS (
    SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype
)
BEGIN SELECT RAISE(ABORT, 'Allowed origin items can only be deleted with their prototype'); END;

CREATE TRIGGER prevent_deletion_of_base_item_from_origin_option
BEFORE DELETE ON items_allowed_by_origin_option
WHEN EXISTS (
    SELECT 1
    FROM options_of_origin_definition
    WHERE id_of_origin_definition = OLD.id_of_origin_definition
        AND id_of_option = OLD.id_of_option
        AND id_of_base_item = OLD.id_of_option_item
)
BEGIN SELECT RAISE(ABORT, 'An origin base item must remain allowed'); END;

CREATE TRIGGER require_complete_origin_inspection_before_variant_creation
BEFORE INSERT ON variants_of_prototype
WHEN (
    SELECT COUNT(*)
    FROM origin_definitions_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
        AND kind = 'defaultGame'
) <> 1
OR EXISTS (
    SELECT 1
    FROM origin_definitions_of_prototype AS origin
    WHERE origin.id_of_prototype = NEW.id_of_prototype
        AND (
            SELECT COUNT(*)
            FROM options_of_origin_definition AS origin_option
            WHERE origin_option.id_of_origin_definition = origin.id
        ) <> (
            SELECT COUNT(*)
            FROM options_of_prototype
            WHERE id_of_prototype = NEW.id_of_prototype
        )
)
BEGIN
    SELECT RAISE(ABORT, 'Every Origin must define every Option before Variant creation');
END;

CREATE TRIGGER prevent_update_of_compiled_data_of_variant
BEFORE UPDATE OF
    id,
    id_of_prototype,
    fingerprint
ON variants_of_prototype
BEGIN SELECT RAISE(ABORT, 'Compiled variant data is immutable'); END;

CREATE TRIGGER prevent_update_of_origin_attribution
BEFORE UPDATE ON origins_of_variant
BEGIN SELECT RAISE(ABORT, 'Variant origin attributions are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_origin_attribution
BEFORE DELETE ON origins_of_variant
WHEN EXISTS (
    SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant
)
BEGIN
    SELECT RAISE(ABORT, 'Variant origin attributions can only be deleted with their variant');
END;

CREATE TRIGGER prevent_insert_of_active_variant
BEFORE INSERT ON variants_of_prototype
WHEN NEW.is_active = 1
BEGIN
    SELECT RAISE(ABORT, 'A Variant must be inserted inactive and activated after its selections are stored');
END;

CREATE TRIGGER prevent_activation_of_variant_with_incomplete_selections
BEFORE UPDATE OF is_active ON variants_of_prototype
WHEN NEW.is_active = 1
    AND OLD.is_active = 0
    AND EXISTS (
        SELECT 1
        FROM options_of_prototype AS option
        WHERE option.id_of_prototype = NEW.id_of_prototype
            AND NOT EXISTS (
                SELECT 1
                FROM option_selections_of_variant AS selection
                WHERE selection.id_of_variant = NEW.id
                    AND selection.id_of_option = option.id
            )
    )
BEGIN
    SELECT RAISE(ABORT, 'A Variant must select one Item for every Option before activation');
END;

CREATE TRIGGER prevent_insert_of_option_selection_after_variant_finalization
BEFORE INSERT ON option_selections_of_variant
WHEN EXISTS (SELECT 1 FROM origins_of_variant WHERE id_of_variant = NEW.id_of_variant)
BEGIN SELECT RAISE(ABORT, 'Variant option selections are immutable after creation'); END;

CREATE TRIGGER prevent_update_of_option_selection_of_variant
BEFORE UPDATE ON option_selections_of_variant
BEGIN SELECT RAISE(ABORT, 'Variant option selections are immutable'); END;

CREATE TRIGGER prevent_direct_deletion_of_option_selection_of_variant
BEFORE DELETE ON option_selections_of_variant
WHEN EXISTS (SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant)
BEGIN SELECT RAISE(ABORT, 'Variant selections can only be deleted with their variant'); END;

CREATE TRIGGER prevent_insert_of_origin_attribution_unless_variant_matches_origin
BEFORE INSERT ON origins_of_variant
WHEN (
    SELECT COUNT(*)
    FROM option_selections_of_variant
    WHERE id_of_variant = NEW.id_of_variant
) <> (
    SELECT COUNT(*)
    FROM options_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
OR (
    SELECT COUNT(*)
    FROM options_of_origin_definition
    WHERE id_of_origin_definition = NEW.id_of_origin_definition
) <> (
    SELECT COUNT(*)
    FROM options_of_prototype
    WHERE id_of_prototype = NEW.id_of_prototype
)
OR EXISTS (
    SELECT 1
    FROM options_of_origin_definition AS origin_option
    LEFT JOIN option_selections_of_variant AS selection
        ON selection.id_of_variant = NEW.id_of_variant
        AND selection.id_of_option = origin_option.id_of_option
    LEFT JOIN items_allowed_by_origin_option AS allowed_item
        ON allowed_item.id_of_origin_definition = origin_option.id_of_origin_definition
        AND allowed_item.id_of_option = origin_option.id_of_option
        AND allowed_item.id_of_option_item = selection.id_of_option_item
    WHERE origin_option.id_of_origin_definition = NEW.id_of_origin_definition
        AND (
            selection.id_of_option IS NULL
            OR allowed_item.id_of_option_item IS NULL
        )
)
BEGIN
    SELECT RAISE(ABORT, 'A variant can only be associated with an origin that allows every selected item');
END;
