#!/usr/bin/env sh
# Regenerates lib/api from packages/contracts/openapi.yaml (config: swagger_parser.yaml).
# Run from packages/dart_shared after any contract change, then run flutter analyze and test.
set -e
cd "$(dirname "$0")/.."
rm -rf lib/api
dart run swagger_parser
