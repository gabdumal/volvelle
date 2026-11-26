CREATE TRIGGER prevent_prototype_content_update
BEFORE UPDATE OF content ON prototypes
WHEN NEW.content IS NOT OLD.content
BEGIN
    SELECT RAISE(ABORT, 'prototype content is immutable');
END;
