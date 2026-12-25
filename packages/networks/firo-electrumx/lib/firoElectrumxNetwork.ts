import { Psbt } from 'bitcoinjs-lib';

import { AbstractLogger } from '@rosen-bridge/abstract-logger';
import { ElectrumXSocket, TimeoutError } from '@rosen-bridge/firo-scanner';
import {
  BlockInfo,
  BoxStatus,
  FailedError,
  NetworkError,
  UnexpectedApiError,
} from '@rosen-chains/abstract-chain';
import { AbstractFiroNetwork, FiroTx, FiroUtxo } from '@rosen-chains/firo';

import {
  addressToScripthash,
  firoAmountToSatoshi,
  parseBlockHeader,
  parseTransactionHex,
  scriptPubKeyToScripthash,
} from './parsers';
import {
  BlockchainHeaderSubscribeResult,
  FiroBalanceResponse,
  FiroHistoryEntry,
  FiroUnspentOutput,
  FiroVerboseTransaction,
} from './types';

class FiroElectrumXNetwork extends AbstractFiroNetwork {
  protected client: ElectrumXSocket;

  /**
   * Creates a Firo ElectrumX network provider.
   * @param host ElectrumX host
   * @param port ElectrumX port
   * @param reconnectDelay socket reconnect delay in seconds
   * @param timeout socket timeout in seconds
   * @param useTls whether to connect using TLS
   * @param logger network logger
   */
  constructor(
    host: string,
    port: number,
    reconnectDelay?: number,
    timeout?: number,
    useTls?: boolean,
    logger?: AbstractLogger,
  ) {
    super(logger);
    this.client = new ElectrumXSocket(
      host,
      port,
      reconnectDelay,
      timeout,
      logger?.child('electrumXSocket'),
      useTls,
    );
    this.client.setupSocket();
  }

  /**
   * Fetches the current Firo block height from ElectrumX.
   * @returns current chain height
   */
  getHeight = async (): Promise<number> => {
    try {
      const result =
        await this.client.sendRequest<BlockchainHeaderSubscribeResult>(
          'blockchain.headers.subscribe',
          [],
        );
      return result.height;
    } catch (e) {
      throw this.wrapError(
        'Failed to fetch current height from Firo ElectrumX',
        e,
      );
    }
  };

  /**
   * Fetches transaction ids included in a block.
   * @param blockId block hash
   * @returns transaction ids in the requested block
   */
  getBlockTransactionIds = async (blockId: string): Promise<Array<string>> => {
    try {
      const height = await this.resolveHeight(blockId);
      const result = await this.client.sendRequest<Array<string>>(
        'blockchain.block.txids',
        [height],
      );
      return result;
    } catch (e) {
      throw this.wrapError(
        `Failed to get block [${blockId}] transaction ids from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Fetches block hash, parent hash and height for a block.
   * @param blockId block hash
   * @returns block info
   */
  getBlockInfo = async (blockId: string): Promise<BlockInfo> => {
    try {
      const height = await this.resolveHeight(blockId);
      const headerHex = await this.client.sendRequest<string>(
        'blockchain.block.header',
        [height],
      );
      const blockInfo = {
        ...parseBlockHeader(headerHex),
        height,
      };

      this.logger.debug(
        `Fetched and parsed block [${blockId}] at height [${height}] ` +
          `with hash [${blockInfo.hash}] and parent [${blockInfo.parentHash}]`,
      );

      return blockInfo;
    } catch (e) {
      throw this.wrapError(
        `Failed to get block [${blockId}] info from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Fetches and parses a Firo transaction.
   * @param transactionId transaction id
   * @param blockId expected block hash, or empty string to skip the block check
   * @returns parsed Firo transaction
   */
  getTransaction = async (
    transactionId: string,
    blockId: string,
  ): Promise<FiroTx> => {
    try {
      const tx = await this.client.sendRequest<FiroVerboseTransaction>(
        'blockchain.transaction.get',
        [transactionId, true],
      );
      if (!tx.hex) {
        throw new UnexpectedApiError(
          `Transaction [${transactionId}] has no raw hex`,
        );
      }
      if (blockId !== '' && tx.blockhash !== blockId) {
        throw new UnexpectedApiError(
          `Tx [${transactionId}] doesn't belong to block [${blockId}]`,
        );
      }

      return { id: transactionId, ...parseTransactionHex(tx.hex) };
    } catch (e) {
      if (this.isNotFoundError(e)) {
        throw new FailedError(`Transaction [${transactionId}] is not found`);
      }
      throw this.wrapError(
        `Failed to get transaction [${transactionId}] from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Broadcasts a signed Firo transaction.
   * @param transaction signed payment transaction
   */
  submitTransaction = async (transaction: Psbt): Promise<void> => {
    const txHex = transaction.extractTransaction(true).toHex();
    try {
      const result = await this.client.sendRequest<string>(
        'blockchain.transaction.broadcast',
        [txHex],
      );
      this.logger.debug(`Submitted transaction. Result: ${result}`);
    } catch (e) {
      throw this.wrapError('Failed to submit transaction to Firo ElectrumX', e);
    }
  };

  /**
   * Returns mempool transactions.
   * @returns empty list because this provider does not expose full mempool parsing
   */
  getMempoolTransactions = async (): Promise<Array<FiroTx>> => {
    return [];
  };

  /**
   * Rejects token detail requests because Firo only supports the native token here.
   * @param tokenId token id
   */
  getTokenDetail = async (tokenId: string) => {
    throw new Error(
      `Firo network does not support token [${tokenId}]. ` +
        'Only native token is supported.',
    );
  };

  /**
   * Fetches the native Firo balance for an address.
   * @param address Firo address
   * @returns native token balance and an empty token list
   */
  getAddressAssets = async (
    address: string,
  ): Promise<{
    nativeToken: bigint;
    tokens: Array<{ id: string; value: bigint }>;
  }> => {
    try {
      const scripthash = addressToScripthash(address);
      const result = await this.client.sendRequest<FiroBalanceResponse>(
        'blockchain.scripthash.get_balance',
        [scripthash],
      );
      return {
        nativeToken: BigInt(result.confirmed),
        tokens: [],
      };
    } catch (e) {
      throw this.wrapError(
        `Failed to get address assets for [${address}] from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Fetches UTXOs for an address as of mined blocks (mempool is excluded)
   * and applies offset/limit pagination.
   * @param address Firo address
   * @param offset number of UTXOs to skip
   * @param limit maximum number of UTXOs to return
   * @returns paginated Firo UTXOs
   */
  getAddressBoxes = async (
    address: string,
    offset: number,
    limit: number,
  ): Promise<Array<FiroUtxo>> => {
    try {
      const scripthash = addressToScripthash(address);
      const utxos = await this.client.sendRequest<Array<FiroUnspentOutput>>(
        'blockchain.scripthash.listunspent',
        [scripthash, false], // scripthash, include_mempool
      );

      const firoUtxos = utxos.slice(offset, offset + limit).map((utxo) => ({
        txId: utxo.tx_hash,
        index: utxo.tx_pos,
        value: BigInt(utxo.value),
      }));

      this.logger.debug(
        `Address [${address}] has ${utxos.length} UTXOs, ` +
          `returning ${firoUtxos.length} after pagination`,
      );
      return firoUtxos;
    } catch (e) {
      throw this.wrapError(
        `Failed to get address boxes for [${address}] from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * gets the status of a box in mined blocks (mempool is excluded)
   * Note: an output of a mempool transaction is unspent, since it cannot be
   * spent in a mined block yet
   * @param boxId the box id in txId.index format
   * @returns the box status
   */
  getBoxStatus = async (boxId: string): Promise<BoxStatus> => {
    const [txId, outputIndexStr] = boxId.split('.');
    const outputIndex = parseInt(outputIndexStr, 10);

    try {
      const verboseTx = await this.client.sendRequest<FiroVerboseTransaction>(
        'blockchain.transaction.get',
        [txId, true],
      );
      if (!verboseTx.hex) {
        throw new UnexpectedApiError(`Transaction [${txId}] has no raw hex`);
      }
      const tx = parseTransactionHex(verboseTx.hex);

      if (
        Number.isNaN(outputIndex) ||
        outputIndex < 0 ||
        outputIndex >= tx.outputs.length
      ) {
        this.logger.debug(
          `box [${boxId}] is invalid: Transaction [${txId}] doesn't have index [${outputIndex}]`,
        );
        return BoxStatus.Invalid;
      }

      if ((verboseTx.confirmations ?? 0) <= 0) {
        // a transaction of an orphaned block has no confirmations but has a blockhash
        if (verboseTx.blockhash) {
          this.logger.debug(
            `box [${boxId}] is not found: Transaction [${txId}] is in an orphaned block`,
          );
          return BoxStatus.NotFound;
        }
        // an output of a mempool transaction cannot be spent in a mined block yet
        this.logger.debug(
          `box [${boxId}] is unspent: Transaction [${txId}] is in mempool`,
        );
        return BoxStatus.Unspent;
      }

      const scriptPubKey = tx.outputs[outputIndex]!.scriptPubKey;
      const scripthash = scriptPubKeyToScripthash(scriptPubKey);

      const unspent = await this.client.sendRequest<
        Array<Pick<FiroUnspentOutput, 'tx_hash' | 'tx_pos'>>
      >(
        'blockchain.scripthash.listunspent',
        [scripthash, false], // scripthash, include_mempool
      );

      const isUnspent = unspent.some(
        (utxo) => utxo.tx_hash === txId && utxo.tx_pos === outputIndex,
      );
      if (isUnspent) {
        this.logger.debug(`box [${boxId}] is unspent`);
        return BoxStatus.Unspent;
      }
      this.logger.debug(`box [${boxId}] is spent`);
      return BoxStatus.Spent;
    } catch (e: unknown) {
      if (this.isNotFoundError(e)) {
        this.logger.debug(`Transaction [${txId}] is not found`);
        return BoxStatus.NotFound;
      }
      throw this.wrapError(
        `Failed to get status of box [${boxId}] from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Fetches a single Firo UTXO by box id.
   * @param boxId box id in txId.index format
   * @returns UTXO data
   */
  getUtxo = async (boxId: string): Promise<FiroUtxo> => {
    const [txId, outputIndexStr] = boxId.split('.');
    const outputIndex = parseInt(outputIndexStr, 10);

    try {
      const txHex = await this.client.sendRequest<string>(
        'blockchain.transaction.get',
        [txId],
      );
      const tx = parseTransactionHex(txHex);

      if (Number.isNaN(outputIndex) || outputIndex >= tx.outputs.length) {
        throw new FailedError(`UTXO with boxId [${boxId}] not found`);
      }

      return {
        txId,
        index: outputIndex,
        value: tx.outputs[outputIndex]!.value,
      };
    } catch (e) {
      throw this.wrapError(
        `Failed to get UTXO [${boxId}] from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Estimates the Firo fee ratio in satoshis per byte.
   *
   * The ElectrumX `estimatefee` result is a decimal FIRO amount per kB. It is
   * converted through an exact decimal string, since multiplying it by 1e8 as a
   * float rounds whole satoshis up (e.g. `1e-5 * 1e8` is `1000.0000000000001`).
   * @returns fee ratio, possibly fractional
   */
  getFeeRatio = async (): Promise<number> => {
    try {
      const feeRate = await this.client.sendRequest<number>(
        'blockchain.estimatefee',
        [6],
      );
      if (feeRate <= 0) {
        this.logger.warn(
          `ElectrumX estimatefee returned ${feeRate}, ` +
            `using fallback 10 sat/byte`,
        );
        return 10;
      }
      const feeSatoshisPerKb = firoAmountToSatoshi(feeRate);
      const feePerByte = Number(feeSatoshisPerKb) / 1000;
      this.logger.debug(`Fee ratio: ${feePerByte} sat/byte`);
      return feePerByte;
    } catch (e) {
      throw this.wrapError('Failed to get fee ratio from Firo ElectrumX', e);
    }
  };

  /**
   * Checks whether a transaction is currently unconfirmed in the mempool.
   * @param txId transaction id
   * @returns true when the transaction has neither confirmations nor a block hash
   */
  isTxInMempool = async (txId: string): Promise<boolean> => {
    try {
      const tx = await this.client.sendRequest<FiroVerboseTransaction>(
        'blockchain.transaction.get',
        [txId, true],
      );
      return (tx.confirmations ?? 0) <= 0 && !tx.blockhash;
    } catch (e) {
      if (this.isNotFoundError(e)) {
        this.logger.debug(`tx [${txId}] is not found`);
        return false;
      }
      throw this.wrapError(
        `Failed to check if tx [${txId}] is in mempool from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Fetches raw transaction hex.
   * @param txId transaction id
   * @returns hex-encoded transaction
   */
  getTransactionHex = async (txId: string): Promise<string> => {
    try {
      const txHex = await this.client.sendRequest<string>(
        'blockchain.transaction.get',
        [txId],
      );
      this.logger.debug(`Fetched transaction hex for txId [${txId}]`);
      return txHex;
    } catch (e) {
      throw this.wrapError(
        `Failed to get transaction hex [${txId}] from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Fetches confirmations for a signed transaction id.
   * @param transactionId signed transaction id
   * @returns confirmation count, or -1 for unconfirmed/not found transactions
   */
  getTxConfirmation = async (transactionId: string): Promise<number> => {
    try {
      const tx = await this.client.sendRequest<FiroVerboseTransaction>(
        'blockchain.transaction.get',
        [transactionId, true],
      );
      const confirmations = tx.confirmations ?? 0;
      if (confirmations <= 0) {
        this.logger.debug(`tx [${transactionId}] has no confirmations`);
        return -1;
      }
      this.logger.debug(
        `tx [${transactionId}] has ${confirmations} confirmations`,
      );
      return confirmations;
    } catch (e) {
      if (this.isNotFoundError(e)) {
        this.logger.debug(`tx [${transactionId}] is not found`);
        return -1;
      }
      throw this.wrapError(
        `Failed to get tx [${transactionId}] confirmation from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Finds a transaction that spends the requested output using ElectrumX history.
   * @param index spent output index
   * @param txId spent transaction id
   * @returns spending transaction when found
   */
  getTransactionSpendingInput = async (
    index: number,
    txId: string,
  ): Promise<FiroTx | undefined> => {
    try {
      const txHex = await this.getTransactionHex(txId);
      const tx = parseTransactionHex(txHex);
      const spentOutput = tx.outputs[index];
      if (spentOutput === undefined) {
        return undefined;
      }

      const history = await this.client.sendRequest<Array<FiroHistoryEntry>>(
        'blockchain.scripthash.get_history',
        [scriptPubKeyToScripthash(spentOutput.scriptPubKey)],
      );

      for (const historyItem of history) {
        if (historyItem.tx_hash === txId) {
          continue;
        }

        const candidate = await this.getTransaction(historyItem.tx_hash, '');
        if (
          candidate.inputs.some(
            (input) => input.txId === txId && input.index === index,
          )
        ) {
          return candidate;
        }
      }

      return undefined;
    } catch (e) {
      throw this.wrapError(
        `Failed to get spending transaction of output [${txId}.${index}] from Firo ElectrumX`,
        e,
      );
    }
  };

  /**
   * Resolves a block hash to its height.
   * @param blockHash block hash
   * @returns block height
   */
  private resolveHeight = async (blockHash: string): Promise<number> => {
    return await this.client.sendRequest<number>('blockchain.block.height', [
      blockHash,
    ]);
  };

  /**
   * Checks whether an ElectrumX response means the target transaction is absent.
   * @param e thrown value
   * @returns true when the error text indicates a missing transaction
   */
  private isNotFoundError = (e: unknown): boolean => {
    const message = this.getErrorMessage(e).toLowerCase();
    return (
      message.includes('no such mempool or blockchain transaction') ||
      message.includes('no such transaction') ||
      message.includes('not found') ||
      message.includes('not exist')
    );
  };

  /**
   * Extracts an error message from unknown thrown values.
   * @param e thrown value
   * @returns readable error text
   */
  private getErrorMessage = (e: unknown): string => {
    if (e instanceof Error) return e.message;
    if (typeof e === 'string') return e;
    if (
      typeof e === 'object' &&
      e !== null &&
      'message' in e &&
      typeof e.message === 'string'
    ) {
      return e.message;
    }
    return 'Unknown error';
  };

  /**
   * Wraps provider and runtime failures into abstract-chain error classes.
   * @param baseMessage contextual failure message
   * @param e thrown value
   * @returns typed error
   */
  private wrapError = (baseMessage: string, e: unknown): Error => {
    if (
      e instanceof FailedError ||
      e instanceof NetworkError ||
      e instanceof UnexpectedApiError
    ) {
      return e;
    }
    if (e instanceof TimeoutError) {
      return new NetworkError(`${baseMessage}: ${e.message}`);
    }
    if (typeof e === 'string') {
      return new UnexpectedApiError(`${baseMessage}: ${e}`);
    }
    if (e instanceof Error) {
      return new UnexpectedApiError(`${baseMessage}: ${e.message}`);
    }
    if (
      typeof e === 'object' &&
      e !== null &&
      ('message' in e || 'code' in e)
    ) {
      return new UnexpectedApiError(
        `${baseMessage}: ${this.getErrorMessage(e)}`,
      );
    }
    return new UnexpectedApiError(`${baseMessage}: Unknown error`);
  };
}

export default FiroElectrumXNetwork;
