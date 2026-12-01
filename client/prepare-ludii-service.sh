#!/usr/bin/env bash
set -euo pipefail

CLIENT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
WORKSPACE_ROOT="$(cd -- "$CLIENT_DIR/.." && pwd -P)"

LUDII_SERVICE="$WORKSPACE_ROOT/ludii-service"
SIDECAR_DIST="$LUDII_SERVICE/modules/sidecar/build/install/ludii-sidecar"
WORKER_DIST="$LUDII_SERVICE/modules/simulation-worker/build/install/ludii-simulation-worker"
STAGING="$CLIENT_DIR/src-tauri/resources/ludii-service"

JAVA_EXECUTABLE=""
if [[ -n "${JAVA_HOME:-}" && -x "$JAVA_HOME/bin/java" ]]; then
    JAVA_EXECUTABLE="$JAVA_HOME/bin/java"
else
    JAVA_EXECUTABLE="$(command -v java || true)"
fi

if [[ -z "$JAVA_EXECUTABLE" ]]; then
    echo "Java 25 or newer is required to package the Ludii applications, but Java was not found." >&2
    exit 1
fi

JAVA_VERSION_OUTPUT="$("$JAVA_EXECUTABLE" -version 2>&1)"
JAVA_MAJOR_VERSION="$(printf '%s\n' "$JAVA_VERSION_OUTPUT" | awk -F '\"' '/version/ { split($2, parts, /\./); if (parts[1] == "1") print parts[2]; else { match(parts[1], /^[0-9]+/); print substr(parts[1], RSTART, RLENGTH) } exit }')"
if [[ -z "$JAVA_MAJOR_VERSION" || "$JAVA_MAJOR_VERSION" -lt 25 ]]; then
    echo "Java 25 or newer is required to package the Ludii applications." >&2
    printf '%s\n' "$JAVA_VERSION_OUTPUT" >&2
    exit 1
fi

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

echo "Building the Ludii sidecar and simulation worker with $JAVA_EXECUTABLE..."
"$LUDII_SERVICE/gradlew" \
    -p "$LUDII_SERVICE" \
    :sidecar:installDist \
    :simulation-worker:installDist

verify_distribution() {
    local distribution="$1"
    local main_class_path="$2"
    local label="$3"

    if [[ ! -d "$distribution/lib" ]]; then
        echo "$label distribution was not generated: $distribution/lib" >&2
        exit 1
    fi

    if [[ ! -f "$distribution/lib/Ludii-1.3.14.jar" ]]; then
        echo "Ludii-1.3.14.jar is missing from the $label runtime distribution." >&2
        exit 1
    fi

    local app_jar=""
    local candidate
    for candidate in "$distribution"/lib/*.jar; do
        [[ -f "$candidate" ]] || continue
        if "$JAR_EXECUTABLE" tf "$candidate" 2>/dev/null | grep -qx "$main_class_path"; then
            app_jar="$candidate"
            break
        fi
    done

    if [[ -z "$app_jar" ]]; then
        echo "$label application JAR containing '$main_class_path' is missing." >&2
        exit 1
    fi
}

verify_distribution     "$SIDECAR_DIST"     "com/gabdumal/volvelle/sidecar/MainKt.class"     "Ludii sidecar"

verify_distribution     "$WORKER_DIST"     "com/gabdumal/volvelle/simulation/worker/MainKt.class"     "Ludii simulation worker"

echo "Preparing Tauri resources..."
rm -rf "$STAGING"
mkdir -p "$STAGING/sidecar/lib" "$STAGING/simulation-worker/lib"
cp -R "$SIDECAR_DIST/lib/." "$STAGING/sidecar/lib/"
cp -R "$WORKER_DIST/lib/." "$STAGING/simulation-worker/lib/"

echo "Ludii applications are ready."
echo "Sidecar resources: $STAGING/sidecar/lib"
echo "Simulation worker resources: $STAGING/simulation-worker/lib"
