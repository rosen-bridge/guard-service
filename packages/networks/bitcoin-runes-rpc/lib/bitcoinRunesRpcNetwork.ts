import { Psbt } from 'bitcoinjs-lib';
import { randomBytes } from 'crypto';

import { AbstractLogger } from '@rosen-bridge/abstract-logger';
import JsonBigInt from '@rosen-bridge/json-bigint';
import {
  AssetBalance,
  BlockInfo,
  BoxStatus,
  FailedError,
  ImpossibleBehavior,
  NetworkError,
  TokenDetail,
  UnexpectedApiError,
} from '@rosen-chains/abstract-chain';
import {
  AbstractBitcoinRunesNetwork,
  BitcoinRunesAssets,
  BitcoinRunesTx,
  BitcoinRunesUtxo,
  CONFIRMATION_TARGET,
} from '@rosen-chains/bitcoin-runes';
import RateLimitedAxios, {
  Axios as RateLimitedAxiosClass,
} from '@rosen-clients/rate-limited-axios';

import {
  JsonRpcResult,
  BitcoinRpcChainInfo,
  BitcoinRpcTransaction,
  BitcoinRpcBlockSummary,
  BitcoinRpcUtxo,
  BitcoinRpcFeeRate,
  BitcoinRpcMempoolEntry,
  UnisatResponse,
  UnisatAddressBalance,
  UnisatAddressRunesBalance,
  UnisatRunesDetail,
  UnisatTxRunes,
  UnisatAddressRunesUtxos,
  UnisatAddressBtcUtxos,
  UnisatRunesInfo,
  RpcConfig,
  UnisatConfig,
  UnisatBoxDetail,
} from './types';

export class BitcoinRunesRpcNetwork extends AbstractBitcoinRunesNetwork {
  protected rpcClient: RateLimitedAxiosClass;
  protected unisatClient: RateLimitedAxiosClass;
  protected readonly PAGE_SIZE = 500;

  constructor(
    rpcConfig: RpcConfig,
    unisatConfig: UnisatConfig,
    logger?: AbstractLogger,
  ) {
    super(logger);

    // init Bitcoin RPC client
    const rpcHeaders = { 'Content-Type': 'application/json' };
    // Add API key to headers if provided
    if (rpcConfig.rpcApiKey) {
      Object.assign(rpcHeaders, { 'x-api-key': rpcConfig.rpcApiKey });
    }
    const rpcAuthConfig =
      rpcConfig.rpcUsername || rpcConfig.rpcPassword
        ? {
            auth: {
              username: rpcConfig.rpcUsername || '',
              password: rpcConfig.rpcPassword || '',
            },
          }
        : {};
    this.rpcClient = RateLimitedAxios.create({
      baseURL: rpcConfig.url,
      timeout: rpcConfig.timeout && rpcConfig.timeout * 1000,
      headers: rpcHeaders,
      ...rpcAuthConfig,
    });

    // init Unisat client
    const unisatHeaders = { 'Content-Type': 'application/json' };
    // Add API key to headers if provided
    if (unisatConfig.unisatApiKey) {
      Object.assign(unisatHeaders, {
        Authorization: `Bearer ${unisatConfig.unisatApiKey}`,
      });
    }
    this.unisatClient = RateLimitedAxios.create({
      baseURL: unisatConfig.url,
      timeout: unisatConfig.timeout && unisatConfig.timeout * 1000,
      headers: unisatHeaders,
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
   * Converts DOGE value to satoshis using string manipulation to avoid floating-point issues
   * @param value DOGE value as a number
   * @returns satoshis as a bigint
   */
  protected convertToSatoshis = (value: number): bigint => {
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
    const paddedFraction = (fractionalPart + '0'.repeat(8)).substring(0, 8);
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
    const randomId = this.generateRandomId();
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcChainInfo>
      >('', {
        jsonrpc: '2.0',
        method: 'getblockchaininfo',
        id: randomId,
        params: [],
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `requested 'getblockchaininfo'. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      const chainInfo = response.data.result;
      return chainInfo.blocks;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to fetch current height from Bitcoin RPC: `;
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
  };

  /**
   * gets confirmation for a transaction (returns -1 if tx is not mined or found)
   * @param transactionId the transaction id
   * @returns the transaction confirmation
   */
  getTxConfirmation = async (transactionId: string): Promise<number> => {
    const randomId = this.generateRandomId();
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcTransaction>
      >('', {
        jsonrpc: '2.0',
        method: 'getrawtransaction',
        id: randomId,
        params: [transactionId, true],
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `requested 'getrawtransaction' for txId [${transactionId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.result) {
        this.logger.debug(`tx [${transactionId}] is not found`);
        return -1;
      }
      const tx = response.data.result;
      if (tx.confirmations !== undefined) return tx.confirmations;
      return -1;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get confirmation for tx [${transactionId}] from Bitcoin RPC: `;
      if (e.response) {
        this.logger.debug(`tx [${transactionId}] is not found`);
        return -1;
      } else if (e.request) {
        throw new NetworkError(baseError + e.message);
      } else {
        throw new UnexpectedApiError(baseError + e.message);
      }
    }
  };

  /**
   * gets the amount of each asset in an address
   * @param address the address
   * @returns an object containing the amount of each asset
   */
  getAddressAssets = async (address: string): Promise<AssetBalance> => {
    const balance: AssetBalance = {
      nativeToken: 0n,
      tokens: [],
    };
    try {
      const response = await this.unisatClient.get<
        UnisatResponse<UnisatAddressBalance>
      >(`/v1/indexer/address/${address}/balance`);
      this.logger.debug(
        `requested 'address/:address/balance' for address [${address}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      balance.nativeToken = BigInt(response.data.data.satoshi);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get address [${address}] BTC balance from Unisat: `;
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
    try {
      let offset = 0;
      let response = await this.unisatClient.get<
        UnisatResponse<UnisatAddressRunesBalance>
      >(
        `/v1/indexer/address/${address}/runes/balance-list?start=${offset}&limit=${this.PAGE_SIZE}`,
      );
      this.logger.debug(
        `requested 'address/:address/runes/balance-list?start=${offset}&limit=${this.PAGE_SIZE}' for address [${address}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );
      const total = response.data.data.total;
      while (true) {
        const runes = response.data.data.detail;
        if (runes.length === 0) break;
        runes.forEach((rune) => {
          balance.tokens.push({
            id: rune.runeid,
            value: BigInt(rune.amount),
          });
        });
        offset += this.PAGE_SIZE;
        if (offset > total) break;
        response = await this.unisatClient.get<
          UnisatResponse<UnisatAddressRunesBalance>
        >(
          `/v1/indexer/address/${address}/runes/balance-list?start=${offset}&limit=${this.PAGE_SIZE}`,
        );
        this.logger.debug(
          `requested 'address/:address/runes/balance-list?start=${offset}&limit=${this.PAGE_SIZE}' for address [${address}]. Response: ${JsonBigInt.stringify(
            response.data,
          )}`,
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get address [${address}] runes from Unisat: `;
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
    return balance;
  };

  /**
   * gets id of all transactions in the given block
   * @param blockId the block id
   * @returns list of the transaction ids in the block
   */
  getBlockTransactionIds = async (blockId: string): Promise<Array<string>> => {
    const randomId = this.generateRandomId();
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcBlockSummary>
      >('', {
        jsonrpc: '2.0',
        method: 'getblock',
        id: randomId,
        params: [blockId, 1],
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `requested 'getblock' for blockId [${blockId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.result) throw { response };
      const blockData: BitcoinRpcBlockSummary = response.data.result;
      return blockData.tx;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get block [${blockId}] transaction ids from Bitcoin RPC: `;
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
   * gets info of the given block
   * @param blockId the block id
   * @returns the block info
   */
  getBlockInfo = async (blockId: string): Promise<BlockInfo> => {
    const randomId = this.generateRandomId();
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcBlockSummary>
      >('', {
        jsonrpc: '2.0',
        method: 'getblock',
        id: randomId,
        params: [blockId, 1],
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `requested 'getblock' for blockId [${blockId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.result) throw { response };
      const blockData: BitcoinRpcBlockSummary = response.data.result;
      return {
        hash: blockData.hash,
        parentHash: blockData.previousblockhash,
        height: blockData.height,
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get block [${blockId}] info from Bitcoin RPC: `;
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
   * gets a transaction (serialized in `BitcoinTx` format)
   * @param transactionId the transaction id
   * @param blockId the block id
   * @returns the transaction
   */
  getTransaction = async (
    transactionId: string,
    blockId: string,
  ): Promise<BitcoinRunesTx> => {
    const randomId = this.generateRandomId();
    // get the raw transaction from RPC
    let tx: BitcoinRpcTransaction;
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcTransaction>
      >('', {
        jsonrpc: '2.0',
        method: 'getrawtransaction',
        id: randomId,
        params: [transactionId, true],
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `Requested 'getrawtransaction' for txId [${transactionId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.result) throw { response };
      tx = response.data.result;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get transaction [${transactionId}] from Bitcoin RPC: `;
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
    if (tx.blockhash !== blockId)
      throw new FailedError(
        `Tx [${transactionId}] doesn't belong to block [${blockId}]`,
      );

    // Transform the RPC transaction to the expected BitcoinRunesTx format
    const bitcoinTx: BitcoinRunesTx = {
      id: tx.txid,
      inputs: tx.vin.map((input) => ({
        txId: input.txid,
        index: input.vout,
        scriptPubKey: input.scriptSig.hex,
      })),
      outputs: tx.vout.map((output) => ({
        value: this.convertToSatoshis(output.value),
        scriptPubKey: output.scriptPubKey.hex,
        runes: [],
      })),
    };

    // get transaction height
    const blockInfo = await this.getBlockInfo(blockId);

    // get the runes transfers of the transaction from Unisat
    let txRunes: UnisatBoxDetail[] = [];
    try {
      let offset = 0;
      let response = await this.unisatClient.get<UnisatResponse<UnisatTxRunes>>(
        `/v1/indexer/runes/event?txid=${transactionId}&start=${offset}&limit=${this.PAGE_SIZE}`,
      );
      this.logger.debug(
        `requested 'indexer/runes/event' filtering txId [${transactionId}] on offset|limit [${offset}|${this.PAGE_SIZE}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );
      const total = response.data.data.total;
      while (true) {
        const runes = response.data.data;
        this.validateResponseHeight(blockInfo.height, runes.height);
        if (runes.detail.length === 0) break;
        txRunes.push(...response.data.data.detail);
        offset += this.PAGE_SIZE;
        if (offset > total) break;
        response = await this.unisatClient.get<UnisatResponse<UnisatTxRunes>>(
          `/v1/indexer/runes/event?txid=${transactionId}&start=${offset}&limit=${this.PAGE_SIZE}`,
        );
        this.logger.debug(
          `requested 'indexer/runes/event' filtering txId [${transactionId}] on offset|limit [${offset}|${this.PAGE_SIZE}]. Response: ${JsonBigInt.stringify(
            response.data,
          )}`,
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get runes event for tx [${transactionId}] from Unisat: `;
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

    for (const transfer of txRunes) {
      if (transfer.txid !== transactionId) {
        throw new ImpossibleBehavior(
          `Fetched runes event for tx [${transactionId}] but got a transfer with txId [${transfer.txid}]`,
        );
      }
      if (transfer.type !== 'receive') continue;

      const rpcOutput = tx.vout[transfer.vout];
      if (!rpcOutput || rpcOutput.scriptPubKey.type === 'nulldata') {
        throw new ImpossibleBehavior(
          `Runes receive row of tx [${transactionId}] names output [${transfer.vout}], which is missing or an OP_RETURN output`,
        );
      }

      if (rpcOutput.scriptPubKey.address === undefined) {
        // The node returns no address for P2PK, bare multisig and nonstandard outputs, while
        // Unisat reports one in its own format (the P2PKH form of the pubkey for P2PK, "" for
        // bare multisig), so the row can't be checked. Credit it anyway so getTransaction stays
        // correct for every output. This can't credit the lock output: the lock address is a
        // standard address, so rows for it always take the strict check below.
        this.logger.error(
          `Cannot verify runes receive row of tx [${transactionId}]: output [${transfer.vout}] has no address on the node, Unisat reports [${transfer.address}]. Crediting it without the address check`,
        );
      } else if (rpcOutput.scriptPubKey.address !== transfer.address) {
        throw new ImpossibleBehavior(
          `Runes receive row of tx [${transactionId}] names output [${transfer.vout}] with address [${transfer.address}], but the node reports [${rpcOutput.scriptPubKey.address}]`,
        );
      }

      bitcoinTx.outputs[transfer.vout].runes.push({
        runeId: transfer.runeId,
        quantity: BigInt(transfer.amount),
      });
    }

    return bitcoinTx;
  };

  /**
   * submits a transaction
   * @param transaction the transaction
   */
  submitTransaction = async (transaction: Psbt): Promise<void> => {
    // Extract the raw transaction hex
    const txHex = transaction.extractTransaction().toHex();

    const randomId = this.generateRandomId();
    try {
      const response = await this.rpcClient.post<JsonRpcResult<string>>('', {
        jsonrpc: '2.0',
        method: 'sendrawtransaction',
        id: randomId,
        params: [txHex],
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `Submitted transaction. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to submit transaction to Bitcoin RPC: `;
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
   * gets token details (name, decimals)
   * @param tokenId
   */
  getTokenDetail = async (tokenId: string): Promise<TokenDetail> => {
    let info: UnisatRunesInfo | null;
    try {
      const response = await this.unisatClient.get<
        UnisatResponse<UnisatRunesInfo | null>
      >(`/v1/indexer/runes/${tokenId}/info`);
      this.logger.debug(
        `requested '/info' for rune [${tokenId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      info = response.data.data;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get runes [${tokenId}] info from Unisat: `;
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
    if (info === null) throw new FailedError(`Rune [${tokenId}] not found`);
    return {
      tokenId: tokenId,
      name: info.spacedRune,
      decimals: info.divisibility,
    };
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
    const baseError = `Failed to get status of box [${boxId}] from Bitcoin RPC: `;

    let tx: BitcoinRpcTransaction;
    const randomId = this.generateRandomId();
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcUtxo | null>
      >('', {
        jsonrpc: '2.0',
        method: 'gettxout',
        id: randomId,
        params: [txId, outputIndex, false], // txid, n, include_mempool
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `Requested 'gettxout' for box [${boxId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      // some providers report RPC errors with HTTP status 200
      if (response.data.error) throw { response };
      if (response.data.result) {
        this.logger.debug(`box [${boxId}] is unspent`);
        return BoxStatus.Unspent;
      }

      const txRequestId = this.generateRandomId();
      const txResponse = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcTransaction>
      >('', {
        jsonrpc: '2.0',
        method: 'getrawtransaction',
        id: txRequestId,
        params: [txId, true],
      });
      this.validateResponseId(txRequestId, txResponse.data.id);
      this.logger.debug(
        `Requested 'getrawtransaction' for box [${boxId}]. Response: ${JsonBigInt.stringify(
          txResponse.data,
        )}`,
      );

      // some providers report RPC errors with HTTP status 200
      if (txResponse.data.error) throw { response: txResponse };
      tx = txResponse.data.result;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      // the node reports an unknown transaction with error code -5
      if (e.response?.data?.error?.code === -5) {
        this.logger.debug(`Transaction [${txId}] is not found`);
        return BoxStatus.NotFound;
      }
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

    if (!tx) {
      this.logger.debug(`Transaction [${txId}] is not found`);
      return BoxStatus.NotFound;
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
   * gets an utxo
   * @param boxId the box id
   * @returns the utxo
   */
  getUtxo = async (boxId: string): Promise<BitcoinRunesUtxo> => {
    const [txId, outputIndexStr] = boxId.split('.');
    const outputIndex = parseInt(outputIndexStr);

    // get UTxO BTC amount
    const randomId = this.generateRandomId();
    let tx: BitcoinRpcTransaction;
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcTransaction>
      >('', {
        jsonrpc: '2.0',
        method: 'getrawtransaction',
        id: randomId,
        params: [txId, true],
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `Requested 'getrawtransaction' for txId [${txId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.result) throw { response };
      tx = response.data.result;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get transaction [${txId}] from Bitcoin RPC: `;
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
    if (tx.vout.length <= outputIndex)
      throw new FailedError(
        `UTxO [${boxId}] is invalid: index is out of bound [${tx.vout.length} <= ${outputIndex}]`,
      );
    const btcAmount = this.convertToSatoshis(tx.vout[outputIndex].value);

    // get UTxO Runes amount
    const utxoRunes = await this.getUtxoRunesBalance(boxId);

    return {
      txId,
      index: outputIndex,
      value: btcAmount,
      runes: utxoRunes,
    };
  };

  /**
   * gets the fee ratio
   * @returns the fee ratio in satoshis/byte
   */
  getFeeRatio = async (): Promise<number> => {
    const randomId = this.generateRandomId();
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcFeeRate>
      >('', {
        jsonrpc: '2.0',
        method: 'estimatesmartfee',
        id: randomId,
        params: [CONFIRMATION_TARGET], // Number of blocks to target for confirmation
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `requested 'estimatesmartfee'. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      const feeSatoshis = this.convertToSatoshis(response.data.result.feerate);
      return Number(feeSatoshis) / 1000;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get fee ratio from Bitcoin RPC: `;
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
   * checks if a transaction is in the mempool
   * @param txId the transaction id
   * @returns true if the transaction is in the mempool
   */
  isTxInMempool = async (txId: string): Promise<boolean> => {
    const randomId = this.generateRandomId();
    try {
      const response = await this.rpcClient.post<
        JsonRpcResult<BitcoinRpcMempoolEntry>
      >('', {
        jsonrpc: '2.0',
        method: 'getmempoolentry',
        id: randomId,
        params: [txId],
      });
      this.validateResponseId(randomId, response.data.id);
      this.logger.debug(
        `requested 'getmempoolentry' with txId [${txId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.result) throw { response };
      // If we get a successful response, the transaction is in the mempool
      return true;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      // If we get a specific error indicating the tx is not in the mempool
      if (e.response && e.response.data && e.response.data.error) {
        if (e.response.data.error.code === -5) {
          // Transaction not in mempool
          return false;
        }
      }

      const baseError = `Failed to check if tx [${txId}] is in mempool from Bitcoin RPC: `;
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
   * gets only runes balance of an utxo
   * @param boxId the box id
   * @returns the runes of the utxo
   */
  protected getUtxoRunesBalance = async (
    boxId: string,
  ): Promise<BitcoinRunesAssets[]> => {
    const [txId, outputIndexStr] = boxId.split('.');
    const outputIndex = parseInt(outputIndexStr);

    const utxoRunes: Array<BitcoinRunesAssets> = [];
    try {
      const response = await this.unisatClient.get<
        UnisatResponse<UnisatRunesDetail[]>
      >(`/v1/indexer/runes/utxo/${txId}/${outputIndex}/balance`);
      this.logger.debug(
        `requested 'runes/utxo/:txid/:vout/balance' for box [${boxId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      // TODO: validate Unisat indexed height (local:ergo/rosen-bridge/rosen-chains#179)
      const runes = response.data.data;
      runes.forEach((rune) => {
        utxoRunes.push({
          runeId: rune.runeid,
          quantity: BigInt(rune.amount),
        });
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get runes for box [${boxId}] from Unisat: `;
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
    return utxoRunes;
  };

  /**
   * gets confirmed and unspent boxes of an address that contains given rune
   * @param address the address
   * @param runeId the rune ID
   * @param offset
   * @param limit
   * @returns list of boxes
   */
  getAddressRunesBoxes = async (
    address: string,
    runeId: string,
    offset: number,
    limit: number,
  ): Promise<Array<BitcoinRunesUtxo>> => {
    try {
      const response = await this.unisatClient.get<
        UnisatResponse<UnisatAddressRunesUtxos | undefined>
      >(
        `/v1/indexer/address/${address}/runes/${runeId}/utxo?start=${offset}&limit=${limit}`,
      );
      this.logger.debug(
        `requested 'utxo?start=${offset}&limit=${limit}' for address [${address}] and rune [${runeId}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.data) return [];
      const utxos = response.data.data.utxo;
      return utxos.map((utxo) => ({
        txId: utxo.txid,
        index: utxo.vout,
        value: BigInt(utxo.satoshi),
        runes: utxo.runes.map((rune) => ({
          runeId: rune.runeid,
          quantity: BigInt(rune.amount),
        })),
      }));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get UTxOs containing rune [${runeId}] for address [${address}] with offset/limit [${offset}/${limit}] from Unisat: `;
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
  };

  /**
   * gets confirmed and unspent boxes of an address that contains no rune
   * @param address the address
   * @param offset
   * @param limit
   * @returns list of boxes
   */
  getAddressBtcBoxes = async (
    address: string,
    offset: number,
    limit: number,
  ): Promise<Array<BitcoinRunesUtxo>> => {
    try {
      const response = await this.unisatClient.get<
        UnisatResponse<UnisatAddressBtcUtxos | undefined>
      >(
        `/v1/indexer/address/${address}/available-utxo-data?cursor=${offset}&size=${limit}`,
      );
      this.logger.debug(
        `requested 'available-utxo-data?cursor=${offset}&size=${limit}' for address [${address}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.data) return [];
      const utxos = response.data.data.utxo;
      return utxos.map((utxo) => ({
        txId: utxo.txid,
        index: utxo.vout,
        value: BigInt(utxo.satoshi),
        runes: [],
      }));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get UTxOs containing BTC only for address [${address}] with offset/limit [${offset}/${limit}] from Unisat: `;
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
  };

  /**
   * gets confirmed and unspent boxes of an address that are not fetched yet
   *
   * Note: this function ignores the `fetchedBoxIds`, meaning it does not
   * return it nor fetch its Runes balance
   * @param fetchedBoxIds the list of fetched box IDs
   * @param address the address
   * @param offset
   * @param limit
   * @returns list of boxes
   */
  getRemainingBoxes = async (
    fetchedBoxIds: Array<string>,
    address: string,
    offset: number,
    limit: number,
  ): Promise<Array<BitcoinRunesUtxo>> => {
    const utxos: Array<BitcoinRunesUtxo> = [];
    try {
      const response = await this.unisatClient.get<
        UnisatResponse<UnisatAddressBtcUtxos | undefined>
      >(
        `/v1/indexer/address/${address}/all-utxo-data?cursor=${offset}&size=${limit}`,
      );
      this.logger.debug(
        `requested 'all-utxo-data?cursor=${offset}&size=${limit}' for address [${address}]. Response: ${JsonBigInt.stringify(
          response.data,
        )}`,
      );

      if (!response.data.data) return [];
      const allUtxos = response.data.data.utxo;
      utxos.push(
        ...allUtxos
          .filter(
            (utxo) => !fetchedBoxIds.includes(`${utxo.txid}.${utxo.vout}`),
          )
          .map((utxo) => ({
            txId: utxo.txid,
            index: utxo.vout,
            value: BigInt(utxo.satoshi),
            runes: [],
          })),
      );
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      const baseError = `Failed to get UTxOs containing BTC only for address [${address}] with offset/limit [${offset}/${limit}] from Unisat: `;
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

    for (const utxo of utxos) {
      utxo.runes = await this.getUtxoRunesBalance(`${utxo.txId}.${utxo.index}`);
    }

    return utxos;
  };

  /**
   * throws error if response height (Unisat height) is less than the expected height
   * @param expectedHeight
   * @param responseHeight
   */
  protected validateResponseHeight = (
    expectedHeight: number,
    responseHeight: number,
  ): void => {
    if (expectedHeight > responseHeight)
      throw Error(
        `Unisat is not synced enough [${responseHeight} < ${expectedHeight}]`,
      );
  };
}
