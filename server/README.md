# Volvelle server

## Gradle properties

Create a file for defining **Gradle properties** on your local machine.

```bash
mkdir -p ~/.gradle
touch ~/.gradle/gradle.properties
```

Add the property to the Ludii library JAR Path on this `gradle.properties` file.

```properties
LUDII_JAR_PATH=/home/gabriel/Aplicativos/Ludii/Ludii-1.3.14.jar
```

## Environment variables

Crete a `.env` file based on `.env.example`.

```bash
cp .env.example .env
```

Fill the needed properties.