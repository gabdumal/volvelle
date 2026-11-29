-- Canonical initial schema for Volvelle.
-- Domain validation (including grapheme-length rules) is owned by the Rust backend.

CREATE TABLE projects (
    id       TEXT NOT NULL PRIMARY KEY,
    name     TEXT NOT NULL,
    name_key TEXT NOT NULL,
    notes    TEXT NOT NULL
);

-- SQLite's built-in NOCASE collation is ASCII-oriented. The key is generated
-- by canonical_name_key() in Rust and compared bytewise.
CREATE UNIQUE INDEX ux_projects_name_key
    ON projects (name_key);

CREATE TABLE prototypes (
    id               TEXT NOT NULL PRIMARY KEY,
    id_of_project    TEXT NOT NULL,
    name             TEXT NOT NULL,
    name_key         TEXT NOT NULL,
    notes            TEXT NOT NULL,
    source_file_name TEXT NOT NULL,
    content          TEXT NOT NULL,
    FOREIGN KEY (id_of_project)
        REFERENCES projects(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_prototypes_id_of_project_name_key
    ON prototypes (id_of_project, name_key);

CREATE TRIGGER prevent_prototype_content_update
BEFORE UPDATE OF content ON prototypes
WHEN NEW.content IS NOT OLD.content
BEGIN
    SELECT RAISE(ABORT, 'prototype content is immutable');
END;
