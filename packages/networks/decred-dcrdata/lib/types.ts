export interface DcrdataVerboseBlock {
  hash: string;
  confirmations: number;
  votebits: number;
  height: number;
  time: number;
  previousblockhash?: string;
  nextblockhash?: string;
}

export interface DcrdataBlockTxs {
  tx: Array<string>;
  stx?: Array<string>;
}

export interface DcrdataNativeTxInput {
  coinbase?: string;
  stakebase?: string;
  treasurybase?: boolean;
  treasuryspend?: string;
  txid?: string;
  vout?: number;
  tree?: number;
  sequence: number;
}

export interface DcrdataNativeTxOutput {
  value: number;
  n: number;
  version: number;
  scriptPubKey: {
    hex: string;
    type?: string;
    addresses?: Array<string>;
    version?: number;
  };
}

export interface DcrdataNativeTx {
  txid: string;
  version: number;
  locktime: number;
  expiry: number;
  tree: number;
  type?: string;
  confirmations?: number;
  block?: {
    blockhash: string;
    blockheight: number;
    blockindex: number;
    time: number;
    blocktime: number;
  };
  vin: Array<DcrdataNativeTxInput>;
  vout: Array<DcrdataNativeTxOutput>;
}

export interface InsightUtxo {
  address: string;
  txid: string;
  vout: number;
  scriptPubKey?: string;
  amount: number;
  satoshis: number;
  height?: number;
  confirmations: number;
}

export interface InsightTxOutput {
  value: number;
  n: number;
  spentTxId?: string | null;
}

export interface InsightTx {
  txid: string;
  confirmations: number;
  vout: Array<InsightTxOutput>;
}

export interface InsightBroadcastResponse {
  txid: string;
}
