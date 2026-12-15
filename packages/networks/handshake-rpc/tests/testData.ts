export const lockAddress = 'hs1qlhlqd2lvdft9alekqndnplfsq6dj723hmfyt8l';

export const blockHeight = 150000;
export const blockHash =
  '00000000000019cdc26c9e74e6dbdf6e0e14e8bec85c2b9bf40e7d49b6b48f1e';

export const chainInfo = {
  chain: 'main',
  blocks: 150000,
  headers: 150000,
  bestblockhash:
    '00000000000019cdc26c9e74e6dbdf6e0e14e8bec85c2b9bf40e7d49b6b48f1e',
  treeroot: '0000000000000000000000000000000000000000000000000000000000000000',
  difficulty: 1234567.89,
  mediantime: 1706930825,
  verificationprogress: 0.999999,
  chainwork: '000000000000000000000000000000000000000000000001234567890abcdef0',
  pruned: false,
  softforks: {},
  deflationary: false,
  pruneheight: null,
};

export const blockSummary = {
  hash: '00000000000019cdc26c9e74e6dbdf6e0e14e8bec85c2b9bf40e7d49b6b48f1e',
  height: 150000,
  time: 1706930825,
  previousblockhash:
    '000000000000000000000cde53a239563c5a947d325c526bf140c7663b989b56',
  tx: [
    '0dbf4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53f3',
    'c5dafd34df589ae06345852ca79b4e8d58a95a90df8a42b5ba930c14926f2470',
  ],
  confirmations: 49,
  difficulty: 1234567.89,
  merkleroot:
    'd2de1afdccbc6dcfbee076cece7b1d2f82b79fb6b630075d203d30b8b63fb259',
  witnessroot: 'a1b2c3d4e5f6071819202122232425262728292a2b2c2d2e2f303132333435',
  treeroot: '0000000000000000000000000000000000000000000000000000000000000000',
  nonce: 149001495,
  size: 1004368,
  weight: 3993334,
  version: 536870912,
  versionHex: '20000000',
  chainwork: '000000000000000000000000000000000000000000000001234567890abcdef0',
  bits: '1a00ffff',
  mediantime: 1706929338,
  nextblockhash:
    '00000000000000000001c5d03a239563c5a947d325c526bf140c7663b989b57',
};

export const blockInfo = {
  hash: '00000000000019cdc26c9e74e6dbdf6e0e14e8bec85c2b9bf40e7d49b6b48f1e',
  parentHash:
    '000000000000000000000cde53a239563c5a947d325c526bf140c7663b989b56',
  height: 150000,
};

export const txIds = [
  '0dbf4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53f3',
  'c5dafd34df589ae06345852ca79b4e8d58a95a90df8a42b5ba930c14926f2470',
];

export const txId =
  '0dbf4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53f3';
export const txBlockHash =
  '00000000000019cdc26c9e74e6dbdf6e0e14e8bec85c2b9bf40e7d49b6b48f1e';

// RPC response for a Handshake transaction (coin-only, covenant type 0)
export const rpcTxResponse = {
  txid: '0dbf4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53f3',
  hash: '0dbf4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53f3',
  version: 0,
  size: 415,
  vsize: 415,
  weight: 1660,
  locktime: 0,
  vin: [
    {
      txid: 'c5dafd34df589ae06345852ca79b4e8d58a95a90df8a42b5ba930c14926f2470',
      vout: 1,
      scriptSig: {
        asm: '',
        hex: '',
      },
      txinwitness: [
        '304402205775ecea4b8e18eb78ae18d77d1e239885cea219ddf9a1147c97ee29106fb010022026ec267183493e900b531761cb4423bac4eee07cc630eedf32df90f7171498b101',
        '02487e4741fb829d1a4cc58135868ecf68570348605a7d29417d640b8944a5d002',
      ],
      sequence: 4294967295,
      coinbase: false,
    },
  ],
  vout: [
    {
      value: 0.000294, // 294 dollarydoos (6 decimals for HNS)
      n: 0,
      address: {
        version: 0,
        hash: 'cdc1cde2e417b586bd714f64afc3d7def41b6b15',
        string: 'hs1qehqumchyz76cd0t3faj2ls7hmm6pkec45h4l9c',
      },
      covenant: {
        type: 0, // NONE = coin transaction
        action: 'NONE',
        items: [],
      },
    },
    {
      value: 17.556669, // 17556669 dollarydoos
      n: 1,
      address: {
        version: 0,
        hash: '45d7a5c4458e1b989a01c8e1dd5907febaea6f5b',
        string: 'hs1pght6t3z93cde3xspersa6kg8l6aw5m6m77r3hd',
      },
      covenant: {
        type: 0, // NONE = coin transaction
        action: 'NONE',
        items: [],
      },
    },
  ],
  hex: '00000000010170246f92140c93bab5428adf905aa9588d4e9ba72c854563e09a58df34fdda...',
  blockhash: '00000000000019cdc26c9e74e6dbdf6e0e14e8bec85c2b9bf40e7d49b6b48f1e',
  confirmations: 49,
  time: 1709554372,
  blocktime: 1709554372,
};

// Transaction with non-zero covenant output
export const rpcTxWithNonZeroCovenant = {
  txid: 'aaaa4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53aa',
  hash: 'aaaa4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53aa',
  version: 0,
  size: 415,
  vsize: 415,
  weight: 1660,
  locktime: 0,
  vin: [
    {
      txid: 'c5dafd34df589ae06345852ca79b4e8d58a95a90df8a42b5ba930c14926f2470',
      vout: 0,
      scriptSig: {
        asm: '',
        hex: '',
      },
      txinwitness: [],
      sequence: 4294967295,
      coinbase: false,
    },
  ],
  vout: [
    {
      value: 0.0001, // Coin output
      n: 0,
      address: {
        version: 0,
        hash: 'cdc1cde2e417b586bd714f64afc3d7def41b6b15',
        string: 'hs1qehqumchyz76cd0t3faj2ls7hmm6pkec45h4l9c',
      },
      covenant: {
        type: 0, // NONE
        action: 'NONE',
        items: [],
      },
    },
    {
      value: 0.0, // Non-coin covenant output
      n: 1,
      address: {
        version: 0,
        hash: '45d7a5c4458e1b989a01c8e1dd5907febaea6f5b',
        string: 'hs1pght6t3z93cde3xspersa6kg8l6aw5m6m77r3hd',
      },
      covenant: {
        type: 2, // OPEN (example non-zero covenant)
        action: 'OPEN',
        items: ['6e616d65', '00000001'],
      },
    },
  ],
  blockhash: '00000000000019cdc26c9e74e6dbdf6e0e14e8bec85c2b9bf40e7d49b6b48f1e',
  confirmations: 10,
  time: 1709554372,
  blocktime: 1709554372,
};

export const txConfirmation = 49; // the `confirmations` the node reports for the tx

// Expected HandshakeTx format (after conversion)
export const handshakeTx = {
  id: '0dbf4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53f3',
  inputs: [
    {
      txId: 'c5dafd34df589ae06345852ca79b4e8d58a95a90df8a42b5ba930c14926f2470',
      index: 1,
    },
  ],
  outputs: [
    {
      value: 294n,
      address: {
        version: 0,
        hash: 'cdc1cde2e417b586bd714f64afc3d7def41b6b15',
        string: 'hs1qehqumchyz76cd0t3faj2ls7hmm6pkec45h4l9c',
      },
      covenant: {
        action: 'NONE',
        items: [],
        type: 0,
      },
    },
    {
      value: 17556669n,
      address: {
        version: 0,
        hash: '45d7a5c4458e1b989a01c8e1dd5907febaea6f5b',
        string: 'hs1pght6t3z93cde3xspersa6kg8l6aw5m6m77r3hd',
      },
      covenant: {
        action: 'NONE',
        items: [],
        type: 0,
      },
    },
  ],
};

// Expected HandshakeTx with non-zero covenant preserved
export const handshakeTxWithNonZeroCovenant = {
  id: 'aaaa4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53aa',
  inputs: [
    {
      txId: 'c5dafd34df589ae06345852ca79b4e8d58a95a90df8a42b5ba930c14926f2470',
      index: 0,
    },
  ],
  outputs: [
    {
      value: 100n, // 0.0001 HNS = 100 dollarydoos
      address: {
        version: 0,
        hash: 'cdc1cde2e417b586bd714f64afc3d7def41b6b15',
        string: 'hs1qehqumchyz76cd0t3faj2ls7hmm6pkec45h4l9c',
      },
      covenant: {
        action: 'NONE',
        items: [],
        type: 0,
      },
    },
    {
      value: 0n,
      address: {
        version: 0,
        hash: '45d7a5c4458e1b989a01c8e1dd5907febaea6f5b',
        string: 'hs1pght6t3z93cde3xspersa6kg8l6aw5m6m77r3hd',
      },
      covenant: {
        action: 'OPEN',
        items: ['6e616d65', '00000001'],
        type: 2,
      },
    },
  ],
};

// Unconfirmed transaction
export const unconfirmedRpcTxResponse = {
  ...rpcTxResponse,
  txid: '5f753368e7eeaa3e8629ce3f826fe8dfac1fd628ccd6651c87fe2ead18fd8249',
  blockhash: undefined,
  confirmations: 0,
};

// gettxout response (for unspent box)
export const getTxOutResponse = {
  bestblock: '00000000000019cdc26c9e74e6dbdf6e0e14e8bec85c2b9bf40e7d49b6b48f1e',
  confirmations: 100,
  value: 0.000294,
  address: {
    version: 0,
    hash: 'cdc1cde2e417b586bd714f64afc3d7def41b6b15',
    string: 'hs1qehqumchyz76cd0t3faj2ls7hmm6pkec45h4l9c',
  },
  covenant: {
    type: 0, // NONE = coin
    action: 'NONE',
    items: [],
  },
  coinbase: false,
};

// gettxout response for non-zero covenant (still unspent)
export const getTxOutResponseWithNonZeroCovenant = {
  ...getTxOutResponse,
  covenant: {
    type: 2, // OPEN
    action: 'OPEN',
    items: ['6e616d65'],
  },
};

export const utxo = {
  txId: '0dbf4436b3493c08b85f11755f672f2b40beddb8f2b65c6bb1e68074c85b53f3',
  index: 0,
  value: 294n,
};

// estimatefee response - returns just the fee rate (HNS per KB)
export const estimateFeeResponse = 0.001024; // 0.001024 HNS/KB = 1024 dollarydoos/KB

export const targetFeeEstimation = 1.024; // 1024 / 1000 = 1.024 dollarydoo per vB

// a node estimating just below the relay minimum, as public hsd nodes do
export const belowMinimumEstimateFeeResponse = 0.000999; // 999 dollarydoos/kB
export const minimumFeeEstimation = 1; // clamped up to the relay minimum

// hsd reports an unknown transaction as a misc error
export const txNotFoundRpcError = {
  code: -1,
  message: 'Transaction not found.',
};

// `/coin/address` response
//
// hsd reports these values in dollarydoos (unlike the RPC, which reports HNS),
// merges in mempool coins with a height of -1, and includes name covenants
export const addressCoins = [
  {
    version: 0,
    height: 149900,
    value: 600, // 600 dollarydoos
    address: lockAddress,
    covenant: {
      type: 0, // NONE = coin
      action: 'NONE',
      items: [],
    },
    coinbase: false,
    hash: '7c53537a189f91e74a4a9c56f1655827ac358187573bd644b1e974ebef374a5c',
    index: 0,
  },
  {
    version: 0,
    height: 149950,
    value: 10000000, // 10 HNS, locked in a name covenant, not spendable
    address: lockAddress,
    covenant: {
      type: 2, // OPEN = name operation
      action: 'OPEN',
      items: ['6e616d65', '00000001'],
    },
    coinbase: false,
    hash: 'bbbb42b9daebc8e9df6dc50a909fbdc18b750411694750ac87d8ada11dfedbbbb',
    index: 1,
  },
  {
    version: 0,
    height: -1, // still in the mempool
    value: 5000000,
    address: lockAddress,
    covenant: {
      type: 0, // NONE = coin
      action: 'NONE',
      items: [],
    },
    coinbase: false,
    hash: 'cccc42b9daebc8e9df6dc50a909fbdc18b750411694750ac87d8ada11dfedcccc',
    index: 0,
  },
  {
    version: 0,
    height: 149990,
    value: 29989144, // 29989144 dollarydoos
    address: lockAddress,
    covenant: {
      type: 0, // NONE = coin
      action: 'NONE',
      items: [],
    },
    coinbase: false,
    hash: 'ac7b42b9daebc8e9df6dc50a909fbdc18b750411694750ac87d8ada11dfed3ba',
    index: 2,
  },
];

// only the confirmed, covenant-free coins of `addressCoins`
export const addressUtxos = [
  {
    txId: '7c53537a189f91e74a4a9c56f1655827ac358187573bd644b1e974ebef374a5c',
    index: 0,
    value: 600n,
  },
  {
    txId: 'ac7b42b9daebc8e9df6dc50a909fbdc18b750411694750ac87d8ada11dfed3ba',
    index: 2,
    value: 29989144n,
  },
];

// `/tx/:hash` response for the mempool coin of `addressCoins`, without outputs
export const partialMempoolPaymentTx = {
  hash: 'cccc42b9daebc8e9df6dc50a909fbdc18b750411694750ac87d8ada11dfedcccc',
  height: -1,
  inputs: [
    {
      prevout: {
        hash: 'dddd42b9daebc8e9df6dc50a909fbdc18b750411694750ac87d8ada11dfedddd',
        index: 1,
      },
      coin: {
        version: 0,
        height: 149980,
        value: 8000000,
        address: lockAddress,
        covenant: {
          type: 0,
          action: 'NONE',
          items: [],
        },
        coinbase: false,
      },
    },
  ],
};

export const addressBalance = 37989744n; // 600 + 29989144 + 8000000

// `addressCoins` plus a coin of a version 1 address with the same hash
export const addressCoinsWithOtherVersion = [
  ...addressCoins,
  {
    version: 0,
    height: 149995,
    value: 50000000,
    address: 'hs1plhlqd2lvdft9alekqndnplfsq6dj723hshnq25',
    covenant: {
      type: 0,
      action: 'NONE',
      items: [],
    },
    coinbase: false,
    hash: 'eeee42b9daebc8e9df6dc50a909fbdc18b750411694750ac87d8ada11dfedeee',
    index: 0,
  },
];

export const otherAddress = 'hs1qehqumchyz76cd0t3faj2ls7hmm6pkec45h4l9c';

// `/coin/address` response while two chained transactions are in the mempool
export const chainedMempoolCoins = [
  {
    version: 0,
    height: -1,
    value: 2000000,
    address: lockAddress,
    covenant: {
      type: 0,
      action: 'NONE',
      items: [],
    },
    coinbase: false,
    hash: '2222b2f5a1d7c3e0f4a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f70812222',
    index: 1,
  },
];

// `/tx/:hash` responses for the chained transactions, without outputs
export const partialChainedMempoolTx2 = {
  hash: '2222b2f5a1d7c3e0f4a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f70812222',
  height: -1,
  inputs: [
    {
      prevout: {
        hash: '1111b2f5a1d7c3e0f4a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f70811111',
        index: 1,
      },
      coin: {
        version: 0,
        height: -1,
        value: 6000000,
        address: lockAddress,
        covenant: {
          type: 0,
          action: 'NONE',
          items: [],
        },
        coinbase: false,
      },
    },
  ],
};

export const partialChainedMempoolTx1 = {
  hash: '1111b2f5a1d7c3e0f4a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f70811111',
  height: -1,
  inputs: [
    {
      prevout: {
        hash: 'aaaab2f5a1d7c3e0f4a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f7081aaaa',
        index: 0,
      },
      coin: {
        version: 0,
        height: 149970,
        value: 9000000,
        address: lockAddress,
        covenant: {
          type: 0,
          action: 'NONE',
          items: [],
        },
        coinbase: false,
      },
    },
    {
      prevout: {
        hash: 'eeeeb2f5a1d7c3e0f4a6b8c9d0e1f2a3b4c5d6e7f8091a2b3c4d5e6f7081eeee',
        index: 3,
      },
      coin: {
        version: 0,
        height: 149960,
        value: 4000000,
        address: otherAddress,
        covenant: {
          type: 0,
          action: 'NONE',
          items: [],
        },
        coinbase: false,
      },
    },
  ],
};

export const chainedMempoolBalance = 9000000n;

// the transactions above after being mined in one block since the height was fetched
export const minedHeight = 150001;
export const partialMinedPaymentTx = {
  ...partialMempoolPaymentTx,
  height: minedHeight,
};
export const partialMinedChainedTx2 = {
  ...partialChainedMempoolTx2,
  height: minedHeight,
  inputs: partialChainedMempoolTx2.inputs.map((input) => ({
    ...input,
    coin: { ...input.coin, height: minedHeight },
  })),
};
export const partialMinedChainedTx1 = {
  ...partialChainedMempoolTx1,
  height: minedHeight,
};

// the change of `partialMinedChainedTx2`, confirmed after the height was fetched
export const minedChainedCoins = chainedMempoolCoins.map((coin) => ({
  ...coin,
  height: minedHeight,
}));

// `partialChainedMempoolTx2` still in the mempool after its parent got mined
export const partialChainedMempoolTx2WithMinedParent = {
  ...partialMinedChainedTx2,
  height: -1,
};
