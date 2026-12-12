#!/bin/bash
# Stop and remove the Fabric network and its generated material.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BLOCKCHAIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$BLOCKCHAIN_DIR/docker-compose.yml"

echo "=== Stopping Hyperledger Fabric Network ==="
docker compose -f "$COMPOSE_FILE" down --volumes --remove-orphans || true

echo "=== Removing chaincode containers ==="
docker ps -aq --filter "name=dev-peer" | xargs -r docker rm -f || true

echo "=== Removing crypto material, channel artifacts, and wallet ==="
rm -rf "$BLOCKCHAIN_DIR/crypto-config"
rm -rf "$BLOCKCHAIN_DIR/channel-artifacts"
rm -rf "$BLOCKCHAIN_DIR/wallet"

echo "=== Fabric Network Teardown Complete ==="
