#!/bin/bash
# Generate Fabric crypto material (cryptogen) and channel artifacts (configtxgen).
# Run this BEFORE starting the Docker network (see setup-network.sh).
# Requires Hyperledger Fabric 2.5 binaries on PATH:
#   curl -sSL https://bit.ly/2ysbOFE | bash -s -- 2.5.8 1.5.8
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BLOCKCHAIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CRYPTO_DIR="$BLOCKCHAIN_DIR/crypto-config"
CHANNEL_ARTIFACTS_DIR="$BLOCKCHAIN_DIR/channel-artifacts"

command -v cryptogen >/dev/null 2>&1 || { echo "cryptogen not found. Install Fabric 2.5 binaries first."; exit 1; }
command -v configtxgen >/dev/null 2>&1 || { echo "configtxgen not found. Install Fabric 2.5 binaries first."; exit 1; }

if [[ -e "$CRYPTO_DIR" || -e "$CHANNEL_ARTIFACTS_DIR" ]]; then
  echo "Existing Fabric material found. Preserve it or use a new development checkout." >&2
  exit 1
fi
mkdir -p "$CRYPTO_DIR" "$CHANNEL_ARTIFACTS_DIR"

# --- cryptogen config -------------------------------------------------------
cat > "$CRYPTO_DIR/crypto-config.yaml" <<'EOF'
OrdererOrgs:
  - Name: Orderer
    Domain: st.org
    Specs:
      - Hostname: orderer

PeerOrgs:
  - Name: StOrg
    Domain: st.org
    EnableNodeOUs: true
    Template:
      Count: 2
    Users:
      Count: 1
EOF

cryptogen generate --config="$CRYPTO_DIR/crypto-config.yaml" --output="$CRYPTO_DIR"

# --- TLS material layout expected by docker-compose.yml ---------------------
# compose mounts ./crypto-config/tls at /etc/hyperledger/tls with:
#   tls/orderer/{server.crt,server.key,ca.crt}
#   tls/peer0/{server.crt,server.key,ca.crt}
#   tls/peer1/{server.crt,server.key,ca.crt}
# cryptogen emits per-node tlsca certs; copy them into that layout.
TLS_DIR="$CRYPTO_DIR/tls"
mkdir -p "$TLS_DIR/orderer" "$TLS_DIR/peer0" "$TLS_DIR/peer1"

ORDERER_TLS="$CRYPTO_DIR/ordererOrganizations/st.org/orderers/orderer.st.org/tls"
cp "$ORDERER_TLS/server.crt" "$TLS_DIR/orderer/server.crt"
cp "$ORDERER_TLS/server.key" "$TLS_DIR/orderer/server.key"
cp "$ORDERER_TLS/ca.crt" "$TLS_DIR/orderer/ca.crt"

for i in 0 1; do
  PEER_TLS="$CRYPTO_DIR/peerOrganizations/st.org/peers/peer${i}.st.org/tls"
  cp "$PEER_TLS/server.crt" "$TLS_DIR/peer${i}/server.crt"
  cp "$PEER_TLS/server.key" "$TLS_DIR/peer${i}/server.key"
  cp "$PEER_TLS/ca.crt" "$TLS_DIR/peer${i}/ca.crt"
done

# --- channel artifacts ------------------------------------------------------
cat > "$CHANNEL_ARTIFACTS_DIR/configtx.yaml" <<'EOF'
Organizations:
  - &OrdererOrg
    Name: OrdererMSP
    ID: OrdererMSP
    MSPDir: ../crypto-config/ordererOrganizations/st.org/msp
    Policies:
      Readers:
        Type: Signature
        Rule: "OR('OrdererMSP.member')"
      Writers:
        Type: Signature
        Rule: "OR('OrdererMSP.member')"
      Admins:
        Type: Signature
        Rule: "OR('OrdererMSP.admin')"
    OrdererEndpoints:
      - orderer.st.org:7050

  - &StOrg
    Name: StOrgMSP
    ID: StOrgMSP
    MSPDir: ../crypto-config/peerOrganizations/st.org/msp
    Policies:
      Readers:
        Type: Signature
        Rule: "OR('StOrgMSP.member')"
      Writers:
        Type: Signature
        Rule: "OR('StOrgMSP.member')"
      Admins:
        Type: Signature
        Rule: "OR('StOrgMSP.admin')"
    AnchorPeers:
      - Host: peer0.st.org
        Port: 7051

Capabilities:
  Channel: &ChannelCapabilities
    V2_0: true
  Orderer: &OrdererCapabilities
    V2_0: true
  Application: &ApplicationCapabilities
    V2_0: true

Orderer: &OrdererDefaults
  OrdererType: solo
  Addresses:
    - orderer.st.org:7050
  BatchTimeout: 2s
  BatchSize:
    MaxMessageCount: 10
    AbsoluteMaxBytes: 99 MB
    PreferredMaxBytes: 512 KB
  Organizations:
    - *OrdererOrg
  Policies:
    Readers:
      Type: ImplicitMeta
      Rule: "ANY Readers"
    Writers:
      Type: ImplicitMeta
      Rule: "ANY Writers"
    Admins:
      Type: ImplicitMeta
      Rule: "ANY Admins"
    BlockValidation:
      Type: ImplicitMeta
      Rule: "ANY Writers"

Channel: &ChannelDefaults
  Policies:
    Readers:
      Type: ImplicitMeta
      Rule: "ANY Readers"
    Writers:
      Type: ImplicitMeta
      Rule: "ANY Writers"
    Admins:
      Type: ImplicitMeta
      Rule: "ANY Admins"
  Capabilities:
    - *ChannelCapabilities

Application: &ApplicationDefaults
  Organizations:
    - *StOrg
  Policies:
    Readers:
      Type: ImplicitMeta
      Rule: "ANY Readers"
    Writers:
      Type: ImplicitMeta
      Rule: "ANY Writers"
    Admins:
      Type: ImplicitMeta
      Rule: "ANY Admins"
  Capabilities:
    - *ApplicationCapabilities

Profiles:
  SecureTrustGenesis:
    <<: *ChannelDefaults
    Orderer:
      <<: *OrdererDefaults
      Organizations:
        - *OrdererOrg
    Consortiums:
      SecureTrustConsortium:
        Organizations:
          - *StOrg
  SecureTrustChannel:
    Consortium: SecureTrustConsortium
    Application:
      <<: *ApplicationDefaults
      Organizations:
        - *StOrg
    Policies:
      Readers:
        Type: ImplicitMeta
        Rule: "ANY Readers"
      Writers:
        Type: ImplicitMeta
        Rule: "ANY Writers"
      Admins:
        Type: ImplicitMeta
        Rule: "ANY Admins"
EOF

export FABRIC_CFG_PATH="$CHANNEL_ARTIFACTS_DIR"
configtxgen -profile SecureTrustGenesis -channelID system-channel -outputBlock "$CHANNEL_ARTIFACTS_DIR/genesis.block"
configtxgen -profile SecureTrustChannel -channelID securetrustchannel -outputCreateChannelTx "$CHANNEL_ARTIFACTS_DIR/channel.tx"
configtxgen -profile SecureTrustChannel -outputAnchorPeersUpdate "$CHANNEL_ARTIFACTS_DIR/StOrgMSPanchors.tx" -channelID securetrustchannel -asOrg StOrgMSP

echo "Crypto material and channel artifacts generated successfully."
echo "Crypto:    $CRYPTO_DIR"
echo "Artifacts: $CHANNEL_ARTIFACTS_DIR"
