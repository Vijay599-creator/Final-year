'use strict';

const { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } = require('node:crypto');
const { isoCBOR } = require('@simplewebauthn/server/helpers');

async function testPasskey(db, userId) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const coseKey = isoCBOR.encode(new Map([
    [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x, 'base64url')], [-3, Buffer.from(y, 'base64url')],
  ]));
  const id = randomBytes(32).toString('base64url');
  await db.execute(
    `INSERT INTO webauthn_credentials (id, user_id, credential_id, public_key)
     VALUES (?, ?, ?, ?)`,
    [randomUUID(), userId, id, Buffer.from(coseKey).toString('base64url')]
  );
  let counter = 0;

  function assertion(options, userVerified = true) {
    const clientData = Buffer.from(JSON.stringify({
      type: 'webauthn.get',
      challenge: options.challenge,
      origin: 'http://localhost:5173',
    }));
    const authenticatorData = Buffer.alloc(37);
    createHash('sha256').update(options.rpId).digest().copy(authenticatorData);
    authenticatorData[32] = userVerified ? 0x05 : 0x01;
    authenticatorData.writeUInt32BE(++counter, 33);
    const signedData = Buffer.concat([authenticatorData, createHash('sha256').update(clientData).digest()]);
    return {
      id, rawId: id, type: 'public-key', clientExtensionResults: {},
      response: {
        clientDataJSON: clientData.toString('base64url'),
        authenticatorData: authenticatorData.toString('base64url'),
        signature: sign('sha256', signedData, privateKey).toString('base64url'),
      },
    };
  }
  return assertion;
}

module.exports = testPasskey;
