import { addressToScript, mainnet, Transaction } from 'dcr-ts';
import { AsyncLocalStorage } from 'node:async_hooks';

import { AbstractLogger } from '@rosen-bridge/abstract-logger';
import JsonBigInt from '@rosen-bridge/json-bigint';
import {
  AssetBalance,
  BlockInfo,
  FailedError,
  NetworkError,
  PaymentTransaction,
  UnexpectedApiError,
} from '@rosen-chains/abstract-chain';
import {
  AbstractDecredNetwork,
  CONFIRMATION_TARGET,
  dcrAmountToAtomsBigInt,
  DECRED_MINIMUM_FEE_RATIO,
  DECRED_SCRIPT_VERSION,
  DECRED_TX_TREE_REGULAR,
  DecredTx,
  DecredUtxo,
  isTxSigned,
} from '@rosen-chains/decred';
import RateLimitedAxios, {
  Axios as RateLimitedAxiosClass,
} from '@rosen-clients/rate-limited-axios';

import {
  DcrdataBlockTxs,
  DcrdataNativeTx,
  DcrdataVerboseBlock,
  InsightBroadcastResponse,
  InsightTx,
  InsightUtxo,
} from './types';

const NOT_FOUND_STATUSES = new Set([404, 422]);
const TXID_HEX_REGEX = /^[0-9a-f]{64}$/i;
const DIGITS_REGEX = /^\d+$/;
const DECRED_MAX_FEE_RATE = 1; // DCR/kB (100,000 atoms/byte safety ceiling)
const MAX_DECRED_ATOMS = 2_100_000_000_000_000n;

interface RequestCacheStore {
  verboseBlocks: Map<string, DcrdataVerboseBlock>;
  nativeTxs: Map<string, DcrdataNativeTx>;
  addressUtxos: Map<string, Array<InsightUtxo>>;
}

const assertHexId = (value: string, label: string): string => {
  if (typeof value !== 'string' || !TXID_HEX_REGEX.test(value)) {
    throw new FailedError(`Invalid Decred ${label} [${value}]`);
  }
  return value;
};

const parseBoxId = (
  boxId: string,
): { txId: string; index: number } | undefined => {
  const parts = boxId.split('.');
  if (
    parts.length !== 2 ||
    !TXID_HEX_REGEX.test(parts[0]) ||
    !DIGITS_REGEX.test(parts[1])
  ) {
    return undefined;
  }
  const index = Number(parts[1]);
  if (!Number.isSafeInteger(index)) {
    return undefined;
  }
  return { txId: parts[0], index };
};

class DecredDcrdataNetwork extends AbstractDecredNetwork {
  protected client: RateLimitedAxiosClass;
  private requestCacheStore = new AsyncLocalStorage<RequestCacheStore>();
  private inFlightVerbose = new Map<string, Promise<DcrdataVerboseBlock>>();
  private inFlightTx = new Map<string, Promise<DcrdataNativeTx>>();

  constructor(
    url: string,
    logger?: AbstractLogger,
    protected getSavedTransactionById?: (
      txId: string,
    ) => Promise<PaymentTransaction | undefined>,
    timeoutMs?: number,
  ) {
    super(logger);
    this.client = RateLimitedAxios.create({
      baseURL: url,
      ...(timeoutMs !== undefined ? { timeout: timeoutMs } : {}),
    });
  }

  /**
   * wraps Axios errors into abstract-chain error classes
   * @param baseError contextual error prefix
   * @param e caught error
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private handleAxiosError = (baseError: string, e: any): never => {
    if (e?.response) {
      throw new FailedError(baseError + JsonBigInt.stringify(e.response.data));
    } else if (e?.request) {
      throw new NetworkError(baseError + e.message);
    } else {
      throw new UnexpectedApiError(baseError + (e?.message ?? String(e)));
    }
  };

  /**
   * runs `fn` inside a request-scoped cache so repeated lookups of the same verbose block,
   * native tx, or address UTXO snapshot within a single sweep share one HTTP response
   * @param fn async callback to execute within the cache scope
   */
  withBlockCache = async <T>(fn: () => Promise<T>): Promise<T> => {
    if (this.requestCacheStore.getStore()) {
      return fn();
    }
    return this.requestCacheStore.run(
      {
        verboseBlocks: new Map(),
        nativeTxs: new Map(),
        addressUtxos: new Map(),
      },
      fn,
    );
  };

  /**
   * fetches a block header by hash via `/api/block/hash/{hash}/verbose`,
   * reusing any active `withBlockCache` entry and coalescing concurrent in-flight calls
   * @param blockHash block hash
   */
  private fetchVerboseBlockRaw = async (
    blockHash: string,
  ): Promise<DcrdataVerboseBlock> => {
    assertHexId(blockHash, 'block hash');
    const cacheKey = blockHash.toLowerCase();
    const scoped = this.requestCacheStore.getStore()?.verboseBlocks;
    const cached = scoped?.get(cacheKey);
    if (cached) {
      return cached;
    }
    let pending = this.inFlightVerbose.get(cacheKey);
    if (!pending) {
      pending = this.client
        .get<DcrdataVerboseBlock>(`/api/block/hash/${blockHash}/verbose`)
        .then((res) => {
          const block = res.data;
          if (
            !block ||
            typeof block !== 'object' ||
            typeof block.hash !== 'string' ||
            block.hash.toLowerCase() !== cacheKey
          ) {
            throw new FailedError(
              `Verbose block response hash mismatch: expected [${blockHash}], got [${block?.hash}]`,
            );
          }
          return block;
        })
        .finally(() => {
          this.inFlightVerbose.delete(cacheKey);
        });
      this.inFlightVerbose.set(cacheKey, pending);
    }
    const data = await pending;
    scoped?.set(cacheKey, data);
    return data;
  };

  /**
   * fetches a native dcrdata transaction via `/api/tx/{txId}`,
   * verifying response txid, reusing any active `withBlockCache` entry, and coalescing concurrent calls
   * @param txId transaction id
   */
  private fetchNativeTxRaw = async (txId: string): Promise<DcrdataNativeTx> => {
    assertHexId(txId, 'txid');
    const cacheKey = txId.toLowerCase();
    const scoped = this.requestCacheStore.getStore()?.nativeTxs;
    const cached = scoped?.get(cacheKey);
    if (cached) {
      return cached;
    }
    let pending = this.inFlightTx.get(cacheKey);
    if (!pending) {
      pending = this.client
        .get<DcrdataNativeTx>(`/api/tx/${txId}`)
        .then((res) => {
          const tx = res.data;
          if (
            !tx ||
            typeof tx !== 'object' ||
            typeof tx.txid !== 'string' ||
            tx.txid.toLowerCase() !== cacheKey
          ) {
            throw new FailedError(
              `Transaction response txid mismatch: expected [${txId}], got [${tx?.txid}]`,
            );
          }
          return tx;
        })
        .finally(() => {
          this.inFlightTx.delete(cacheKey);
        });
      this.inFlightTx.set(cacheKey, pending);
    }
    const data = await pending;
    scoped?.set(cacheKey, data);
    return data;
  };

  /**
   * fetches a block header by hash via `/api/block/hash/{hash}/verbose`
   * (never `/header`, which resolves by height to the main-chain block)
   * @param blockHash block hash
   */
  private getVerboseBlock = async (
    blockHash: string,
  ): Promise<DcrdataVerboseBlock> => {
    try {
      return await this.fetchVerboseBlockRaw(blockHash);
    } catch (e) {
      if (e instanceof FailedError) throw e;
      return this.handleAxiosError(
        `Failed to fetch verbose block [${blockHash}] from dcrdata: `,
        e,
      );
    }
  };

  /**
   * fetches a block header by hash via `/api/block/hash/{hash}/verbose`,
   * returning undefined when dcrdata reports HTTP 404/422 (orphaned or unknown block)
   * @param blockHash block hash
   * @param label contextual label for error messages
   */
  private getVerboseBlockOrNull = async (
    blockHash: string,
    label = 'verbose block',
  ): Promise<DcrdataVerboseBlock | undefined> => {
    try {
      return await this.fetchVerboseBlockRaw(blockHash);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      if (e instanceof FailedError) throw e;
      if (e?.response && NOT_FOUND_STATUSES.has(e.response.status)) {
        return undefined;
      }
      return this.handleAxiosError(
        `Failed to fetch ${label} [${blockHash}] from dcrdata: `,
        e,
      );
    }
  };

  /**
   * gets the current best blockchain height as-is (used by Guard for bookkeeping)
   */
  getHeight = async (): Promise<number> => {
    try {
      const res = await this.client.get<number | string>(
        '/api/block/best/height',
      );
      const raw = res.data;
      const isValid =
        (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) ||
        (typeof raw === 'string' && DIGITS_REGEX.test(raw.trim()));
      if (!isValid) {
        throw new UnexpectedApiError(
          `Invalid best height from dcrdata: ${res.data}`,
        );
      }
      const height = Number(typeof raw === 'string' ? raw.trim() : raw);
      if (!Number.isSafeInteger(height)) {
        throw new UnexpectedApiError(
          `Unsafe best height from dcrdata: ${res.data}`,
        );
      }
      return height;
    } catch (e) {
      if (e instanceof UnexpectedApiError) throw e;
      return this.handleAxiosError(
        'Failed to fetch current height from dcrdata: ',
        e,
      );
    }
  };

  /**
   * gets bridge-block info where `blockId` is the voting block B[h + 1]
   * @param blockId voting block hash
   */
  getBlockInfo = async (blockId: string): Promise<BlockInfo> => {
    const block = await this.getVerboseBlock(blockId);
    if (!block.previousblockhash || block.height < 1) {
      throw new FailedError(
        `Voting block [${blockId}] is missing previousblockhash or has invalid height [${block.height}]`,
      );
    }
    return {
      hash: blockId,
      parentHash: block.previousblockhash,
      height: block.height - 1,
    };
  };

  /**
   * gets approved TxTreeRegular transaction ids of block B[h] given voting block B[h + 1]
   * returns [] if the voting block is off main chain or disapproves B[h]
   * @param blockId voting block hash
   */
  getBlockTransactionIds = async (blockId: string): Promise<Array<string>> => {
    const votingBlock = await this.getVerboseBlockOrNull(
      blockId,
      'voting block',
    );
    if (
      !votingBlock ||
      votingBlock.confirmations < 1 ||
      (votingBlock.votebits & 0x0001) === 0 ||
      !votingBlock.previousblockhash
    ) {
      return [];
    }

    assertHexId(votingBlock.previousblockhash, 'previous block hash');

    try {
      const res = await this.client.get<DcrdataBlockTxs>(
        `/api/block/hash/${votingBlock.previousblockhash}/tx`,
      );
      return res.data.tx ?? [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      if (e instanceof FailedError) throw e;
      if (e?.response && NOT_FOUND_STATUSES.has(e.response.status)) {
        return [];
      }
      return this.handleAxiosError(
        `Failed to fetch regular tx ids for block [${votingBlock.previousblockhash}] from dcrdata: `,
        e,
      );
    }
  };

  /**
   * fetches a regular-tree transaction and verifies it belongs to the block approved by voting block `blockId`
   * @param txId transaction id
   * @param blockId voting block hash B[h + 1]
   */
  getTransaction = async (txId: string, blockId: string): Promise<DecredTx> => {
    assertHexId(txId, 'txid');
    const votingBlock = await this.getVerboseBlock(blockId);
    if (
      votingBlock.confirmations < 1 ||
      (votingBlock.votebits & 0x0001) === 0 ||
      !votingBlock.previousblockhash
    ) {
      throw new FailedError(
        `Voting block [${blockId}] is not an approved main-chain voting block`,
      );
    }

    let tx: DcrdataNativeTx;
    try {
      tx = await this.fetchNativeTxRaw(txId);
    } catch (e) {
      if (e instanceof FailedError) throw e;
      return this.handleAxiosError(
        `Failed to fetch transaction [${txId}] from dcrdata: `,
        e,
      );
    }

    if (tx.tree !== DECRED_TX_TREE_REGULAR) {
      throw new FailedError(
        `Transaction [${txId}] is not in regular tree (tree: ${tx.tree})`,
      );
    }
    if (tx.vin.some((vin) => Boolean(vin.coinbase))) {
      throw new FailedError(
        `Transaction [${txId}] is a coinbase transaction and cannot be a bridge lock`,
      );
    }
    if ((tx.confirmations ?? 0) < 2) {
      throw new FailedError(
        `Transaction [${txId}] is unapproved or disapproved (confirmations: ${tx.confirmations})`,
      );
    }
    if (
      tx.block?.blockhash?.toLowerCase() !==
      votingBlock.previousblockhash.toLowerCase()
    ) {
      throw new FailedError(
        `Transaction [${txId}] block [${tx.block?.blockhash}] does not match approved block [${votingBlock.previousblockhash}]`,
      );
    }

    return {
      id: tx.txid,
      inputs: tx.vin.map((vin) => ({
        txId: vin.txid ?? '',
        index: vin.vout ?? 0,
        tree: vin.tree ?? DECRED_TX_TREE_REGULAR,
      })),
      outputs: tx.vout.map((vout) => ({
        scriptPubKey: vout.scriptPubKey.hex,
        scriptVersion: vout.version,
        value: dcrAmountToAtomsBigInt(vout.value),
      })),
    };
  };

  /**
   * gets vote-aware confirmation count for a regular-tree transaction:
   * -1 if unknown (404/422), non-regular tree, in mempool, orphaned, or disapproved;
   * 0 if in the unvoted chain tip (confirmations === 1);
   * Math.min(tx.confirmations, containingBlock.confirmations) - 1 once approved by nextblockhash.
   * @param txId transaction id
   */
  getTxConfirmation = async (txId: string): Promise<number> => {
    let tx: DcrdataNativeTx;
    try {
      tx = await this.fetchNativeTxRaw(txId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      if (e instanceof FailedError) throw e;
      // Go dcrdata returns 422 for unknown txid; data.dcr.pw returns 404
      if (e?.response && NOT_FOUND_STATUSES.has(e.response.status)) {
        return -1;
      }
      return this.handleAxiosError(
        `Failed to fetch transaction [${txId}] confirmation from dcrdata: `,
        e,
      );
    }

    if (tx.tree !== undefined && tx.tree !== DECRED_TX_TREE_REGULAR) {
      return -1;
    }

    const rawConfs = tx.confirmations ?? 0;
    if (!tx.block?.blockhash || rawConfs <= 0) {
      return -1;
    }
    if (rawConfs === 1) {
      return 0;
    }

    const containingBlock = await this.getVerboseBlockOrNull(
      tx.block.blockhash,
    );
    if (!containingBlock || containingBlock.confirmations < 1) {
      return -1;
    }
    if (!containingBlock.nextblockhash) {
      return 0;
    }

    const votingBlock = await this.getVerboseBlockOrNull(
      containingBlock.nextblockhash,
    );
    if (
      !votingBlock ||
      votingBlock.confirmations < 1 ||
      (votingBlock.votebits & 0x0001) === 0 ||
      votingBlock.previousblockhash?.toLowerCase() !==
        containingBlock.hash.toLowerCase() ||
      votingBlock.height !== containingBlock.height + 1
    ) {
      return -1;
    }

    return Math.min(rawConfs, containingBlock.confirmations) - 1;
  };

  /**
   * broadcasts a signed Decred transaction via Insight `/insight/api/tx/send`
   * @param transaction signed Decred transaction
   */
  submitTransaction = async (transaction: Transaction): Promise<void> => {
    const rawtx = Buffer.from(transaction.serialize()).toString('hex');
    try {
      await this.client.post<InsightBroadcastResponse>('/insight/api/tx/send', {
        rawtx,
      });
    } catch (e) {
      return this.handleAxiosError(
        `Failed to broadcast Decred transaction [${transaction.txid()}] via dcrdata: `,
        e,
      );
    }
  };

  /**
   * gets total approved (confirmations >= 2) DCR balance of an address from Insight UTXOs,
   * matching the selectable box set in getAddressBoxes
   * @param address Decred address
   */
  getAddressAssets = async (address: string): Promise<AssetBalance> => {
    const utxos = await this.fetchApprovedAddressUtxos(address, false);
    const totalAtoms = utxos.reduce((sum, utxo) => sum + utxo.value, 0n);
    return {
      nativeToken: totalAtoms,
      tokens: [],
    };
  };

  /**
   * gets deterministically sorted, approved (confirmations >= 2) UTXOs for an address
   * @param address Decred address
   * @param offset slice start
   * @param limit slice length
   */
  getAddressBoxes = async (
    address: string,
    offset: number,
    limit: number,
  ): Promise<Array<DecredUtxo>> => {
    const utxos = await this.fetchApprovedAddressUtxos(address, true);
    return utxos.slice(offset, offset + limit);
  };

  /**
   * checks whether a UTXO is from an approved main-chain tx (conf >= 1) and unspent
   * @param boxId UTXO id (`{txId}.{index}`)
   */
  isBoxUnspentAndValid = async (boxId: string): Promise<boolean> => {
    const parsed = parseBoxId(boxId);
    if (!parsed) {
      return false;
    }
    const { txId, index } = parsed;

    const confirmations = await this.getTxConfirmation(txId);
    if (confirmations < 1) {
      return false;
    }

    let insightTx: InsightTx;
    try {
      insightTx = (await this.client.get<InsightTx>(`/insight/api/tx/${txId}`))
        .data;
      if (
        !insightTx ||
        typeof insightTx !== 'object' ||
        typeof insightTx.txid !== 'string' ||
        insightTx.txid.toLowerCase() !== txId.toLowerCase()
      ) {
        throw new FailedError(
          `Insight tx response txid mismatch: expected [${txId}], got [${insightTx?.txid}]`,
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      if (e instanceof FailedError) throw e;
      if (e?.response && NOT_FOUND_STATUSES.has(e.response.status)) {
        return false;
      }
      return this.handleAxiosError(
        `Failed to fetch Insight tx [${txId}] from dcrdata: `,
        e,
      );
    }

    if (index >= insightTx.vout.length) {
      return false;
    }

    const vout = insightTx.vout[index];
    return !vout.spentTxId;
  };

  /**
   * checks whether an input UTXO is valid for a Guard payment proposal:
   * allows unspent outputs of saved signed Guard transactions (supporting pre-approval chaining)
   * and otherwise requires an approved main-chain UTXO (`isBoxUnspentAndValid`)
   * @param boxId UTXO id (`{txId}.{index}`)
   */
  isInputBoxValidForPayment = async (boxId: string): Promise<boolean> => {
    const parsed = parseBoxId(boxId);
    if (!parsed) {
      return false;
    }
    const { txId, index } = parsed;

    if (this.getSavedTransactionById) {
      const savedTx = await this.getSavedTransactionById(txId);
      if (savedTx) {
        let parsedSavedTx: Transaction;
        try {
          parsedSavedTx = Transaction.fromBytes(savedTx.txBytes);
        } catch {
          return false;
        }
        if (
          parsedSavedTx.txid() !== txId ||
          !isTxSigned(parsedSavedTx) ||
          index >= parsedSavedTx.outputs.length ||
          parsedSavedTx.outputs[index].version !== DECRED_SCRIPT_VERSION
        ) {
          return false;
        }
        try {
          const insightTx = (
            await this.client.get<InsightTx>(`/insight/api/tx/${txId}`)
          ).data;
          if (
            !insightTx ||
            typeof insightTx !== 'object' ||
            typeof insightTx.txid !== 'string' ||
            insightTx.txid.toLowerCase() !== txId.toLowerCase()
          ) {
            throw new FailedError(
              `Insight tx response txid mismatch: expected [${txId}], got [${insightTx?.txid}]`,
            );
          }
          if (
            (insightTx.confirmations ?? 0) < 0 ||
            (index < insightTx.vout.length &&
              Boolean(insightTx.vout[index].spentTxId))
          ) {
            return false;
          }
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } catch (e: any) {
          if (e instanceof FailedError) throw e;
          if (!(e?.response && NOT_FOUND_STATUSES.has(e.response.status))) {
            return this.handleAxiosError(
              `Failed to check Insight spent status for chained tx [${txId}]: `,
              e,
            );
          }
        }
        return true;
      }
    }

    return this.isBoxUnspentAndValid(boxId);
  };

  /**
   * fetches a version-0 regular-tree UTXO's value, tree, and scriptPubKey from `/api/tx/{txId}`,
   * falling back to signed local Guard transactions when chained before broadcast
   * @param boxId UTXO id (`{txId}.{index}`)
   */
  getUtxo = async (boxId: string): Promise<DecredUtxo> => {
    const parsed = parseBoxId(boxId);
    if (!parsed) {
      throw new FailedError(`Invalid Decred boxId [${boxId}]`);
    }
    const { txId, index } = parsed;

    let tx: DcrdataNativeTx | undefined;
    try {
      tx = await this.fetchNativeTxRaw(txId);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      if (e instanceof FailedError) throw e;
      if (
        !(e?.response && NOT_FOUND_STATUSES.has(e.response.status)) ||
        !this.getSavedTransactionById
      ) {
        return this.handleAxiosError(
          `Failed to fetch UTXO [${boxId}] from dcrdata: `,
          e,
        );
      }
    }

    if (!tx) {
      const savedTx = await this.getSavedTransactionById!(txId);
      if (!savedTx) {
        throw new FailedError(
          `UTXO [${boxId}] was not found on dcrdata or in saved Guard transactions`,
        );
      }
      let parsedSavedTx: Transaction;
      try {
        parsedSavedTx = Transaction.fromBytes(savedTx.txBytes);
      } catch (e) {
        throw new FailedError(
          `Saved transaction [${txId}] has invalid bytes: ${e}`,
        );
      }
      if (parsedSavedTx.txid() !== txId) {
        throw new FailedError(
          `Saved transaction bytes for [${txId}] do not match its txid`,
        );
      }
      if (!isTxSigned(parsedSavedTx)) {
        throw new FailedError(
          `Saved transaction [${txId}] is not signed and cannot be chained`,
        );
      }
      if (index >= parsedSavedTx.outputs.length) {
        throw new FailedError(
          `Saved transaction [${txId}] does not have output index [${index}]`,
        );
      }
      const savedOut = parsedSavedTx.outputs[index];
      if (savedOut.version !== DECRED_SCRIPT_VERSION) {
        throw new FailedError(
          `Saved output [${boxId}] has unsupported script version [${savedOut.version}]`,
        );
      }
      return {
        txId,
        index,
        value: BigInt(savedOut.value),
        tree: DECRED_TX_TREE_REGULAR,
        scriptPubKey: Buffer.from(savedOut.pkScript).toString('hex'),
      };
    }

    if (tx.tree !== DECRED_TX_TREE_REGULAR) {
      throw new FailedError(
        `Transaction [${txId}] for UTXO [${boxId}] is not in regular tree (tree: ${tx.tree})`,
      );
    }
    if ((tx.confirmations ?? 0) < 0) {
      throw new FailedError(
        `Transaction [${txId}] for UTXO [${boxId}] is disapproved or orphaned (confirmations: ${tx.confirmations})`,
      );
    }
    if (index >= tx.vout.length) {
      throw new FailedError(
        `Transaction [${txId}] does not have output index [${index}]`,
      );
    }

    const vout = tx.vout[index];
    if (vout.version !== DECRED_SCRIPT_VERSION) {
      throw new FailedError(
        `Output [${boxId}] has unsupported script version [${vout.version}]`,
      );
    }
    if (!vout.scriptPubKey?.hex) {
      throw new FailedError(`Output [${boxId}] is missing scriptPubKey hex`);
    }

    return {
      txId,
      index,
      value: dcrAmountToAtomsBigInt(vout.value),
      tree: tx.tree,
      scriptPubKey: vout.scriptPubKey.hex,
    };
  };

  /**
   * gets current fee ratio in atoms/byte from Insight `/insight/api/utils/estimatefee`,
   * clamped at DECRED_MINIMUM_FEE_RATIO (10 atoms/byte) and bounded by DECRED_MAX_FEE_RATE
   */
  getFeeRatio = async (): Promise<number> => {
    try {
      const res = await this.client.get<Record<string, unknown>>(
        `/insight/api/utils/estimatefee?nbBlocks=${CONFIRMATION_TARGET}`,
      );
      const data = res.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return DECRED_MINIMUM_FEE_RATIO;
      }
      const key = String(CONFIRMATION_TARGET);
      const rateDcrPerKb = Object.prototype.hasOwnProperty.call(data, key)
        ? data[key]
        : Object.values(data)[0];
      if (
        typeof rateDcrPerKb !== 'number' ||
        !Number.isFinite(rateDcrPerKb) ||
        rateDcrPerKb <= 0
      ) {
        return DECRED_MINIMUM_FEE_RATIO;
      }
      if (rateDcrPerKb > DECRED_MAX_FEE_RATE) {
        throw new FailedError(
          `Fee rate [${rateDcrPerKb}] DCR/kB from dcrdata exceeds safety ceiling [${DECRED_MAX_FEE_RATE}] DCR/kB`,
        );
      }
      const feePerByte = Math.round(rateDcrPerKb * 1e8) / 1000;
      if (!Number.isFinite(feePerByte)) {
        return DECRED_MINIMUM_FEE_RATIO;
      }
      return Math.max(feePerByte, DECRED_MINIMUM_FEE_RATIO);
    } catch (e) {
      if (e instanceof FailedError) throw e;
      return this.handleAxiosError(
        'Failed to fetch fee ratio from dcrdata: ',
        e,
      );
    }
  };

  /**
   * checks whether a transaction is currently unconfirmed in the mempool
   * @param txId transaction id
   */
  isTxInMempool = async (txId: string): Promise<boolean> => {
    assertHexId(txId, 'txid');
    try {
      const insightTx = (
        await this.client.get<InsightTx>(`/insight/api/tx/${txId}`)
      ).data;
      if (
        !insightTx ||
        typeof insightTx !== 'object' ||
        typeof insightTx.txid !== 'string' ||
        insightTx.txid.toLowerCase() !== txId.toLowerCase()
      ) {
        throw new FailedError(
          `Insight tx response txid mismatch: expected [${txId}], got [${insightTx?.txid}]`,
        );
      }
      return (insightTx.confirmations ?? -1) === 0;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e: any) {
      if (e instanceof FailedError) throw e;
      if (e?.response && NOT_FOUND_STATUSES.has(e.response.status)) {
        return false;
      }
      return this.handleAxiosError(
        `Failed to check mempool status for tx [${txId}] from dcrdata: `,
        e,
      );
    }
  };

  /**
   * validates and parses an Insight UTXO's satoshis/amount into non-negative bigint atoms
   * @param u raw Insight UTXO entry
   */
  private parseUtxoSatoshis = (u: InsightUtxo): bigint => {
    if (u.satoshis !== undefined && u.satoshis !== null) {
      const raw: unknown = u.satoshis;
      let atoms: bigint;
      if (typeof raw === 'number') {
        if (!Number.isSafeInteger(raw) || raw < 0) {
          throw new FailedError(
            `Invalid Insight UTXO satoshis [${raw}] for [${u.txid}.${u.vout}]`,
          );
        }
        atoms = BigInt(raw);
      } else if (typeof raw === 'string' && DIGITS_REGEX.test(raw.trim())) {
        atoms = BigInt(raw.trim());
      } else {
        throw new FailedError(
          `Invalid Insight UTXO satoshis [${String(raw)}] for [${u.txid}.${u.vout}]`,
        );
      }
      if (atoms > MAX_DECRED_ATOMS) {
        throw new FailedError(
          `Insight UTXO satoshis [${atoms}] exceeds Decred supply cap for [${u.txid}.${u.vout}]`,
        );
      }
      return atoms;
    }
    return dcrAmountToAtomsBigInt(u.amount);
  };

  /**
   * fetches, filters (confirmations >= 2 and matching scriptPubKey), deduplicates,
   * and optionally deterministically sorts address UTXOs
   * @param address Decred address
   * @param sort whether to sort boxes by (txId, index)
   */
  private fetchApprovedAddressUtxos = async (
    address: string,
    sort = true,
  ): Promise<Array<DecredUtxo>> => {
    const expectedScriptHex = Buffer.from(
      addressToScript(address, mainnet),
    ).toString('hex');

    const scopedUtxos = this.requestCacheStore.getStore()?.addressUtxos;
    let rawUtxos = scopedUtxos?.get(address);
    if (!rawUtxos) {
      try {
        const fetched = (
          await this.client.get<Array<InsightUtxo>>(
            `/insight/api/addr/${address}/utxo`,
          )
        ).data;
        rawUtxos = Array.isArray(fetched) ? fetched : [];
      } catch (e) {
        return this.handleAxiosError(
          `Failed to fetch UTXOs for address [${address}] from dcrdata: `,
          e,
        );
      }
      scopedUtxos?.set(address, rawUtxos);
    }

    const seenOutpoints = new Set<string>();
    const boxes: Array<DecredUtxo> = [];
    for (const u of rawUtxos) {
      if (
        (u.confirmations ?? 0) < 2 ||
        typeof u.scriptPubKey !== 'string' ||
        u.scriptPubKey.length === 0 ||
        u.scriptPubKey.toLowerCase() !== expectedScriptHex ||
        typeof u.txid !== 'string' ||
        !TXID_HEX_REGEX.test(u.txid) ||
        typeof u.vout !== 'number' ||
        !Number.isSafeInteger(u.vout) ||
        u.vout < 0
      ) {
        continue;
      }
      const key = `${u.txid.toLowerCase()}.${u.vout}`;
      if (seenOutpoints.has(key)) {
        continue;
      }
      seenOutpoints.add(key);
      boxes.push({
        txId: u.txid,
        index: u.vout,
        value: this.parseUtxoSatoshis(u),
        tree: DECRED_TX_TREE_REGULAR,
      });
    }

    if (sort) {
      boxes.sort((a, b) => {
        if (a.txId < b.txId) return -1;
        if (a.txId > b.txId) return 1;
        return a.index - b.index;
      });
    }

    return boxes;
  };
}

export default DecredDcrdataNetwork;
