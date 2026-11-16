CREATE TABLE prototypes (
    id          TEXT NOT NULL PRIMARY KEY,
    id_of_project  TEXT NOT NULL,
    name        TEXT NOT NULL,
    name_key    TEXT NOT NULL,
    description TEXT NOT NULL,
    ludeme      TEXT NOT NULL,
    FOREIGN KEY (id_of_project)
        REFERENCES projects(id)
        ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_prototypes_id_of_project_name_key
    ON prototypes (id_of_project, name_key);
