#!/usr/bin/env bash
set -euo pipefail

WORKSPACE_ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"

CLIENT_PROJECT="$WORKSPACE_ROOT/client"
LUDII_ADAPTER="$WORKSPACE_ROOT/ludii-adapter"

DIST="$LUDII_ADAPTER/modules/app/build/install/ludii-adapter"

TARGET_TRIPLE="$(rustc --print host-tuple)"
SIDECAR="$CLIENT_PROJECT/src-tauri/binaries/ludii-adapter-$TARGET_TRIPLE"

# Build the Kotlin application distribution.
"$LUDII_ADAPTER/gradlew" \
    -p "$LUDII_ADAPTER" \
    :app:installDist

# Resolve the real launcher path.
LAUNCHER="$(realpath "$DIST/bin/ludii-adapter")"

mkdir -p "$(dirname "$SIDECAR")"

# Remove the old symlink; otherwise writing to it would overwrite
# the original Gradle launcher.
rm -f "$SIDECAR"

# Generate a real wrapper script.
cat > "$SIDECAR" <<EOF
#!/usr/bin/env sh
exec "$LAUNCHER" "\$@"
EOF

chmod +x "$SIDECAR"

echo "Created Ludii sidecar: $SIDECAR"
echo "Launcher: $LAUNCHER"
