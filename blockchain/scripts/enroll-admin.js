#!/usr/bin/env node
/**
 * Enroll admin user and register appUser in Fabric wallet
 * Run after starting the Fabric network
 */

const { Wallets, Gateway } = require('fabric-network');
const fs = require('fs');
const path = require('path');

const WALLET_PATH = path.join(__dirname, '../../blockchain/wallet');
const CA_URL = 'https://localhost:7054';
const CA_NAME = 'ca.st.org';
const ADMIN_USER = 'admin';
const ADMIN_SECRET = 'adminpw';
const APP_USER = 'appUser';

async function main() {
  try {
    // Create wallet
    const wallet = await Wallets.newFileSystemWallet(WALLET_PATH);
    console.log(`Wallet path: ${WALLET_PATH}`);

    // Check if appUser already exists
    const appIdentity = await wallet.get(APP_USER);
    if (appIdentity) {
      console.log(`Identity ${APP_USER} already exists in wallet`);
      return;
    }

    // Check if admin exists
    const adminIdentity = await wallet.get(ADMIN_USER);
    if (!adminIdentity) {
      // Enroll admin
      const gateway = new Gateway();
      await gateway.connect(
        {
          wallet,
          identity: ADMIN_USER,
          discovery: { enabled: false },
        },
        {
          url: CA_URL,
          tlsOptions: {
            trustedRoots: [],
            verify: false,
          },
        }
      );

      const ca = gateway.getClient().getCertificateAuthority();
      const enrollment = await ca.enroll({
        enrollmentID: ADMIN_USER,
        enrollmentSecret: ADMIN_SECRET,
      });

      const x509Identity = {
        credentials: {
          certificate: enrollment.certificate,
          privateKey: enrollment.key.toBytes(),
        },
        mspId: 'StOrgMSP',
        type: 'X.509',
      };

      await wallet.put(ADMIN_USER, x509Identity);
      console.log(`Admin ${ADMIN_USER} enrolled successfully`);
    }

    // Register and enroll appUser
    const gateway = new Gateway();
    await gateway.connect(
      {
        wallet,
        identity: ADMIN_USER,
        discovery: { enabled: false },
      },
      {
        url: CA_URL,
        tlsOptions: {
          trustedRoots: [],
          verify: false,
        },
      }
    );

    const ca = gateway.getClient().getCertificateAuthority();
    const secret = await ca.register({
      affiliation: 'org1.department1',
      enrollmentID: APP_USER,
      role: 'client',
      attrs: [{ name: 'hf.Registrar.Roles', value: '*' }],
    });

    const enrollment = await ca.enroll({
      enrollmentID: APP_USER,
      enrollmentSecret: secret,
    });

    const x509Identity = {
      credentials: {
        certificate: enrollment.certificate,
        privateKey: enrollment.key.toBytes(),
      },
      mspId: 'StOrgMSP',
      type: 'X.509',
    };

    await wallet.put(APP_USER, x509Identity);
    console.log(`User ${APP_USER} registered and enrolled successfully`);

    await gateway.disconnect();
  } catch (error) {
    console.error(`Failed to enroll user: ${error}`);
    process.exit(1);
  }
}

main();
