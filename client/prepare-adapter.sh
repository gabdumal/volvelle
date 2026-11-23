#!/usr/bin/env bash
set -euo pipefail

CLIENT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
WORKSPACE_ROOT="$(cd -- "$CLIENT_DIR/.." && pwd -P)"

LUDII_ADAPTER="$WORKSPACE_ROOT/ludii-adapter"

DIST="$LUDII_ADAPTER/modules/app/build/install/ludii-adapter"
STAGING="$CLIENT_DIR/src-tauri/resources/ludii-adapter"

if [[ ! -x "$LUDII_ADAPTER/gradlew" ]]; then
    echo "Ludii adapter source was not found at '$LUDII_ADAPTER'."
    echo "Skipping optional adapter packaging; core Volvelle features remain available."
    mkdir -p "$STAGING/lib"
    exit 0
fi

echo "Building Ludii adapter..."

"$LUDII_ADAPTER/gradlew" \
    -p "$LUDII_ADAPTER" \
    :app:installDist

# Validate the Gradle output.
if [[ ! -d "$DIST/lib" ]]; then
    echo "Adapter distribution was not generated: $DIST/lib" >&2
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

echo "Ludii adapter is ready."
echo "Resources: $STAGING"
