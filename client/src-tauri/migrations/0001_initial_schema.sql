-- Canonical initial schema for Volvelle.
-- Domain validation (including grapheme-length rules) is owned by the Rust backend.
-- This migration contains the complete current schema with noun-first identifiers.

CREATE TABLE activation_of_variant (
    id_of_variant TEXT NOT NULL PRIMARY KEY,
    is_active     INTEGER NOT NULL CHECK (is_active IN (0, 1)),
    FOREIGN KEY (id_of_variant)
        REFERENCES variants_of_prototype(id)
        ON DELETE CASCADE
);

CREATE TABLE catalogues_of_variants_of_prototype (
    id_of_prototype                TEXT NOT NULL PRIMARY KEY,
    json_of_inspection                TEXT NOT NULL,
    count_of_candidates                INTEGER NOT NULL CHECK (count_of_candidates >= 0),
    count_of_successful_candidates     INTEGER NOT NULL CHECK (count_of_successful_candidates >= 0),
    count_of_failed_candidates         INTEGER NOT NULL CHECK (count_of_failed_candidates >= 0),
    version_of_fingerprint_algorithm INTEGER NOT NULL CHECK (version_of_fingerprint_algorithm > 0),
    CHECK (count_of_candidates = count_of_successful_candidates + count_of_failed_candidates),
    FOREIGN KEY (id_of_prototype)
        REFERENCES prototypes(id)
        ON DELETE CASCADE
);

CREATE TABLE diagnostics_of_variant (
    id_of_diagnostic       INTEGER PRIMARY KEY AUTOINCREMENT,
    id_of_prototype        TEXT NOT NULL,
    severity               TEXT NOT NULL CHECK (severity IN ('warning', 'error')),
    code                   TEXT NOT NULL,
    message                TEXT NOT NULL,
    details                TEXT,
    json_of_options_of_request TEXT NOT NULL,
    json_of_origins           TEXT NOT NULL,
    FOREIGN KEY (id_of_prototype)
        REFERENCES catalogues_of_variants_of_prototype(id_of_prototype)
        ON DELETE CASCADE
);

CREATE TABLE origins_of_variant (
    id_of_variant TEXT NOT NULL,
    ordinal       INTEGER NOT NULL CHECK (ordinal >= 0),
    kind_of_origin   TEXT NOT NULL CHECK (
        kind_of_origin IN ('defaultGame', 'ruleset', 'cartesianCombination')
    ),
    json_of_origin   TEXT NOT NULL,
    PRIMARY KEY (id_of_variant, ordinal),
    FOREIGN KEY (id_of_variant)
        REFERENCES variants_of_prototype(id)
        ON DELETE CASCADE
);

CREATE TABLE projects (
    id       TEXT NOT NULL PRIMARY KEY,
    name     TEXT NOT NULL,
    key_of_name TEXT NOT NULL,
    notes    TEXT NOT NULL
);

CREATE TABLE prototypes (
    id               TEXT NOT NULL PRIMARY KEY,
    id_of_project    TEXT NOT NULL,
    name             TEXT NOT NULL,
    key_of_name         TEXT NOT NULL,
    notes            TEXT NOT NULL,
    name_of_source_file TEXT NOT NULL,
    content          TEXT NOT NULL,
    FOREIGN KEY (id_of_project)
        REFERENCES projects(id)
        ON DELETE CASCADE
);

CREATE TABLE variants_of_prototype (
    id                     TEXT NOT NULL PRIMARY KEY,
    id_of_prototype        TEXT NOT NULL,
    name                   TEXT,
    key_of_name               TEXT,
    notes                  TEXT NOT NULL,
    fingerprint            TEXT NOT NULL,
    version_of_fingerprint    INTEGER NOT NULL CHECK (version_of_fingerprint > 0),
    json_of_options_in_effect TEXT NOT NULL,
    json_of_primary_origin    TEXT NOT NULL,
    json_of_metadata_of_game     TEXT NOT NULL,
    CHECK (
        (name IS NULL AND key_of_name IS NULL)
        OR (name IS NOT NULL AND key_of_name IS NOT NULL AND trim(name) <> '')
    ),
    FOREIGN KEY (id_of_prototype)
        REFERENCES catalogues_of_variants_of_prototype(id_of_prototype)
        ON DELETE CASCADE,
    UNIQUE (id_of_prototype, fingerprint)
);

CREATE INDEX ix_diagnostics_of_variant_id_of_prototype
    ON diagnostics_of_variant (id_of_prototype, id_of_diagnostic);

CREATE INDEX ix_origins_of_variant_kind_of_origin_id_of_variant
    ON origins_of_variant (kind_of_origin, id_of_variant);

CREATE UNIQUE INDEX ux_projects_key_of_name
    ON projects (key_of_name);

CREATE UNIQUE INDEX ux_prototypes_id_of_project_key_of_name
    ON prototypes (id_of_project, key_of_name);

CREATE UNIQUE INDEX ux_variants_of_prototype_id_of_prototype_key_of_name
    ON variants_of_prototype (id_of_prototype, key_of_name)
    WHERE key_of_name IS NOT NULL;

CREATE TRIGGER prevent_direct_deletion_of_activation_of_variant
BEFORE DELETE ON activation_of_variant
WHEN EXISTS (SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant)
BEGIN
    SELECT RAISE(ABORT, 'Variant activation identity is immutable');
END;

CREATE TRIGGER prevent_direct_deletion_of_catalogue_of_variants
BEFORE DELETE ON catalogues_of_variants_of_prototype
WHEN EXISTS (SELECT 1 FROM prototypes WHERE id = OLD.id_of_prototype)
BEGIN
    SELECT RAISE(ABORT, 'Variant catalogue can only be deleted with its Prototype');
END;

CREATE TRIGGER prevent_direct_deletion_of_diagnostic_of_variant
BEFORE DELETE ON diagnostics_of_variant
WHEN EXISTS (
    SELECT 1 FROM catalogues_of_variants_of_prototype
    WHERE id_of_prototype = OLD.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Variant diagnostics are immutable');
END;

CREATE TRIGGER prevent_direct_deletion_of_origin_of_variant
BEFORE DELETE ON origins_of_variant
WHEN EXISTS (SELECT 1 FROM variants_of_prototype WHERE id = OLD.id_of_variant)
BEGIN
    SELECT RAISE(ABORT, 'Variant provenance is immutable');
END;

CREATE TRIGGER prevent_direct_deletion_of_variant
BEFORE DELETE ON variants_of_prototype
WHEN EXISTS (
    SELECT 1 FROM catalogues_of_variants_of_prototype
    WHERE id_of_prototype = OLD.id_of_prototype
)
BEGIN
    SELECT RAISE(ABORT, 'Variant records can only be deleted with their catalogue');
END;

CREATE TRIGGER prevent_update_of_compiled_data_of_variant
BEFORE UPDATE OF
    id,
    id_of_prototype,
    fingerprint,
    version_of_fingerprint,
    json_of_options_in_effect,
    json_of_primary_origin,
    json_of_metadata_of_game
ON variants_of_prototype
BEGIN
    SELECT RAISE(ABORT, 'compiled Variant data is immutable');
END;

CREATE TRIGGER prevent_update_of_content_of_prototype
BEFORE UPDATE OF content ON prototypes
WHEN NEW.content IS NOT OLD.content
BEGIN
    SELECT RAISE(ABORT, 'prototype content is immutable');
END;

CREATE TRIGGER prevent_update_of_diagnostic_of_variant
BEFORE UPDATE ON diagnostics_of_variant
BEGIN
    SELECT RAISE(ABORT, 'Variant diagnostics are immutable');
END;

CREATE TRIGGER prevent_update_of_identity_of_activation_of_variant
BEFORE UPDATE OF id_of_variant ON activation_of_variant
BEGIN
    SELECT RAISE(ABORT, 'Variant activation identity is immutable');
END;

CREATE TRIGGER prevent_update_of_metadata_of_catalogue_of_variants
BEFORE UPDATE ON catalogues_of_variants_of_prototype
BEGIN
    SELECT RAISE(ABORT, 'Variant catalogue inspection metadata is immutable');
END;

CREATE TRIGGER prevent_update_of_origin_of_variant
BEFORE UPDATE ON origins_of_variant
BEGIN
    SELECT RAISE(ABORT, 'Variant provenance is immutable');
END;
