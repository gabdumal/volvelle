CREATE TABLE prototypes (
    id          TEXT NOT NULL PRIMARY KEY,
    project_id  TEXT NOT NULL,
    name        TEXT NOT NULL,
    name_key    TEXT NOT NULL,
    description TEXT NOT NULL,
    ludeme      TEXT NOT NULL,
    FOREIGN KEY (project_id)
        REFERENCES projects(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_prototypes_project_id_name_key
    ON prototypes (project_id, name_key);
