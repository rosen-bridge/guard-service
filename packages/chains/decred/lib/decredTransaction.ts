import {
  PaymentTransaction,
  TransactionType,
} from '@rosen-chains/abstract-chain';

import { DECRED_CHAIN } from './constants';
import { DecredTransactionJsonModel } from './types';

class DecredTransaction extends PaymentTransaction {
  inputUtxos: Array<string>;

  constructor(
    txId: string,
    eventId: string,
    txBytes: Uint8Array,
    txType: TransactionType,
    inputUtxos: Array<string>,
  ) {
    super(DECRED_CHAIN, txId, eventId, txBytes, txType);
    this.inputUtxos = inputUtxos;
  }

  /**
   * converts json representation of the payment transaction to DecredTransaction
   * @param jsonString serialized JSON string
   */
  static fromJson = (jsonString: string): DecredTransaction => {
    const obj = JSON.parse(jsonString) as DecredTransactionJsonModel;
    const txBuffer = Buffer.from(obj.txBytes, 'hex');
    return new DecredTransaction(
      obj.txId,
      obj.eventId,
      new Uint8Array(txBuffer),
      obj.txType as TransactionType,
      obj.inputUtxos,
    );
  };

  /**
   * converts DecredTransaction to deterministic JSON string
   */
  toJson = (): string => {
    const obj = {
      network: this.network,
      eventId: this.eventId,
      txBytes: this.getTxHexString(),
      txId: this.txId,
      txType: this.txType,
      inputUtxos: this.inputUtxos,
    };
    return JSON.stringify(obj, Object.keys(obj).sort());
  };

  /**
   * returns serialized transaction hex string
   */
  getTxHexString = (): string => {
    return Buffer.from(this.txBytes).toString('hex');
  };
}

export default DecredTransaction;
