ALTER TABLE projects
RENAME COLUMN description TO notes;

ALTER TABLE prototypes
RENAME COLUMN description TO notes;

ALTER TABLE prototypes
RENAME COLUMN ludeme TO content;
