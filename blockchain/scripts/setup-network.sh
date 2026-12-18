#!/bin/bash
# Start the Fabric network, create the channel, join peers, and deploy the
# chaincode using the Fabric 2.5 lifecycle (package -> install -> approve ->
# commit). Run from anywhere; requires Docker + Fabric 2.5 binaries on PATH.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BLOCKCHAIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$BLOCKCHAIN_DIR/docker-compose.yml"
CHANNEL=securetrustchannel
CHAINCODE=securetrust-assets
VERSION=1.0
SEQUENCE=1
PKG_FILE="$BLOCKCHAIN_DIR/channel-artifacts/${CHAINCODE}_${VERSION}.tar.gz"

command -v docker >/dev/null 2>&1 || { echo "docker not found."; exit 1; }
command -v peer >/dev/null 2>&1 || { echo "peer CLI not found. Install Fabric 2.5 binaries first."; exit 1; }

peer_cmd() {
  local index="$1"
  shift
  local port=$((7051 + index * 1000))
  docker compose -f "$COMPOSE_FILE" exec -T \
    -e CORE_PEER_LOCALMSPID=StOrgMSP \
    -e "CORE_PEER_ADDRESS=peer${index}.st.org:${port}" \
    -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/msp/users/Admin@st.org/msp \
    -e CORE_PEER_TLS_ENABLED=true \
    "peer${index}.st.org" peer "$@"
}

echo "=== Generating crypto material and channel artifacts ==="
bash "$SCRIPT_DIR/generate-crypto.sh"

echo "=== Starting Fabric containers ==="
docker compose -f "$COMPOSE_FILE" up -d
sleep 15

echo "=== Creating channel ${CHANNEL} ==="
peer_cmd 0 channel create \
  -o orderer.st.org:7050 -c "$CHANNEL" \
  -f /etc/hyperledger/configtx/channel.tx \
  --outputBlock /etc/hyperledger/configtx/${CHANNEL}.block \
  --tls --cafile /etc/hyperledger/tls/orderer/ca.crt

echo "=== Joining peers to channel ==="
peer_cmd 0 channel join -b /etc/hyperledger/configtx/${CHANNEL}.block
peer_cmd 1 channel join -b /etc/hyperledger/configtx/${CHANNEL}.block

echo "=== Updating anchor peers ==="
peer_cmd 0 channel update \
  -o orderer.st.org:7050 -c "$CHANNEL" \
  -f /etc/hyperledger/configtx/StOrgMSPanchors.tx \
  --tls --cafile /etc/hyperledger/tls/orderer/ca.crt

echo "=== Packaging chaincode ==="
mkdir -p "$BLOCKCHAIN_DIR/channel-artifacts"
peer lifecycle chaincode package "$PKG_FILE" \
  --path "$BLOCKCHAIN_DIR/chaincode" --lang node --label "${CHAINCODE}_${VERSION}"

echo "=== Installing chaincode on both peers ==="
peer_cmd 0 lifecycle chaincode install "/etc/hyperledger/configtx/${CHAINCODE}_${VERSION}.tar.gz"
peer_cmd 1 lifecycle chaincode install "/etc/hyperledger/configtx/${CHAINCODE}_${VERSION}.tar.gz"

PACKAGE_ID=$(peer_cmd 0 lifecycle chaincode queryinstalled --output json \
  | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);const p=j.installed_chaincodes.find(x=>x.label==='${CHAINCODE}_${VERSION}');if(!p){console.error('package not found');process.exit(1)}console.log(p.package_id)})")
echo "Package ID: $PACKAGE_ID"

echo "=== Approving chaincode definition (peer0) ==="
peer_cmd 0 lifecycle chaincode approveformyorg \
  -o orderer.st.org:7050 --channelID "$CHANNEL" --name "$CHAINCODE" --version "$VERSION" \
  --package-id "$PACKAGE_ID" --sequence "$SEQUENCE" \
  --tls --cafile /etc/hyperledger/tls/orderer/ca.crt

echo "=== Committing chaincode definition ==="
peer_cmd 0 lifecycle chaincode commit \
  -o orderer.st.org:7050 --channelID "$CHANNEL" --name "$CHAINCODE" --version "$VERSION" \
  --sequence "$SEQUENCE" \
  --tls --cafile /etc/hyperledger/tls/orderer/ca.crt \
  --peerAddresses peer0.st.org:7051 --tlsRootCertFiles /etc/hyperledger/tls/peer0/ca.crt \
  --peerAddresses peer1.st.org:8051 --tlsRootCertFiles /etc/hyperledger/tls/peer1/ca.crt

echo "=== Initializing ledger ==="
peer_cmd 0 chaincode invoke \
  -o orderer.st.org:7050 -C "$CHANNEL" -n "$CHAINCODE" \
  -c '{"Args":["InitLedger"]}' --waitForEvent \
  --tls --cafile /etc/hyperledger/tls/orderer/ca.crt \
  --peerAddresses peer0.st.org:7051 --tlsRootCertFiles /etc/hyperledger/tls/peer0/ca.crt \
  --peerAddresses peer1.st.org:8051 --tlsRootCertFiles /etc/hyperledger/tls/peer1/ca.crt

echo "=== Verifying chaincode ==="
peer_cmd 0 chaincode query \
  -C "$CHANNEL" -n "$CHAINCODE" -c '{"Args":["GetVersion"]}'

echo ""
echo "=== Fabric Network Setup Complete ==="
echo "Channel:   $CHANNEL"
echo "Chaincode: $CHAINCODE v$VERSION (package $PACKAGE_ID)"
echo "Next: enroll the app identity -> node blockchain/scripts/enroll-admin.js"
echo "Then: set FABRIC_* in backend/.env and restart the backend."
