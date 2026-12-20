import {
  ChainConfigs,
  PaymentTransactionJsonModel,
} from '@rosen-chains/abstract-chain';

export interface DecredConfigs extends ChainConfigs {
  aggregatedPublicKey: string;
  txFeeSlippage: number;
}

export interface DecredTransactionJsonModel
  extends PaymentTransactionJsonModel {
  inputUtxos: Array<string>;
}

export interface DecredUtxo {
  txId: string;
  index: number;
  value: bigint;
  tree?: number;
  scriptPubKey?: string;
}

export interface DecredTxInput {
  txId: string;
  index: number;
  tree?: number;
}

export interface DecredTxOutput {
  scriptPubKey: string;
  scriptVersion: number;
  value: bigint;
}

export interface DecredTx {
  id: string;
  inputs: Array<DecredTxInput>;
  outputs: Array<DecredTxOutput>;
}
