import { Transaction } from 'dcr-ts';

import {
  AbstractUtxoChainNetwork,
  TokenDetail,
} from '@rosen-chains/abstract-chain';

import { DecredTx, DecredUtxo } from '../types';

/**
 * Abstract network interface for Decred.
 *
 * Approval-bound bridge-block convention: `blockId` across all methods on this
 * interface identifies the **voting block** B[h + 1] whose `votebits` bit 0
 * approves or disapproves the regular-tree transactions of block B[h].
 */
abstract class AbstractDecredNetwork extends AbstractUtxoChainNetwork<
  DecredTx,
  DecredUtxo
> {
  /**
   * submits a signed Decred transaction to the network
   * @param transaction signed Decred transaction
   */
  abstract submitTransaction: (transaction: Transaction) => Promise<void>;

  /**
   * fetches a UTXO by `{txId}.{index}` box id
   * @param boxId UTXO identifier (`{txId}.{index}`)
   */
  abstract getUtxo: (boxId: string) => Promise<DecredUtxo>;

  /**
   * returns current network fee ratio in atoms per byte
   */
  abstract getFeeRatio: () => Promise<number>;

  /**
   * checks whether a transaction is currently in the mempool
   * @param txId transaction id
   */
  abstract isTxInMempool: (txId: string) => Promise<boolean>;

  /**
   * checks whether an input UTXO is valid for a Guard payment proposal:
   * either vote-approved and unspent on-chain, or an unspent output of a saved signed Guard transaction
   * @param boxId UTXO identifier (`{txId}.{index}`)
   */
  isInputBoxValidForPayment = async (boxId: string): Promise<boolean> => {
    return this.isBoxUnspentAndValid(boxId);
  };

  /**
   * executes `fn` within an optional request-scoped block-metadata cache so multi-step
   * verifications coalesce repeated lookups of the same block hash without cross-tick state
   * @param fn async callback to execute within the cache scope
   */
  withBlockCache = async <T>(fn: () => Promise<T>): Promise<T> => fn();

  /**
   * returns empty list (mempool tx scanning is unused on Decred)
   */
  getMempoolTransactions = async (): Promise<Array<DecredTx>> => {
    return [];
  };

  /**
   * throws because Decred supports only its native DCR coin
   * @param tokenId token identifier
   */
  getTokenDetail = async (tokenId: string): Promise<TokenDetail> => {
    throw new Error(
      `Decred network does not support token [${tokenId}]. Only native token is supported.`,
    );
  };
}

export default AbstractDecredNetwork;
