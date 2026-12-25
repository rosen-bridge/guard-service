import {
  addressFromPkScript,
  addressFromPubKey,
  addressToScript,
  assertCompressedPubKey,
  calcSignatureHash,
  classifyScript,
  compactSignatureToDer,
  decodeAddress,
  mainnet,
  MAX_SEQUENCE,
  NULL_BLOCK_HEIGHT,
  NULL_BLOCK_INDEX,
  OP,
  outPointFromTxid,
  sigHashPrefixAll,
  SigHashType,
  signatureScriptFromCompact,
  Transaction,
  verifyHash,
} from 'dcr-ts';

import { AbstractLogger } from '@rosen-bridge/abstract-logger';
import { BitcoinBoxSelection } from '@rosen-bridge/bitcoin-utxo-selection';
import JsonBigInt from '@rosen-bridge/json-bigint';
import { DecredRosenExtractor } from '@rosen-bridge/rosen-extractor';
import { RosenAmount, TokenMap } from '@rosen-bridge/tokens';
import {
  AbstractUtxoChain,
  BlockInfo,
  ChainUtils,
  EcdsaSignMediator,
  NotEnoughAssetsError,
  NotEnoughValidBoxesError,
  PaymentOrder,
  PaymentTransaction,
  SigningStatus,
  SinglePayment,
  TransactionAssetBalance,
  TransactionType,
  ValidityStatus,
} from '@rosen-chains/abstract-chain';

import {
  DCR,
  DECRED_CHAIN,
  DECRED_MAX_STANDARD_TX_SIZE,
  DECRED_NO_EXPIRY,
  DECRED_SCRIPT_VERSION,
  DECRED_TX_TREE_REGULAR,
  DECRED_TX_VERSION,
  MINIMUM_UTXO_VALUE,
  TSS_SIGNATURE_SIZE,
} from './constants';
import DecredTransaction from './decredTransaction';
import {
  estimateSignedTxSizeForCounts,
  estimateSignedTxSizeFromOutputBytes,
  estimateTxFee,
  getTxInputBoxId,
  isStakeOrTreasuryScriptBytes,
  isStakeOrTreasuryScriptHex,
  isTxSigned,
  outputSerializedSize,
} from './decredUtils';
import AbstractDecredNetwork from './network/abstractDecredNetwork';
import Serializer from './serializer';
import { DecredConfigs, DecredTx, DecredUtxo } from './types';

const SUPPORTED_PAYOUT_KINDS = new Set(['pubkeyhash-ecdsa', 'scripthash']);
const HEX_REGEX = /^[0-9a-f]+$/i;

const assertEvenHex = (hex: string, label: string): void => {
  if (
    typeof hex !== 'string' ||
    hex.length === 0 ||
    hex.length % 2 !== 0 ||
    !HEX_REGEX.test(hex)
  ) {
    throw new Error(`Invalid hex string for ${label}`);
  }
};

class DecredChain extends AbstractUtxoChain<DecredTx, DecredUtxo> {
  declare network: AbstractDecredNetwork;
  declare configs: DecredConfigs;
  CHAIN = DECRED_CHAIN;
  NATIVE_TOKEN_ID = DCR;
  extractor: DecredRosenExtractor;
  protected boxSelection: BitcoinBoxSelection;
  protected signMediator: EcdsaSignMediator;
  protected lockScript: string;
  protected lockScriptBytes: Uint8Array;

  constructor(
    network: AbstractDecredNetwork,
    configs: DecredConfigs,
    tokens: TokenMap,
    signMediator: EcdsaSignMediator,
    logger?: AbstractLogger,
  ) {
    super(network, configs, tokens, logger);
    const decodedLock = decodeAddress(this.configs.addresses.lock, mainnet);
    if (decodedLock.kind !== 'pubkeyhash-ecdsa') {
      throw new Error(
        `Decred lock address [${this.configs.addresses.lock}] must be a mainnet P2PKH (Ds...) address`,
      );
    }
    this.lockScriptBytes = addressToScript(
      this.configs.addresses.lock,
      mainnet,
    );
    this.lockScript = Buffer.from(this.lockScriptBytes).toString('hex');
    this.extractor = new DecredRosenExtractor(
      configs.addresses.lock,
      tokens,
      logger?.child('decredRosenExtractor'),
    );
    this.signMediator = signMediator;
    this.boxSelection = new BitcoinBoxSelection(
      logger?.child('bitcoinBoxSelection'),
    );
    const baseVerifyEvent = this.verifyEvent;
    this.verifyEvent = async (event, feeConfig) =>
      this.network.withBlockCache(() => baseVerifyEvent(event, feeConfig));
  }

  /**
   * generates unsigned DecredTransaction for a payment order
   * @param eventId the id of event
   * @param txType transaction type
   * @param order the payment order (list of single payments)
   * @param unsignedTransactions ongoing unsigned PaymentTransactions (used to avoid double-spend)
   * @param serializedSignedTransactions serialized hex of ongoing signed transactions (used for chaining)
   */
  generateMultipleTransactions = async (
    eventId: string,
    txType: TransactionType,
    order: PaymentOrder,
    unsignedTransactions: PaymentTransaction[],
    serializedSignedTransactions: string[],
  ): Promise<DecredTransaction[]> => {
    this.logger.debug(
      `Generating Decred transaction for Order: ${JsonBigInt.stringify(order)}`,
    );
    // Validate order items up front before making network calls
    for (const payment of order) {
      if (payment.extra) {
        throw new Error('Decred does not support extra data in payment order');
      }
      if (payment.assets.tokens.length) {
        throw new Error('Decred does not support tokens in payment order');
      }
      const decodedRecipient = decodeAddress(payment.address, mainnet);
      if (!SUPPORTED_PAYOUT_KINDS.has(decodedRecipient.kind)) {
        throw new Error(
          `Unsupported Decred destination address kind [${decodedRecipient.kind}] for [${payment.address}]`,
        );
      }
    }

    return this.network.withBlockCache(async () => {
      const feeRatio = await this.network.getFeeRatio();

      const requiredAssets = order
        .map((item) => item.assets)
        .reduce(ChainUtils.sumAssetBalance, {
          nativeToken: 0n,
          tokens: [],
        });
      this.logger.debug(
        `Required assets: ${JsonBigInt.stringify(requiredAssets)}`,
      );

      if (!(await this.hasLockAddressEnoughAssets(requiredAssets))) {
        const neededDcr = this.unwrapDcr(requiredAssets.nativeToken);
        throw new NotEnoughAssetsError(
          `Locked assets cannot cover required assets. DCR: ${neededDcr.amount.toString()}`,
        );
      }

      const forbiddenBoxIds = unsignedTransactions.flatMap((paymentTx) => {
        const tx = Serializer.deserialize(paymentTx.txBytes);
        return tx.inputs.map((inp) => getTxInputBoxId(inp));
      });

      const finalizedSignedTxs: Array<Transaction> = [];
      for (const serializedTx of serializedSignedTransactions) {
        assertEvenHex(serializedTx, 'serializedSignedTransaction');
        const tx = Serializer.deserialize(
          new Uint8Array(Buffer.from(serializedTx, 'hex')),
        );
        if (isTxSigned(tx)) {
          finalizedSignedTxs.push(tx);
        } else {
          for (const inp of tx.inputs) {
            forbiddenBoxIds.push(getTxInputBoxId(inp));
          }
        }
      }

      const trackMap = this.getTransactionsBoxMapping(
        finalizedSignedTxs,
        this.configs.addresses.lock,
      );

      const getAddressBoxes = this.network.getAddressBoxes;
      const lockAddress = this.configs.addresses.lock;
      async function* generator() {
        // Fetch the full sorted approved UTXO snapshot once instead of re-downloading per 10-item page
        const snapshot = await getAddressBoxes(
          lockAddress,
          0,
          Number.MAX_SAFE_INTEGER,
        );
        if (snapshot.length > 0) {
          yield* snapshot;
        }
        return undefined;
      }
      const utxoIterator = generator();

      // Precompute exact recipient output scripts and byte sizes so boxSelection fee matches estimateTxFee in O(1)
      const orderOutputScripts = order.map((payment) =>
        addressToScript(payment.address, mainnet),
      );
      const baseOutputsSize = orderOutputScripts.reduce(
        (sum, script) => sum + outputSerializedSize(script.length),
        0,
      );
      const changeOutputSize = outputSerializedSize(
        this.lockScriptBytes.length,
      );
      const estimateFee: NonNullable<
        Parameters<BitcoinBoxSelection['getCoveringBoxes']>[6]
      > = (selectedBoxes, changeBoxesCount) => {
        const estimatedSize = estimateSignedTxSizeFromOutputBytes(
          selectedBoxes.length,
          orderOutputScripts.length + changeBoxesCount,
          baseOutputsSize + changeBoxesCount * changeOutputSize,
        );
        return BigInt(Math.ceil(estimatedSize * feeRatio));
      };

      const unwrappedRequiredAssets = ChainUtils.unwrapAssetBalance(
        requiredAssets,
        this.tokenMap,
        this.NATIVE_TOKEN_ID,
        this.CHAIN,
      );
      const coveredBoxes = await this.boxSelection.getCoveringBoxes(
        unwrappedRequiredAssets,
        forbiddenBoxIds,
        trackMap,
        utxoIterator,
        MINIMUM_UTXO_VALUE,
        undefined,
        estimateFee,
      );
      if (!coveredBoxes.covered) {
        throw new NotEnoughValidBoxesError(
          `Available boxes did not cover required assets. Uncovered DCR: ${coveredBoxes.uncoveredAssets?.nativeToken.toString()}`,
        );
      }

      const tx = new Transaction();
      tx.version = DECRED_TX_VERSION;
      tx.lockTime = 0;
      tx.expiry = DECRED_NO_EXPIRY;

      const normalizedBoxes: Array<DecredUtxo> = coveredBoxes.boxes.map(
        (box) => {
          const utxo = box as DecredUtxo;
          const normalized: DecredUtxo = {
            txId: utxo.txId,
            index: utxo.index,
            value: BigInt(utxo.value),
            tree: utxo.tree ?? DECRED_TX_TREE_REGULAR,
          };
          tx.addInput(
            outPointFromTxid(
              normalized.txId,
              normalized.index,
              normalized.tree,
            ),
            {
              sequence: MAX_SEQUENCE,
              valueIn: normalized.value,
              blockHeight: NULL_BLOCK_HEIGHT,
              blockIndex: NULL_BLOCK_INDEX,
            },
          );
          return normalized;
        },
      );

      let remainingDcr = normalizedBoxes.reduce(
        (sum, box) => sum + box.value,
        0n,
      );
      this.logger.debug(`Input DCR: ${remainingDcr}`);

      order.forEach((payment, idx) => {
        const orderDcr = this.unwrapDcr(payment.assets.nativeToken).amount;
        remainingDcr -= orderDcr;
        tx.addOutput(orderDcr, orderOutputScripts[idx], DECRED_SCRIPT_VERSION);
      });

      // Add placeholder change output, estimate final signed fee, then set change value
      tx.addOutput(0n, this.lockScriptBytes, DECRED_SCRIPT_VERSION);
      const estimatedSignedSize = estimateSignedTxSizeForCounts(
        tx.inputs.length,
        tx.outputs.map((o) => o.pkScript.length),
      );
      if (estimatedSignedSize > DECRED_MAX_STANDARD_TX_SIZE) {
        throw new Error(
          `Generated Decred transaction estimated signed size [${estimatedSignedSize}] exceeds standard relay limit [${DECRED_MAX_STANDARD_TX_SIZE}] bytes`,
        );
      }
      const estimatedFee = estimateTxFee(tx, feeRatio);
      this.logger.debug(`Estimated fee: ${estimatedFee}`);

      remainingDcr -= estimatedFee;
      if (remainingDcr < MINIMUM_UTXO_VALUE) {
        throw new Error(
          `Insufficient funds: remaining DCR [${remainingDcr}] cannot cover minimum UTXO value [${MINIMUM_UTXO_VALUE}] after estimated fee [${estimatedFee}]`,
        );
      }
      tx.outputs[tx.outputs.length - 1].value = remainingDcr;

      const txId = tx.txid();
      const txBytes = Serializer.serialize(tx);
      const decredTx = new DecredTransaction(
        txId,
        eventId,
        txBytes,
        txType,
        normalizedBoxes.map((box) => JsonBigInt.stringify(box)),
      );

      this.logger.info(
        `Decred transaction [${txId}] as type [${txType}] generated for event [${eventId}]`,
      );
      return [decredTx];
    });
  };

  /**
   * gets input and output assets of a PaymentTransaction
   * @param transaction the PaymentTransaction
   */
  getTransactionAssets = async (
    transaction: PaymentTransaction,
  ): Promise<TransactionAssetBalance> => {
    const decredTx = transaction as DecredTransaction;
    let txDcr = 0n;
    const seenOutpoints = new Set<string>();
    for (const serializedUtxo of decredTx.inputUtxos) {
      const input = JsonBigInt.parse(serializedUtxo) as DecredUtxo;
      const key = `${input.txId}.${Number(input.index)}`;
      if (seenOutpoints.has(key)) continue;
      seenOutpoints.add(key);
      txDcr += BigInt(input.value);
    }

    const wrappedValue = this.wrapDcr(txDcr).amount;
    return {
      inputAssets: {
        nativeToken: wrappedValue,
        tokens: [],
      },
      outputAssets: {
        nativeToken: wrappedValue,
        tokens: [],
      },
    };
  };

  /**
   * checks if a transaction is still valid and can be sent to the network
   * @param transaction the transaction
   * @param signingStatus the signing status
   */
  isTxValid = async (
    transaction: PaymentTransaction,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    signingStatus: SigningStatus = SigningStatus.Signed,
  ): Promise<ValidityStatus> => {
    return this.network.withBlockCache(async () => {
      const tx = Serializer.deserialize(transaction.txBytes);
      const checkedBoxes = new Map<string, Promise<boolean>>();
      for (let i = 0; i < tx.inputs.length; i++) {
        const boxId = getTxInputBoxId(tx.inputs[i]);
        let validPromise = checkedBoxes.get(boxId);
        if (!validPromise) {
          validPromise = this.network.isBoxUnspentAndValid(boxId);
          checkedBoxes.set(boxId, validPromise);
        }
        if (!(await validPromise)) {
          this.logger.info(
            `Tx [${transaction.txId}] is invalid due to spending invalid input box [${boxId}] at index [${i}]`,
          );
          return {
            isValid: false,
            details: {
              reason: `input [${i}] is spent or invalid`,
              unexpected: false,
            },
          };
        }
      }
      return {
        isValid: true,
        details: undefined,
      };
    });
  };

  /**
   * extracts payment order of a PaymentTransaction
   * @param transaction the PaymentTransaction
   */
  extractTransactionOrder = (transaction: PaymentTransaction): PaymentOrder => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const order: PaymentOrder = [];

    for (let i = 0; i < tx.outputs.length; i++) {
      const output = tx.outputs[i];
      const scriptHex = Buffer.from(output.pkScript).toString('hex');

      // Skip change output (last output paying to lock address with version 0)
      if (
        i === tx.outputs.length - 1 &&
        output.version === DECRED_SCRIPT_VERSION &&
        scriptHex === this.lockScript
      ) {
        continue;
      }

      if (output.version !== DECRED_SCRIPT_VERSION) {
        throw new Error(
          `Decred output at index [${i}] has unsupported script version [${output.version}]`,
        );
      }

      const classified = classifyScript(output.pkScript);
      if (!classified || !SUPPORTED_PAYOUT_KINDS.has(classified.kind)) {
        throw new Error(
          `Decred output at index [${i}] has unsupported script kind [${classified?.kind ?? 'unknown'}]`,
        );
      }

      const recipient = addressFromPkScript(
        output.pkScript,
        mainnet,
        output.version,
      );
      if (!recipient) {
        throw new Error(
          `Failed to decode Decred address from output at index [${i}]`,
        );
      }

      const payment: SinglePayment = {
        address: recipient,
        assets: {
          nativeToken: this.wrapDcr(BigInt(output.value)).amount,
          tokens: [],
        },
      };
      order.push(payment);
    }

    return order;
  };

  /**
   * verifies transaction fee for a PaymentTransaction against network feeRatio and slippage
   * @param transaction the PaymentTransaction
   */
  verifyTransactionFee = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const decredTx = transaction as DecredTransaction;

    let inDcr = 0n;
    const seenOutpoints = new Set<string>();
    for (const serializedUtxo of decredTx.inputUtxos) {
      const input = JsonBigInt.parse(serializedUtxo) as DecredUtxo;
      const key = `${input.txId}.${Number(input.index)}`;
      if (seenOutpoints.has(key)) continue;
      seenOutpoints.add(key);
      inDcr += BigInt(input.value);
    }

    let outDcr = 0n;
    for (const output of tx.outputs) {
      outDcr += BigInt(output.value);
    }

    const fee = inDcr - outDcr;
    if (fee <= 0n) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: Non-positive fee [${fee}]`,
      );
      return false;
    }

    const estimatedFee = estimateTxFee(tx, await this.network.getFeeRatio());
    const feeDifferencePercent = Math.abs(
      (Number(fee - estimatedFee) * 100) / Number(fee),
    );
    if (feeDifferencePercent > this.configs.txFeeSlippage) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: Fee difference exceeds slippage [${feeDifferencePercent} > ${this.configs.txFeeSlippage}]. fee: ${fee}, estimated fee: ${estimatedFee}`,
      );
      return false;
    }
    return true;
  };

  /**
   * verifies no token burned in a PaymentTransaction (Decred has native DCR only)
   * @param transaction the PaymentTransaction
   */
  verifyNoTokenBurned = async (
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    return true;
  };

  /**
   * verifies additional conditions for a Guard DecredTransaction
   * - every output has script version 0
   * - no OP_RETURN or stake/treasury outputs appear on Guard payouts
   * - last output pays change back to the lock script
   * @param transaction the PaymentTransaction
   * @param signingStatus signing status
   */
  verifyTransactionExtraConditions = async (
    transaction: PaymentTransaction,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    signingStatus: SigningStatus = SigningStatus.UnSigned,
  ): Promise<boolean> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    if (tx.outputs.length === 0) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: Transaction has no outputs`,
      );
      return false;
    }

    for (let i = 0; i < tx.outputs.length; i++) {
      const output = tx.outputs[i];
      if (output.version !== DECRED_SCRIPT_VERSION) {
        this.logger.warn(
          `Tx [${transaction.txId}] is not verified: Output [${i}] has non-zero script version [${output.version}]`,
        );
        return false;
      }
      if (output.pkScript.length > 0 && output.pkScript[0] === OP.RETURN) {
        this.logger.warn(
          `Tx [${transaction.txId}] is not verified: OP_RETURN output [${i}] is forbidden on Guard payout`,
        );
        return false;
      }
      if (isStakeOrTreasuryScriptBytes(output.pkScript)) {
        this.logger.warn(
          `Tx [${transaction.txId}] is not verified: Stake or treasury output [${i}] is forbidden on Guard payout`,
        );
        return false;
      }
      if (i < tx.outputs.length - 1) {
        const classified = classifyScript(output.pkScript);
        if (
          !classified ||
          !SUPPORTED_PAYOUT_KINDS.has(classified.kind) ||
          !addressFromPkScript(output.pkScript, mainnet, output.version)
        ) {
          this.logger.warn(
            `Tx [${transaction.txId}] is not verified: Output [${i}] has unsupported recipient script`,
          );
          return false;
        }
      }
    }

    const changeBox = tx.outputs[tx.outputs.length - 1];
    const changeScriptHex = Buffer.from(changeBox.pkScript).toString('hex');
    if (changeScriptHex !== this.lockScript) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: Change box script does not match lock address`,
      );
      return false;
    }
    if (BigInt(changeBox.value) < MINIMUM_UTXO_VALUE) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: Change box value [${changeBox.value}] is below minimum UTXO value [${MINIMUM_UTXO_VALUE}]`,
      );
      return false;
    }

    return true;
  };

  /**
   * verifies additional conditions for a Decred event lock transaction:
   * defensive version-0 script check on both lock and OP_RETURN outputs and stake exclusion
   * @param transaction lock transaction in DecredTx format
   * @param blockInfo bridge block info
   */
  verifyLockTransactionExtraConditions = async (
    transaction: DecredTx,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    blockInfo: BlockInfo,
  ): Promise<boolean> => {
    if (
      transaction.outputs.some((out) =>
        isStakeOrTreasuryScriptHex(out.scriptPubKey),
      )
    ) {
      this.logger.warn(
        `Lock tx [${transaction.id}] rejected: contains stake or treasury output`,
      );
      return false;
    }

    const isVersionZero = (v: unknown): boolean =>
      v === DECRED_SCRIPT_VERSION || v === 0n;

    const hasVersion0Lock = transaction.outputs.some(
      (out) =>
        isVersionZero(out.scriptVersion) &&
        out.scriptPubKey.toLowerCase() === this.lockScript,
    );
    const hasVersion0OpReturn = transaction.outputs.some(
      (out) =>
        isVersionZero(out.scriptVersion) &&
        out.scriptPubKey.slice(0, 2).toLowerCase() === '6a',
    );

    if (!hasVersion0Lock || !hasVersion0OpReturn) {
      this.logger.warn(
        `Lock tx [${transaction.id}] rejected: missing version-0 lock output or version-0 OP_RETURN output`,
      );
      return false;
    }
    return true;
  };

  /**
   * submits a signed Decred transaction to the network
   * @param transaction the transaction
   */
  submitTransaction = async (
    transaction: PaymentTransaction,
  ): Promise<void> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    try {
      await this.network.submitTransaction(tx);
      this.logger.info(
        `Decred transaction [${transaction.txId}] submitted successfully`,
      );
    } catch (e) {
      this.logger.warn(
        `An error occurred while submitting Decred transaction [${transaction.txId}]: ${e}`,
      );
      if (e instanceof Error && e.stack) {
        this.logger.warn(e.stack);
      }
    }
  };

  /**
   * signs all inputs of a DecredTransaction via the TSS EcdsaSignMediator
   * @param transaction the unsigned PaymentTransaction
   * @param requiredSign required threshold signatures (handled by signMediator)
   */
  signTransaction = async (
    transaction: PaymentTransaction,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    requiredSign: number,
  ): Promise<PaymentTransaction> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const decredTx = transaction as DecredTransaction;
    const aggPubKeyBytes = this.getAggregatedPublicKeyBytes();

    const cachedPrefix = sigHashPrefixAll(tx);
    const sigHashes: Array<Uint8Array> = [];
    const signaturePromises: Array<Promise<string>> = [];

    for (let i = 0; i < tx.inputs.length; i++) {
      const sigHash = calcSignatureHash(
        this.lockScriptBytes,
        SigHashType.All,
        tx,
        i,
        cachedPrefix,
      );
      sigHashes.push(sigHash);

      const sigPromise = this.signMediator.sign(sigHash).then((response) => {
        this.logger.debug(
          `Input [${i}] of tx [${decredTx.txId}] is signed. signature: ${response.signature}`,
        );
        return response.signature;
      });
      signaturePromises.push(sigPromise);
    }

    const signatures = await Promise.all(signaturePromises);

    for (let i = 0; i < signatures.length; i++) {
      const sigHex = signatures[i];
      if (sigHex.length !== TSS_SIGNATURE_SIZE * 2 || !HEX_REGEX.test(sigHex)) {
        throw new Error(
          `Invalid TSS signature format for input [${i}] of tx [${decredTx.txId}]`,
        );
      }
      const compactBytes = new Uint8Array(Buffer.from(sigHex, 'hex'));
      const derSig = compactSignatureToDer(compactBytes);
      if (!verifyHash(sigHashes[i], derSig, aggPubKeyBytes)) {
        throw new Error(
          `TSS signature verification failed for input [${i}] of tx [${decredTx.txId}]`,
        );
      }
      if (decredTx.inputUtxos[i]) {
        const utxo = JsonBigInt.parse(decredTx.inputUtxos[i]) as DecredUtxo;
        tx.inputs[i].valueIn = BigInt(utxo.value);
      }
      tx.inputs[i].blockHeight = NULL_BLOCK_HEIGHT;
      tx.inputs[i].blockIndex = NULL_BLOCK_INDEX;
      tx.inputs[i].signatureScript = signatureScriptFromCompact(
        compactBytes,
        aggPubKeyBytes,
        SigHashType.All,
      );
    }

    const signedTxId = tx.txid();
    if (signedTxId !== decredTx.txId) {
      throw new Error(
        `Signed Decred txid [${signedTxId}] diverged from unsigned txid [${decredTx.txId}]`,
      );
    }

    return new DecredTransaction(
      decredTx.txId,
      decredTx.eventId,
      Serializer.serialize(tx),
      decredTx.txType,
      decredTx.inputUtxos,
    );
  };

  /**
   * checks if any input of the transaction is currently in sign
   * @param transaction the transaction
   */
  isTransactionInSign = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const cachedPrefix = sigHashPrefixAll(tx);

    const signStatuses: Array<boolean> = [];
    for (let i = 0; i < tx.inputs.length; i++) {
      const sigHash = calcSignatureHash(
        this.lockScriptBytes,
        SigHashType.All,
        tx,
        i,
        cachedPrefix,
      );
      signStatuses.push(await this.signMediator.isInSign(sigHash));
    }

    return signStatuses.some((status) => status);
  };

  /**
   * gets the actual id of a transaction by its txId
   * Note: Decred txid commits only to TxSerializeNoWitness and is invariant across signing, so it is returned unchanged
   * @param txId the transaction id
   * @returns the same transaction id
   */
  getActualTxId = async (txId: string): Promise<string> => txId;

  /**
   * checks if a transaction is in mempool
   * @param txId the transaction id
   */
  isTxInMempool = async (txId: string): Promise<boolean> => {
    return this.network.isTxInMempool(txId);
  };

  /**
   * gets the minimum native token amount (wrapped) for transferring DCR
   */
  getMinimumNativeToken = (): bigint => {
    return this.tokenMap.wrapAmount(
      this.NATIVE_TOKEN_ID,
      MINIMUM_UTXO_VALUE,
      this.CHAIN,
    ).amount;
  };

  /**
   * returns an empty mempool box map (mempool chaining is not used on Decred)
   * @param address address
   * @param tokenId optional token id
   */
  getMempoolBoxMapping = async (
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    address: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    tokenId?: string,
  ): Promise<Map<string, DecredUtxo | undefined>> => {
    return new Map<string, DecredUtxo | undefined>();
  };

  /**
   * creates a DecredTransaction from JSON string
   * @param txJson JSON string
   */
  PaymentTransactionFromJson = (txJson: string): DecredTransaction => {
    return DecredTransaction.fromJson(txJson);
  };

  /**
   * builds a DecredTransaction from raw full-serialized transaction hex
   * @param rawHex serialized transaction hex
   */
  rawTxToPaymentTransaction = async (
    rawHex: string,
  ): Promise<PaymentTransaction> => {
    assertEvenHex(rawHex, 'rawTx');
    const tx = Serializer.deserialize(
      new Uint8Array(Buffer.from(rawHex, 'hex')),
    );
    const txBytes = Serializer.serialize(tx);
    const txId = tx.txid();

    const inputBoxes: Array<DecredUtxo> = [];
    for (const input of tx.inputs) {
      const boxId = getTxInputBoxId(input);
      inputBoxes.push(await this.network.getUtxo(boxId));
    }

    const decredTx = new DecredTransaction(
      txId,
      '',
      txBytes,
      TransactionType.manual,
      inputBoxes.map((box) => JsonBigInt.stringify(box)),
    );

    this.logger.info(`Parsed Decred transaction [${txId}] successfully`);
    return decredTx;
  };

  /**
   * verifies structural and UTXO consistency within a DecredTransaction
   * @param transaction the PaymentTransaction
   */
  verifyPaymentTransaction = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const decredTx = transaction as DecredTransaction;
    const baseError = `Tx [${transaction.txId}] is not verified: `;

    const actualTxId = tx.txid();
    if (transaction.txId !== actualTxId) {
      this.logger.warn(
        baseError +
          `Transaction id is inconsistent (expected [${transaction.txId}] found [${actualTxId}])`,
      );
      return false;
    }

    if (tx.version !== DECRED_TX_VERSION) {
      this.logger.warn(
        baseError +
          `Transaction version is invalid (expected [${DECRED_TX_VERSION}] found [${tx.version}])`,
      );
      return false;
    }

    if (tx.lockTime !== 0) {
      this.logger.warn(
        baseError + `Transaction lockTime must be 0 (found [${tx.lockTime}])`,
      );
      return false;
    }

    if (tx.expiry !== DECRED_NO_EXPIRY) {
      this.logger.warn(
        baseError +
          `Transaction expiry must be ${DECRED_NO_EXPIRY} (found [${tx.expiry}])`,
      );
      return false;
    }

    for (let i = 0; i < tx.outputs.length; i++) {
      if (tx.outputs[i].version !== DECRED_SCRIPT_VERSION) {
        this.logger.warn(
          baseError +
            `Output [${i}] has invalid script version [${tx.outputs[i].version}]`,
        );
        return false;
      }
    }

    if (tx.inputs.length === 0) {
      this.logger.warn(baseError + `Transaction has no inputs`);
      return false;
    }

    if (decredTx.inputUtxos.length !== tx.inputs.length) {
      this.logger.warn(
        baseError +
          `DecredTransaction input counts are inconsistent [${decredTx.inputUtxos.length} != ${tx.inputs.length}]`,
      );
      return false;
    }

    const estimatedSignedSize = estimateSignedTxSizeForCounts(
      tx.inputs.length,
      tx.outputs.map((o) => o.pkScript.length),
    );
    if (estimatedSignedSize > DECRED_MAX_STANDARD_TX_SIZE) {
      this.logger.warn(
        baseError +
          `Transaction estimated signed size [${estimatedSignedSize}] exceeds standard relay limit [${DECRED_MAX_STANDARD_TX_SIZE}] bytes`,
      );
      return false;
    }

    const seenBoxIds = new Set<string>();
    const utxoFetchMemo = new Map<string, Promise<DecredUtxo>>();
    const boxValidMemo = new Map<string, Promise<boolean>>();
    return this.network.withBlockCache(async () => {
      for (let i = 0; i < tx.inputs.length; i++) {
        const input = tx.inputs[i];
        const actualBoxId = getTxInputBoxId(input);
        if (seenBoxIds.has(actualBoxId)) {
          this.logger.warn(
            baseError + `Duplicate transaction input [${actualBoxId}]`,
          );
          return false;
        }
        seenBoxIds.add(actualBoxId);

        const utxo = JsonBigInt.parse(decredTx.inputUtxos[i]) as DecredUtxo;
        const expectedBoxId = `${utxo.txId}.${Number(utxo.index)}`;
        const expectedTree = Number(utxo.tree ?? DECRED_TX_TREE_REGULAR);

        if (expectedBoxId !== actualBoxId) {
          this.logger.warn(
            baseError +
              `Utxo id for input at index [${i}] is inconsistent [expected ${expectedBoxId} found ${actualBoxId}]`,
          );
          return false;
        }
        if (expectedTree !== DECRED_TX_TREE_REGULAR) {
          this.logger.warn(
            baseError +
              `Utxo tree for input at index [${i}] must be regular (${DECRED_TX_TREE_REGULAR}), found [${expectedTree}]`,
          );
          return false;
        }
        if (input.previousOutPoint.tree !== expectedTree) {
          this.logger.warn(
            baseError +
              `Utxo tree for input at index [${i}] is inconsistent [expected ${expectedTree} found ${input.previousOutPoint.tree}]`,
          );
          return false;
        }
        if (input.valueIn !== BigInt(utxo.value)) {
          this.logger.warn(
            baseError +
              `Input valueIn at index [${i}] is inconsistent [expected ${utxo.value} found ${input.valueIn}]`,
          );
          return false;
        }

        try {
          let utxoPromise = utxoFetchMemo.get(expectedBoxId);
          if (!utxoPromise) {
            utxoPromise = this.network.getUtxo(expectedBoxId);
            utxoFetchMemo.set(expectedBoxId, utxoPromise);
          }
          const liveUtxo = await utxoPromise;
          const liveTree = Number(liveUtxo.tree ?? DECRED_TX_TREE_REGULAR);
          if (BigInt(liveUtxo.value) !== BigInt(utxo.value)) {
            this.logger.warn(
              baseError +
                `Network UTXO value mismatch for [${expectedBoxId}] [expected ${utxo.value} found ${liveUtxo.value}]`,
            );
            return false;
          }
          if (liveTree !== expectedTree) {
            this.logger.warn(
              baseError +
                `Network UTXO tree mismatch for [${expectedBoxId}] [expected ${expectedTree} found ${liveTree}]`,
            );
            return false;
          }
          if (
            !liveUtxo.scriptPubKey ||
            liveUtxo.scriptPubKey.toLowerCase() !== this.lockScript
          ) {
            this.logger.warn(
              baseError +
                `Network UTXO scriptPubKey mismatch for [${expectedBoxId}] [expected ${this.lockScript} found ${liveUtxo.scriptPubKey}]`,
            );
            return false;
          }
          let validPromise = boxValidMemo.get(expectedBoxId);
          if (!validPromise) {
            validPromise =
              this.network.isInputBoxValidForPayment(expectedBoxId);
            boxValidMemo.set(expectedBoxId, validPromise);
          }
          if (!(await validPromise)) {
            this.logger.warn(
              baseError +
                `Input UTXO [${expectedBoxId}] is spent, unapproved, or invalid`,
            );
            return false;
          }
        } catch (e) {
          this.logger.warn(
            baseError +
              `Failed to verify input UTXO [${expectedBoxId}] against network: ${e}`,
          );
          return false;
        }
      }

      return true;
    });
  };

  /**
   * builds input-box -> output-box tracking map across finalized signed transactions
   * @param txs finalized signed transactions
   * @param address address whose change outputs should be tracked
   */
  protected getTransactionsBoxMapping = (
    txs: Array<Transaction>,
    address: string,
  ): Map<string, DecredUtxo | undefined> => {
    const trackMap = new Map<string, DecredUtxo | undefined>();
    const targetScriptHex = Buffer.from(
      addressToScript(address, mainnet),
    ).toString('hex');

    txs.forEach((tx) => {
      const txId = tx.txid();
      let trackedBox: DecredUtxo | undefined = undefined;
      for (let index = 0; index < tx.outputs.length; index++) {
        const output = tx.outputs[index];
        if (output.version !== DECRED_SCRIPT_VERSION) continue;
        if (Buffer.from(output.pkScript).toString('hex') !== targetScriptHex) {
          continue;
        }
        trackedBox = {
          txId,
          index,
          value: BigInt(output.value),
          tree: DECRED_TX_TREE_REGULAR,
        };
        break;
      }

      tx.inputs.forEach((input) => {
        trackMap.set(getTxInputBoxId(input), trackedBox);
      });
    });

    return trackMap;
  };

  /**
   * validates and returns the 33-byte compressed aggregated public key bytes
   */
  protected getAggregatedPublicKeyBytes = (): Uint8Array => {
    const pubKeyHex = this.configs.aggregatedPublicKey;
    if (pubKeyHex.length !== 66 || !HEX_REGEX.test(pubKeyHex)) {
      throw new Error(
        `Invalid Decred aggregatedPublicKey hex length: expected 66 hex chars, got ${pubKeyHex.length}`,
      );
    }
    const bytes = new Uint8Array(Buffer.from(pubKeyHex, 'hex'));
    assertCompressedPubKey(bytes, 'DecredChain.aggregatedPublicKey');
    const derivedAddress = addressFromPubKey(bytes, mainnet);
    if (derivedAddress !== this.configs.addresses.lock) {
      throw new Error(
        `Decred aggregatedPublicKey [${pubKeyHex}] derives [${derivedAddress}], which does not match configured lock address [${this.configs.addresses.lock}]`,
      );
    }
    return bytes;
  };

  /**
   * serializes a DecredTx to JSON string for DecredRosenExtractor
   * @param tx DecredTx object
   */
  protected serializeTx = (tx: DecredTx): string => JsonBigInt.stringify(tx);

  /**
   * wraps DCR atoms into Rosen token-map decimals
   * @param amount DCR atoms
   */
  protected wrapDcr = (amount: bigint): RosenAmount =>
    this.tokenMap.wrapAmount(this.NATIVE_TOKEN_ID, amount, this.CHAIN);

  /**
   * unwraps DCR amount from Rosen token-map decimals into atoms
   * @param amount wrapped DCR amount
   */
  protected unwrapDcr = (amount: bigint): RosenAmount =>
    this.tokenMap.unwrapAmount(this.NATIVE_TOKEN_ID, amount, this.CHAIN);
}

export default DecredChain;
