import { address, Psbt } from 'bitcoinjs-lib';
import { expect, describe, it, vi } from 'vitest';

import JsonBigInt from '@rosen-bridge/json-bigint';
import { TokenMap } from '@rosen-bridge/tokens';
import {
  BoxStatus,
  NotEnoughAssetsError,
  NotEnoughValidBoxesError,
  TransactionType,
} from '@rosen-chains/abstract-chain';

import { FIRO_NETWORK, FiroTransaction, FiroTx, FiroUtxo } from '../lib';
import * as testData from './chainTestData';
import * as testUtils from './firoTestUtils';
import TestFiroNetwork from './network/testFiroNetwork';
import { TestFiroChain } from './testFiroChain';

describe('FiroChain', () => {
  describe('generateMultipleTransactions', () => {
    const network = new TestFiroNetwork();

    beforeEach(() => {
      vi.spyOn(network, 'getHeight').mockResolvedValue(123);
      vi.spyOn(network, 'getAddressAssets').mockResolvedValue({
        nativeToken: 100000000n,
        tokens: [],
      });
    });

    /**
     * @target FiroChain.generateMultipleTransactions should generate payment
     * transaction successfully
     * @dependencies
     * @scenario
     * - mock transaction order, getFeeRatio
     * - mock getCoveringBoxes, hasLockAddressEnoughAssets
     * - run test
     * - check returned value
     * @expected
     * - PaymentTransaction txType, eventId and inputUtxos should be as expected
     * - extracted order of generated transaction should be the same as input order
     * - getCoveringBoxes should have been called with correct arguments
     */
    it('should generate payment transaction successfully', async () => {
      // mock transaction order
      const order = testData.transaction2Order;
      const eventId = 'test-event-1';
      const txType = TransactionType.payment;

      const getFeeRatioSpy = vi.spyOn(network, 'getFeeRatio');
      getFeeRatioSpy.mockResolvedValue(1);

      // mock getCoveringBoxes, hasLockAddressEnoughAssets
      const firoChain = await testUtils.generateChainObject(network);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const boxSelection = (firoChain as any).boxSelection;

      const getCovBoxesSpy = vi.spyOn(boxSelection, 'getCoveringBoxes');
      getCovBoxesSpy.mockResolvedValue({
        covered: true,
        boxes: testData.largeTestUtxos,
      });
      const hasLockAddressEnoughAssetsSpy = vi.spyOn(
        firoChain,
        'hasLockAddressEnoughAssets',
      );
      hasLockAddressEnoughAssetsSpy.mockResolvedValue(true);

      // run test
      const result = await firoChain.generateMultipleTransactions(
        eventId,
        txType,
        order,
        [],
        [],
      );

      // check returned value
      expect(result.length).toBe(1);
      const firoTx = result[0] as FiroTransaction;
      expect(firoTx.txType).toEqual(txType);
      expect(firoTx.eventId).toEqual(eventId);
      expect(firoTx.inputUtxos).toEqual(
        testData.largeTestUtxos.map((utxo) => JsonBigInt.stringify(utxo)),
      );

      // extracted order of generated transaction should be the same as input order
      const extractedOrder = firoChain.extractTransactionOrder(firoTx);
      expect(extractedOrder).toEqual(order);

      // getCoveringBoxes should have been called with correct arguments
      expect(getCovBoxesSpy).toHaveBeenCalledExactlyOnceWith(
        testData.transaction2Order[0].assets,
        [],
        new Map(),
        expect.any(Object),
        expect.any(BigInt),
        undefined,
        expect.any(Function),
      );
    });

    /**
     * @target FiroChain.generateMultipleTransactions should set nonWitnessUtxo
     * only on inputs which are created by a signed transaction
     * @dependencies
     * @scenario
     * - mock transaction order, getFeeRatio
     * - mock getCoveringBoxes to return the change box of a signed transaction
     *   and another box
     * - mock hasLockAddressEnoughAssets
     * - run test with the signed transaction
     * - check returned value
     * @expected
     * - the first input should have the signed transaction as nonWitnessUtxo
     *   and the second input should not have it
     * - the second input should have the lock script and the value of its box
     *   as witnessUtxo and the first input should not have it
     */
    it('should set nonWitnessUtxo only on inputs which are created by a signed transaction', async () => {
      // mock transaction order
      const order = testData.transaction2Order;

      const getFeeRatioSpy = vi.spyOn(network, 'getFeeRatio');
      getFeeRatioSpy.mockResolvedValue(1);

      // mock getCoveringBoxes to return the change box of a signed transaction and another box
      const firoChain = await testUtils.generateChainObject(network);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const boxSelection = (firoChain as any).boxSelection;
      const getCovBoxesSpy = vi.spyOn(boxSelection, 'getCoveringBoxes');
      getCovBoxesSpy.mockResolvedValue({
        covered: true,
        boxes: [testData.transaction2ChangeUtxo, testData.largeTestUtxos[1]],
      });

      // mock hasLockAddressEnoughAssets
      const hasLockAddressEnoughAssetsSpy = vi.spyOn(
        firoChain,
        'hasLockAddressEnoughAssets',
      );
      hasLockAddressEnoughAssetsSpy.mockResolvedValue(true);

      // run test with the signed transaction
      const result = await firoChain.generateMultipleTransactions(
        'test-event-3',
        TransactionType.payment,
        order,
        [],
        [testData.transaction2SignedTxBytesHex],
      );

      // check returned value
      const psbt = Psbt.fromBuffer(Buffer.from(result[0].txBytes), {
        network: FIRO_NETWORK,
      });
      const signedTx = Psbt.fromHex(testData.transaction2SignedTxBytesHex, {
        network: FIRO_NETWORK,
      }).extractTransaction(true);
      expect(psbt.data.inputs.map((input) => input.nonWitnessUtxo)).toEqual([
        signedTx.toBuffer(),
        undefined,
      ]);
      const lockScript = address.toOutputScript(
        testData.testFiroConfigs.addresses.lock,
        FIRO_NETWORK,
      );
      expect(psbt.data.inputs.map((input) => input.witnessUtxo)).toEqual([
        undefined,
        {
          script: lockScript,
          value: Number(testData.largeTestUtxos[1].value),
        },
      ]);
    });

    /**
     * @target FiroChain.generateMultipleTransactions should throw error
     * when lock address does not have enough assets
     * @dependencies
     * @scenario
     * - mock hasLockAddressEnoughAssets to return false
     * - mock getFeeRatio
     * - run test and expect error
     * @expected
     * - generateMultipleTransactions should throw NotEnoughAssetsError
     */
    it('should throw error when lock address does not have enough assets', async () => {
      // mock hasLockAddressEnoughAssets to return false
      const firoChain = await testUtils.generateChainObject(network);
      const hasLockAddressEnoughAssetsSpy = vi.spyOn(
        firoChain,
        'hasLockAddressEnoughAssets',
      );
      hasLockAddressEnoughAssetsSpy.mockResolvedValue(false);
      const getFeeRatioSpy = vi.spyOn(network, 'getFeeRatio');
      getFeeRatioSpy.mockResolvedValue(1);

      // run test and expect error
      await expect(async () => {
        await firoChain.generateMultipleTransactions(
          'event1',
          TransactionType.payment,
          testData.transaction2Order,
          [],
          [],
        );
      }).rejects.toThrow(NotEnoughAssetsError);
    });

    /**
     * @target FiroChain.generateMultipleTransactions should throw error
     * when bank boxes cannot cover order assets
     * @dependencies
     * @scenario
     * - mock getCoveringBoxes to return covered: false
     * - mock hasLockAddressEnoughAssets
     * - mock getFeeRatio
     * - run test and expect error
     * @expected
     * - generateMultipleTransactions should throw NotEnoughValidBoxesError
     */
    it('should throw error when bank boxes cannot cover order assets', async () => {
      // mock getCoveringBoxes to return covered: false
      const firoChain = await testUtils.generateChainObject(network);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const boxSelection = (firoChain as any).boxSelection;
      const getCovBoxesSpy = vi.spyOn(boxSelection, 'getCoveringBoxes');
      getCovBoxesSpy.mockResolvedValue({
        covered: false,
        boxes: [],
      });
      const hasLockAddressEnoughAssetsSpy = vi.spyOn(
        firoChain,
        'hasLockAddressEnoughAssets',
      );
      hasLockAddressEnoughAssetsSpy.mockResolvedValue(true);
      const getFeeRatioSpy = vi.spyOn(network, 'getFeeRatio');
      getFeeRatioSpy.mockResolvedValue(1);

      // run test and expect error
      await expect(async () => {
        await firoChain.generateMultipleTransactions(
          'event1',
          TransactionType.payment,
          testData.transaction2Order,
          [],
          [],
        );
      }).rejects.toThrow(NotEnoughValidBoxesError);
    });

    /**
     * @target FiroChain.generateMultipleTransactions should generate payment
     * while considering forbidden boxes caused by a serialized unsigned transaction
     * @dependencies
     * @scenario
     * - mock transaction order, getFeeRatio
     * - mock getCoveringBoxes to check forbidden boxes
     * - mock hasLockAddressEnoughAssets
     * - serialize an unsigned transaction and pass it in serializedSignedTransactions array
     * - run test and check that forbidden boxes are extracted from the serialized tx
     * - check returned value
     * @expected
     * - PaymentTransaction should be generated successfully
     * - forbidden boxes from serialized unsigned tx should be passed to getCoveringBoxes
     */
    it('should handle forbidden boxes from serialized unsigned transaction', async () => {
      // mock transaction order
      const order = testData.transaction2Order;
      const eventId = 'test-event-2';
      const txType = TransactionType.payment;

      const getFeeRatioSpy = vi.spyOn(network, 'getFeeRatio');
      getFeeRatioSpy.mockResolvedValue(1);

      // mock getCoveringBoxes
      const firoChain = await testUtils.generateChainObject(network);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const boxSelection = (firoChain as any).boxSelection;
      const getCovBoxesSpy = vi.spyOn(boxSelection, 'getCoveringBoxes');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      getCovBoxesSpy.mockImplementation(async (...args: any[]) => {
        const forbiddenBoxIds = args[1] as Array<string>;
        // Check that forbidden box IDs are passed
        if (forbiddenBoxIds.length > 0) {
          return {
            covered: true,
            boxes: [testData.largeTestUtxos[0]], // Use first UTXO (4B satoshis, enough to cover order)
          };
        }
        return {
          covered: true,
          boxes: testData.largeTestUtxos,
        };
      });

      const hasLockAddressEnoughAssetsSpy = vi.spyOn(
        firoChain,
        'hasLockAddressEnoughAssets',
      );
      hasLockAddressEnoughAssetsSpy.mockResolvedValue(true);

      // Create unsigned transaction and serialize it as hex
      const unsignedTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      const serializedUnsignedTx = Buffer.from(unsignedTx.txBytes).toString(
        'hex',
      );

      // run test - passing serialized unsigned tx in serializedSignedTransactions array
      const result = await firoChain.generateMultipleTransactions(
        eventId,
        txType,
        order,
        [],
        [serializedUnsignedTx],
      );

      // check returned value
      expect(result.length).toBe(1);
      const firoTx = result[0] as FiroTransaction;
      expect(firoTx.txType).toEqual(txType);
      expect(firoTx.eventId).toEqual(eventId);

      // Verify getCoveringBoxes was called with forbidden boxes
      expect(getCovBoxesSpy).toHaveBeenCalled();
      const callArgs = getCovBoxesSpy.mock.calls[0];
      const forbiddenBoxIds = callArgs[1] as Array<string>;
      expect(forbiddenBoxIds.length).toBeGreaterThan(0);
    });
  });

  describe('verifyPaymentTransaction', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.verifyPaymentTransaction should return true
     * when data is consistent
     * @dependencies
     * @scenario
     * - mock a FiroTransaction
     * - spy getUtxo
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return true
     * - getUtxo should not have been called, since the inputs have
     *   nonWitnessUtxo
     */
    it('should return true when data is consistent', async () => {
      // mock a FiroTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // spy getUtxo
      const getUtxoSpy = vi.spyOn(network, 'getUtxo');

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(true);

      // check if function got called
      expect(getUtxoSpy).not.toHaveBeenCalled();
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when transaction id is wrong
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with changed txId
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when transaction id is wrong', async () => {
      // mock a FiroTransaction with changed txId
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      paymentTx.txId = testUtils.generateRandomId();

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when number of utxos is wrong
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with less utxos
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when number of utxos is wrong', async () => {
      // mock a FiroTransaction with less utxos
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      paymentTx.inputUtxos.pop();

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when at least one of the utxos is wrong
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with changed utxo
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when at least one of the utxos is wrong', async () => {
      // mock a FiroTransaction with changed utxo
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      paymentTx.inputUtxos[0] = JsonBigInt.stringify({
        txId: testUtils.generateRandomId(),
        index: 0,
        value: 10000000,
      });

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when an input value differs from the parent output value
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with changed input value
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when an input value differs from the parent output value', async () => {
      // mock a FiroTransaction with changed input value
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      paymentTx.inputUtxos[0] = JsonBigInt.stringify({
        ...JsonBigInt.parse(paymentTx.inputUtxos[0]),
        value: 400000000n,
      });

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when nonWitnessUtxo id does not match the input
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with wrong nonWitnessUtxo
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when nonWitnessUtxo id does not match the input', async () => {
      // mock a FiroTransaction with wrong nonWitnessUtxo
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionWrongParentTxPaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when parent output script is not the lock script
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with a parent output of another script
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when parent output script is not the lock script', async () => {
      // mock a FiroTransaction with a parent output of another script
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionWrongParentScriptPaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when nonWitnessUtxo is not parsable
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with an unparsable nonWitnessUtxo
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when nonWitnessUtxo is not parsable', async () => {
      // mock a FiroTransaction with an unparsable nonWitnessUtxo
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionUnparsableNonWitnessUtxoPaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when parent transaction has no output at the input index
     * @dependencies
     * @scenario
     * - mock a FiroTransaction whose input references a missing parent output
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when parent transaction has no output at the input index', async () => {
      // mock a FiroTransaction whose input references a missing parent output
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionMissingParentOutputPaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return true
     * when inputs with witnessUtxo are consistent with the network
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with witnessUtxo on its inputs
     * - mock getUtxo to return the input utxos
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return true
     * - getUtxo should have been called for both inputs
     */
    it('should return true when inputs with witnessUtxo are consistent with the network', async () => {
      // mock a FiroTransaction with witnessUtxo on its inputs
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionWitnessUtxoPaymentTransaction,
      );

      // mock getUtxo to return the input utxos
      const getUtxoSpy = vi.spyOn(network, 'getUtxo');
      getUtxoSpy.mockImplementation(async (boxId: string) => {
        if (boxId === testData.transaction2Input0BoxId)
          return JsonBigInt.parse(paymentTx.inputUtxos[0]);
        else if (boxId === testData.transaction2Input1BoxId)
          return JsonBigInt.parse(paymentTx.inputUtxos[1]);
        else
          throw Error(
            `TestError: getUtxo is called with wrong boxId [${boxId}]`,
          );
      });

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(true);

      // check if function got called
      expect(getUtxoSpy).toHaveBeenCalledTimes(2);
      expect(getUtxoSpy).toHaveBeenNthCalledWith(
        1,
        testData.transaction2Input0BoxId,
      );
      expect(getUtxoSpy).toHaveBeenNthCalledWith(
        2,
        testData.transaction2Input1BoxId,
      );
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when witnessUtxo script is not the lock script
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with a witnessUtxo of another script
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when witnessUtxo script is not the lock script', async () => {
      // mock a FiroTransaction with a witnessUtxo of another script
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionWrongWitnessScriptPaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when an input value differs from the witnessUtxo value
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with witnessUtxo and changed input value
     * - mock getUtxo to return the changed input utxos
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when an input value differs from the witnessUtxo value', async () => {
      // mock a FiroTransaction with witnessUtxo and changed input value
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionWitnessUtxoPaymentTransaction,
      );
      paymentTx.inputUtxos[0] = JsonBigInt.stringify({
        ...JsonBigInt.parse(paymentTx.inputUtxos[0]),
        value: 400000000n,
      });

      // mock getUtxo to return the changed input utxos
      const getUtxoSpy = vi.spyOn(network, 'getUtxo');
      getUtxoSpy.mockImplementation(async (boxId: string) => {
        if (boxId === testData.transaction2Input0BoxId)
          return JsonBigInt.parse(paymentTx.inputUtxos[0]);
        else if (boxId === testData.transaction2Input1BoxId)
          return JsonBigInt.parse(paymentTx.inputUtxos[1]);
        else
          throw Error(
            `TestError: getUtxo is called with wrong boxId [${boxId}]`,
          );
      });

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when an input value differs from the network utxo value
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with witnessUtxo on its inputs
     * - mock getUtxo to return another value for the first input
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when an input value differs from the network utxo value', async () => {
      // mock a FiroTransaction with witnessUtxo on its inputs
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionWitnessUtxoPaymentTransaction,
      );

      // mock getUtxo to return another value for the first input
      vi.spyOn(network, 'getUtxo').mockResolvedValue({
        ...JsonBigInt.parse(paymentTx.inputUtxos[0]),
        value: 400000000n,
      });

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when an input has both nonWitnessUtxo and witnessUtxo
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with both nonWitnessUtxo and witnessUtxo on its
     *   first input
     * - mock getUtxo to return the first input utxo
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when an input has both nonWitnessUtxo and witnessUtxo', async () => {
      // mock a FiroTransaction with both nonWitnessUtxo and witnessUtxo on its first input
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionBothInputUtxosPaymentTransaction,
      );

      // mock getUtxo to return the first input utxo
      vi.spyOn(network, 'getUtxo').mockResolvedValue(
        JsonBigInt.parse(paymentTx.inputUtxos[0]),
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });

    /**
     * @target FiroChain.verifyPaymentTransaction should return false
     * when an input has neither nonWitnessUtxo nor witnessUtxo
     * @dependencies
     * @scenario
     * - mock a FiroTransaction with neither nonWitnessUtxo nor witnessUtxo on
     *   its inputs
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when an input has neither nonWitnessUtxo nor witnessUtxo', async () => {
      // mock a FiroTransaction with neither nonWitnessUtxo nor witnessUtxo on its inputs
      const paymentTx = FiroTransaction.fromJson(
        testData.transactionNoInputUtxoPaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyPaymentTransaction(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });
  });

  describe('getTransactionAssets', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.getTransactionAssets should get transaction assets
     * successfully
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - run test
     * - check returned value
     * @expected
     * - it should extract the transaction assets correctly
     */
    it('should get transaction assets successfully', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.getTransactionAssets(paymentTx);

      // check returned value
      expect(result).toEqual(testData.transaction2Assets);
    });

    /**
     * @target FiroChain.getTransactionAssets should wrap transaction assets
     * successfully
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - run test with multi-decimal token map
     * - check returned value
     * @expected
     * - it should wrap transaction assets from 8 decimals to 3 decimals
     */
    it('should wrap transaction assets successfully', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // run test
      const firoChain =
        await testUtils.generateChainObjectWithMultiDecimalTokenMap(network);
      const result = await firoChain.getTransactionAssets(paymentTx);

      // check returned value
      expect(result).toEqual(testData.transaction2WrappedAssets);
    });
  });

  describe('extractTransactionOrder', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.extractTransactionOrder should extract transaction
     * order successfully
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - run test
     * - check returned value
     * @expected
     * - it should return transaction order
     */
    it('should extract transaction order successfully', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = firoChain.extractTransactionOrder(paymentTx);

      // check returned value
      expect(result).toEqual(testData.transaction2Order);
    });

    /**
     * @target FiroChain.extractTransactionOrder should wrap transaction order
     * successfully
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - run test with multi-decimal token map
     * - check returned value
     * @expected
     * - it should wrap transaction order from 8 decimals to 3 decimals
     */
    it('should wrap transaction order successfully', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // run test
      const firoChain =
        await testUtils.generateChainObjectWithMultiDecimalTokenMap(network);
      const result = firoChain.extractTransactionOrder(paymentTx);

      // check returned value
      expect(result).toEqual(testData.transaction2WrappedExtractionOrder);
    });
  });

  describe('verifyTransactionFee', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.verifyTransactionFee should return true when fee
     * difference is less than allowed slippage
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - mock getFeeRatio
     * - run test
     * - check returned value
     * @expected
     * - it should return true
     */
    it('should return true when fee difference is less than allowed slippage', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // Fee: 40000000 satoshis, tx size: 374 bytes (2 inputs, 2 outputs)
      // Fee ratio = 40000000 / 374 ≈ 106952
      const feeRatio = 106952;
      // mock getFeeRatio
      vi.spyOn(network, 'getFeeRatio').mockResolvedValue(feeRatio);

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyTransactionFee(paymentTx);

      // check returned value
      expect(result).toBe(true);
    });

    /**
     * @target FiroChain.verifyTransactionFee should return false when fee
     * difference is more than allowed slippage
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - mock getFeeRatio with very low value
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when fee difference is more than allowed slippage', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // mock getFeeRatio with very low value to trigger high slippage
      vi.spyOn(network, 'getFeeRatio').mockResolvedValue(1);

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.verifyTransactionFee(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });
  });

  describe('verifyTransactionExtraConditions', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.verifyTransactionExtraConditions should return true when
     * change box script matches lock script
     * @dependencies
     * @scenario
     * - mock a payment transaction with valid change box
     * - run test
     * - check returned value
     * @expected
     * - it should return true
     */
    it('should return true when change box script is valid', async () => {
      // mock a payment transaction with valid change box
      const paymentTx = FiroTransaction.fromJson(
        testData.validChangeBoxPaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result =
        await firoChain.verifyTransactionExtraConditions(paymentTx);

      // check returned value
      expect(result).toBe(true);
    });

    /**
     * @target FiroChain.verifyTransactionExtraConditions should return false when
     * change box script does not match lock script
     * @dependencies
     * @scenario
     * - mock a payment transaction with wrong change box address
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when change box script is invalid', async () => {
      // mock a payment transaction with wrong change box (aJnZc2GfHvwgNUC481EF18fkfcE9vP1EuS instead of lock address)
      const paymentTx = FiroTransaction.fromJson(
        testData.invalidChangeBoxPaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result =
        await firoChain.verifyTransactionExtraConditions(paymentTx);

      // check returned value
      expect(result).toBe(false);
    });
  });

  describe('isTxValid', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.isTxValid should return valid status when all inputs are unspent
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - mock network unspent box validation
     * - run test
     * - check returned value
     * @expected
     * - it should return true
     */
    it('should return valid status when all inputs are unspent', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // mock network validation
      const getBoxStatusSpy = vi.spyOn(network, 'getBoxStatus');
      getBoxStatusSpy.mockResolvedValue(BoxStatus.Unspent);

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.isTxValid(paymentTx);

      // check returned value
      expect(result).toEqual({
        isValid: true,
        details: undefined,
      });
      // Should be called twice - once for each input
      expect(getBoxStatusSpy).toHaveBeenCalledTimes(2);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(
        1,
        testData.transaction2Input0BoxId,
      );
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(
        2,
        testData.transaction2Input1BoxId,
      );
    });

    /**
     * @target FiroChain.isTxValid should return false when at least one input
     * is spent
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - mock a network object to return as spent for the first input
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return false and as expected invalidation
     */
    it('should return false when at least one input is spent', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // mock network validation - return spent for the first input
      const getBoxStatusSpy = vi.spyOn(network, 'getBoxStatus');
      getBoxStatusSpy.mockResolvedValue(BoxStatus.Spent);

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.isTxValid(paymentTx);

      // check returned value
      expect(result).toEqual({
        isValid: false,
        details: {
          reason: expect.any(String),
          unexpected: false,
        },
      });
      expect(getBoxStatusSpy).toHaveBeenCalledExactlyOnceWith(
        testData.transaction2Input0BoxId,
      );
    });

    /**
     * @target FiroChain.isTxValid should return false when at least one input
     * is invalid
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - mock a network object to return as invalid for the first input
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return false and as expected invalidation
     */
    it('should return false when at least one input is invalid', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // mock network validation - return invalid for the first input
      const getBoxStatusSpy = vi.spyOn(network, 'getBoxStatus');
      getBoxStatusSpy.mockResolvedValue(BoxStatus.Invalid);

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.isTxValid(paymentTx);

      // check returned value
      expect(result).toEqual({
        isValid: false,
        details: {
          reason: expect.any(String),
          unexpected: false,
        },
      });
      expect(getBoxStatusSpy).toHaveBeenCalledExactlyOnceWith(
        testData.transaction2Input0BoxId,
      );
    });

    /**
     * @target FiroChain.isTxValid should return true when inputs are not found
     * @dependencies
     * @scenario
     * - mock PaymentTransaction
     * - mock network unspent box validation
     * - run test
     * - check returned value
     * @expected
     * - it should return true
     */
    it('should return true when inputs are not found', async () => {
      // mock PaymentTransaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // mock network validation
      const getBoxStatusSpy = vi.spyOn(network, 'getBoxStatus');
      getBoxStatusSpy.mockResolvedValue(BoxStatus.NotFound);

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.isTxValid(paymentTx);

      // check returned value
      expect(result).toEqual({
        isValid: true,
        details: undefined,
      });
      // Should be called twice - once for each input
      expect(getBoxStatusSpy).toHaveBeenCalledTimes(2);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(
        1,
        testData.transaction2Input0BoxId,
      );
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(
        2,
        testData.transaction2Input1BoxId,
      );
    });
  });

  describe('getTransactionsBoxMapping', async () => {
    const network = new TestFiroNetwork();
    const tokenMap = new TokenMap();
    await tokenMap.updateConfigByJson(testData.testTokenMapRosen);
    const testInstance = new TestFiroChain(
      network,
      testData.testFiroConfigs,
      tokenMap,
      null as any, // eslint-disable-line @typescript-eslint/no-explicit-any
      async () => undefined,
    );

    /**
     * @target FiroChain.getTransactionsBoxMapping should construct mapping
     * successfully
     * @dependencies
     * @scenario
     * - mock serialized transactions
     * - run test
     * - check returned value
     * @expected
     * - it should return a map equal to constructed map
     */
    it('should construct mapping successfully', () => {
      // mock serialized transactions
      const transactions = [
        Psbt.fromHex(testData.transaction2SignedTxBytesHex, {
          network: FIRO_NETWORK,
        }),
      ];

      // run test
      const result = testInstance.callGetTransactionsBoxMapping(
        transactions,
        testData.testFiroConfigs.addresses.lock,
      );

      // check returned value
      const trackMap = new Map<string, FiroUtxo | undefined>();
      const boxMapping = testData.transaction2BoxMapping;
      boxMapping.forEach((mapping) => {
        const candidate = JsonBigInt.parse(
          mapping.serializedOutput,
        ) as FiroUtxo;
        trackMap.set(mapping.inputId, {
          txId: candidate.txId,
          index: Number(candidate.index),
          value: candidate.value,
        });
      });
      expect(result).toEqual(trackMap);
    });

    /**
     * @target FiroChain.getTransactionsBoxMapping should map inputs to
     * undefined when no valid output box found
     * @dependencies
     * @scenario
     * - mock serialized transactions
     * - run test
     * - check returned value
     * @expected
     * - it should return a map of each box to undefined
     */
    it('should map inputs to undefined when no valid output box found', () => {
      // mock serialized transactions
      const transactions = [
        Psbt.fromHex(testData.transaction2SignedTxBytesHex, {
          network: FIRO_NETWORK,
        }),
      ];

      // run test
      const result = testInstance.callGetTransactionsBoxMapping(
        transactions,
        'another address',
      );

      // check returned value
      const trackMap = new Map<string, FiroUtxo | undefined>();
      const boxMapping = testData.transaction2BoxMapping;
      boxMapping.forEach((mapping) => {
        trackMap.set(mapping.inputId, undefined);
      });
      expect(result).toEqual(trackMap);
    });
  });

  describe('signTransaction', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.signTransaction should return PaymentTransaction of the
     * signed transaction
     * @dependencies
     * @scenario
     * - mock a sign function to return signature for expected messages
     * - mock PaymentTransaction of unsigned transaction
     * - run test
     * - check returned value
     * @expected
     * - it should return PaymentTransaction of signed transaction (all fields
     *   are same as input object, except txBytes which is signed transaction)
     */
    it('should return PaymentTransaction of the signed transaction', async () => {
      // mock a sign function to return signature
      const signFunction = async (hash: Uint8Array) => {
        const hashHex = Buffer.from(hash).toString('hex');
        if (hashHex === testData.transaction2HashMessage0)
          return {
            signature: testData.transaction2Signature0,
            signatureRecovery: '',
          };
        else if (hashHex === testData.transaction2HashMessage1)
          return {
            signature: testData.transaction2Signature1,
            signatureRecovery: '',
          };
        else
          throw Error(
            `TestError: sign function is called with wrong message [${hashHex}]`,
          );
      };

      // mock PaymentTransaction of unsigned transaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network, {
        sign: signFunction,
        isInSign: vi.fn(),
      });
      const result = await firoChain.signTransaction(paymentTx);

      // check returned value
      expect(result.txId).toEqual(paymentTx.txId);
      expect(result.eventId).toEqual(paymentTx.eventId);
      expect(Buffer.from(result.txBytes).toString('hex')).toEqual(
        testData.transaction2SignedTxBytesHex,
      );
      expect(result.txType).toEqual(paymentTx.txType);
      expect(result.network).toEqual(paymentTx.network);
    });

    /**
     * @target FiroChain.signTransaction should throw error when at least signing of one message is failed
     * @dependencies
     * @scenario
     * - mock a sign function to throw error
     * - mock PaymentTransaction of unsigned transaction
     * - run test & check thrown exception
     * @expected
     * - it should throw the exact error thrown by sign function
     */
    it('should throw error when at least signing of one message is failed', async () => {
      // mock a sign function to throw error
      const signFunction = async () => {
        throw Error(`TestError: sign failed`);
      };

      // mock PaymentTransaction of unsigned transaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network, {
        sign: signFunction,
        isInSign: vi.fn(),
      });

      await expect(async () => {
        await firoChain.signTransaction(paymentTx);
      }).rejects.toThrow('TestError: sign failed');
    });
  });

  describe('rawTxToPaymentTransaction', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.rawTxToPaymentTransaction should construct transaction successfully
     * @dependencies
     * @scenario
     * - mock PSBT hex string
     * - mock network getUtxo calls
     * - run test
     * - check returned value
     * @expected
     * - it should return constructed PaymentTransaction with manual type
     */
    it('should construct transaction successfully', async () => {
      // mock PaymentTransaction
      const expectedTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      expectedTx.eventId = '';
      expectedTx.txType = TransactionType.manual;

      // mock getUtxo
      const getUtxoSpy = vi.spyOn(network, 'getUtxo');
      expectedTx.inputUtxos.forEach((utxo) =>
        getUtxoSpy.mockResolvedValueOnce(JsonBigInt.parse(utxo)),
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network);
      const result = await firoChain.rawTxToPaymentTransaction(
        Buffer.from(expectedTx.txBytes).toString('hex'),
      );

      // check returned value
      expect(result.toJson()).toEqual(expectedTx.toJson());
    });
  });

  describe('isTransactionInSign', () => {
    const network = new TestFiroNetwork();

    /**
     * @target FiroChain.isTransactionInSign should return true when at least one input is in sign
     * @dependencies
     * @scenario
     * - mock an isInSign function to return true only for one input
     * - mock PaymentTransaction of unsigned transaction
     * - run test
     * - check returned value
     * @expected
     * - it should return true
     */
    it('should return true when at least one input is in sign', async () => {
      // mock an isInSign function to return true only for one input
      const isInSignFunction = async (hash: Uint8Array) => {
        const hashHex = Buffer.from(hash).toString('hex');
        if (hashHex === testData.transaction2HashMessage0) return false;
        else if (hashHex === testData.transaction2HashMessage1) return true;
        else
          throw Error(
            `TestError: isInSign function is called with wrong message [${hashHex}]`,
          );
      };

      // mock PaymentTransaction of unsigned transaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network, {
        sign: vi.fn(),
        isInSign: isInSignFunction,
      });
      const result = await firoChain.isTransactionInSign(paymentTx);

      // check returned value
      expect(result).toEqual(true);
    });

    /**
     * @target FiroChain.isTransactionInSign should return false when no input is in sign
     * @dependencies
     * @scenario
     * - mock an isInSign function to return false only for one input
     * - mock PaymentTransaction of unsigned transaction
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when no input is in sign', async () => {
      // mock an isInSign function to return false only for one input
      const isInSignFunction = async (hash: Uint8Array) => {
        const hashHex = Buffer.from(hash).toString('hex');
        if (hashHex === testData.transaction2HashMessage0) return false;
        else if (hashHex === testData.transaction2HashMessage1) return false;
        else
          throw Error(
            `TestError: isInSign function is called with wrong message [${hashHex}]`,
          );
      };

      // mock PaymentTransaction of unsigned transaction
      const paymentTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );

      // run test
      const firoChain = await testUtils.generateChainObject(network, {
        sign: vi.fn(),
        isInSign: isInSignFunction,
      });
      const result = await firoChain.isTransactionInSign(paymentTx);

      // check returned value
      expect(result).toEqual(false);
    });
  });

  describe('getActualTxId', () => {
    /**
     * @target FiroChain.getActualTxId should return the signed tx id when it
     * is found
     * @dependencies
     * @scenario
     * - mock `resolveSignedTxId` to return the signed tx id
     * - run test
     * - check returned value
     * @expected
     * - it should return the signed tx id
     */
    it('should return the signed tx id when it is found', async () => {
      const network = new TestFiroNetwork();
      const firoChain = await testUtils.generateChainObject(network);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.spyOn(firoChain as any, 'resolveSignedTxId').mockResolvedValue(
        testData.transaction2SignedTxId,
      );

      // run test
      const result = await firoChain.getActualTxId(
        testData.transaction2UnsignedHash,
      );

      // check returned value
      expect(result).toEqual(testData.transaction2SignedTxId);
    });

    /**
     * @target FiroChain.getActualTxId should throw when the signed tx id is
     * not found
     * @dependencies
     * @scenario
     * - mock `resolveSignedTxId` to return undefined
     * - run test and expect exception thrown
     * @expected
     * - it should throw Error
     */
    it('should throw when the signed tx id is not found', async () => {
      const network = new TestFiroNetwork();
      const firoChain = await testUtils.generateChainObject(network);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.spyOn(firoChain as any, 'resolveSignedTxId').mockResolvedValue(
        undefined,
      );

      // run test and expect exception thrown
      await expect(
        firoChain.getActualTxId(testData.transaction2UnsignedHash),
      ).rejects.toThrow(Error);
    });
  });

  describe('resolveSignedTxId', () => {
    /**
     * @target FiroChain.resolveSignedTxId should return the signed tx id
     * when the saved PSBT is finalized
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return a signed transaction
     * - mock network `getTransactionSpendingInput`
     * - run test
     * - check returned value
     * @expected
     * - it should return the signed tx id
     * - network `getTransactionSpendingInput` should not have been called
     */
    it('should return the signed tx id when the saved PSBT is finalized', async () => {
      const unsignedTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      const savedTx = new FiroTransaction(
        unsignedTx.txId,
        unsignedTx.eventId,
        Buffer.from(testData.transaction2SignedTxBytesHex, 'hex'),
        unsignedTx.txType,
        unsignedTx.inputUtxos,
      );
      const getSavedTransactionById = vi.fn(async (txId: string) =>
        txId === testData.transaction2UnsignedHash ? savedTx : undefined,
      );

      const network = new TestFiroNetwork();
      const spentTxSpy = vi.spyOn(network, 'getTransactionSpendingInput');
      const firoChain = await testUtils.generateChainObject(
        network,
        testUtils.mockedSignMediator,
        getSavedTransactionById,
      );

      // run test
      const result = await firoChain.callResolveSignedTxId(
        testData.transaction2UnsignedHash,
      );

      // check returned value
      expect(result).toEqual(testData.transaction2SignedTxId);
      expect(spentTxSpy).not.toHaveBeenCalled();
    });

    /**
     * @target FiroChain.resolveSignedTxId should return the given hash
     * when no saved transaction exists
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return undefined
     * - mock network `getTransactionSpendingInput`
     * - run test
     * - check returned value
     * @expected
     * - it should return the given hash
     * - network `getTransactionSpendingInput` should not have been called
     */
    it('should return the given hash when no saved transaction exists', async () => {
      const network = new TestFiroNetwork();
      const spentTxSpy = vi.spyOn(network, 'getTransactionSpendingInput');
      const firoChain = await testUtils.generateChainObject(network);

      // run test
      const result = await firoChain.callResolveSignedTxId(
        testData.transaction2SignedTxId,
      );

      // check returned value
      expect(result).toEqual(testData.transaction2SignedTxId);
      expect(spentTxSpy).not.toHaveBeenCalled();
    });

    /**
     * @target FiroChain.resolveSignedTxId should return the spending tx id
     * when the saved PSBT is not signed and the spending tx matches it
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return an unsigned transaction with 2 inputs
     * - mock network `getTransactionSpendingInput` to return the matching tx
     * - run test
     * - check returned value and network call
     * @expected
     * - network `getTransactionSpendingInput` should have been called with
     *   index and display-order tx id of input 0
     * - saved transaction should have been read once
     * - it should return the spending tx id
     */
    it('should return the spending tx id when the saved PSBT is not signed and the spending tx matches it', async () => {
      const savedTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      const getSavedTransactionById = vi.fn(async (txId: string) =>
        txId === testData.transaction2UnsignedHash ? savedTx : undefined,
      );
      const network = new TestFiroNetwork();
      const spentTxSpy = vi
        .spyOn(network, 'getTransactionSpendingInput')
        .mockResolvedValue(testData.transaction2SpendingTx);
      const firoChain = await testUtils.generateChainObject(
        network,
        testUtils.mockedSignMediator,
        getSavedTransactionById,
      );

      // run test
      const result = await firoChain.callResolveSignedTxId(
        testData.transaction2UnsignedHash,
      );

      // check returned value and network call
      expect(spentTxSpy).toHaveBeenCalledExactlyOnceWith(
        testData.transaction2SpendingTx.inputs[0].index,
        testData.transaction2SpendingTx.inputs[0].txId,
      );
      expect(result).toEqual(testData.transaction2SignedTxId);
      expect(getSavedTransactionById).toHaveBeenCalledExactlyOnceWith(
        testData.transaction2UnsignedHash,
      );
    });

    /**
     * @target FiroChain.resolveSignedTxId should return undefined when the
     * spending tx does not match the saved PSBT
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return an unsigned transaction
     * - mock network `getTransactionSpendingInput` to return a tx with
     *   one of these differences from the saved PSBT:
     *   - different tx id of an input
     *   - different index of an input
     *   - different value of an output
     *   - different script of an output
     *   - extra input
     *   - extra output
     * - run test
     * - check returned value
     * @expected
     * - it should return undefined
     */
    it.each([
      [
        'tx id of an input',
        (tx: FiroTx) => {
          tx.inputs[0].txId = testData.transaction2SignedTxId;
        },
      ],
      [
        'index of an input',
        (tx: FiroTx) => {
          tx.inputs[1].index = 0;
        },
      ],
      [
        'value of an output',
        (tx: FiroTx) => {
          tx.outputs[1].value -= 1n;
        },
      ],
      [
        'script of an output',
        (tx: FiroTx) => {
          tx.outputs[0].scriptPubKey = tx.outputs[1].scriptPubKey;
        },
      ],
      [
        'number of inputs',
        (tx: FiroTx) => {
          tx.inputs.push({ ...tx.inputs[1], index: tx.inputs[1].index + 1 });
        },
      ],
      [
        'number of outputs',
        (tx: FiroTx) => {
          tx.outputs.push({ ...tx.outputs[1] });
        },
      ],
    ])(
      'should return undefined when the spending tx has a different %s',
      async (_, modify) => {
        const savedTx = FiroTransaction.fromJson(
          testData.transaction2PaymentTransaction,
        );
        const getSavedTransactionById = vi.fn(async (txId: string) =>
          txId === testData.transaction2UnsignedHash ? savedTx : undefined,
        );

        const spendingTx = structuredClone(testData.transaction2SpendingTx);
        modify(spendingTx);
        const network = new TestFiroNetwork();
        vi.spyOn(network, 'getTransactionSpendingInput').mockResolvedValue(
          spendingTx,
        );
        const firoChain = await testUtils.generateChainObject(
          network,
          testUtils.mockedSignMediator,
          getSavedTransactionById,
        );

        // run test
        const result = await firoChain.callResolveSignedTxId(
          testData.transaction2UnsignedHash,
        );

        // check returned value
        expect(result).toBeUndefined();
      },
    );

    /**
     * @target FiroChain.resolveSignedTxId should return undefined when no
     * spending tx is found
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return an unsigned transaction
     * - mock network `getTransactionSpendingInput` to return undefined
     * - run test
     * - check returned value
     * @expected
     * - it should return undefined
     */
    it('should return undefined when no spending tx is found', async () => {
      const savedTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      const getSavedTransactionById = vi.fn(async (txId: string) =>
        txId === testData.transaction2UnsignedHash ? savedTx : undefined,
      );

      const network = new TestFiroNetwork();
      vi.spyOn(network, 'getTransactionSpendingInput').mockResolvedValue(
        undefined,
      );
      const firoChain = await testUtils.generateChainObject(
        network,
        testUtils.mockedSignMediator,
        getSavedTransactionById,
      );

      // run test
      const result = await firoChain.callResolveSignedTxId(
        testData.transaction2UnsignedHash,
      );

      // check returned value
      expect(result).toBeUndefined();
    });
  });

  describe('isTxInMempool', () => {
    /**
     * @target FiroChain.isTxInMempool should check the network using
     * the signed tx id of the saved PSBT
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return a signed transaction
     * - mock network `isTxInMempool`
     * - run test
     * - check returned value and network call
     * @expected
     * - network `isTxInMempool` should have been called with the signed tx id
     * - it should return the network result
     */
    it.each([
      [true, 'in'],
      [false, 'not in'],
    ])(
      'should return %s when the signed tx id of the saved PSBT is %s mempool',
      async (inMempool) => {
        const unsignedTx = FiroTransaction.fromJson(
          testData.transaction2PaymentTransaction,
        );
        const savedTx = new FiroTransaction(
          unsignedTx.txId,
          unsignedTx.eventId,
          Buffer.from(testData.transaction2SignedTxBytesHex, 'hex'),
          unsignedTx.txType,
          unsignedTx.inputUtxos,
        );
        const getSavedTransactionById = vi.fn(async (txId: string) =>
          txId === testData.transaction2UnsignedHash ? savedTx : undefined,
        );

        const network = new TestFiroNetwork();
        const isTxInMempoolSpy = vi
          .spyOn(network, 'isTxInMempool')
          .mockResolvedValue(inMempool);
        const firoChain = await testUtils.generateChainObject(
          network,
          testUtils.mockedSignMediator,
          getSavedTransactionById,
        );

        // run test
        const result = await firoChain.isTxInMempool(
          testData.transaction2UnsignedHash,
        );

        // check returned value and network call
        expect(isTxInMempoolSpy).toHaveBeenCalledExactlyOnceWith(
          testData.transaction2SignedTxId,
        );
        expect(result).toEqual(inMempool);
      },
    );

    /**
     * @target FiroChain.isTxInMempool should return false without
     * calling the network when the saved PSBT is not signed
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return an unsigned transaction
     * - mock network `isTxInMempool` and `getTransactionSpendingInput`
     * - run test
     * - check returned value and network calls
     * @expected
     * - it should return false
     * - network functions should not have been called
     */
    it('should return false without calling the network when the saved PSBT is not signed', async () => {
      const savedTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      const getSavedTransactionById = vi.fn(async (txId: string) =>
        txId === testData.transaction2UnsignedHash ? savedTx : undefined,
      );

      const network = new TestFiroNetwork();
      const isTxInMempoolSpy = vi
        .spyOn(network, 'isTxInMempool')
        .mockResolvedValue(true);
      const spentTxSpy = vi.spyOn(network, 'getTransactionSpendingInput');
      const firoChain = await testUtils.generateChainObject(
        network,
        testUtils.mockedSignMediator,
        getSavedTransactionById,
      );

      // run test
      const result = await firoChain.isTxInMempool(
        testData.transaction2UnsignedHash,
      );

      // check returned value and network calls
      expect(result).toEqual(false);
      expect(isTxInMempoolSpy).not.toHaveBeenCalled();
      expect(spentTxSpy).not.toHaveBeenCalled();
    });

    /**
     * @target FiroChain.isTxInMempool should check the network using
     * the given hash when no saved transaction exists
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return undefined
     * - mock network `isTxInMempool`
     * - run test
     * - check returned value and network call
     * @expected
     * - network `isTxInMempool` should have been called with the given hash
     * - it should return the network result
     */
    it.each([
      [true, 'in'],
      [false, 'not in'],
    ])(
      'should return %s when no saved transaction exists and the given hash is %s mempool',
      async (inMempool) => {
        const network = new TestFiroNetwork();
        const isTxInMempoolSpy = vi
          .spyOn(network, 'isTxInMempool')
          .mockResolvedValue(inMempool);
        const firoChain = await testUtils.generateChainObject(network);

        // run test
        const result = await firoChain.isTxInMempool(
          testData.transaction2SignedTxId,
        );

        // check returned value and network call
        expect(isTxInMempoolSpy).toHaveBeenCalledExactlyOnceWith(
          testData.transaction2SignedTxId,
        );
        expect(result).toEqual(inMempool);
      },
    );
  });

  describe('getTxConfirmation', () => {
    /**
     * @target FiroChain.getTxConfirmation should get confirmation of the
     * signed tx id of the saved PSBT from the network
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return a signed transaction
     * - mock network `getTxConfirmation`
     * - run test
     * - check returned value and network call
     * @expected
     * - network `getTxConfirmation` should have been called with the
     *   signed tx id
     * - it should return the network result
     */
    it('should get confirmation of the signed tx id of the saved PSBT from the network', async () => {
      const unsignedTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      const savedTx = new FiroTransaction(
        unsignedTx.txId,
        unsignedTx.eventId,
        Buffer.from(testData.transaction2SignedTxBytesHex, 'hex'),
        unsignedTx.txType,
        unsignedTx.inputUtxos,
      );
      const getSavedTransactionById = vi.fn(async (txId: string) =>
        txId === testData.transaction2UnsignedHash ? savedTx : undefined,
      );

      const network = new TestFiroNetwork();
      const confirmation = 5;
      const getTxConfirmationSpy = vi
        .spyOn(network, 'getTxConfirmation')
        .mockResolvedValue(confirmation);
      const firoChain = await testUtils.generateChainObject(
        network,
        testUtils.mockedSignMediator,
        getSavedTransactionById,
      );

      // run test
      const result = await firoChain.callGetTxConfirmation(
        testData.transaction2UnsignedHash,
      );

      // check returned value and network call
      expect(getTxConfirmationSpy).toHaveBeenCalledExactlyOnceWith(
        testData.transaction2SignedTxId,
      );
      expect(result).toEqual(confirmation);
    });

    /**
     * @target FiroChain.getTxConfirmation should return -1 without calling
     * the network when the saved PSBT is not signed and no matching tx
     * is found
     * @dependencies
     * @scenario
     * - mock saved transaction lookup to return an unsigned transaction
     * - mock network `getTransactionSpendingInput` to return undefined
     * - mock network `getTxConfirmation`
     * - run test
     * - check returned value and network call
     * @expected
     * - network `getTxConfirmation` should not have been called
     * - it should return -1
     */
    it('should return -1 without calling the network when the saved PSBT is not signed and no matching tx is found', async () => {
      const savedTx = FiroTransaction.fromJson(
        testData.transaction2PaymentTransaction,
      );
      const getSavedTransactionById = vi.fn(async (txId: string) =>
        txId === testData.transaction2UnsignedHash ? savedTx : undefined,
      );

      const network = new TestFiroNetwork();
      vi.spyOn(network, 'getTransactionSpendingInput').mockResolvedValue(
        undefined,
      );
      const getTxConfirmationSpy = vi.spyOn(network, 'getTxConfirmation');
      const firoChain = await testUtils.generateChainObject(
        network,
        testUtils.mockedSignMediator,
        getSavedTransactionById,
      );

      // run test
      const result = await firoChain.callGetTxConfirmation(
        testData.transaction2UnsignedHash,
      );

      // check returned value and network call
      expect(getTxConfirmationSpy).not.toHaveBeenCalled();
      expect(result).toEqual(-1);
    });
  });
});
