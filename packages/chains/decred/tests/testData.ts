import {
  addressFromPubKey,
  addressToScript,
  CURVE_ORDER,
  mainnet,
  publicKeyFromPrivate,
  signHash,
} from 'dcr-ts';

import { RosenTokens } from '@rosen-bridge/tokens';

import { DCR, DECRED_CHAIN, DecredConfigs, DecredUtxo } from '../lib';

// Deterministic test private key (32 bytes) -> compressed pubkey -> mainnet Ds... lock address
export const testPrivateKey = new Uint8Array(32).fill(0x11);
export const testAggregatedPubKeyBytes = publicKeyFromPrivate(
  testPrivateKey,
  true,
);
export const testAggregatedPubKeyHex = Buffer.from(
  testAggregatedPubKeyBytes,
).toString('hex');
export const lockAddress = addressFromPubKey(
  testAggregatedPubKeyBytes,
  mainnet,
);
export const lockScriptHex = Buffer.from(
  addressToScript(lockAddress, mainnet),
).toString('hex');

// Verified mainnet recipient addresses (dcrd stdaddr vectors)
export const recipientP2pkhAddress = 'DsXq4M3jwnjrRtpnaCrVjqcxyGZKgdmv4Yf';
export const recipientP2shAddress = 'DcaMoNSJCwS2TXzHkHMHzYB21vjLdhajMpt';
export const unsupportedEd25519Address = 'Def1kqaCj4y2PixKoRRqYKcFo8R5VxuWhJY';
export const testnetAddress = 'TsXtHLBFLanxYFW9PbUetQeEZNXFFHdR2hK';

export const testConfigs: DecredConfigs = {
  fee: 1000n,
  confirmations: {
    observation: 2,
    payment: 2,
    cold: 2,
    manual: 2,
    arbitrary: 2,
  },
  addresses: {
    lock: lockAddress,
    cold: recipientP2pkhAddress,
    permit: '',
    fraud: '',
  },
  rwtId: 'rwt-dcr',
  aggregatedPublicKey: testAggregatedPubKeyHex,
  txFeeSlippage: 10,
};

export const tokens: RosenTokens = [
  {
    [DECRED_CHAIN]: {
      tokenId: DCR,
      name: DCR,
      decimals: 8,
      type: 'native',
      residency: 'native',
      extra: {},
    },
    ergo: {
      tokenId:
        'aa11223344556677889900aabbccddeeff00112233445566778899aabbccddee',
      name: 'rsDCR',
      decimals: 8,
      type: 'EIP-004',
      residency: 'wrapped',
      extra: {},
    },
  },
];

export const utxo1: DecredUtxo = {
  txId: '11'.repeat(32),
  index: 0,
  value: 5_000_000n,
  tree: 0,
  scriptPubKey: lockScriptHex,
};

export const utxo2: DecredUtxo = {
  txId: '22'.repeat(32),
  index: 1,
  value: 10_000_000n,
  tree: 0,
  scriptPubKey: lockScriptHex,
};

/**
 * decodes a canonical BIP-66 DER ECDSA signature into 32-byte big-endian (r, s)
 * @param der DER signature bytes
 */
const derToBigIntPair = (der: Uint8Array): { r: bigint; s: bigint } => {
  let offset = 2; // 0x30 <totalLen>
  const rLen = der[offset + 1];
  const rBytes = der.slice(offset + 2, offset + 2 + rLen);
  offset += 2 + rLen;
  const sLen = der[offset + 1];
  const sBytes = der.slice(offset + 2, offset + 2 + sLen);
  return {
    r: BigInt('0x' + Buffer.from(rBytes).toString('hex')),
    s: BigInt('0x' + Buffer.from(sBytes).toString('hex')),
  };
};

/**
 * signs a 32-byte hash and returns a 64-byte compact hex signature, optionally forced high-S
 * @param sigHash 32-byte signature hash
 * @param forceHighS when true, replaces s with CURVE_ORDER - s
 */
export const signCompactHex = (
  sigHash: Uint8Array,
  forceHighS = false,
): string => {
  const der = signHash(sigHash, testPrivateKey);
  const { r, s } = derToBigIntPair(der);
  const finalS = forceHighS ? CURVE_ORDER - s : s;
  const rHex = r.toString(16).padStart(64, '0');
  const sHex = finalS.toString(16).padStart(64, '0');
  return `${rHex}${sHex}`;
};
