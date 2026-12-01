#!/usr/bin/env bash
set -euo pipefail

CLIENT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
WORKSPACE_ROOT="$(cd -- "$CLIENT_DIR/.." && pwd -P)"

LUDII_SERVICE="$WORKSPACE_ROOT/ludii-service"
DIST="$LUDII_SERVICE/modules/app/build/install/ludii-service"
STAGING="$CLIENT_DIR/src-tauri/resources/ludii-service"

JAVA_EXECUTABLE=""
if [[ -n "${JAVA_HOME:-}" && -x "$JAVA_HOME/bin/java" ]]; then
    JAVA_EXECUTABLE="$JAVA_HOME/bin/java"
else
    JAVA_EXECUTABLE="$(command -v java || true)"
fi

if [[ -z "$JAVA_EXECUTABLE" ]]; then
    echo "Java 25 or newer is required to package the Ludii service, but Java was not found." >&2
    exit 1
fi

JAVA_VERSION_OUTPUT="$("$JAVA_EXECUTABLE" -version 2>&1)"
JAVA_MAJOR_VERSION="$(printf '%s\n' "$JAVA_VERSION_OUTPUT" | awk -F '\"' '/version/ { split($2, parts, /\./); if (parts[1] == "1") print parts[2]; else { match(parts[1], /^[0-9]+/); print substr(parts[1], RSTART, RLENGTH) } exit }')"
if [[ -z "$JAVA_MAJOR_VERSION" || "$JAVA_MAJOR_VERSION" -lt 25 ]]; then
    echo "Java 25 or newer is required to package the Ludii service." >&2
    printf '%s\n' "$JAVA_VERSION_OUTPUT" >&2
    exit 1
fi

# Resolve the JDK's JAR tool before using it below. With `set -u`, referencing
# this variable before initialization aborts the script even when the JAR scan
# itself would otherwise succeed.
JAVA_BIN_DIRECTORY="$(cd -- "$(dirname -- "$JAVA_EXECUTABLE")" && pwd -P)"
JAR_EXECUTABLE="$JAVA_BIN_DIRECTORY/jar"
if [[ ! -x "$JAR_EXECUTABLE" ]]; then
    JAR_EXECUTABLE="$JAVA_BIN_DIRECTORY/jar.exe"
fi
if [[ ! -x "$JAR_EXECUTABLE" ]]; then
    JAR_EXECUTABLE="$(command -v jar || true)"
fi
if [[ -z "$JAR_EXECUTABLE" || ! -x "$JAR_EXECUTABLE" ]]; then
    echo "The JDK 'jar' tool could not be found for '$JAVA_EXECUTABLE'. Install a full JDK." >&2
    exit 1
fi

if [[ ! -x "$LUDII_SERVICE/gradlew" ]]; then
    echo "The Ludii service Gradle wrapper is missing or not executable: '$LUDII_SERVICE/gradlew'." >&2
    exit 1
fi

if [[ ! -f "$LUDII_SERVICE/modules/service/libs/Ludii-1.3.14.jar" ]]; then
    echo "The Ludii 1.3.14 dependency is missing." >&2
    echo "Expected: $LUDII_SERVICE/modules/service/libs/Ludii-1.3.14.jar" >&2
    exit 1
fi

echo "Building Ludii service with $JAVA_EXECUTABLE..."
"$LUDII_SERVICE/gradlew" \
    -p "$LUDII_SERVICE" \
    :app:installDist

if [[ ! -d "$DIST/lib" ]]; then
    echo "Service distribution was not generated: $DIST/lib" >&2
    exit 1
fi

if [[ ! -f "$DIST/lib/Ludii-1.3.14.jar" ]]; then
    echo "Ludii-1.3.14.jar is missing from the runtime distribution." >&2
    exit 1
fi

# Gradle's applicationName sets the launcher name; it does not determine the
# archive filename. Find the app JAR by the entry-point classes it contains
# instead of assuming a `ludii-service-*.jar` filename.
APP_JAR=""
for candidate in "$DIST"/lib/*.jar; do
    [[ -f "$candidate" ]] || continue

    if "$JAR_EXECUTABLE" tf "$candidate" 2>/dev/null \
        | grep -qx 'com/gabdumal/volvelle/app/SimulationWorkerMainKt.class'; then
        APP_JAR="$candidate"
        break
    fi
done

if [[ -z "$APP_JAR" ]]; then
    echo "The application JAR containing SimulationWorkerMainKt is missing from the runtime distribution." >&2
    echo "Checked JAR files under: $DIST/lib" >&2
    exit 1
fi

if ! "$JAR_EXECUTABLE" tf "$APP_JAR" \
    | grep -qx 'com/gabdumal/volvelle/app/MainKt.class'; then
    echo "The shared Ludii sidecar entry point is missing from '$APP_JAR'." >&2
    exit 1
fi

echo "Preparing Tauri resources..."
rm -rf "$STAGING"
mkdir -p "$STAGING/lib"
cp -R "$DIST/lib/." "$STAGING/lib/"

echo "Ludii service is ready."
echo "Resources: $STAGING"
