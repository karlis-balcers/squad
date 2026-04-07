#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="$SCRIPT_DIR/dist"
mkdir -p "$DIST_DIR"

# ── Step 1: build ────────────────────────────────────────────────────────────
echo "Building Squad CLI..."
cd "$SCRIPT_DIR"
npm run build

# ── Step 2: pack CLI with SDK bundled inside (self-contained tarball) ─────────
echo "Packing Squad CLI with bundled SDK..."
cd "$SCRIPT_DIR"

CLI_PKG="$SCRIPT_DIR/packages/squad-cli/package.json"
CLI_NM="$SCRIPT_DIR/packages/squad-cli/node_modules/@bradygaster"

# Copy real SDK files (dereference symlink) into CLI's own node_modules for bundling
mkdir -p "$CLI_NM"
cp -rL "$SCRIPT_DIR/packages/squad-sdk" "$CLI_NM/squad-sdk"

# The SDK's required dependencies are hoisted to the monorepo root node_modules.
# Copy them into the bundled SDK's own node_modules so they're included in the tarball.
SDK_BUNDLE_NM="$CLI_NM/squad-sdk/node_modules"
for pkg in "@github/copilot-sdk" "@github/copilot" "vscode-jsonrpc" "zod"; do
  pkg_src="$SCRIPT_DIR/node_modules/$pkg"
  pkg_dst="$SDK_BUNDLE_NM/$pkg"
  if [ -d "$pkg_src" ]; then
    mkdir -p "$(dirname "$pkg_dst")"
    cp -rL "$pkg_src" "$pkg_dst"
  else
    echo "WARNING: expected hoisted dep not found: $pkg_src"
  fi
done

# Temporarily set real version + bundleDependencies so npm packs the SDK inside
node -e "
  const fs = require('fs');
  const p = JSON.parse(fs.readFileSync('$CLI_PKG', 'utf8'));
  const v = JSON.parse(fs.readFileSync('$SCRIPT_DIR/packages/squad-sdk/package.json', 'utf8')).version;
  p.dependencies['@bradygaster/squad-sdk'] = v;
  p.bundleDependencies = ['@bradygaster/squad-sdk'];
  fs.writeFileSync('$CLI_PKG', JSON.stringify(p, null, 2) + '\n');
"

TARBALL_FILENAME=$(npm pack --workspace packages/squad-cli --pack-destination "$DIST_DIR" 2>/dev/null | tail -1)
TARBALL="$DIST_DIR/$TARBALL_FILENAME"

# Restore source package.json
node -e "
  const fs = require('fs');
  const p = JSON.parse(fs.readFileSync('$CLI_PKG', 'utf8'));
  p.dependencies['@bradygaster/squad-sdk'] = 'workspace:*';
  delete p.bundleDependencies;
  fs.writeFileSync('$CLI_PKG', JSON.stringify(p, null, 2) + '\n');
"
# Clean up temporary SDK copy
rm -rf "$CLI_NM/squad-sdk"

echo "CLI (self-contained): $TARBALL"

# ── Step 3: verify Node 22+ is available ─────────────────────────────────────
NODE_MAJOR=$(node --version 2>/dev/null | sed 's/v\([0-9]*\).*/\1/' || echo 0)
if (( NODE_MAJOR < 22 )); then
  echo "ERROR: Node.js 22+ is required (you have $(node --version 2>/dev/null || echo unknown))."
  echo "Install Node 22+ with nvm: nvm install 22 && nvm use 22"
  exit 1
fi

# ── Step 4: global install ────────────────────────────────────────────────────
echo "Installing @bradygaster/squad-cli globally..."
npm install -g "$TARBALL"

# ── Step 5: verify ────────────────────────────────────────────────────────────
echo ""
echo "Installed at: $(which squad)"
squad --version
echo ""
echo "✅ Squad CLI installed successfully for all users."
