#!/bin/bash
# Stop and remove Fabric network
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BLOCKCHAIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$BLOCKCHAIN_DIR/docker-compose.yml"

echo "=== Stopping Hyperledger Fabric Network ==="
docker compose -f "$COMPOSE_FILE" down --volumes --remove-orphans

echo "=== Removing crypto material and channel artifacts ==="
rm -rf "$BLOCKCHAIN_DIR/crypto-config"
rm -rf "$BLOCKCHAIN_DIR/channel-artifacts"

echo "=== Fabric Network Teardown Complete ==="
