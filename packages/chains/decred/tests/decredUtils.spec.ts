import {
  addressToScript,
  mainnet,
  outPointFromTxid,
  Transaction,
} from 'dcr-ts';
import { describe, expect, it } from 'vitest';

import {
  dcrAmountToAtomsBigInt,
  DECRED_INPUT_SIZE,
  DECRED_OUTPUT_SIZE,
  DECRED_TX_BASE_SIZE,
  estimateSignedTxSize,
  estimateSignedTxSizeForCounts,
  estimateSignedTxSizeFromOutputBytes,
  estimateTxFee,
  getTxInputBoxId,
  isStakeOrTreasuryScriptBytes,
  isTxSigned,
  outputSerializedSize,
} from '../lib';
import * as testData from './testData';

describe('decredUtils', () => {
  /**
   * @target `estimateSignedTxSize` should match base + N*input + M*output for P2PKH outputs and adjust for P2SH outputs
   * @dependencies
   * - dcr-ts Transaction
   * @scenario
   * - build 1-in/2-out P2PKH tx and 1-in/1-P2SH + 1-P2PKH tx
   * @expected
   * - P2PKH tx size equals 15 + 166 + 2*36 = 253 bytes; P2SH output reduces size by 2 bytes (251)
   */
  it('should compute exact worst-case signed wire size and fee', () => {
    const p2pkhScript = addressToScript(
      testData.recipientP2pkhAddress,
      mainnet,
    );
    const p2shScript = addressToScript(testData.recipientP2shAddress, mainnet);

    const txP2pkh = new Transaction();
    txP2pkh.addInput(outPointFromTxid(testData.utxo1.txId, 0, 0), {
      valueIn: testData.utxo1.value,
    });
    txP2pkh.addOutput(1_000_000n, p2pkhScript, 0);
    txP2pkh.addOutput(3_990_000n, p2pkhScript, 0);

    expect(estimateSignedTxSize(txP2pkh)).toBe(
      DECRED_TX_BASE_SIZE + DECRED_INPUT_SIZE + 2 * DECRED_OUTPUT_SIZE,
    );
    expect(estimateTxFee(txP2pkh, 10)).toBe(2530n);

    const txP2sh = new Transaction();
    txP2sh.addInput(outPointFromTxid(testData.utxo1.txId, 0, 0), {
      valueIn: testData.utxo1.value,
    });
    txP2sh.addOutput(1_000_000n, p2shScript, 0);
    txP2sh.addOutput(3_990_000n, p2pkhScript, 0);

    expect(estimateSignedTxSize(txP2sh)).toBe(251);
    expect(
      estimateSignedTxSizeFromOutputBytes(
        1,
        2,
        outputSerializedSize(p2shScript.length) +
          outputSerializedSize(p2pkhScript.length),
      ),
    ).toBe(
      estimateSignedTxSizeForCounts(1, [p2shScript.length, p2pkhScript.length]),
    );
  });

  /**
   * @target `getTxInputBoxId` and `isTxSigned` should reflect input outpoints and signature scripts
   * @dependencies
   * - dcr-ts Transaction
   * @scenario
   * - inspect unsigned then signed transaction input
   * @expected
   * - getTxInputBoxId reverses internal hash back to display txid; isTxSigned flips from false to true
   */
  it('should extract display-order boxId and detect signed inputs', () => {
    const tx = new Transaction();
    tx.addInput(outPointFromTxid(testData.utxo2.txId, 1, 0), {
      valueIn: testData.utxo2.value,
    });

    expect(getTxInputBoxId(tx.inputs[0])).toBe(`${testData.utxo2.txId}.1`);
    expect(isTxSigned(tx)).toBe(false);

    tx.inputs[0].signatureScript = new Uint8Array([0x01, 0x02]);
    expect(isTxSigned(tx)).toBe(true);
  });

  /**
   * @target `dcrAmountToAtomsBigInt` should convert floats and scientific notation safely
   * @dependencies
   * - dcr-ts dcrToAtoms
   * @scenario
   * - pass 1e-7, 0.1, '1e-8', and reject negative values
   * @expected
   * - returns exact bigint atoms and throws on invalid values
   */
  it('should convert DCR amounts including scientific notation to bigint atoms', () => {
    expect(dcrAmountToAtomsBigInt(1e-7)).toBe(10n);
    expect(dcrAmountToAtomsBigInt(0.1)).toBe(10_000_000n);
    expect(dcrAmountToAtomsBigInt('1e-8')).toBe(1n);
    expect(() => dcrAmountToAtomsBigInt(-0.5)).toThrow();
    expect(() => dcrAmountToAtomsBigInt('-1')).toThrow();
    expect(() => dcrAmountToAtomsBigInt('9'.repeat(100))).toThrow();
    expect(() => dcrAmountToAtomsBigInt(`0.${'0'.repeat(70)}1`)).toThrow();
  });

  /**
   * @target `isStakeOrTreasuryScriptBytes` should detect stake and treasury prefix opcodes without rejecting OP_SHA256
   * @dependencies
   * @scenario
   * - test 0xba..0xbd, 0xc1..0xc3 versus 0xc0 (OP_SHA256) and 0x76 (P2PKH)
   * @expected
   * - returns true for stake/treasury opcodes and false for OP_SHA256 and P2PKH
   */
  it('should detect stake and treasury output script prefixes', () => {
    for (const op of [0xba, 0xbb, 0xbc, 0xbd, 0xc1, 0xc2, 0xc3]) {
      expect(isStakeOrTreasuryScriptBytes(new Uint8Array([op, 0x76]))).toBe(
        true,
      );
    }
    expect(isStakeOrTreasuryScriptBytes(new Uint8Array([0xc0, 0x76]))).toBe(
      false,
    );
    expect(isStakeOrTreasuryScriptBytes(new Uint8Array([0x76, 0xa9]))).toBe(
      false,
    );
  });
});
