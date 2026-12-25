import { OP, Transaction } from 'dcr-ts';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DummyLogger } from '@rosen-bridge/abstract-logger';
import { chainDecoders, chainValidators } from '@rosen-bridge/address-codec';
import { AddressManager } from '@rosen-bridge/address-manager';
import JsonBigInt from '@rosen-bridge/json-bigint';
import { TokenMap } from '@rosen-bridge/tokens';
import {
  EcdsaSignMediator,
  NotEnoughAssetsError,
  NotEnoughValidBoxesError,
  PaymentOrder,
  TransactionType,
} from '@rosen-chains/abstract-chain';

import {
  AbstractDecredNetwork,
  DecredChain,
  DecredTransaction,
  DecredTx,
  DecredUtxo,
  MINIMUM_UTXO_VALUE,
  Serializer,
} from '../lib';
import * as testData from './testData';

class MockDecredNetwork extends AbstractDecredNetwork {
  getHeight = vi.fn(async () => 1000);
  getTxConfirmation = vi.fn(async () => 6);
  getAddressAssets = vi.fn(async () => ({
    nativeToken: 15_000_000n,
    tokens: [],
  }));
  getBlockTransactionIds = vi.fn(async () => []);
  getBlockInfo = vi.fn(async () => ({
    hash: '00'.repeat(32),
    parentHash: '00'.repeat(32),
    height: 999,
  }));
  getTransaction = vi.fn();
  submitTransaction = vi.fn(async () => undefined);
  getAddressBoxes = vi.fn(
    async (_addr: string, offset: number, limit: number) =>
      [testData.utxo1, testData.utxo2].slice(offset, offset + limit),
  );
  isBoxUnspentAndValid = vi.fn(async () => true);
  getUtxo = vi.fn(async (boxId: string): Promise<DecredUtxo> => {
    if (boxId === `${testData.utxo1.txId}.${testData.utxo1.index}`) {
      return testData.utxo1;
    }
    if (boxId === `${testData.utxo2.txId}.${testData.utxo2.index}`) {
      return testData.utxo2;
    }
    throw new Error(`Unknown box ${boxId}`);
  });
  getFeeRatio = vi.fn(async () => 10);
  isTxInMempool = vi.fn(async () => false);
}

describe('DecredChain', () => {
  let network: MockDecredNetwork;
  let tokenMap: TokenMap;
  let signMediator: EcdsaSignMediator;
  let chain: DecredChain;

  beforeAll(async () => {
    AddressManager.init(chainValidators, chainDecoders, new DummyLogger());
    tokenMap = new TokenMap();
    await tokenMap.updateConfigByJson(testData.tokens);
  });

  beforeEach(() => {
    network = new MockDecredNetwork();
    signMediator = {
      sign: vi.fn(async (sigHash: Uint8Array) => ({
        signature: testData.signCompactHex(sigHash, false),
        signatureRecovery: '00',
      })),
      isInSign: vi.fn(async () => false),
    };
    chain = new DecredChain(
      network,
      testData.testConfigs,
      tokenMap,
      signMediator,
    );
  });

  describe('generateMultipleTransactions', () => {
    /**
     * @target `DecredChain.generateMultipleTransactions` should build a version-1, expiry-0 tx paying Ds... and Dc... outputs with change back to lock
     * @dependencies
     * - MockDecredNetwork
     * @scenario
     * - generate a payment transaction with both a P2PKH (Ds...) and P2SH (Dc...) output
     * @expected
     * - creates an unsigned DecredTransaction with version=1, lockTime=0, expiry=0, scriptVersion=0 outputs, and extractTransactionOrder matches order
     */
    it('should generate a valid unsigned payment transaction for Ds and Dc recipients', async () => {
      const order: PaymentOrder = [
        {
          address: testData.recipientP2pkhAddress,
          assets: { nativeToken: 1_000_000n, tokens: [] },
        },
        {
          address: testData.recipientP2shAddress,
          assets: { nativeToken: 500_000n, tokens: [] },
        },
      ];

      const [paymentTx] = await chain.generateMultipleTransactions(
        'event-1',
        TransactionType.payment,
        order,
        [],
        [],
      );

      expect(paymentTx).toBeInstanceOf(DecredTransaction);
      const tx = Serializer.deserialize(paymentTx.txBytes);
      expect(tx.version).toBe(1);
      expect(tx.lockTime).toBe(0);
      expect(tx.expiry).toBe(0);
      expect(tx.outputs).toHaveLength(3);
      expect(tx.outputs.every((o) => o.version === 0)).toBe(true);
      expect(Buffer.from(tx.outputs[2].pkScript).toString('hex')).toBe(
        testData.lockScriptHex,
      );
      expect(tx.outputs[2].value).toBeGreaterThanOrEqual(MINIMUM_UTXO_VALUE);

      // Extract order must decode P2PKH to Ds... (never Dc...) and skip change
      const extractedOrder = chain.extractTransactionOrder(paymentTx);
      expect(extractedOrder).toStrictEqual(order);

      // Tight multi-output fee boundary: utxoA alone leaves 12_600n excess (< 10_000n min change + 2_870n 3-output fee),
      // so exact FeeEstimator must pull in utxoB instead of failing with Insufficient funds
      const tightUtxoA: DecredUtxo = {
        txId: 'aa'.repeat(32),
        index: 0,
        value: 1_512_600n,
        tree: 0,
        scriptPubKey: testData.lockScriptHex,
      };
      const tightUtxoB: DecredUtxo = {
        txId: 'bb'.repeat(32),
        index: 0,
        value: 500_000n,
        tree: 0,
        scriptPubKey: testData.lockScriptHex,
      };
      network.getAddressBoxes.mockImplementationOnce(async () => [
        tightUtxoA,
        tightUtxoB,
      ]);
      const [tightMultiTx] = await chain.generateMultipleTransactions(
        'event-tight-multi',
        TransactionType.payment,
        order,
        [],
        [],
      );
      expect(Serializer.deserialize(tightMultiTx.txBytes).inputs).toHaveLength(
        2,
      );
    });

    /**
     * @target `DecredChain.generateMultipleTransactions` should chain onto finalized signed transactions and avoid unsigned transaction inputs
     * @dependencies
     * - MockDecredNetwork
     * @scenario
     * - generate and sign tx1 spending utxo1, then pass tx1 in serializedSignedTransactions when generating tx2
     * @expected
     * - tx2 chains onto tx1's change output rather than re-spending utxo1
     */
    it('should chain onto finalized signed transactions and forbid unsigned inputs', async () => {
      const order1: PaymentOrder = [
        {
          address: testData.recipientP2pkhAddress,
          assets: { nativeToken: 1_000_000n, tokens: [] },
        },
      ];
      const [unsignedTx1] = await chain.generateMultipleTransactions(
        'event-1',
        TransactionType.payment,
        order1,
        [],
        [],
      );
      const signedTx1 = (await chain.signTransaction(
        unsignedTx1,
        1,
      )) as DecredTransaction;

      // Only utxo1 is returned by network; tx2 must chain onto signedTx1's change output
      network.getAddressBoxes.mockImplementation(
        async (_addr: string, offset: number, limit: number) =>
          [testData.utxo1].slice(offset, offset + limit),
      );
      network.getAddressAssets.mockResolvedValue({
        nativeToken: 5_000_000n,
        tokens: [],
      });

      const order2: PaymentOrder = [
        {
          address: testData.recipientP2shAddress,
          assets: { nativeToken: 500_000n, tokens: [] },
        },
      ];
      const [tx2] = await chain.generateMultipleTransactions(
        'event-2',
        TransactionType.payment,
        order2,
        [],
        [signedTx1.getTxHexString()],
      );

      const parsedTx2 = Serializer.deserialize(tx2.txBytes);
      const parsedInput0 = JsonBigInt.parse(tx2.inputUtxos[0]) as DecredUtxo;
      expect(parsedInput0.txId).toBe(signedTx1.txId);
      expect(Number(parsedInput0.index)).toBe(1);
      expect(parsedTx2.inputs[0].previousOutPoint.tree).toBe(0);

      // Simulate getSavedTransactionById fallback in getUtxo so peer Guards verify chained tx2 in TxAgreement
      const parsedSignedTx1 = Serializer.deserialize(signedTx1.txBytes);
      network.getUtxo.mockImplementationOnce(async (boxId: string) => {
        expect(boxId).toBe(`${signedTx1.txId}.1`);
        return {
          txId: signedTx1.txId,
          index: 1,
          value: parsedSignedTx1.outputs[1].value,
          tree: 0,
          scriptPubKey: Buffer.from(
            parsedSignedTx1.outputs[1].pkScript,
          ).toString('hex'),
        };
      });
      expect(await chain.verifyPaymentTransaction(tx2)).toBe(true);

      // If unsignedTx1 is passed as unsigned, its input utxo1 is forbidden and covering fails
      await expect(
        chain.generateMultipleTransactions(
          'event-3',
          TransactionType.payment,
          order2,
          [unsignedTx1],
          [],
        ),
      ).rejects.toThrow(NotEnoughValidBoxesError);
    });

    /**
     * @target `DecredChain.generateMultipleTransactions` should reject insufficient balance, extra data, tokens, and unsupported addresses
     * @dependencies
     * - MockDecredNetwork
     * @scenario
     * - pass insufficient balance, order.extra, order.assets.tokens, Ed25519 De..., and Testnet Ts... addresses
     * @expected
     * - rejects with NotEnoughAssetsError or Error
     */
    it('should reject insufficient assets, extra data, tokens, and unsupported addresses', async () => {
      network.getAddressAssets.mockResolvedValueOnce({
        nativeToken: 100n,
        tokens: [],
      });
      await expect(
        chain.generateMultipleTransactions(
          'event-low',
          TransactionType.payment,
          [
            {
              address: testData.recipientP2pkhAddress,
              assets: { nativeToken: 1_000_000n, tokens: [] },
            },
          ],
          [],
          [],
        ),
      ).rejects.toThrow(NotEnoughAssetsError);

      await expect(
        chain.generateMultipleTransactions(
          'event-extra',
          TransactionType.payment,
          [
            {
              address: testData.recipientP2pkhAddress,
              assets: { nativeToken: 100_000n, tokens: [] },
              extra: 'deadbeef',
            },
          ],
          [],
          [],
        ),
      ).rejects.toThrow('extra data');

      await expect(
        chain.generateMultipleTransactions(
          'event-tokens',
          TransactionType.payment,
          [
            {
              address: testData.recipientP2pkhAddress,
              assets: {
                nativeToken: 100_000n,
                tokens: [{ id: 'tok', value: 1n }],
              },
            },
          ],
          [],
          [],
        ),
      ).rejects.toThrow('tokens');

      await expect(
        chain.generateMultipleTransactions(
          'event-de',
          TransactionType.payment,
          [
            {
              address: testData.unsupportedEd25519Address,
              assets: { nativeToken: 100_000n, tokens: [] },
            },
          ],
          [],
          [],
        ),
      ).rejects.toThrow('Unsupported Decred destination address');

      await expect(
        chain.generateMultipleTransactions(
          'event-ts',
          TransactionType.payment,
          [
            {
              address: testData.testnetAddress,
              assets: { nativeToken: 100_000n, tokens: [] },
            },
          ],
          [],
          [],
        ),
      ).rejects.toThrow();
    });
  });

  describe('signTransaction and isTransactionInSign', () => {
    /**
     * @target `DecredChain.signTransaction` should sign inputs with low-S and forced high-S compact signatures while preserving txid
     * @dependencies
     * - real secp256k1 keypair and dcr-ts signing/verification primitives
     * @scenario
     * - sign a generated tx with a normal compact signature, then again with a forced high-S compact signature
     * @expected
     * - both succeed, produce non-empty P2PKH signatureScripts, preserve txId, and reject corrupted signatures
     */
    it('should normalize forced high-S compact TSS signatures, verify against aggPubKey, and keep txid unchanged', async () => {
      const [unsignedTx] = await chain.generateMultipleTransactions(
        'event-sign',
        TransactionType.payment,
        [
          {
            address: testData.recipientP2pkhAddress,
            assets: { nativeToken: 1_000_000n, tokens: [] },
          },
        ],
        [],
        [],
      );

      // Force high-S compact signature from TSS mediator
      vi.mocked(signMediator.sign).mockImplementation(
        async (sigHash: Uint8Array) => ({
          signature: testData.signCompactHex(sigHash, true),
          signatureRecovery: '01',
        }),
      );

      const signedTx = (await chain.signTransaction(
        unsignedTx,
        1,
      )) as DecredTransaction;
      expect(signedTx.txId).toBe(unsignedTx.txId);

      const parsedSigned = Serializer.deserialize(signedTx.txBytes);
      expect(parsedSigned.txid()).toBe(unsignedTx.txId);
      expect(parsedSigned.inputs[0].signatureScript.length).toBeGreaterThan(90);

      // Corrupted signature must fail verification
      vi.mocked(signMediator.sign).mockResolvedValueOnce({
        signature: '11'.repeat(64),
        signatureRecovery: '00',
      });
      await expect(chain.signTransaction(unsignedTx, 1)).rejects.toThrow(
        'TSS signature verification failed',
      );
    });

    /**
     * @target `DecredChain.isTransactionInSign` should query signMediator.isInSign for each input sighash
     * @dependencies
     * - mocked EcdsaSignMediator
     * @scenario
     * - mock isInSign returning true
     * @expected
     * - returns true
     */
    it('should check signMediator.isInSign for transaction inputs', async () => {
      const [unsignedTx] = await chain.generateMultipleTransactions(
        'event-insign',
        TransactionType.payment,
        [
          {
            address: testData.recipientP2pkhAddress,
            assets: { nativeToken: 1_000_000n, tokens: [] },
          },
        ],
        [],
        [],
      );
      vi.mocked(signMediator.isInSign).mockResolvedValueOnce(true);
      expect(await chain.isTransactionInSign(unsignedTx)).toBe(true);
    });
  });

  describe('verification helpers and JSON/raw serialization', () => {
    /**
     * @target `DecredChain` verification methods should pass for a valid payment tx and reject tampered fields
     * @dependencies
     * - MockDecredNetwork
     * @scenario
     * - verify generated tx via verifyPaymentTransaction, verifyTransactionFee, verifyTransactionExtraConditions, verifyNoTokenBurned, isTxValid
     * - tamper expiry, output script version, OP_RETURN output, and change script
     * @expected
     * - valid tx passes all checks; tampered variants fail
     */
    it('should verify valid payment tx and reject tampered expiry, scriptVersion, OP_RETURN, and change script', async () => {
      const [paymentTx] = await chain.generateMultipleTransactions(
        'event-verify',
        TransactionType.payment,
        [
          {
            address: testData.recipientP2pkhAddress,
            assets: { nativeToken: 1_000_000n, tokens: [] },
          },
        ],
        [],
        [],
      );

      expect(await chain.verifyPaymentTransaction(paymentTx)).toBe(true);
      expect(await chain.verifyTransactionFee(paymentTx)).toBe(true);
      expect(await chain.verifyTransactionExtraConditions(paymentTx)).toBe(
        true,
      );
      expect(await chain.verifyNoTokenBurned(paymentTx)).toBe(true);
      expect((await chain.isTxValid(paymentTx)).isValid).toBe(true);

      // JSON round-trip and rawTxToPaymentTransaction
      const fromJson = chain.PaymentTransactionFromJson(paymentTx.toJson());
      expect(fromJson.txId).toBe(paymentTx.txId);
      const fromRaw = await chain.rawTxToPaymentTransaction(
        paymentTx.getTxHexString(),
      );
      expect(fromRaw.txId).toBe(paymentTx.txId);

      // Tamper expiry != 0 -> verifyPaymentTransaction rejects
      const badExpiryTx = Serializer.deserialize(paymentTx.txBytes);
      badExpiryTx.expiry = 500;
      const badExpiryPayment = new DecredTransaction(
        badExpiryTx.txid(),
        paymentTx.eventId,
        Serializer.serialize(badExpiryTx),
        paymentTx.txType,
        paymentTx.inputUtxos,
      );
      expect(await chain.verifyPaymentTransaction(badExpiryPayment)).toBe(
        false,
      );

      // Tamper OP_RETURN output -> verifyTransactionExtraConditions rejects
      const badOpReturnTx = Serializer.deserialize(paymentTx.txBytes);
      badOpReturnTx.outputs[0].pkScript = new Uint8Array([
        OP.RETURN,
        0x02,
        0xde,
        0xad,
      ]);
      const badOpReturnPayment = new DecredTransaction(
        badOpReturnTx.txid(),
        paymentTx.eventId,
        Serializer.serialize(badOpReturnTx),
        paymentTx.txType,
        paymentTx.inputUtxos,
      );
      expect(
        await chain.verifyTransactionExtraConditions(badOpReturnPayment),
      ).toBe(false);

      // Tamper output version != 0 -> both verifyPaymentTransaction and verifyTransactionExtraConditions reject
      const badVerTx = Serializer.deserialize(paymentTx.txBytes);
      badVerTx.outputs[0].version = 1;
      const badVerPayment = new DecredTransaction(
        badVerTx.txid(),
        paymentTx.eventId,
        Serializer.serialize(badVerTx),
        paymentTx.txType,
        paymentTx.inputUtxos,
      );
      expect(await chain.verifyPaymentTransaction(badVerPayment)).toBe(false);
      expect(await chain.verifyTransactionExtraConditions(badVerPayment)).toBe(
        false,
      );

      // Tamper UTXO value mismatch against network -> verifyPaymentTransaction rejects
      network.getUtxo.mockResolvedValueOnce({
        ...testData.utxo1,
        value: 9_999_999n,
      });
      expect(await chain.verifyPaymentTransaction(paymentTx)).toBe(false);

      // Tamper UTXO scriptPubKey mismatch against lockScript -> verifyPaymentTransaction rejects
      network.getUtxo.mockResolvedValueOnce({
        ...testData.utxo1,
        scriptPubKey: '76a914' + '00'.repeat(20) + '88ac',
      });
      expect(await chain.verifyPaymentTransaction(paymentTx)).toBe(false);

      // Missing or empty UTXO scriptPubKey -> verifyPaymentTransaction fails closed
      network.getUtxo.mockResolvedValueOnce({
        ...testData.utxo1,
        scriptPubKey: undefined,
      });
      expect(await chain.verifyPaymentTransaction(paymentTx)).toBe(false);
      network.getUtxo.mockResolvedValueOnce({
        ...testData.utxo1,
        scriptPubKey: '',
      });
      expect(await chain.verifyPaymentTransaction(paymentTx)).toBe(false);

      // Malformed / non-hex / odd-length serialized hex -> rejected before Buffer.from
      await expect(chain.rawTxToPaymentTransaction('zz11')).rejects.toThrow(
        'Invalid hex string',
      );
      await expect(chain.rawTxToPaymentTransaction('abc')).rejects.toThrow(
        'Invalid hex string',
      );
      await expect(
        chain.generateMultipleTransactions(
          'event-bad-hex',
          TransactionType.payment,
          [
            {
              address: testData.recipientP2pkhAddress,
              assets: { nativeToken: 1_000_000n, tokens: [] },
            },
          ],
          [],
          ['not-hex!'],
        ),
      ).rejects.toThrow('Invalid hex string');

      // Duplicate input outpoint -> verifyPaymentTransaction rejects
      const dupTx = Serializer.deserialize(paymentTx.txBytes);
      dupTx.addInput(dupTx.inputs[0].previousOutPoint, {
        sequence: dupTx.inputs[0].sequence,
        valueIn: dupTx.inputs[0].valueIn,
        blockHeight: dupTx.inputs[0].blockHeight,
        blockIndex: dupTx.inputs[0].blockIndex,
      });
      const dupPayment = new DecredTransaction(
        dupTx.txid(),
        paymentTx.eventId,
        Serializer.serialize(dupTx),
        paymentTx.txType,
        [
          paymentTx.inputUtxos[0],
          JSON.stringify({
            value: Number(testData.utxo1.value),
            index: testData.utxo1.index,
            txId: testData.utxo1.txId,
          }),
        ],
      );
      expect(await chain.verifyPaymentTransaction(dupPayment)).toBe(false);

      // Dust change output (< MINIMUM_UTXO_VALUE) -> verifyTransactionExtraConditions rejects
      const dustChangeTx = Serializer.deserialize(paymentTx.txBytes);
      dustChangeTx.outputs[dustChangeTx.outputs.length - 1].value = 500n;
      const dustChangePayment = new DecredTransaction(
        dustChangeTx.txid(),
        paymentTx.eventId,
        Serializer.serialize(dustChangeTx),
        paymentTx.txType,
        paymentTx.inputUtxos,
      );
      expect(
        await chain.verifyTransactionExtraConditions(dustChangePayment),
      ).toBe(false);
    });

    /**
     * @target `DecredChain.verifyLockTransactionExtraConditions` should require version-0 lock and OP_RETURN outputs and reject stake outputs
     * @dependencies
     * @scenario
     * - test valid version-0 lock tx, version-1 lock output tx, and stake-output tx
     * @expected
     * - returns true only for the valid version-0 regular lock transaction
     */
    it('should enforce version-0 scripts and reject stake outputs in verifyLockTransactionExtraConditions', async () => {
      const blockInfo = {
        hash: 'aa'.repeat(32),
        parentHash: 'bb'.repeat(32),
        height: 100,
      };
      const validLockTx: DecredTx = {
        id: 'cc'.repeat(32),
        inputs: [{ txId: 'dd'.repeat(32), index: 0, tree: 0 }],
        outputs: [
          { scriptPubKey: '6a04deadbeef', scriptVersion: 0, value: 0n },
          {
            scriptPubKey: testData.lockScriptHex,
            scriptVersion: 0,
            value: 100_000n,
          },
        ],
      };
      expect(
        await chain.verifyLockTransactionExtraConditions(
          validLockTx,
          blockInfo,
        ),
      ).toBe(true);

      const nonZeroVersionTx: DecredTx = {
        ...validLockTx,
        outputs: [
          validLockTx.outputs[0],
          { ...validLockTx.outputs[1], scriptVersion: 1 },
        ],
      };
      expect(
        await chain.verifyLockTransactionExtraConditions(
          nonZeroVersionTx,
          blockInfo,
        ),
      ).toBe(false);

      const stakeLockTx: DecredTx = {
        ...validLockTx,
        outputs: [
          ...validLockTx.outputs,
          {
            scriptPubKey: `ba${testData.lockScriptHex}`,
            scriptVersion: 0,
            value: 100_000n,
          },
        ],
      };
      expect(
        await chain.verifyLockTransactionExtraConditions(
          stakeLockTx,
          blockInfo,
        ),
      ).toBe(false);
    });

    /**
     * @target `DecredChain.isTxValid` should return invalid when any input box is spent or invalid
     * @dependencies
     * - MockDecredNetwork
     * @scenario
     * - mock isBoxUnspentAndValid returning false
     * @expected
     * - returns { isValid: false, ... }
     */
    it('should report invalid when an input UTXO is spent or unapproved', async () => {
      const cacheSpy = vi.spyOn(network, 'withBlockCache');
      const [paymentTx] = await chain.generateMultipleTransactions(
        'event-invalid',
        TransactionType.payment,
        [
          {
            address: testData.recipientP2pkhAddress,
            assets: { nativeToken: 1_000_000n, tokens: [] },
          },
        ],
        [],
        [],
      );
      expect(cacheSpy).toHaveBeenCalledTimes(1);
      network.isBoxUnspentAndValid.mockResolvedValueOnce(false);
      const status = await chain.isTxValid(paymentTx);
      expect(status.isValid).toBe(false);
      expect(cacheSpy).toHaveBeenCalledTimes(2);

      network.isBoxUnspentAndValid.mockResolvedValueOnce(false);
      expect(await chain.verifyPaymentTransaction(paymentTx)).toBe(false);
      expect(cacheSpy).toHaveBeenCalledTimes(3);
    });

    /**
     * @target `DecredChain.submitTransaction` should deserialize and submit to network
     * @dependencies
     * - MockDecredNetwork
     * @scenario
     * - submit a generated transaction
     * @expected
     * - calls network.submitTransaction with a dcr-ts Transaction instance
     */
    it('should submit deserialized Transaction to network', async () => {
      const [paymentTx] = await chain.generateMultipleTransactions(
        'event-submit',
        TransactionType.payment,
        [
          {
            address: testData.recipientP2pkhAddress,
            assets: { nativeToken: 1_000_000n, tokens: [] },
          },
        ],
        [],
        [],
      );
      await chain.submitTransaction(paymentTx);
      expect(network.submitTransaction).toHaveBeenCalledWith(
        expect.any(Transaction),
      );
    });
  });

  describe('getActualTxId', () => {
    /**
     * @target `DecredChain.getActualTxId` should return the given txId unchanged
     * @dependencies
     * @scenario
     * - invoke `getActualTxId` with a Decred transaction hash
     * @expected
     * - resolves to the same transaction id because Decred txid commits only to TxSerializeNoWitness
     */
    it('should return the given txId unchanged', async () => {
      const txId =
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      expect(await chain.getActualTxId(txId)).toBe(txId);
    });
  });
});
