#!/usr/bin/env bash
set -euo pipefail

CLIENT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
WORKSPACE_ROOT="$(cd -- "$CLIENT_DIR/.." && pwd -P)"

LUDII_SERVICE="$WORKSPACE_ROOT/ludii-service"

DIST="$LUDII_SERVICE/modules/app/build/install/ludii-service"
STAGING="$CLIENT_DIR/src-tauri/resources/ludii-service"

if [[ ! -x "$LUDII_SERVICE/gradlew" ]]; then
    rm -rf "$STAGING"
    mkdir -p "$STAGING/lib"
    : > "$STAGING/lib/.keep"
    echo "Ludii service source was not found at '$LUDII_SERVICE'."
    echo "Skipping optional service packaging; core Volvelle features remain available."
    exit 0
fi

echo "Building Ludii service..."

"$LUDII_SERVICE/gradlew" \
    -p "$LUDII_SERVICE" \
    :app:installDist

# Validate the Gradle output.
if [[ ! -d "$DIST/lib" ]]; then
    echo "Service distribution was not generated: $DIST/lib" >&2
    exit 1
fi

if [[ ! -f "$DIST/lib/Ludii-1.3.14.jar" ]]; then
    echo "Ludii-1.3.14.jar is missing from the runtime distribution." >&2
    exit 1
fi

echo "Preparing Tauri resources..."

# Recreate the staging directory to avoid stale dependency JARs.
rm -rf "$STAGING"
mkdir -p "$STAGING/lib"

cp -R "$DIST/lib/." "$STAGING/lib/"

echo "Ludii service is ready."
echo "Resources: $STAGING"
