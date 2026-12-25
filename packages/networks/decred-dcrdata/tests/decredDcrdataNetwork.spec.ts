import { outPointFromTxid, Transaction } from 'dcr-ts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FailedError } from '@rosen-chains/abstract-chain';
import { DECRED_MINIMUM_FEE_RATIO } from '@rosen-chains/decred';
import RateLimitedAxios from '@rosen-clients/rate-limited-axios';

import { DecredDcrdataNetwork } from '../lib';
import * as testData from './testData';

describe('DecredDcrdataNetwork', () => {
  let network: DecredDcrdataNetwork;
  let getMock: ReturnType<typeof vi.fn>;
  let postMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    getMock = vi.fn();
    postMock = vi.fn();
    vi.spyOn(RateLimitedAxios, 'create').mockReturnValue({
      get: getMock,
      post: postMock,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    network = new DecredDcrdataNetwork('https://data.dcr.pw');
  });

  describe('getHeight and getBlockInfo', () => {
    /**
     * @target `DecredDcrdataNetwork.getHeight` should return best height as-is
     * @dependencies
     * - mocked axios get
     * @scenario
     * - return 105000 and '105000' from /api/block/best/height
     * @expected
     * - returns 105000
     */
    it('should return best block height as-is', async () => {
      getMock
        .mockResolvedValueOnce({ data: 105000 })
        .mockResolvedValueOnce({ data: '105000' });

      expect(await network.getHeight()).toBe(105000);
      expect(await network.getHeight()).toBe(105000);
    });

    /**
     * @target `DecredDcrdataNetwork.getBlockInfo` should query /verbose and return height - 1
     * @dependencies
     * - mocked axios get
     * @scenario
     * - request getBlockInfo(hash101Approve)
     * @expected
     * - calls /api/block/hash/{hash}/verbose (not /header) and returns height=100, parentHash=hash100
     */
    it('should map voting block B[h+1] to bridge BlockInfo at height h via /verbose', async () => {
      getMock.mockResolvedValueOnce({ data: testData.verboseBlock101Approve });

      const info = await network.getBlockInfo(testData.hash101Approve);
      expect(getMock).toHaveBeenCalledWith(
        `/api/block/hash/${testData.hash101Approve}/verbose`,
      );
      expect(info).toStrictEqual({
        hash: testData.hash101Approve,
        parentHash: testData.hash100,
        height: 100,
      });
    });
  });

  describe('getBlockTransactionIds and getTransaction', () => {
    /**
     * @target `DecredDcrdataNetwork.getBlockTransactionIds` should return regular tx ids only when voting block approves on main chain
     * @dependencies
     * - mocked axios get
     * @scenario
     * - test approved voting block, disapproved voting block (votebits=0x0004), and orphaned voting block (confirmations=-1)
     * @expected
     * - returns tx array (ignoring stx) only when approved; returns [] on disapproval or orphan
     */
    it('should return regular tx ids when approved and [] when disapproved or orphaned', async () => {
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return { data: testData.verboseBlock101Approve };
        }
        if (path === `/api/block/hash/${testData.hash100}/tx`) {
          return { data: testData.block100Txs };
        }
        if (path === `/api/block/hash/${testData.hash101Disapprove}/verbose`) {
          return { data: testData.verboseBlock101Disapprove };
        }
        if (path === `/api/block/hash/${testData.hash101Orphan}/verbose`) {
          return { data: testData.verboseBlock101Orphan };
        }
        throw new Error(`Unexpected path: ${path}`);
      });

      expect(
        await network.getBlockTransactionIds(testData.hash101Approve),
      ).toStrictEqual(testData.block100Txs.tx);
      expect(
        await network.getBlockTransactionIds(testData.hash101Disapprove),
      ).toStrictEqual([]);
      expect(
        await network.getBlockTransactionIds(testData.hash101Orphan),
      ).toStrictEqual([]);
    });

    /**
     * @target `DecredDcrdataNetwork.getTransaction` should verify approval, block match, and regular tree, preserving scriptVersion
     * @dependencies
     * - mocked axios get
     * @scenario
     * - fetch approved regular tx, then reject disapproved voting block and stake-tree tx
     * @expected
     * - returns mapped DecredTx with bigint atoms and scriptVersion=0 for valid case; throws FailedError otherwise
     */
    it('should return approved regular DecredTx and reject disapproved or stake-tree transactions', async () => {
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return { data: testData.verboseBlock101Approve };
        }
        if (path === `/api/block/hash/${testData.hash101Disapprove}/verbose`) {
          return { data: testData.verboseBlock101Disapprove };
        }
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/tx/${testData.txId2}`) {
          return {
            data: {
              ...testData.nativeRegularTx,
              txid: testData.txId2,
              tree: 1,
            },
          };
        }
        throw new Error(`Unexpected path: ${path}`);
      });

      const tx = await network.getTransaction(
        testData.txId1,
        testData.hash101Approve,
      );
      expect(tx).toStrictEqual({
        id: testData.txId1,
        inputs: [{ txId: testData.prevTxId, index: 0, tree: 0 }],
        outputs: [
          { scriptPubKey: '6a04deadbeef', scriptVersion: 0, value: 0n },
          {
            scriptPubKey: testData.lockScriptHex,
            scriptVersion: 0,
            value: 25_000_000n,
          },
        ],
      });

      await expect(
        network.getTransaction(testData.txId1, testData.hash101Disapprove),
      ).rejects.toThrow(FailedError);
      await expect(
        network.getTransaction(testData.txId2, testData.hash101Approve),
      ).rejects.toThrow(FailedError);
    });
  });

  describe('getTxConfirmation (vote-aware stake-invalidation gate)', () => {
    /**
     * @target `DecredDcrdataNetwork.getTxConfirmation` should return -1 on both HTTP 404 (data.dcr.pw) and HTTP 422 (Go dcrdata)
     * @dependencies
     * - mocked axios get
     * @scenario
     * - reject /api/tx/{id} with status 404 then status 422
     * @expected
     * - returns -1 for both
     */
    it('should return -1 for unknown txid on both HTTP 404 and HTTP 422', async () => {
      getMock
        .mockRejectedValueOnce({ response: { status: 404, data: 'not found' } })
        .mockRejectedValueOnce({
          response: { status: 422, data: 'unknown tx' },
        });

      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);
      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);

      // HTTP 400 is malformed input / backend error and must throw FailedError (never silently return -1)
      getMock.mockRejectedValueOnce({
        response: { status: 400, data: 'bad request' },
      });
      await expect(network.getTxConfirmation(testData.txId1)).rejects.toThrow(
        FailedError,
      );
    });

    /**
     * @target `DecredDcrdataNetwork` should reject non-hex hashes/txids before issuing HTTP requests and reject mismatched response IDs or broken chain linkage
     * @dependencies
     * - mocked axios get
     * @scenario
     * - pass traversal/non-hex ids, mismatched response hash/txid, and voting blocks with wrong previousblockhash or height
     * @expected
     * - rejects invalid hex without calling client.get, throws FailedError on response ID mismatch, and returns -1 on broken chain linkage
     */
    it('should validate hex ids before HTTP calls and verify response IDs and chain linkage', async () => {
      await expect(network.getBlockTransactionIds('../best')).rejects.toThrow(
        FailedError,
      );
      await expect(network.getTxConfirmation('not-a-hex-txid')).rejects.toThrow(
        FailedError,
      );
      await expect(network.isTxInMempool('../mempool')).rejects.toThrow(
        FailedError,
      );
      expect(getMock).not.toHaveBeenCalled();

      // Mismatched verbose block hash -> throws FailedError
      getMock.mockResolvedValueOnce({
        data: { ...testData.verboseBlock101Approve, hash: testData.hash100 },
      });
      await expect(
        network.getBlockInfo(testData.hash101Approve),
      ).rejects.toThrow(FailedError);

      // Mismatched txid -> throws FailedError
      getMock.mockResolvedValueOnce({
        data: { ...testData.nativeRegularTx, txid: testData.txId2 },
      });
      await expect(network.getTxConfirmation(testData.txId1)).rejects.toThrow(
        FailedError,
      );

      // Broken votingBlock.previousblockhash -> returns -1
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100 };
        }
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return {
            data: {
              ...testData.verboseBlock101Approve,
              previousblockhash: testData.hash99,
            },
          };
        }
        throw new Error(`Unexpected path: ${path}`);
      });
      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);

      // Broken votingBlock.height -> returns -1
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100 };
        }
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return {
            data: {
              ...testData.verboseBlock101Approve,
              height: 102,
            },
          };
        }
        throw new Error(`Unexpected path: ${path}`);
      });
      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);
    });

    /**
     * @target `DecredDcrdataNetwork.getTxConfirmation` should return -1 for mempool and 0 for unvoted tip (confirmations === 1)
     * @dependencies
     * - mocked axios get
     * @scenario
     * - mock mempool tx (confirmations=0, no block) and tip tx (confirmations=1)
     * @expected
     * - returns -1 for mempool and 0 for unvoted tip without querying next block
     */
    it('should return -1 for mempool and 0 for unvoted tip (confirmations === 1)', async () => {
      getMock
        .mockResolvedValueOnce({
          data: {
            ...testData.nativeRegularTx,
            confirmations: 0,
            block: undefined,
          },
        })
        .mockResolvedValueOnce({
          data: { ...testData.nativeRegularTx, confirmations: 1 },
        });

      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);
      expect(await network.getTxConfirmation(testData.txId1)).toBe(0);
      expect(getMock).toHaveBeenCalledTimes(2);
    });

    /**
     * @target `DecredDcrdataNetwork.getTxConfirmation` should return -1 for orphaned or disapproved containing blocks and tx.confirmations - 1 when approved
     * @dependencies
     * - mocked axios get
     * @scenario
     * - test orphaned containing block (mocking /header to return positive confirmations to fail if /header is queried), disapproved next block, and approved next block
     * @expected
     * - returns -1 on orphan, -1 on disapproval, and 6 (7 - 1) on approval
     */
    it('should handle orphan (via /verbose only), disapproval, and approval accurately', async () => {
      // 1. Orphaned containing block (mock /header to positive confirmations to catch misuse)
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return {
            data: {
              ...testData.nativeRegularTx,
              block: {
                ...testData.nativeRegularTx.block!,
                blockhash: testData.hash100Orphan,
              },
            },
          };
        }
        if (path === `/api/block/hash/${testData.hash100Orphan}/verbose`) {
          return { data: testData.verboseBlock100Orphan };
        }
        if (path === `/api/block/hash/${testData.hash100Orphan}/header`) {
          return { data: testData.verboseBlock100 };
        }
        throw new Error(`Unexpected path: ${path}`);
      });

      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);
      expect(getMock).toHaveBeenCalledWith(
        `/api/block/hash/${testData.hash100Orphan}/verbose`,
      );
      expect(getMock).not.toHaveBeenCalledWith(
        `/api/block/hash/${testData.hash100Orphan}/header`,
      );

      // 2. Containing block disapproved by nextblockhash (votebits=0x0004)
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100DisapprovedParent };
        }
        if (path === `/api/block/hash/${testData.hash101Disapprove}/verbose`) {
          return { data: testData.verboseBlock101Disapprove };
        }
        throw new Error(`Unexpected path: ${path}`);
      });
      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);

      // 3. Containing block approved by nextblockhash (votebits=0x0001)
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100 };
        }
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return { data: testData.verboseBlock101Approve };
        }
        throw new Error(`Unexpected path: ${path}`);
      });
      expect(await network.getTxConfirmation(testData.txId1)).toBe(6);

      // 4. data.dcr.pw HTTP 404 on orphaned containingBlock or votingBlock /verbose -> returns -1 (never throws FailedError)
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100 };
        }
        const err = new Error('not found') as Error & {
          response?: { status: number; data: unknown };
        };
        err.response = { status: 404, data: { error: 'block not found' } };
        throw err;
      });
      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);
    });

    /**
     * @target `DecredDcrdataNetwork.getTxConfirmation` should reject non-regular trees and clamp confirmations to containingBlock.confirmations - 1
     * @dependencies
     * - mocked axios get
     * @scenario
     * - return a stake-tree tx (tree=1), then an approved regular tx whose raw confirmations (7) exceed containingBlock.confirmations (3) after a tip reorg
     * @expected
     * - returns -1 for stake tree and 2 (Math.min(7, 3) - 1) under tip-race clamping
     */
    it('should return -1 for non-regular trees and clamp confirmations against containingBlock', async () => {
      getMock.mockResolvedValueOnce({
        data: { ...testData.nativeRegularTx, tree: 1 },
      });
      expect(await network.getTxConfirmation(testData.txId1)).toBe(-1);

      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: { ...testData.nativeRegularTx, confirmations: 7 } };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: { ...testData.verboseBlock100, confirmations: 3 } };
        }
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return { data: testData.verboseBlock101Approve };
        }
        throw new Error(`Unexpected path: ${path}`);
      });
      expect(await network.getTxConfirmation(testData.txId1)).toBe(2);
    });
  });

  describe('UTXO, balance, fee, broadcast, and mempool endpoints', () => {
    /**
     * @target `getAddressAssets` and `getAddressBoxes` should exclude confirmations < 2 and match balances identically
     * @dependencies
     * - mocked axios get
     * @scenario
     * - return 4 Insight UTXOs (2 approved matching script, 1 unvoted conf=1, 1 mismatched script)
     * @expected
     * - both exclude conf=1 and mismatched script; getAddressBoxes sorts deterministically and sums to getAddressAssets.nativeToken
     */
    it('should filter confirmations >= 2, sort deterministically, and match getAddressAssets to getAddressBoxes', async () => {
      getMock.mockResolvedValue({ data: testData.insightUtxos });

      const assets = await network.getAddressAssets(testData.lockAddress);
      const boxes = await network.getAddressBoxes(testData.lockAddress, 0, 10);
      const paged = await network.getAddressBoxes(testData.lockAddress, 1, 1);

      expect(assets).toStrictEqual({ nativeToken: 125_000_000n, tokens: [] });
      expect(boxes).toStrictEqual([
        { txId: testData.txId1, index: 1, value: 25_000_000n, tree: 0 },
        { txId: testData.txId2, index: 0, value: 100_000_000n, tree: 0 },
      ]);
      expect(paged).toStrictEqual([boxes[1]]);

      // Duplicate outpoints are deduplicated and malformed satoshis throw FailedError
      getMock.mockResolvedValueOnce({
        data: [testData.insightUtxos[0], { ...testData.insightUtxos[0] }],
      });
      expect(
        await network.getAddressAssets(testData.lockAddress),
      ).toStrictEqual({ nativeToken: 100_000_000n, tokens: [] });

      getMock.mockResolvedValueOnce({
        data: [{ ...testData.insightUtxos[0], satoshis: -100 }],
      });
      await expect(
        network.getAddressAssets(testData.lockAddress),
      ).rejects.toThrow(FailedError);

      getMock.mockResolvedValueOnce({
        data: [{ ...testData.insightUtxos[0], satoshis: 12.5 }],
      });
      await expect(
        network.getAddressAssets(testData.lockAddress),
      ).rejects.toThrow(FailedError);

      // Inside withBlockCache, getAddressAssets + getAddressBoxes share a single /utxo HTTP fetch
      getMock.mockClear();
      getMock.mockResolvedValue({ data: testData.insightUtxos });
      await network.withBlockCache(async () => {
        const cachedAssets = await network.getAddressAssets(
          testData.lockAddress,
        );
        const cachedBoxes = await network.getAddressBoxes(
          testData.lockAddress,
          0,
          10,
        );
        expect(cachedAssets.nativeToken).toBe(125_000_000n);
        expect(cachedBoxes).toHaveLength(2);
      });
      expect(getMock).toHaveBeenCalledTimes(1);
    });

    /**
     * @target `isBoxUnspentAndValid` should require approved confirmation >= 1 and null spentTxId
     * @dependencies
     * - mocked axios get
     * @scenario
     * - check unvoted tx (false), approved+unspent (true), and approved+spent (false)
     * @expected
     * - returns false, true, false respectively
     */
    it('should validate UTXO approval and unspent status in isBoxUnspentAndValid', async () => {
      // Unvoted tip -> false
      getMock.mockResolvedValueOnce({
        data: { ...testData.nativeRegularTx, confirmations: 1 },
      });
      expect(await network.isBoxUnspentAndValid(`${testData.txId1}.1`)).toBe(
        false,
      );

      // Approved & unspent -> true
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100 };
        }
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return { data: testData.verboseBlock101Approve };
        }
        if (path === `/insight/api/tx/${testData.txId1}`) {
          return { data: testData.insightTxUnspent };
        }
        throw new Error(`Unexpected path: ${path}`);
      });
      expect(await network.isBoxUnspentAndValid(`${testData.txId1}.1`)).toBe(
        true,
      );

      // Approved & spent -> false
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100 };
        }
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return { data: testData.verboseBlock101Approve };
        }
        if (path === `/insight/api/tx/${testData.txId1}`) {
          return { data: testData.insightTxSpent };
        }
        throw new Error(`Unexpected path: ${path}`);
      });
      expect(await network.isBoxUnspentAndValid(`${testData.txId1}.1`)).toBe(
        false,
      );
    });

    /**
     * @target `getUtxo`, `getFeeRatio`, `submitTransaction`, `isTxInMempool`
     * @dependencies
     * - mocked axios get/post
     * @scenario
     * - exercise remaining AbstractDecredNetwork methods including version!==0 rejection and fee clamping
     * @expected
     * - each method matches Section 6.4 B specification
     */
    it('should implement getUtxo, getFeeRatio, submitTransaction, and isTxInMempool', async () => {
      // getUtxo valid, non-zero version rejection, disapproved tx rejection, and saved-tx fallback
      getMock
        .mockResolvedValueOnce({ data: testData.nativeRegularTx })
        .mockResolvedValueOnce({
          data: {
            ...testData.nativeRegularTx,
            vout: [
              testData.nativeRegularTx.vout[0],
              { ...testData.nativeRegularTx.vout[1], version: 1 },
            ],
          },
        })
        .mockResolvedValueOnce({
          data: { ...testData.nativeRegularTx, confirmations: -1 },
        });
      expect(await network.getUtxo(`${testData.txId1}.1`)).toStrictEqual({
        txId: testData.txId1,
        index: 1,
        value: 25_000_000n,
        tree: 0,
        scriptPubKey: testData.lockScriptHex,
      });
      await expect(network.getUtxo(`${testData.txId1}.1`)).rejects.toThrow(
        FailedError,
      );
      await expect(network.getUtxo(`${testData.txId1}.1`)).rejects.toThrow(
        FailedError,
      );
      await expect(network.getUtxo(`${testData.txId1}.`)).rejects.toThrow(
        FailedError,
      );

      // Saved local signed Guard transaction fallback when unbroadcast parent tx returns 404 on dcrdata
      const savedSigned = new Transaction();
      savedSigned.addInput(outPointFromTxid(testData.prevTxId, 0, 0), {
        signatureScript: new Uint8Array([0x01, 0x02]),
      });
      savedSigned.addOutput(
        50_000_000n,
        new Uint8Array(Buffer.from(testData.lockScriptHex, 'hex')),
        0,
      );
      const savedTxId = savedSigned.txid();

      const savedUnsigned = new Transaction();
      savedUnsigned.addInput(outPointFromTxid(testData.prevTxId, 1, 0));
      savedUnsigned.addOutput(
        50_000_000n,
        new Uint8Array(Buffer.from(testData.lockScriptHex, 'hex')),
        0,
      );
      const unsignedTxId = savedUnsigned.txid();

      const networkWithSaved = new DecredDcrdataNetwork(
        'https://data.dcr.pw',
        undefined,
        async (id: string) => {
          if (id === savedTxId) {
            return {
              txId: savedTxId,
              txBytes: savedSigned.serialize(),
            } as never;
          }
          if (id === unsignedTxId) {
            return {
              txId: unsignedTxId,
              txBytes: savedUnsigned.serialize(),
            } as never;
          }
          return undefined;
        },
        8000,
      );
      getMock.mockRejectedValueOnce({
        response: { status: 404, data: { error: 'tx not found' } },
      });
      expect(await networkWithSaved.getUtxo(`${savedTxId}.0`)).toStrictEqual({
        txId: savedTxId,
        index: 0,
        value: 50_000_000n,
        tree: 0,
        scriptPubKey: testData.lockScriptHex,
      });

      getMock.mockRejectedValueOnce({
        response: { status: 404, data: { error: 'tx not found' } },
      });
      await expect(
        networkWithSaved.getUtxo(`${unsignedTxId}.0`),
      ).rejects.toThrow(FailedError);

      // getFeeRatio: 0.0001 -> 10, 0.00025 -> 25, sub-atom float -> 10, <=0 / non-object -> fallback 10, >1 DCR/kB -> FailedError
      getMock
        .mockResolvedValueOnce({ data: { '6': 0.0001 } })
        .mockResolvedValueOnce({ data: { '6': 0.00025 } })
        .mockResolvedValueOnce({ data: { '6': 0.000100004 } })
        .mockResolvedValueOnce({ data: { '6': -1 } })
        .mockResolvedValueOnce({ data: null })
        .mockResolvedValueOnce({ data: { '6': 2.5 } });
      expect(await network.getFeeRatio()).toBe(10);
      expect(await network.getFeeRatio()).toBe(25);
      expect(await network.getFeeRatio()).toBe(10);
      expect(await network.getFeeRatio()).toBe(DECRED_MINIMUM_FEE_RATIO);
      expect(await network.getFeeRatio()).toBe(DECRED_MINIMUM_FEE_RATIO);
      await expect(network.getFeeRatio()).rejects.toThrow(FailedError);

      // submitTransaction
      postMock.mockResolvedValueOnce({ data: { txid: testData.txId1 } });
      const tx = new Transaction();
      tx.addInput(outPointFromTxid(testData.prevTxId, 0, 0));
      await network.submitTransaction(tx);
      expect(postMock).toHaveBeenCalledWith('/insight/api/tx/send', {
        rawtx: Buffer.from(tx.serialize()).toString('hex'),
      });

      // isTxInMempool (0 -> true, 2 -> false, 404/422 -> false)
      getMock
        .mockResolvedValueOnce({
          data: { txid: testData.txId1, confirmations: 0, vout: [] },
        })
        .mockResolvedValueOnce({
          data: { txid: testData.txId1, confirmations: 2, vout: [] },
        })
        .mockRejectedValueOnce({
          response: { status: 404, data: 'not found' },
        });
      expect(await network.isTxInMempool(testData.txId1)).toBe(true);
      expect(await network.isTxInMempool(testData.txId1)).toBe(false);
      expect(await network.isTxInMempool(testData.txId1)).toBe(false);
    });

    /**
     * @target `DecredDcrdataNetwork.withBlockCache` should coalesce repeated `/verbose` fetches within a verification scope
     * @dependencies
     * - mocked axios get
     * @scenario
     * - run getBlockTransactionIds, getTransaction, and getBlockInfo for the same voting block inside withBlockCache, then call getBlockInfo outside the scope
     * @expected
     * - only 1 GET to /verbose inside withBlockCache (3 total GETs instead of 5), and a fresh GET outside withBlockCache
     */
    it('should coalesce repeated /verbose block fetches inside withBlockCache and fetch fresh outside it', async () => {
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return { data: testData.verboseBlock101Approve };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100 };
        }
        if (path === `/api/block/hash/${testData.hash100}/tx`) {
          return { data: testData.block100Txs };
        }
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        throw new Error(`Unexpected path: ${path}`);
      });

      await network.withBlockCache(async () => {
        expect(
          await network.getBlockTransactionIds(testData.hash101Approve),
        ).toStrictEqual(testData.block100Txs.tx);
        expect(
          (
            await network.getTransaction(
              testData.txId1,
              testData.hash101Approve,
            )
          ).id,
        ).toBe(testData.txId1);
        expect(
          (await network.getBlockInfo(testData.hash101Approve)).height,
        ).toBe(100);
        // getTxConfirmation reuses cached /api/tx/{txId} and cached /verbose for hash101Approve
        expect(await network.getTxConfirmation(testData.txId1)).toBe(6);
      });

      const verboseCalls = getMock.mock.calls.filter(
        ([path]) =>
          path === `/api/block/hash/${testData.hash101Approve}/verbose`,
      );
      const txCalls = getMock.mock.calls.filter(
        ([path]) => path === `/api/tx/${testData.txId1}`,
      );
      expect(verboseCalls).toHaveLength(1);
      expect(txCalls).toHaveLength(1);
      expect(getMock).toHaveBeenCalledTimes(4);

      // Outside withBlockCache, a new lookup fetches fresh data
      await network.getBlockInfo(testData.hash101Approve);
      const verboseCallsAfter = getMock.mock.calls.filter(
        ([path]) =>
          path === `/api/block/hash/${testData.hash101Approve}/verbose`,
      );
      expect(verboseCallsAfter).toHaveLength(2);
    });

    /**
     * @target `DecredDcrdataNetwork.isInputBoxValidForPayment` should admit unspent outputs of signed saved Guard transactions, reject unsigned/spent/non-v0 saved outputs, and fall back to `isBoxUnspentAndValid`
     * @dependencies
     * - mocked axios get
     * - getSavedTransactionById callback
     * @scenario
     * - check signed saved tx (404 unbroadcast, unspent on Insight, spent on Insight, non-v0 output), unsigned saved tx, and external approved/disapproved boxes
     * @expected
     * - returns true only for unspent version-0 outputs of signed saved txs or approved unspent external boxes
     */
    it('should validate signed saved Guard outputs, reject unsigned/spent/non-v0 saved outputs, and fall back to isBoxUnspentAndValid', async () => {
      const signedSaved = new Transaction();
      signedSaved.addInput(outPointFromTxid(testData.prevTxId, 0, 0), {
        signatureScript: new Uint8Array([0x01, 0x02]),
      });
      signedSaved.addOutput(
        50_000_000n,
        new Uint8Array(Buffer.from(testData.lockScriptHex, 'hex')),
        0,
      );
      signedSaved.addOutput(
        10_000_000n,
        new Uint8Array(Buffer.from(testData.lockScriptHex, 'hex')),
        1,
      );
      const signedTxId = signedSaved.txid();

      const unsignedSaved = new Transaction();
      unsignedSaved.addInput(outPointFromTxid(testData.prevTxId, 1, 0));
      unsignedSaved.addOutput(
        50_000_000n,
        new Uint8Array(Buffer.from(testData.lockScriptHex, 'hex')),
        0,
      );
      const unsignedTxId = unsignedSaved.txid();

      const networkWithSaved = new DecredDcrdataNetwork(
        'https://data.dcr.pw',
        undefined,
        async (id: string) => {
          if (id === signedTxId) {
            return {
              txId: signedTxId,
              txBytes: signedSaved.serialize(),
            } as never;
          }
          if (id === unsignedTxId) {
            return {
              txId: unsignedTxId,
              txBytes: unsignedSaved.serialize(),
            } as never;
          }
          return undefined;
        },
        8000,
      );

      // Signed saved tx not yet indexed on dcrdata (404) -> true
      getMock.mockRejectedValueOnce({
        response: { status: 404, data: { error: 'tx not found' } },
      });
      expect(
        await networkWithSaved.isInputBoxValidForPayment(`${signedTxId}.0`),
      ).toBe(true);

      // Signed saved tx unspent on Insight -> true
      getMock.mockResolvedValueOnce({
        data: {
          txid: signedTxId,
          confirmations: 0,
          vout: [{ value: 0.5, n: 0, spentTxId: null }],
        },
      });
      expect(
        await networkWithSaved.isInputBoxValidForPayment(`${signedTxId}.0`),
      ).toBe(true);

      // Signed saved tx disapproved/orphaned on Insight (confirmations < 0) -> false
      getMock.mockResolvedValueOnce({
        data: {
          txid: signedTxId,
          confirmations: -1,
          vout: [{ value: 0.5, n: 0, spentTxId: null }],
        },
      });
      expect(
        await networkWithSaved.isInputBoxValidForPayment(`${signedTxId}.0`),
      ).toBe(false);

      // Signed saved tx with corrupted txBytes -> returns false cleanly (no throw)
      const corruptNetwork = new DecredDcrdataNetwork(
        'https://data.dcr.pw',
        undefined,
        async () =>
          ({
            txId: signedTxId,
            txBytes: new Uint8Array([0xff, 0xff]),
          }) as never,
      );
      expect(
        await corruptNetwork.isInputBoxValidForPayment(`${signedTxId}.0`),
      ).toBe(false);

      // Signed saved tx already spent on Insight -> false
      getMock.mockResolvedValueOnce({
        data: {
          txid: signedTxId,
          confirmations: 1,
          vout: [{ value: 0.5, n: 0, spentTxId: 'aa'.repeat(32) }],
        },
      });
      expect(
        await networkWithSaved.isInputBoxValidForPayment(`${signedTxId}.0`),
      ).toBe(false);

      // Signed saved tx with non-zero script version -> false (no network call)
      expect(
        await networkWithSaved.isInputBoxValidForPayment(`${signedTxId}.1`),
      ).toBe(false);

      // Unsigned saved tx -> false (no network call)
      expect(
        await networkWithSaved.isInputBoxValidForPayment(`${unsignedTxId}.0`),
      ).toBe(false);

      // External box falls back to isBoxUnspentAndValid (approved & unspent -> true)
      getMock.mockImplementation(async (path: string) => {
        if (path === `/api/tx/${testData.txId1}`) {
          return { data: testData.nativeRegularTx };
        }
        if (path === `/api/block/hash/${testData.hash100}/verbose`) {
          return { data: testData.verboseBlock100 };
        }
        if (path === `/api/block/hash/${testData.hash101Approve}/verbose`) {
          return { data: testData.verboseBlock101Approve };
        }
        if (path === `/insight/api/tx/${testData.txId1}`) {
          return { data: testData.insightTxUnspent };
        }
        throw new Error(`Unexpected path: ${path}`);
      });
      expect(
        await networkWithSaved.isInputBoxValidForPayment(`${testData.txId1}.1`),
      ).toBe(true);
    });
  });
});
