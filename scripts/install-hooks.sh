#!/bin/sh
# Installs the secret-scanning pre-commit hook for this clone.
set -e
ROOT=$(git rev-parse --show-toplevel)
cp "$ROOT/scripts/pre-commit" "$ROOT/.git/hooks/pre-commit"
chmod +x "$ROOT/.git/hooks/pre-commit"
echo "Secret-scanning pre-commit hook installed."
