#!/usr/bin/env node
/**
 * Enroll the CA admin and register/enroll the appUser identity the backend
 * uses to submit Fabric transactions. Run after setup-network.sh, with the
 * CA container reachable at https://localhost:7054.
 *
 * Uses fabric-network's X509Provider + FabricCAClient directly (the legacy
 * Gateway.connect() CA shortcut used previously does not exist in 2.5).
 */

const FabricCAClient = require('fabric-ca-client');
const { Wallets, X509WalletMixin } = require('fabric-network');
const fs = require('fs');
const path = require('path');

const WALLET_PATH = process.env.FABRIC_WALLET_PATH
  ? path.resolve(process.env.FABRIC_WALLET_PATH)
  : path.join(__dirname, '../wallet');
const CA_URL = process.env.FABRIC_CA_URL || 'https://localhost:7054';
const CA_NAME = process.env.FABRIC_CA_NAME || 'ca.st.org';
const ADMIN_USER = process.env.FABRIC_CA_ADMIN_USER || 'admin';
const ADMIN_SECRET = process.env.FABRIC_CA_ADMIN_SECRET || 'adminpw';
const APP_USER = 'appUser';
const MSP_ID = 'StOrgMSP';

async function main() {
  const wallet = await Wallets.newFileSystemWallet(WALLET_PATH);
  console.log(`Wallet path: ${WALLET_PATH}`);

  if (await wallet.get(APP_USER)) {
    console.log(`Identity ${APP_USER} already exists in wallet; nothing to do.`);
    return;
  }

  const caClient = new FabricCAClient(CA_URL, { verify: false }, CA_NAME);

  // Enroll the bootstrap admin if needed.
  if (!(await wallet.get(ADMIN_USER))) {
    const enrollment = await caClient.enroll({ enrollmentID: ADMIN_USER, enrollmentSecret: ADMIN_SECRET });
    await wallet.put(ADMIN_USER, {
      credentials: {
        certificate: enrollment.certificate,
        privateKey: enrollment.key.toBytes(),
      },
      mspId: MSP_ID,
      type: 'X.509',
    });
    console.log(`Admin ${ADMIN_USER} enrolled.`);
  }

  // Register + enroll appUser with the admin identity.
  const adminIdentity = await wallet.get(ADMIN_USER);
  const provider = wallet.getProviderRegistry().getProvider(adminIdentity.type);
  const adminUser = await provider.getUserContext(adminIdentity, ADMIN_USER);

  const secret = await caClient.register(
    {
      affiliation: '',
      enrollmentID: APP_USER,
      role: 'client',
      attrs: [{ name: 'hf.Registrar.Roles', value: '*' }],
    },
    adminUser
  );

  const enrollment = await caClient.enroll({ enrollmentID: APP_USER, enrollmentSecret: secret });
  await wallet.put(APP_USER, {
    credentials: {
      certificate: enrollment.certificate,
      privateKey: enrollment.key.toBytes(),
    },
    mspId: MSP_ID,
    type: 'X.509',
  });
  console.log(`User ${APP_USER} registered and enrolled.`);

  // Sanity check: the wallet must be readable by the backend service.
  const check = await Wallets.newFileSystemWallet(WALLET_PATH);
  if (!(await check.get(APP_USER))) throw new Error('appUser missing from wallet after enrollment');
  console.log('Wallet ready:', WALLET_PATH);
}

main().catch((error) => {
  console.error(`Failed to enroll user: ${error.stack || error}`);
  process.exit(1);
});
