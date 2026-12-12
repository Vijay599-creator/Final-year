# Hyperledger Fabric Blockchain for SecureTrust

This directory contains a complete Hyperledger Fabric development network with chaincode for SecureTrust document registration and biometric verification events.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    SecureTrust Application                   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ Document     │  │ Face         │  │ Blockchain   │      │
│  │ Vault        │  │ Verification │  │ API          │      │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘      │
└─────────┼─────────────────┼─────────────────┼──────────────┘
          │                 │                 │
          └─────────────────┼─────────────────┘
                            │
                    ┌───────▼────────┐
                    │ Fabric Gateway │
                    │   Service      │
                    └───────┬────────┘
                            │
        ┌───────────────────┼───────────────────┐
        │                   │                   │
   ┌────▼────┐         ┌────▼────┐         ┌────▼────┐
   │ Peer 0  │         │ Peer 1  │         │ Orderer │
   │ (7051)  │         │ (8051)  │         │ (7050)  │
   └─────────┘         └─────────┘         └─────────┘
        │                   │                   │
        └───────────────────┼───────────────────┘
                            │
                    ┌───────▼────────┐
                    │   CA Server    │
                    │    (7054)      │
                    └────────────────┘
```

## Components

### Fabric Network
- **CA Server** (`ca.st.org:7054`): Certificate Authority for identity management
- **Orderer** (`orderer.st.org:7050`): Transaction ordering service
- **Peer 0** (`peer0.st.org:7051`): Endorsing peer for StOrg
- **Peer 1** (`peer1.st.org:8051`): Endorsing peer for StOrg
- **Channel**: `securetrustchannel`
- **Chaincode**: `securetrust-assets` v1.0

### Chaincode Functions

#### Document Management
- `RegisterDocument`: Register encrypted document with hashes and metadata
- `UpdateDocumentVersion`: Create new version of document
- `TransferOwnership`: Transfer document ownership
- `VerifyDocumentIntegrity`: Verify document hash integrity
- `GetDocument`: Retrieve document by ID
- `ListDocumentsByOwner`: List documents for owner

#### Biometric Verification
- `RegisterVerificationEvent`: Register face verification event
- `UpdateVerificationEvent`: Update verification outcome
- `GetVerificationEvent`: Retrieve verification event
- `ListVerificationEventsByUser`: List events for user

#### System
- `InitLedger`: Initialize chaincode state
- `GetVersion`: Get chaincode version

## Prerequisites

- Docker and Docker Compose
- Hyperledger Fabric binaries (cryptogen, configtxgen, peer)
- Node.js 18+

Install Fabric binaries:
```bash
curl -sSL https://bit.ly/2ysbOFE | bash -s -- 2.5.8 1.5.8
export PATH=$PATH:$PWD/bin
```

## Setup

### 1. Generate Crypto Material and Channel Artifacts

```bash
cd blockchain
bash scripts/generate-crypto.sh
```

This generates:
- Crypto material in `crypto-config/`
- Channel artifacts in `channel-artifacts/`

### 2. Start Fabric Network

```bash
bash scripts/setup-network.sh
```

This will:
1. Start CA, orderer, and peers via Docker Compose
2. Create channel `securetrustchannel`
3. Join peers to channel
4. Install and instantiate chaincode

### 3. Enroll Admin and App User

```bash
node scripts/enroll-admin.js
```

This creates wallet identities in `blockchain/wallet/`.

### 4. Configure Environment

Copy `.env.example` to `.env` and configure:
- Fabric connection profile path
- Wallet path
- AWS KMS credentials (for production) or local KMS key (for development)

### 5. Start Backend Services

```bash
cd ../backend
npm install
npm start
```

The Fabric Gateway service will connect to the network on startup.

## Testing

### Test Chaincode Functions

```bash
# Query chaincode version
peer chaincode query -C securetrustchannel -n securetrust-assets -c '{"Args":["GetVersion"]}'

# Register a document
peer chaincode invoke -o orderer.st.org:7050 -C securetrustchannel -n securetrust-assets \
  -c '{"Args":["RegisterDocument","doc-123","user-456","identity_document","abc123...","def456...","storage/path","AES-256-GCM","1","wrapped-key-ref"]}' \
  --tls --cafile /etc/hyperledger/tls/orderer/ca.crt
```

### Test via API

```bash
# Check Fabric status
curl http://localhost:3001/api/blockchain/status

# Register document (requires auth)
curl -X POST http://localhost:3001/api/blockchain/documents/register \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "documentId": "550e8400-e29b-41d4-a716-446655440000",
    "ownerId": "550e8400-e29b-41d4-a716-446655440001",
    "documentCategory": "identity_document",
    "encryptedHash": "abc123...",
    "originalHash": "def456...",
    "storageReference": "documents/user/doc.enc",
    "encryptionAlgorithm": "AES-256-GCM",
    "encryptionVersion": 1,
    "wrappedKeyReference": "key-ref-123"
  }'
```

## Teardown

```bash
bash scripts/teardown-network.sh
```

This stops all containers and removes crypto material.

## Security Notes

- **Private keys** are stored in the wallet directory (`blockchain/wallet/`) - never commit to version control
- **Document contents** are stored off-chain in Supabase Storage (encrypted)
- **Only hashes and metadata** are stored on-chain
- **Biometric data** (face images, templates) are never stored on-chain
- **KMS keys** are managed via AWS KMS (production) or local master key (development)

## Production Considerations

1. **Multi-organization network**: Add additional organizations for true decentralization
2. **TLS everywhere**: Enable TLS for all peer/orderer communications
3. **Private data collections**: Use Fabric private data for sensitive metadata
4. **Key management**: Use AWS KMS or HSM for production key storage
5. **Monitoring**: Set up Fabric operations metrics and logging
6. **Backup**: Regular backups of peer ledgers and channel artifacts

## Troubleshooting

### Peer fails to start
Check logs: `docker logs peer0.st.org`

### Channel creation fails
Ensure orderer is running and crypto material is correct.

### Chaincode installation fails
Verify chaincode path and package.json dependencies.

### Gateway connection fails
- Check wallet contains `appUser` identity
- Verify connection profile paths
- Ensure peers are joined to channel

## References

- [Hyperledger Fabric Documentation](https://hyperledger-fabric.readthedocs.io/)
- [Fabric Gateway SDK](https://hyperledger.github.io/fabric-gateway/)
- [Chaincode Development](https://hyperledger-fabric.readthedocs.io/en/release-2.5/chaincode.html)
