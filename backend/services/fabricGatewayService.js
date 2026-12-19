'use strict';

const { Gateway, Wallets } = require('fabric-network');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

/**
 * Hyperledger Fabric Gateway Service
 * 
 * Provides authenticated access to the Fabric network via the official
 * Fabric Gateway SDK. Handles transaction submission, commit verification,
 * and transaction ID retrieval.
 */

class FabricGatewayService {
  constructor() {
    this.gateway = null;
    this.network = null;
    this.contract = null;
    this.wallet = null;
    this.isConnected = false;
    this.connectionPromise = null;
  }

  /**
   * Initialize Fabric Gateway connection
   */
  async initialize() {
    if (this.isConnected) return;
    if (this.connectionPromise) return this.connectionPromise;

    this.connectionPromise = this._connect();
    return this.connectionPromise;
  }

  async _connect() {
    try {
      const repoRoot = path.join(__dirname, '../..');
      const resolvePath = (p) => (path.isAbsolute(p) ? p : path.resolve(repoRoot, p));
      const ccpPath = resolvePath(process.env.FABRIC_CONNECTION_PROFILE || path.join(repoRoot, 'blockchain/connection.json'));
      const walletPath = resolvePath(process.env.FABRIC_WALLET_PATH || path.join(repoRoot, 'blockchain/wallet'));

      // Load connection profile. Cert entries use relative "path" values
      // (see blockchain/connection.json); resolve them to absolute paths and
      // inline the PEM so the SDK does not depend on the process CWD.
      const ccp = JSON.parse(fs.readFileSync(ccpPath, 'utf8'));
      const inlineCert = (entry) => {
        if (!entry || entry.pem) return entry;
        if (entry.path) {
          const certPath = resolvePath(entry.path);
          return { pem: fs.readFileSync(certPath, 'utf8') };
        }
        return entry;
      };
      for (const section of ['peers', 'orderers', 'certificateAuthorities']) {
        for (const node of Object.values(ccp[section] || {})) {
          if (node.tlsCACerts) node.tlsCACerts = inlineCert(node.tlsCACerts);
        }
      }

      // Create wallet
      this.wallet = await Wallets.newFileSystemWallet(walletPath);

      // Check if identity exists
      const identity = await this.wallet.get('appUser');
      if (!identity) {
        throw new Error('Identity "appUser" not found in wallet. Please enroll user first.');
      }

      // Create gateway
      this.gateway = new Gateway();
      await this.gateway.connect(ccp, {
        wallet: this.wallet,
        identity: 'appUser',
        discovery: { enabled: true, asLocalhost: process.env.FABRIC_DISCOVERY_AS_LOCALHOST !== 'false' },
      });

      // Get network and contract
      const channelName = process.env.FABRIC_CHANNEL || 'securetrustchannel';
      const chaincodeName = process.env.FABRIC_CHAINCODE || 'securetrust-assets';

      this.network = await this.gateway.getNetwork(channelName);
      this.contract = this.network.getContract(chaincodeName);

      this.isConnected = true;
      console.log('[FabricGateway] Connected to Hyperledger Fabric network');
    } catch (error) {
      console.error('[FabricGateway] Connection failed:', error.message);
      this.isConnected = false;
      throw error;
    } finally {
      this.connectionPromise = null;
    }
  }

  /**
   * Disconnect from Fabric network
   */
  async disconnect() {
    if (this.gateway) {
      await this.gateway.disconnect();
      this.gateway = null;
      this.network = null;
      this.contract = null;
      this.isConnected = false;
    }
  }

  /**
   * Submit a transaction and wait for commit
   */
  async submitTransaction(functionName, ...args) {
    await this.initialize();

    try {
      const transaction = this.contract.createTransaction(functionName);
      const txId = transaction.getTransactionId();
      const result = await transaction.submit(...args);

      // Parse result if JSON
      let parsedResult = result.toString();
      try {
        parsedResult = JSON.parse(parsedResult);
      } catch {
        // Keep as string if not JSON
      }

      return {
        success: true,
        transactionId: txId,
        result: parsedResult,
        committed: true,
      };
    } catch (error) {
      console.error(`[FabricGateway] Transaction ${functionName} failed:`, error.message);
      throw error;
    }
  }

  /**
   * Evaluate a transaction (query without commit)
   */
  async evaluateTransaction(functionName, ...args) {
    await this.initialize();

    try {
      const result = await this.contract.evaluateTransaction(functionName, ...args);
      let parsedResult = result.toString();
      try {
        parsedResult = JSON.parse(parsedResult);
      } catch {
        // Keep as string if not JSON
      }

      return {
        success: true,
        result: parsedResult,
      };
    } catch (error) {
      console.error(`[FabricGateway] Evaluation ${functionName} failed:`, error.message);
      throw error;
    }
  }

  /**
   * Register a document on the blockchain
   */
  async registerDocument(documentData) {
    const {
      documentId,
      ownerId,
      documentCategory,
      encryptedHash,
      originalHash,
      storageReference,
      encryptionAlgorithm,
      encryptionVersion,
      wrappedKeyReference,
    } = documentData;

    return this.submitTransaction(
      'RegisterDocument',
      documentId,
      ownerId,
      documentCategory,
      encryptedHash,
      originalHash,
      storageReference,
      encryptionAlgorithm,
      encryptionVersion.toString(),
      wrappedKeyReference
    );
  }

  /**
   * Update document version
   */
  async updateDocumentVersion(documentId, newEncryptedHash, newOriginalHash, newStorageReference, newWrappedKeyReference) {
    return this.submitTransaction(
      'UpdateDocumentVersion',
      documentId,
      newEncryptedHash || '',
      newOriginalHash || '',
      newStorageReference || '',
      newWrappedKeyReference || ''
    );
  }

  /**
   * Transfer document ownership
   */
  async transferOwnership(documentId, newOwnerId, transferReason) {
    return this.submitTransaction(
      'TransferOwnership',
      documentId,
      newOwnerId,
      transferReason || ''
    );
  }

  /**
   * Verify document integrity on blockchain
   */
  async verifyDocumentIntegrity(documentId) {
    return this.submitTransaction('VerifyDocumentIntegrity', documentId);
  }

  /**
   * Register a biometric verification event
   */
  async registerVerificationEvent(eventData) {
    const {
      eventId,
      userId,
      eventType,
      providerReference,
      verificationOutcome,
      consentRecordRef,
    } = eventData;

    return this.submitTransaction(
      'RegisterVerificationEvent',
      eventId,
      userId,
      eventType,
      providerReference,
      verificationOutcome,
      consentRecordRef
    );
  }

  /**
   * Update verification event status
   */
  async updateVerificationEvent(eventId, newOutcome, newProviderReference) {
    return this.submitTransaction(
      'UpdateVerificationEvent',
      eventId,
      newOutcome,
      newProviderReference || ''
    );
  }

  /**
   * Get document by ID
   */
  async getDocument(documentId) {
    return this.evaluateTransaction('GetDocument', documentId);
  }

  /**
   * Get verification event by ID
   */
  async getVerificationEvent(eventId) {
    return this.evaluateTransaction('GetVerificationEvent', eventId);
  }

  /**
   * List documents by owner
   */
  async listDocumentsByOwner(ownerId) {
    return this.evaluateTransaction('ListDocumentsByOwner', ownerId);
  }

  /**
   * List verification events by user
   */
  async listVerificationEventsByUser(userId) {
    return this.evaluateTransaction('ListVerificationEventsByUser', userId);
  }

  /**
   * Get chaincode version
   */
  async getVersion() {
    return this.evaluateTransaction('GetVersion');
  }

  /**
   * Check if Fabric network is available
   */
  async isAvailable() {
    try {
      await this.getVersion();
      return true;
    } catch {
      return false;
    }
  }
}

// Singleton instance
const fabricGatewayService = new FabricGatewayService();

module.exports = fabricGatewayService;
