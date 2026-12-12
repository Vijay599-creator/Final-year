#!/bin/bash
# Generate Fabric crypto material using cryptogen
set -e

CRYPTO_DIR="./crypto-config"
CHANNEL_ARTIFACTS_DIR="./channel-artifacts"

rm -rf "$CRYPTO_DIR" "$CHANNEL_ARTIFACTS_DIR"
mkdir -p "$CRYPTO_DIR" "$CHANNEL_ARTIFACTS_DIR"

# cryptogen config
cat > "$CRYPTO_DIR/crypto-config.yaml" <<EOF
OrdererOrgs:
  - Name: Orderer
    Domain: st.org
    Specs:
      - Hostname: orderer

PeerOrgs:
  - Name: StOrg
    Domain: st.org
    Template:
      Count: 2
    Users:
      Count: 1
EOF

# Generate crypto material
if command -v cryptogen &> /dev/null; then
  cryptogen generate --config="$CRYPTO_DIR/crypto-config.yaml" --output="$CRYPTO_DIR"
else
  echo "cryptogen not found. Please install Hyperledger Fabric binaries or use pre-generated crypto material."
  echo "See: https://hyperledger-fabric.readthedocs.io/en/release-2.5/install.html"
  exit 1
fi

# Generate channel artifacts
if command -v configtxgen &> /dev/null; then
  cat > "$CHANNEL_ARTIFACTS_DIR/configtx.yaml" <<EOF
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
    V2_5: true
  Orderer: &OrdererCapabilities
    V2_5: true
  Application: &ApplicationCapabilities
    V2_5: true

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
else
  echo "configtxgen not found. Please install Hyperledger Fabric binaries."
  exit 1
fi

echo "Crypto material and channel artifacts generated successfully."
echo "Crypto: $CRYPTO_DIR"
echo "Artifacts: $CHANNEL_ARTIFACTS_DIR"
