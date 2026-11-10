# Volvelle server

## Ludii dependency

Volvelle uses Ludii 1.3.14.

The Ludii JAR is maintained locally in the adapter module:

modules/adapter/libs/Ludii-1.3.14.jar

The JAR is a required dependency of the adapter module.
Gradle resolves it automatically.

No additional Gradle properties are required.

## Environment variables

Crete a `.env` file based on `.env.example`.

```bash
cp .env.example .env
```

Fill the needed properties.
