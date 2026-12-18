# Hyperledger Fabric Blockchain for SecureTrust

A genuine Hyperledger Fabric 2.5 development network (CA, orderer, two peers,
one channel) with chaincode for SecureTrust document registration and
biometric verification events. The backend talks to it through the Fabric
Gateway SDK (`backend/services/fabricGatewayService.js`).

**Honesty rule:** the application only reports a blockchain transaction as
committed after Fabric actually commits it. If the network is down, document
registration reports "pending" — no transaction IDs are ever fabricated.

## Architecture

```
SecureTrust Application (Express backend)
  Document Vault ──► KMS envelope encryption ──► private Supabase Storage
        │                      │
        └──────────┬───────────┘
                   ▼
        Fabric Gateway Service (fabric-network SDK)
                   │
     ┌─────────────┼─────────────┐
     ▼             ▼             ▼
  Peer 0        Peer 1       Orderer
  (7051)        (8051)       (7050)
     └─────────────┴─────────────┘
                   │
              CA Server (7054)
```

## Components

- **CA** (`ca.st.org:7054`): optional development CA. The development wallet imports a cryptogen client identity from the same channel MSP.
- **Orderer** (`orderer.st.org:7050`): solo ordering, TLS
- **Peer 0 / Peer 1** (`peer0.st.org:7051`, `peer1.st.org:8051`): StOrgMSP endorsers
- **Channel**: `securetrustchannel`
- **Chaincode**: `securetrust-assets` v1.0 (Fabric 2.5 lifecycle)

### Chaincode functions

Documents: `RegisterDocument`, `UpdateDocumentVersion`, `TransferOwnership`,
`VerifyDocumentIntegrity`, `GetDocument`, `ListDocumentsByOwner`

Verification events: `RegisterVerificationEvent`, `UpdateVerificationEvent`,
`GetVerificationEvent`, `ListVerificationEventsByUser`

System: `InitLedger`, `GetVersion`

State uses composite keys (`document~<id>`, `owner~<ownerId>~<id>`, …) and a
hash-chained audit log (`audit~<seq>`). Only hashes, storage references, and
metadata go on-chain — never document contents, keys, or biometric data.

## Prerequisites

- Docker + Docker Compose
- Hyperledger Fabric 2.5 binaries (`cryptogen`, `configtxgen`, `peer`):

```bash
curl -sSL https://bit.ly/2ysbOFE | bash -s -- 2.5.8 1.5.8
export PATH=$PATH:$PWD/bin
```

- Node.js 18+

## Setup

```bash
cd blockchain
bash scripts/setup-network.sh   # crypto -> containers -> channel -> chaincode (2.5 lifecycle)
npm ci --prefix ../backend
node scripts/enroll-admin.js    # imports the channel-trusted development appUser into wallet/
```

Then configure `backend/.env`:

```
FABRIC_CONNECTION_PROFILE=blockchain/connection.json
FABRIC_WALLET_PATH=blockchain/wallet
FABRIC_CHANNEL=securetrustchannel
FABRIC_CHAINCODE=securetrust-assets
```

`connection.json` references the generated TLS CA certs under
`crypto-config/tls/`; the gateway service resolves them to absolute paths at
startup. Restart the backend and query `GET /api/blockchain/status`. A live chaincode query must succeed before it reports
`fabricAvailable: true`.

## Testing

Chaincode unit tests (in-memory stub, no network needed):

```bash
cd blockchain/chaincode && npm install && npm test
```

Live checks:

```bash
# Chaincode version
peer chaincode query -C securetrustchannel -n securetrust-assets -c '{"Args":["GetVersion"]}'

# Fabric status via API
curl http://localhost:3001/api/blockchain/status
```

The bootstrap script refuses to overwrite generated crypto material or channel artifacts. Use a fresh checkout for a new development network. For a remote Fabric network, provide its connection profile and trusted wallet, set `FABRIC_DISCOVERY_AS_LOCALHOST=false`, and operate the network on a persistent host. This example uses single-organization development infrastructure.

## Teardown

```bash
bash scripts/teardown-network.sh
```

Stops containers and removes `crypto-config/`, `channel-artifacts/`, and
`wallet/`. All three are gitignored — private keys must never be committed.

## Security notes

- Wallet private keys live in `blockchain/wallet/` (gitignored).
- Encrypted document blobs live off-chain in the private `secure-documents`
  Supabase Storage bucket; only SHA-256 hashes and the storage reference are
  registered on-chain.
- Wrapped DEKs are KMS references (AWS KMS in production, local master key in
  development) — never plaintext keys.
- Biometric templates/images are never stored on-chain.

## Production considerations

1. Multi-organization network (separate MSPs per org) for real decentralization.
2. Raft ordering cluster instead of solo.
3. Private data collections for sensitive metadata.
4. HSM-backed CA and peer keys; AWS KMS for document DEKs.
5. Operations metrics/logging and ledger backups.
