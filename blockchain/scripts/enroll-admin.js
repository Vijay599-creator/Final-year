#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createRequire} = require('node:module');
const {Wallets} = createRequire(path.resolve(__dirname, '../../backend/package.json'))('fabric-network');

function onlyFile(directory) {
  const entries = fs.readdirSync(directory, {withFileTypes:true}).filter(entry => entry.isFile());
  if (entries.length !== 1) throw new Error('Expected exactly one generated MSP credential file.');
  return fs.readFileSync(path.join(directory, entries[0].name), 'utf8');
}

async function main() {
  const walletPath = process.env.FABRIC_WALLET_PATH
    ? path.resolve(process.env.FABRIC_WALLET_PATH) : path.resolve(__dirname, '../wallet');
  const msp = path.resolve(__dirname, '../crypto-config/peerOrganizations/st.org/users/User1@st.org/msp');
  fs.mkdirSync(walletPath, {recursive:true, mode:0o700});
  const wallet = await Wallets.newFileSystemWallet(walletPath);
  if (await wallet.get('appUser')) {
    console.log('appUser already exists; existing private material was preserved.');
    return;
  }
  await wallet.put('appUser', {
    type: 'X.509', mspId: 'StOrgMSP',
    credentials: {certificate:onlyFile(path.join(msp,'signcerts')), privateKey:onlyFile(path.join(msp,'keystore'))}
  });
  console.log('Development application identity imported from the channel MSP.');
}

main().catch(() => {
  console.error('Unable to import the development application identity. Check generated MSP and backend dependencies.');
  process.exitCode = 1;
});
