import { randomBytes } from 'crypto';
import type { MTX } from 'hsd';

import { AbstractLogger } from '@rosen-bridge/abstract-logger';
import JsonBigInt from '@rosen-bridge/json-bigint';
import {
  AssetBalance,
  BlockInfo,
  BoxStatus,
  FailedError,
  NetworkError,
  UnexpectedApiError,
} from '@rosen-chains/abstract-chain';
import {
  AbstractHandshakeNetwork,
  HandshakeTx,
  HandshakeUtxo,
  CONFIRMATION_TARGET,
} from '@rosen-chains/handshake';
import RateLimitedAxios, {
  Axios as RateLimitedAxiosClass,
} from '@rosen-clients/rate-limited-axios';

import {
  COIN_COVENANT_TYPE,
  FALLBACK_FEE_RATE,
  MEMPOOL_COIN_HEIGHT,
  MINIMUM_FEE_RATIO,
  RPC_MISC_ERROR,
} from './constants';
import { HandshakeRpcError } from './errors';
import {
  HandshakeRpcTransaction,
  HandshakeRpcTxOutput,
  JsonRpcResult,
  HandshakeBlockSummary,
  HandshakeChainInfo,
  RpcAuth,
  HandshakeCoin,
  HandshakeNodeTransaction,
} from './types';

export class HandshakeRpcNetwork extends AbstractHandshakeNetwork {
  protected client: RateLimitedAxiosClass; // Node RPC client (port 12037)

  /**
   * @param url the API base URL
   * @param logger
   * @param auth
   * @param timeout request timeout in seconds
   */
  constructor(
    url: string,
    logger?: AbstractLogger,
    auth?: RpcAuth,
    timeout?: number,
  ) {
    super(logger);

    const headers = { 'Content-Type': 'application/json' };

    // Add API key to headers if provided
    if (auth?.apiKey) {
      Object.assign(headers, { 'x-api-key': auth.apiKey });
    }

    const authConfig =
      auth?.username || auth?.password
        ? {
            auth: {
              username: auth?.username || '',
              password: auth?.password || '',
            },
          }
        : {};

    // Node RPC client for blockchain operations
    this.client = RateLimitedAxios.create({
      baseURL: url,
      timeout: timeout && timeout * 1000,
      headers: headers,
      ...authConfig,
    });
  }

  private generateRandomId = () => randomBytes(32).toString('hex');

  /**
   * Validates that the response ID matches the request ID
   * @param requestId the request ID
   * @param responseId the response ID
   * @throws UnexpectedApiError if IDs don't match
   */
  protected validateResponseId = (
    requestId: string,
    responseId: string,
  ): void => {
    if (responseId !== requestId) {
      throw new UnexpectedApiError(
        `Request and response id are different ['${requestId}' != '${responseId}']`,
      );
    }
  };

  /**
   * calls a JSON-RPC method on the node
   *
   * hsd answers a failed call with HTTP 200 and an `error` object in the body,
   * so the failure has to be read from the response rather than from a rejected
   * request
   * @param method the rpc method name
   * @param params the rpc method params
   * @param baseError prefix of the message of any thrown error
   * @returns the result of the call
   * @throws HandshakeRpcError if the node reports the call as failed
   */
  protected callRpc = async <Result>(
    method: string,
    params: Array<unknown>,
    baseError: string,
  ): Promise<Result> => {
    const requestId = this.generateRandomId();

    let response;
    try {
      response = await this.client.post<JsonRpcResult<Result>>('', {
        jsonrpc: '2.0',
        method: method,
        id: requestId,
        params: params,
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      if (e.response) {
        throw new FailedError(
          baseError + `${JsonBigInt.stringify(e.response.data)}`,
        );
      } else if (e.request) {
        throw new NetworkError(baseError + e.message);
      } else {
        throw new UnexpectedApiError(baseError + e.message);
      }
    }

    this.validateResponseId(requestId, response.data.id);

    const error = response.data.error;
    if (error) {
      throw new HandshakeRpcError(
        error.code,
        baseError + JsonBigInt.stringify(error),
      );
    }

    this.logger?.debug(
      `Requested '${method}' with params ${JsonBigInt.stringify(
        params,
      )}. Response: ${JsonBigInt.stringify(response.data.result)}`,
    );

    return response.data.result;
  };

  /**
   * Converts HNS value to dollarydoos using string manipulation to avoid floating-point issues
   * @param value HNS value as a number
   * @returns dollarydoos as a bigint
   */
  protected convertDollarydoos = (value: number): bigint => {
    const str = value.toString();
    const isNegative = str.startsWith('-');
    const unsigned = isNegative ? str.slice(1) : str;
    let integerPart: string;
    let fractionalPart: string;
    const expIndex = unsigned.search(/[eE]/);
    if (expIndex !== -1) {
      const mantissa = unsigned.slice(0, expIndex);
      const exponent = Number(unsigned.slice(expIndex + 1));
      const [mInt, mFrac = ''] = mantissa.split('.');
      const digits = mInt + mFrac;
      const decimalPos = mInt.length + exponent;
      if (decimalPos <= 0) {
        integerPart = '0';
        fractionalPart = '0'.repeat(-decimalPos) + digits;
      } else if (decimalPos >= digits.length) {
        integerPart = digits + '0'.repeat(decimalPos - digits.length);
        fractionalPart = '';
      } else {
        integerPart = digits.slice(0, decimalPos);
        fractionalPart = digits.slice(decimalPos);
      }
    } else {
      [integerPart, fractionalPart = ''] = unsigned.split('.');
    }
    const paddedFraction = (fractionalPart + '0'.repeat(6)).substring(0, 6);
    const result = BigInt(
      (integerPart === '0' ? '' : integerPart) + paddedFraction,
    );
    return isNegative && result !== 0n ? -result : result;
  };

  /**
   * gets the blockchain height
   * @returns the blockchain height
   */
  getHeight = async (): Promise<number> => {
    const chainInfo = await this.callRpc<HandshakeChainInfo>(
      'getblockchaininfo',
      [],
      `Failed to fetch current height from Handshake RPC: `,
    );

    return chainInfo.blocks;
  };

  /**
   * gets id of all transactions in the given block
   * @param blockId the block id
   * @returns list of the transaction ids in the block
   */
  getBlockTransactionIds = async (blockId: string): Promise<Array<string>> => {
    const blockData = await this.callRpc<HandshakeBlockSummary>(
      'getblock',
      [blockId, true, false],
      `Failed to get block [${blockId}] transaction ids from Handshake RPC: `,
    );

    return blockData.tx;
  };

  /**
   * gets info of the given block
   * @param blockId the block id
   * @returns the block info
   */
  getBlockInfo = async (blockId: string): Promise<BlockInfo> => {
    const blockData = await this.callRpc<HandshakeBlockSummary>(
      'getblock',
      [blockId],
      `Failed to get block [${blockId}] info from Handshake RPC: `,
    );

    return {
      hash: blockData.hash,
      parentHash: blockData.previousblockhash,
      height: blockData.height,
    };
  };

  /**
   * gets a transaction
   * @param transactionId the transaction id
   * @param blockId the block id
   * @returns the transaction
   */
  getTransaction = async (
    transactionId: string,
    blockId: string,
  ): Promise<HandshakeTx> => {
    const tx = await this.callRpc<HandshakeRpcTransaction>(
      'getrawtransaction',
      [transactionId, true],
      `Failed to get transaction [${transactionId}] from Handshake RPC: `,
    );

    // Validate block hash matches
    if (tx.blockhash !== blockId) {
      throw new FailedError(
        `Transaction [${transactionId}] is in block [${tx.blockhash}], not in requested block [${blockId}]`,
      );
    }

    // Transform the RPC transaction to the expected HandshakeTx format
    return {
      id: tx.txid,
      inputs: tx.vin.map((input) => ({
        txId: input.txid,
        index: input.vout,
      })),
      outputs: tx.vout.map((output) => ({
        // RPC reports output values in HNS
        value: this.convertDollarydoos(output.value),
        address: output.address || {
          version: 0,
          hash: '',
          string: '',
        },
        covenant: output.covenant || {
          type: COIN_COVENANT_TYPE,
          action: 'NONE',
          items: [],
        },
      })),
    };
  };

  /**
   * submits a transaction
   * @param transaction the transaction
   */
  submitTransaction = async (transaction: MTX): Promise<void> => {
    // Extract the raw transaction hex
    const txHex = transaction.toRaw().toString('hex');

    await this.callRpc<string>(
      'sendrawtransaction',
      [txHex],
      `Failed to submit transaction to Handshake RPC: `,
    );
  };

  /**
   * gets the status of a box
   * Note: `gettxout` returns null for spent, mempool and unknown outputs, so
   * the transaction itself is requested to distinguish them
   * @param boxId the box id in txId.index format
   * @returns the box status
   */
  getBoxStatus = async (boxId: string): Promise<BoxStatus> => {
    const [txId, outputIndexStr] = boxId.split('.');
    const outputIndex = parseInt(outputIndexStr);
    const baseError = `Failed to get status of box [${boxId}] from Handshake RPC: `;

    const utxo = await this.callRpc<HandshakeRpcTxOutput | null>(
      'gettxout',
      [txId, outputIndex, false], // txid, n, include_mempool
      baseError,
    );
    if (utxo) {
      this.logger.debug(`box [${boxId}] is unspent`);
      return BoxStatus.Unspent;
    }

    let tx: HandshakeRpcTransaction;
    try {
      tx = await this.callRpc<HandshakeRpcTransaction>(
        'getrawtransaction',
        [txId, true],
        baseError,
      );
    } catch (e) {
      // hsd reports an unknown transaction as a misc error, which is also what
      // a node without a transaction index reports for every transaction
      if (e instanceof HandshakeRpcError && e.code === RPC_MISC_ERROR) {
        this.logger.debug(`Transaction [${txId}] is not found: ${e.message}`);
        return BoxStatus.NotFound;
      }
      throw e;
    }

    if (outputIndex >= tx.vout.length) {
      this.logger.debug(
        `box [${boxId}] is invalid: Transaction [${txId}] doesn't have index [${outputIndex}]`,
      );
      return BoxStatus.Invalid;
    }
    // an output of a mempool transaction cannot be spent in a mined block yet
    if (!tx.blockhash) {
      this.logger.debug(
        `box [${boxId}] is unspent: Transaction [${txId}] is in mempool`,
      );
      return BoxStatus.Unspent;
    }
    // a transaction of an orphaned block has no confirmations but has a blockhash
    if ((tx.confirmations ?? 0) <= 0) {
      this.logger.debug(
        `box [${boxId}] is not found: Transaction [${txId}] is in an orphaned block`,
      );
      return BoxStatus.NotFound;
    }
    this.logger.debug(`box [${boxId}] is spent`);
    return BoxStatus.Spent;
  };

  /**
   * gets a utxo
   * @param boxId the box id
   * @returns the utxo
   */
  getUtxo = async (boxId: string): Promise<HandshakeUtxo> => {
    const [txId, outputIndexStr] = boxId.split('.');
    const outputIndex = parseInt(outputIndexStr);

    // Get the transaction to extract the UTXO information
    const tx = await this.callRpc<HandshakeRpcTransaction>(
      'getrawtransaction',
      [txId, true],
      `Failed to get UTXO [${boxId}] from Handshake RPC: `,
    );

    if (!tx || outputIndex >= tx.vout.length) {
      throw new FailedError(`UTXO with boxId [${boxId}] not found`);
    }

    const output = tx.vout[outputIndex];

    if (output.covenant.type !== COIN_COVENANT_TYPE) {
      throw new FailedError(
        `UTXO with boxId [${boxId}] is not a coin output (covenant type: ${output.covenant.type})`,
      );
    }

    return {
      txId: txId,
      index: outputIndex,
      // RPC reports output values in HNS
      value: this.convertDollarydoos(output.value),
    };
  };

  /**
   * gets the fee ratio
   * @returns the fee ratio in dollarydoos/vB
   */
  getFeeRatio = async (): Promise<number> => {
    const feeRate = await this.callRpc<number>(
      'estimatefee',
      [CONFIRMATION_TARGET], // Number of blocks to target for confirmation
      `Failed to get fee ratio from Handshake RPC: `,
    );

    // estimatefee returns -1 if it can't estimate (insufficient historical data)
    const estimatedFeeRate =
      feeRate === -1 || feeRate <= 0 ? FALLBACK_FEE_RATE : feeRate;

    // Convert from HNS/kB (1000 bytes) to dollarydoos/vB.
    const feeDollarydoos = this.convertDollarydoos(estimatedFeeRate);
    const feePerVByte = Number(feeDollarydoos) / 1000;

    // A node may estimate below the relay minimum (e.g. 0.000999 HNS/kB), which
    // would build transactions the network rejects as underpaying
    return Math.max(feePerVByte, MINIMUM_FEE_RATIO);
  };

  /**
   * gets the coins of an address, with the mempool applied
   * @param address the address
   * @returns list of the address coins
   */
  protected getAddressCoins = async (
    address: string,
  ): Promise<Array<HandshakeCoin>> => {
    try {
      const coins = (
        await this.client.get<Array<HandshakeCoin>>(`/coin/address/${address}`)
      ).data;

      this.logger?.debug(
        `Requested '/coin/address' for address [${address}]. Response: ${JsonBigInt.stringify(
          coins,
        )}`,
      );

      return coins.filter((coin) => this.isAddressCoin(coin, address));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get address [${address}] coins from Handshake: `;
      if (e.response) {
        throw new FailedError(
          baseError + JsonBigInt.stringify(e.response.data),
        );
      } else if (e.request) {
        throw new NetworkError(baseError + e.message);
      } else {
        throw new UnexpectedApiError(baseError + e.message);
      }
    }
  };

  /**
   * checks if a coin is a confirmed regular coin output
   * @param coin the coin
   * @returns true if the coin is a confirmed regular coin output
   */
  protected isConfirmedHnsCoin = (
    coin: Pick<HandshakeCoin, 'height' | 'covenant'>,
  ): boolean =>
    coin.covenant.type === COIN_COVENANT_TYPE &&
    coin.height !== MEMPOOL_COIN_HEIGHT;

  /**
   * gets a transaction along with the coins its inputs spend
   * @param transactionId the transaction id
   * @returns the transaction, or undefined if the node does not know it
   */
  protected getNodeTransaction = async (
    transactionId: string,
  ): Promise<HandshakeNodeTransaction | undefined> => {
    try {
      const tx = (
        await this.client.get<HandshakeNodeTransaction>(`/tx/${transactionId}`)
      ).data;

      this.logger?.debug(
        `Requested '/tx' for transaction [${transactionId}]. Response: ${JsonBigInt.stringify(
          tx,
        )}`,
      );

      return tx;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      if (e.response?.status === 404) return undefined;
      const baseError = `Failed to get transaction [${transactionId}] from Handshake: `;
      if (e.response) {
        throw new FailedError(
          baseError + JsonBigInt.stringify(e.response.data),
        );
      } else if (e.request) {
        throw new NetworkError(baseError + e.message);
      } else {
        throw new UnexpectedApiError(baseError + e.message);
      }
    }
  };

  /**
   * checks if a coin was created after a height, i.e. it is in the mempool or
   * was confirmed in a later block
   * @param coin the coin
   * @param height the height
   * @returns true if the coin was created after the height
   */
  protected isCreatedAfter = (
    coin: Pick<HandshakeCoin, 'height'>,
    height: number,
  ): boolean => coin.height === MEMPOOL_COIN_HEIGHT || coin.height > height;

  /**
   * checks if a coin belongs to an address, ignoring case
   * @param coin the coin
   * @param address the address
   * @returns true if the coin belongs to the address
   */
  protected isAddressCoin = (
    coin: Pick<HandshakeCoin, 'address'>,
    address: string,
  ): boolean => coin.address.toLowerCase() === address.toLowerCase();

  /**
   * gets the coins of an address confirmed at a height and spent since then,
   * found by walking back from the address coins created after the height
   *
   * coins spent by a transaction that pays nothing back to the address can not
   * be reached and are left out; guard transactions always pay their change
   * back to the lock address
   * @param address the address
   * @param height the height
   * @param newerCoins the address coins created after the height
   * @returns list of the coins confirmed at the height and spent since then
   * @throws FailedError if a transaction was dropped from the mempool after the coins were fetched
   */
  protected getCoinsSpentSince = async (
    address: string,
    height: number,
    newerCoins: Array<HandshakeCoin>,
  ): Promise<Array<HandshakeCoin>> => {
    const spentCoins = new Map<string, HandshakeCoin>();
    const visitedTxIds = new Set<string>();
    let txIds = new Set(newerCoins.map((coin) => coin.hash));

    while (txIds.size > 0) {
      const parentTxIds = new Set<string>();
      for (const txId of txIds) {
        visitedTxIds.add(txId);
        const tx = await this.getNodeTransaction(txId);
        if (!tx)
          throw new FailedError(
            `Transaction [${txId}] was dropped from the mempool while getting address [${address}] assets`,
          );

        for (const input of tx.inputs) {
          const coin = input.coin;
          if (!coin || !this.isAddressCoin(coin, address)) continue;

          if (this.isCreatedAfter(coin, height))
            parentTxIds.add(input.prevout.hash);
          else if (this.isConfirmedHnsCoin(coin))
            spentCoins.set(`${input.prevout.hash}.${input.prevout.index}`, {
              ...coin,
              hash: input.prevout.hash,
              index: input.prevout.index,
            });
        }
      }
      txIds = new Set(
        [...parentTxIds].filter((txId) => !visitedTxIds.has(txId)),
      );
    }

    return Array.from(spentCoins.values());
  };

  /**
   * gets the amount of each asset in an address, as confirmed at the current height
   * @param address the address
   * @returns an object containing the amount of each asset
   */
  getAddressAssets = async (address: string): Promise<AssetBalance> => {
    // fetched before the coins, so coins confirmed after it can be told apart
    const height = await this.getHeight();
    const coins = await this.getAddressCoins(address);
    const spentCoins = await this.getCoinsSpentSince(
      address,
      height,
      coins.filter((coin) => this.isCreatedAfter(coin, height)),
    );

    // the `/coin/address` endpoint already reports values in dollarydoos
    const totalBalance = coins
      .filter(
        (coin) =>
          this.isConfirmedHnsCoin(coin) && !this.isCreatedAfter(coin, height),
      )
      .concat(spentCoins)
      .reduce((sum, coin) => sum + BigInt(coin.value), 0n);

    return {
      nativeToken: totalBalance,
      tokens: [],
    };
  };

  /**
   * gets confirmed and unspent boxes of an address
   * @param address the address
   * @param offset the offset for pagination
   * @param limit the limit for pagination
   * @returns list of boxes
   */
  getAddressBoxes = async (
    address: string,
    offset: number,
    limit: number,
  ): Promise<Array<HandshakeUtxo>> => {
    const coins = (await this.getAddressCoins(address)).filter(
      this.isConfirmedHnsCoin,
    );

    // the `/coin/address` endpoint already reports values in dollarydoos
    const boxes: HandshakeUtxo[] = coins.map((coin) => ({
      txId: coin.hash,
      index: coin.index,
      value: BigInt(coin.value),
    }));

    return boxes.slice(offset, offset + limit);
  };

  /**
   * gets id of transactions in mempool
   * @returns list of transaction ids in mempool
   */
  getMempoolTxIds = async (): Promise<Array<string>> => {
    const txIds = await this.callRpc<Array<string>>(
      'getrawmempool',
      [false], // verbose = false, just return tx ids
      `Failed to get mempool tx ids from Handshake RPC: `,
    );

    return txIds;
  };

  /**
   * gets the confirmation of a transaction
   * @param transactionId the transaction id
   * @returns the number of confirmations, or -1 if the transaction is unknown
   * or still unconfirmed
   */
  getTxConfirmation = async (transactionId: string): Promise<number> => {
    let tx: HandshakeRpcTransaction;
    try {
      tx = await this.callRpc<HandshakeRpcTransaction>(
        'getrawtransaction',
        [transactionId, true],
        `Failed to get tx confirmation for [${transactionId}] from Handshake RPC: `,
      );
    } catch (e) {
      // hsd reports an unknown transaction as a misc error, which is also what
      // a node without a transaction index reports for every transaction
      if (e instanceof HandshakeRpcError && e.code === RPC_MISC_ERROR) {
        this.logger?.debug(
          `Transaction [${transactionId}] is unknown to the node: ${e.message}`,
        );
        return -1;
      }
      throw e;
    }

    // hsd reports no block hash and zero confirmations while the tx is in the mempool
    if (!tx.blockhash) return -1;

    return tx.confirmations ?? -1;
  };
}
