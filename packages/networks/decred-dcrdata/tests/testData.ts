import {
  DcrdataBlockTxs,
  DcrdataNativeTx,
  DcrdataVerboseBlock,
  InsightTx,
  InsightUtxo,
} from '../lib';

export const lockAddress = 'DsXq4M3jwnjrRtpnaCrVjqcxyGZKgdmv4Yf';
export const lockScriptHex =
  '76a9144b4cf1e999b585d811a77846f8fda6d3f643b0a288ac';
export const otherScriptHex =
  '76a914000000000000000000000000000000000000000088ac';

export const hash99 = '00'.repeat(31) + '99';
export const hash100 = '00'.repeat(31) + 'a0';
export const hash100Orphan = '00'.repeat(31) + 'f0';
export const hash101Approve = '00'.repeat(31) + 'a1';
export const hash101Disapprove = '00'.repeat(31) + 'b1';
export const hash101Orphan = '00'.repeat(31) + 'c1';

export const txId1 = '11'.repeat(32);
export const txId2 = '22'.repeat(32);
export const prevTxId = '33'.repeat(32);

export const verboseBlock100: DcrdataVerboseBlock = {
  hash: hash100,
  confirmations: 7,
  votebits: 0x0001,
  height: 100,
  time: 1700000000,
  previousblockhash: hash99,
  nextblockhash: hash101Approve,
};

export const verboseBlock100DisapprovedParent: DcrdataVerboseBlock = {
  ...verboseBlock100,
  nextblockhash: hash101Disapprove,
};

export const verboseBlock100Orphan: DcrdataVerboseBlock = {
  hash: hash100Orphan,
  confirmations: -1,
  votebits: 0x0001,
  height: 100,
  time: 1700000000,
  previousblockhash: hash99,
};

export const verboseBlock101Approve: DcrdataVerboseBlock = {
  hash: hash101Approve,
  confirmations: 6,
  votebits: 0x0001,
  height: 101,
  time: 1700000300,
  previousblockhash: hash100,
};

export const verboseBlock101Disapprove: DcrdataVerboseBlock = {
  hash: hash101Disapprove,
  confirmations: 6,
  votebits: 0x0004, // bit 0 cleared -> disapproved even with agenda bit 2 set
  height: 101,
  time: 1700000310,
  previousblockhash: hash100,
};

export const verboseBlock101Orphan: DcrdataVerboseBlock = {
  hash: hash101Orphan,
  confirmations: -1,
  votebits: 0x0001,
  height: 101,
  time: 1700000305,
  previousblockhash: hash100,
};

export const block100Txs: DcrdataBlockTxs = {
  tx: [txId1, txId2],
  stx: ['44'.repeat(32)],
};

export const nativeRegularTx: DcrdataNativeTx = {
  txid: txId1,
  version: 1,
  locktime: 0,
  expiry: 0,
  tree: 0,
  type: 'regular',
  confirmations: 7,
  block: {
    blockhash: hash100,
    blockheight: 100,
    blockindex: 1,
    time: 1700000000,
    blocktime: 1700000000,
  },
  vin: [{ txid: prevTxId, vout: 0, tree: 0, sequence: 0xffffffff }],
  vout: [
    {
      value: 0,
      n: 0,
      version: 0,
      scriptPubKey: { hex: '6a04deadbeef', type: 'nulldata' },
    },
    {
      value: 0.25,
      n: 1,
      version: 0,
      scriptPubKey: { hex: lockScriptHex, type: 'pubkeyhash' },
    },
  ],
};

export const insightUtxos: Array<InsightUtxo> = [
  {
    address: lockAddress,
    txid: txId2,
    vout: 0,
    scriptPubKey: lockScriptHex,
    amount: 1,
    satoshis: 100_000_000,
    height: 99,
    confirmations: 3,
  },
  {
    address: lockAddress,
    txid: txId1,
    vout: 1,
    scriptPubKey: lockScriptHex,
    amount: 0.25,
    satoshis: 25_000_000,
    height: 100,
    confirmations: 2,
  },
  // Unvoted tip UTXO (confirmations === 1) must be excluded!
  {
    address: lockAddress,
    txid: '99'.repeat(32),
    vout: 0,
    scriptPubKey: lockScriptHex,
    amount: 5,
    satoshis: 500_000_000,
    height: 101,
    confirmations: 1,
  },
  // Different scriptPubKey must be excluded
  {
    address: lockAddress,
    txid: '88'.repeat(32),
    vout: 0,
    scriptPubKey: otherScriptHex,
    amount: 2,
    satoshis: 200_000_000,
    height: 98,
    confirmations: 5,
  },
];

export const insightTxUnspent: InsightTx = {
  txid: txId1,
  confirmations: 7,
  vout: [
    { value: 0, n: 0, spentTxId: null },
    { value: 0.25, n: 1, spentTxId: null },
  ],
};

export const insightTxSpent: InsightTx = {
  txid: txId1,
  confirmations: 7,
  vout: [
    { value: 0, n: 0, spentTxId: null },
    { value: 0.25, n: 1, spentTxId: 'aa'.repeat(32) },
  ],
};
