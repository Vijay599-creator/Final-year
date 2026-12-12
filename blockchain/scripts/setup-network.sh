#!/bin/bash
# Start Fabric network, create channel, join peers, install and instantiate chaincode
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BLOCKCHAIN_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$BLOCKCHAIN_DIR/docker-compose.yml"

echo "=== Starting Hyperledger Fabric Network ==="
docker compose -f "$COMPOSE_FILE" up -d ca.st.org orderer.st.org peer0.st.org peer1.st.org

echo "Waiting for Fabric services to be ready..."
sleep 15

echo "=== Generating Crypto Material and Channel Artifacts ==="
bash "$SCRIPT_DIR/generate-crypto.sh"

echo "=== Restarting peers with crypto material ==="
docker compose -f "$COMPOSE_FILE" restart peer0.st.org peer1.st.org
sleep 10

echo "=== Creating Channel ==="
docker exec -e CORE_PEER_LOCALMSPID=StOrgMSP \
  -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/msp/peer0/msp \
  peer0.st.org peer channel create -o orderer.st.org:7050 -c securetrustchannel -f /etc/hyperledger/configtx/channel.tx --outputBlock /etc/hyperledger/configtx/securetrustchannel.block --tls --cafile /etc/hyperledger/tls/orderer/ca.crt

echo "=== Joining peer0 to channel ==="
docker exec -e CORE_PEER_LOCALMSPID=StOrgMSP \
  -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/msp/peer0/msp \
  peer0.st.org peer channel join -b /etc/hyperledger/configtx/securetrustchannel.block

echo "=== Joining peer1 to channel ==="
docker exec -e CORE_PEER_LOCALMSPID=StOrgMSP \
  -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/msp/peer1/msp \
  peer1.st.org peer channel join -b /etc/hyperledger/configtx/securetrustchannel.block

echo "=== Updating Anchor Peers ==="
docker exec -e CORE_PEER_LOCALMSPID=StOrgMSP \
  -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/msp/peer0/msp \
  peer0.st.org peer channel update -o orderer.st.org:7050 -c securetrustchannel -f /etc/hyperledger/configtx/StOrgMSPanchors.tx --tls --cafile /etc/hyperledger/tls/orderer/ca.crt

echo "=== Installing Chaincode on peer0 ==="
docker exec -e CORE_PEER_LOCALMSPID=StOrgMSP \
  -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/msp/peer0/msp \
  peer0.st.org peer chaincode install -n securetrust-assets -v 1.0 -l node -p /opt/gopath/src/github.com/securetrust/chaincode

echo "=== Installing Chaincode on peer1 ==="
docker exec -e CORE_PEER_LOCALMSPID=StOrgMSP \
  -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/msp/peer1/msp \
  peer1.st.org peer chaincode install -n securetrust-assets -v 1.0 -l node -p /opt/gopath/src/github.com/securetrust/chaincode

echo "=== Instantiating Chaincode on Channel ==="
docker exec -e CORE_PEER_LOCALMSPID=StOrgMSP \
  -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/msp/peer0/msp \
  peer0.st.org peer chaincode instantiate -o orderer.st.org:7050 -C securetrustchannel -n securetrust-assets -v 1.0 -c '{"Args":["init"]}' -P "AND ('StOrgMSP.member')"

echo "=== Fabric Network Setup Complete ==="
echo "Channel: securetrustchannel"
echo "Chaincode: securetrust-assets v1.0"
echo "Peers: peer0.st.org:7051, peer1.st.org:8051"
echo "Orderer: orderer.st.org:7050"
echo "CA: ca.st.org:7054"
