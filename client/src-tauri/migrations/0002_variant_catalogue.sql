-- Persist the complete Ludii inspection and generated Variant catalogue.
-- Compiled Variant configuration/provenance is immutable; designer annotations and
-- activation state are stored separately so they can be edited without recompilation.
-- Variant names are optional annotations: unnamed Variants store NULL. Non-null
-- names are unique among sibling Variants within the same Prototype, using the
-- canonical name key computed by the Rust domain layer.

CREATE TABLE prototype_variant_catalogues (
    id_of_prototype                TEXT NOT NULL PRIMARY KEY,
    inspection_json                TEXT NOT NULL,
    candidate_count                INTEGER NOT NULL CHECK (candidate_count >= 0),
    successful_candidate_count     INTEGER NOT NULL CHECK (successful_candidate_count >= 0),
    failed_candidate_count         INTEGER NOT NULL CHECK (failed_candidate_count >= 0),
    fingerprint_algorithm_version INTEGER NOT NULL CHECK (fingerprint_algorithm_version > 0),
    CHECK (candidate_count = successful_candidate_count + failed_candidate_count),
    FOREIGN KEY (id_of_prototype)
        REFERENCES prototypes(id)
        ON DELETE CASCADE
);

CREATE TABLE prototype_variants (
    id                     TEXT NOT NULL PRIMARY KEY,
    id_of_prototype        TEXT NOT NULL,
    name                   TEXT,
    name_key               TEXT,
    notes                  TEXT NOT NULL,
    fingerprint            TEXT NOT NULL,
    fingerprint_version    INTEGER NOT NULL CHECK (fingerprint_version > 0),
    effective_options_json TEXT NOT NULL,
    primary_origin_json    TEXT NOT NULL,
    game_metadata_json     TEXT NOT NULL,
    CHECK (
        (name IS NULL AND name_key IS NULL)
        OR (name IS NOT NULL AND name_key IS NOT NULL AND trim(name) <> '')
    ),
    FOREIGN KEY (id_of_prototype)
        REFERENCES prototype_variant_catalogues(id_of_prototype)
        ON DELETE CASCADE,
    UNIQUE (id_of_prototype, fingerprint)
);

CREATE UNIQUE INDEX ux_prototype_variants_id_of_prototype_name_key
    ON prototype_variants (id_of_prototype, name_key)
    WHERE name_key IS NOT NULL;

CREATE TABLE variant_origins (
    id_of_variant TEXT NOT NULL,
    ordinal       INTEGER NOT NULL CHECK (ordinal >= 0),
    origin_kind   TEXT NOT NULL CHECK (
        origin_kind IN ('defaultGame', 'ruleset', 'cartesianCombination')
    ),
    origin_json   TEXT NOT NULL,
    PRIMARY KEY (id_of_variant, ordinal),
    FOREIGN KEY (id_of_variant)
        REFERENCES prototype_variants(id)
        ON DELETE CASCADE
);

CREATE TABLE variant_activation (
    id_of_variant TEXT NOT NULL PRIMARY KEY,
    is_active     INTEGER NOT NULL CHECK (is_active IN (0, 1)),
    FOREIGN KEY (id_of_variant)
        REFERENCES prototype_variants(id)
        ON DELETE CASCADE
);

CREATE TRIGGER prevent_variant_activation_identity_update
BEFORE UPDATE OF id_of_variant ON variant_activation
BEGIN
    SELECT RAISE(ABORT, 'Variant activation identity is immutable');
END;

CREATE TABLE variant_diagnostics (
    id_of_diagnostic       INTEGER PRIMARY KEY AUTOINCREMENT,
    id_of_prototype        TEXT NOT NULL,
    severity               TEXT NOT NULL CHECK (severity IN ('warning', 'error')),
    code                   TEXT NOT NULL,
    message                TEXT NOT NULL,
    details                TEXT,
    requested_options_json TEXT NOT NULL,
    origins_json           TEXT NOT NULL,
    FOREIGN KEY (id_of_prototype)
        REFERENCES prototype_variant_catalogues(id_of_prototype)
        ON DELETE CASCADE
);

CREATE INDEX ix_variant_diagnostics_id_of_prototype
    ON variant_diagnostics (id_of_prototype, id_of_diagnostic);

CREATE INDEX ix_variant_origins_origin_kind_id_of_variant
    ON variant_origins (origin_kind, id_of_variant);

-- A Variant's user-authored name and notes can change. The effective configuration,
-- identity, and game metadata cannot be rewritten after the catalogue is generated.
CREATE TRIGGER prevent_variant_compiled_data_update
BEFORE UPDATE OF
    id,
    id_of_prototype,
    fingerprint,
    fingerprint_version,
    effective_options_json,
    primary_origin_json,
    game_metadata_json
ON prototype_variants
BEGIN
    SELECT RAISE(ABORT, 'compiled Variant data is immutable');
END;

CREATE TRIGGER prevent_variant_origin_update
BEFORE UPDATE ON variant_origins
BEGIN
    SELECT RAISE(ABORT, 'Variant provenance is immutable');
END;

CREATE TRIGGER prevent_variant_catalogue_metadata_update
BEFORE UPDATE ON prototype_variant_catalogues
BEGIN
    SELECT RAISE(ABORT, 'Variant catalogue inspection metadata is immutable');
END;

CREATE TRIGGER prevent_variant_diagnostic_update
BEFORE UPDATE ON variant_diagnostics
BEGIN
    SELECT RAISE(ABORT, 'Variant diagnostics are immutable');
END;

-- Catalogue rows can only be removed through deletion of their owning Prototype.
-- The WHEN clauses allow SQLite's ON DELETE CASCADE actions after the parent row
-- has been removed, while rejecting direct deletion of individual catalogue data.
CREATE TRIGGER prevent_variant_catalogue_direct_delete
BEFORE DELETE ON prototype_variant_catalogues
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN
    SELECT RAISE(ABORT, 'Variant catalogue can only be deleted with its Prototype');
END;

CREATE TRIGGER prevent_variant_direct_delete
BEFORE DELETE ON prototype_variants
WHEN EXISTS (
    SELECT 1 FROM prototype_variant_catalogues
    WHERE id_of_prototype = OLD.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Variant records can only be deleted with their catalogue');
END;

CREATE TRIGGER prevent_variant_origin_direct_delete
BEFORE DELETE ON variant_origins
WHEN EXISTS (SELECT 1 FROM prototype_variants WHERE id = OLD.id_of_variant)
BEGIN
    SELECT RAISE(ABORT, 'Variant provenance is immutable');
END;

CREATE TRIGGER prevent_variant_activation_direct_delete
BEFORE DELETE ON variant_activation
WHEN EXISTS (SELECT 1 FROM prototype_variants WHERE id = OLD.id_of_variant)
BEGIN
    SELECT RAISE(ABORT, 'Variant activation identity is immutable');
END;

CREATE TRIGGER prevent_variant_diagnostic_direct_delete
BEFORE DELETE ON variant_diagnostics
WHEN EXISTS (
    SELECT 1 FROM prototype_variant_catalogues
    WHERE id_of_prototype = OLD.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Variant diagnostics are immutable');
END;
