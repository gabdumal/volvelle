-- Projects and their source prototypes.
-- Prototype source is immutable after import.

CREATE TABLE projects (
    id          TEXT NOT NULL PRIMARY KEY,
    name        TEXT NOT NULL,
    key_of_name TEXT NOT NULL,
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

CREATE UNIQUE INDEX ux_projects_key_of_name
    ON projects (key_of_name);

CREATE UNIQUE INDEX ux_prototypes_id_of_project_key_of_name
    ON prototypes (id_of_project, key_of_name);

CREATE TRIGGER prevent_update_of_content_of_prototype
BEFORE UPDATE OF content ON prototypes
WHEN NEW.content IS NOT OLD.content
BEGIN
    SELECT RAISE(ABORT, 'Prototype content is immutable');
END;
