import { Psbt, Transaction, address, script } from 'bitcoinjs-lib';

import { AbstractLogger } from '@rosen-bridge/abstract-logger';
import {
  BitcoinBoxSelection,
  generateFeeEstimator,
} from '@rosen-bridge/bitcoin-utxo-selection';
import JsonBigInt from '@rosen-bridge/json-bigint';
import { DogeRosenExtractor } from '@rosen-bridge/rosen-extractor';
import { RosenAmount, TokenMap } from '@rosen-bridge/tokens';
import {
  AbstractUtxoChain,
  BlockInfo,
  ChainUtils,
  EcdsaSignMediator,
  GET_BOX_API_LIMIT,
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
  DOGE_CHAIN,
  DOGE,
  MINIMUM_UTXO_VALUE,
  DOGE_NETWORK,
  DOGE_INPUT_SIZE,
  DOGE_OUTPUT_SIZE,
  DOGE_TX_BASE_SIZE,
} from './constants';
import DogeTransaction from './dogeTransaction';
import {
  estimateTxFee,
  getPsbtTxInputBoxId,
  inputHashToTxId,
  isPsbtFinalized,
} from './dogeUtils';
import { TxNotSignedError } from './errors';
import AbstractDogeNetwork from './network/abstractDogeNetwork';
import Serializer from './serializer';
import { DogeConfigs, DogeTx, DogeUtxo } from './types';

class DogeChain extends AbstractUtxoChain<DogeTx, DogeUtxo> {
  declare network: AbstractDogeNetwork;
  declare configs: DogeConfigs;
  CHAIN = DOGE_CHAIN;
  NATIVE_TOKEN_ID = DOGE;
  extractor: DogeRosenExtractor;
  protected boxSelection: BitcoinBoxSelection;
  protected signMediator: EcdsaSignMediator;
  protected lockScript: string;
  protected getSavedTransactionById: (
    txId: string,
  ) => Promise<PaymentTransaction | undefined>;

  /**
   * @param network the Doge network
   * @param configs the Doge chain configs
   * @param tokens the token map
   * @param signMediator the sign mediator
   * @param getSavedTransactionById saved transaction lookup callback (by unsigned hash)
   * @param logger the logger
   */
  constructor(
    network: AbstractDogeNetwork,
    configs: DogeConfigs,
    tokens: TokenMap,
    signMediator: EcdsaSignMediator,
    getSavedTransactionById: (
      txId: string,
    ) => Promise<PaymentTransaction | undefined>,
    logger?: AbstractLogger,
  ) {
    super(network, configs, tokens, logger);
    this.getSavedTransactionById = getSavedTransactionById;
    this.extractor = new DogeRosenExtractor(
      configs.addresses.lock,
      tokens,
      logger?.child(`dogeRosenExtractor`),
    );
    this.signMediator = signMediator;
    this.lockScript = address
      .toOutputScript(this.configs.addresses.lock, DOGE_NETWORK)
      .toString('hex');
    this.boxSelection = new BitcoinBoxSelection(
      logger?.child(`bitcoinBoxSelection`),
    );
  }

  /**
   * generates unsigned PaymentTransaction for payment order
   * @param eventId the id of event
   * @param txType transaction type
   * @param order the payment order (list of single payments)
   * @param unsignedTransactions ongoing unsigned PaymentTransactions (used for preventing double spend)
   * @param serializedSignedTransactions the serialized string of ongoing signed transactions (used for chaining transaction)
   * @returns the generated PaymentTransaction
   */
  generateMultipleTransactions = async (
    eventId: string,
    txType: TransactionType,
    order: PaymentOrder,
    unsignedTransactions: PaymentTransaction[],
    serializedSignedTransactions: string[],
  ): Promise<DogeTransaction[]> => {
    this.logger.debug(
      `Generating Dogecoin transaction for Order: ${JsonBigInt.stringify(
        order,
      )}`,
    );
    const feeRatio = await this.network.getFeeRatio();

    // calculate required assets
    const requiredAssets = order
      .map((order) => order.assets)
      .reduce(ChainUtils.sumAssetBalance, {
        nativeToken: 0n, // the min DOGE for change output is considered by the selection package
        tokens: [],
      });
    this.logger.debug(
      `Required assets: ${JsonBigInt.stringify(requiredAssets)}`,
    );

    if (!(await this.hasLockAddressEnoughAssets(requiredAssets))) {
      const neededDoge = this.unwrapDoge(requiredAssets.nativeToken);
      throw new NotEnoughAssetsError(
        `Locked assets cannot cover required assets. DOGE: ${neededDoge.amount.toString()}`,
      );
    }

    const forbiddenBoxIds = unsignedTransactions.flatMap((paymentTx) => {
      const inputs = Serializer.deserialize(paymentTx.txBytes).txInputs;
      const ids: string[] = [];
      for (let i = 0; i < inputs.length; i++)
        ids.push(getPsbtTxInputBoxId(inputs[i]));

      return ids;
    });

    // we chain the signed transactions
    // we avoid using the unsigned transactions' inputs
    const finalizedSignedTransactions = serializedSignedTransactions.filter(
      (serializedTx) => {
        if (
          isPsbtFinalized(Psbt.fromHex(serializedTx, { network: DOGE_NETWORK }))
        ) {
          return true;
        } else {
          const unsignedPsbt = Psbt.fromHex(serializedTx, {
            network: DOGE_NETWORK,
          });
          for (let i = 0; i < unsignedPsbt.txInputs.length; i++) {
            forbiddenBoxIds.push(getPsbtTxInputBoxId(unsignedPsbt.txInputs[i]));
          }
          return false;
        }
      },
    );

    // Save the hex bytes of the signed transaction in case their utxos are going to be spent in this transaction
    const txToHex: Record<string, string> = {};
    for (const serializedTx of finalizedSignedTransactions) {
      const psbt = Psbt.fromHex(serializedTx, { network: DOGE_NETWORK });
      const tx = psbt.extractTransaction(true);
      txToHex[tx.getId()] = tx.toHex();
    }
    const trackMap = this.getTransactionsBoxMapping(
      finalizedSignedTransactions.map((serializedTx) =>
        Psbt.fromHex(serializedTx, { network: DOGE_NETWORK }),
      ),
      this.configs.addresses.lock,
    );

    // generate iterator for address boxes
    const getAddressBoxes = this.network.getAddressBoxes;
    const lockAddress = this.configs.addresses.lock;
    async function* generator() {
      let offset = 0;
      const limit = GET_BOX_API_LIMIT;
      while (true) {
        const page = await getAddressBoxes(lockAddress, offset, limit);
        if (page.length === 0) break;
        yield* page;
        offset += limit;
      }
      return undefined;
    }
    const utxoIterator = generator();

    // generate fee estimator
    const estimateFee = generateFeeEstimator(
      1,
      DOGE_TX_BASE_SIZE,
      DOGE_INPUT_SIZE,
      DOGE_OUTPUT_SIZE,
      feeRatio,
      1, // the virtual size matters for fee estimation of native-segwit transactions
    );

    // fetch input boxes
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
      BigInt(MINIMUM_UTXO_VALUE),
      undefined,
      estimateFee,
    );
    if (!coveredBoxes.covered) {
      throw new NotEnoughValidBoxesError(
        `Available boxes didn't cover required assets. Uncovered DOGE: ${coveredBoxes.uncoveredAssets?.nativeToken.toString()}`,
      );
    }

    // add inputs
    const psbt = new Psbt({ network: DOGE_NETWORK });
    for (const box of coveredBoxes.boxes) {
      if (!txToHex[box.txId]) {
        txToHex[box.txId] = await this.network.getTransactionHex(box.txId);
      }
      psbt.addInput({
        hash: box.txId,
        index: box.index,
        nonWitnessUtxo: Buffer.from(txToHex[box.txId], 'hex'),
      });
    }
    // calculate input boxes assets
    let remainingDoge = coveredBoxes.boxes.reduce((a, b) => a + b.value, 0n);
    this.logger.debug(`Input DOGE: ${remainingDoge}`);

    // add outputs
    order.forEach((order) => {
      if (order.extra) {
        throw Error('Dogecoin does not support extra data in payment order');
      }
      if (order.assets.tokens.length) {
        throw Error('Dogecoin does not support tokens in payment order');
      }
      const orderDoge = this.unwrapDoge(order.assets.nativeToken).amount;

      // reduce order value from remaining assets
      remainingDoge -= orderDoge;

      // create order output
      psbt.addOutput({
        script: address.toOutputScript(order.address, DOGE_NETWORK),
        value: Number(orderDoge),
      });
    });

    // create change output
    this.logger.debug(`Remaining DOGE: ${remainingDoge}`);
    const estimatedFee = estimateTxFee(
      psbt.txInputs.length,
      psbt.txOutputs.length + 1,
      feeRatio,
    );
    this.logger.debug(`Estimated Fee: ${estimatedFee}`);
    remainingDoge -= estimatedFee;
    psbt.addOutput({
      script: Buffer.from(this.lockScript, 'hex'),
      value: Number(remainingDoge),
    });

    // create the transaction
    const txId = Transaction.fromBuffer(psbt.data.getTransaction()).getId();
    const txBytes = Serializer.serialize(psbt);

    const dogeTx = new DogeTransaction(
      txId,
      eventId,
      txBytes,
      txType,
      coveredBoxes.boxes.map((box) => JsonBigInt.stringify(box)),
    );

    this.logger.info(
      `Dogecoin transaction [${txId}] as type [${txType}] generated for event [${eventId}]`,
    );
    return [dogeTx];
  };

  /**
   * gets input and output assets of a PaymentTransaction
   * @param transaction the PaymentTransaction
   * @returns an object containing the amount of input and output assets
   */
  getTransactionAssets = async (
    transaction: PaymentTransaction,
  ): Promise<TransactionAssetBalance> => {
    const dogeTx = transaction as DogeTransaction;

    let txDoge = 0n;
    const inputUtxos = Array.from(new Set(dogeTx.inputUtxos));
    for (let i = 0; i < inputUtxos.length; i++) {
      const input = JsonBigInt.parse(inputUtxos[i]) as DogeUtxo;
      txDoge += input.value;
    }

    // no need to calculate outDoge, because: inDoge = outDoge + fee
    const wrappedValue = this.wrapDoge(txDoge).amount;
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
   * gets the minimum amount of native token for transferring asset
   * @returns the minimum amount
   */
  getMinimumNativeToken = (): bigint => {
    return this.tokenMap.wrapAmount(
      this.NATIVE_TOKEN_ID,
      BigInt(MINIMUM_UTXO_VALUE),
      this.CHAIN,
    ).amount;
  };

  /**
   * extracts payment order of a PaymentTransaction
   * @param transaction the PaymentTransaction
   * @returns the transaction payment order (list of single payments)
   */
  extractTransactionOrder = (transaction: PaymentTransaction): PaymentOrder => {
    const tx = Serializer.deserialize(transaction.txBytes);

    const order: PaymentOrder = [];
    for (let i = 0; i < tx.txOutputs.length; i++) {
      const output = tx.txOutputs[i];

      // skip change box (last box & address equal to bank address)
      if (
        i === tx.txOutputs.length - 1 &&
        output.script.toString('hex') === this.lockScript
      )
        continue;

      const payment: SinglePayment = {
        address: address.fromOutputScript(output.script, DOGE_NETWORK),
        assets: {
          nativeToken: this.wrapDoge(BigInt(output.value)).amount,
          tokens: [],
        },
      };
      order.push(payment);
    }
    return order;
  };

  /**
   * verifies transaction fee for a PaymentTransaction
   * @param transaction the PaymentTransaction
   * @returns true if the transaction fee is verified
   */
  verifyTransactionFee = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const dogeTx = transaction as DogeTransaction;

    let inDoge = 0n;
    const inputUtxos = Array.from(new Set(dogeTx.inputUtxos));
    for (let i = 0; i < inputUtxos.length; i++) {
      const input = JsonBigInt.parse(inputUtxos[i]) as DogeUtxo;
      inDoge += input.value;
    }

    let outDoge = 0n;
    for (let i = 0; i < tx.txOutputs.length; i++) {
      const output = tx.txOutputs[i];
      outDoge += BigInt(output.value);
    }

    const fee = inDoge - outDoge;
    const estimatedFee = estimateTxFee(
      tx.txInputs.length,
      tx.txOutputs.length,
      await this.network.getFeeRatio(),
    );

    const feeDifferencePercent = Math.abs(
      (Number(fee - estimatedFee) * 100) / Number(fee),
    );
    if (feeDifferencePercent > this.configs.txFeeSlippage) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: Fee difference is too high. Slippage is higher than allowed value [${feeDifferencePercent} > ${this.configs.txFeeSlippage}]. fee: ${fee}, estimated fee: ${estimatedFee}`,
      );
      return false;
    }
    return true;
  };

  /**
   * verifies no token burned in a PaymentTransaction
   * @param transaction the PaymentTransaction
   * @returns true if no token burned
   */
  verifyNoTokenBurned = async (
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    // Dogecoin has no tokens and DOGE cannot be burned
    return true;
  };

  /**
   * verifies additional conditions for a DogeTransaction
   * - check change box
   * @param transaction the PaymentTransaction
   * @returns true if the transaction is verified
   */
  verifyTransactionExtraConditions = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const tx = Serializer.deserialize(transaction.txBytes);

    // check change box
    const changeBoxIndex = tx.txOutputs.length - 1;
    const changeBox = tx.txOutputs[changeBoxIndex];
    if (changeBox.script.toString('hex') !== this.lockScript) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: Change box address is wrong`,
      );
      return false;
    }

    return true;
  };

  /**
   * verifies additional conditions for a event lock transaction
   * @param transaction the lock transaction
   * @param blockInfo
   * @returns true if the transaction is verified
   */
  verifyLockTransactionExtraConditions = async (
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    transaction: DogeTx,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    blockInfo: BlockInfo,
  ): Promise<boolean> => {
    return true;
  };

  /**
   * checks if a transaction is still valid and can be sent to the network
   * @param transaction the transaction
   * @param signingStatus
   * @returns true if the transaction is still valid
   */
  isTxValid = async (
    transaction: PaymentTransaction,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    signingStatus: SigningStatus = SigningStatus.Signed,
  ): Promise<ValidityStatus> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    for (let i = 0; i < tx.txInputs.length; i++) {
      const boxId = getPsbtTxInputBoxId(tx.txInputs[i]);
      if (!(await this.network.isBoxUnspentAndValid(boxId))) {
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
  };

  /**
   * requests the corresponding signer service to sign the transaction
   * @param transaction the transaction
   * @param requiredSign the required number of sign
   * @returns the signed transaction
   */
  signTransaction = (
    transaction: PaymentTransaction,
  ): Promise<PaymentTransaction> => {
    const psbt = Serializer.deserialize(transaction.txBytes);
    const tx = Transaction.fromBuffer(psbt.data.getTransaction());
    const dogeTx = transaction as DogeTransaction;

    const signaturePromises: Promise<string>[] = [];
    for (let i = 0; i < dogeTx.inputUtxos.length; i++) {
      const signMessage = tx.hashForSignature(
        i,
        Buffer.from(this.lockScript, 'hex'),
        Transaction.SIGHASH_ALL,
      );

      const signatureHex = this.signMediator
        .sign(signMessage)
        .then((response) => {
          this.logger.debug(
            `Input [${i}] of tx [${dogeTx.txId}] is signed. signature: ${response.signature}`,
          );
          return response.signature;
        });
      signaturePromises.push(signatureHex);
    }

    return Promise.all(signaturePromises).then((signatures) => {
      const signedPsbt = this.buildSignedTransaction(
        dogeTx.txBytes,
        signatures,
      );
      // check if transaction can be finalized
      signedPsbt.finalizeAllInputs().extractTransaction(true);

      // generate PaymentTransaction with signed Psbt
      return new DogeTransaction(
        dogeTx.txId,
        dogeTx.eventId,
        Serializer.serialize(signedPsbt),
        dogeTx.txType,
        dogeTx.inputUtxos,
      );
    });
  };

  /**
   * checks if the corresponding signer service is signing the transaction or not
   * @param transaction the transaction
   * @returns true if the signer is still signing at least one input, otherwise false
   */
  isTransactionInSign = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const psbt = Serializer.deserialize(transaction.txBytes);
    const tx = Transaction.fromBuffer(psbt.data.getTransaction());
    const dogeTx = transaction as DogeTransaction;

    const signStatuses: boolean[] = [];
    for (let i = 0; i < dogeTx.inputUtxos.length; i++) {
      const signMessage = tx.hashForSignature(
        i,
        Buffer.from(this.lockScript, 'hex'),
        Transaction.SIGHASH_ALL,
      );

      const isInSign = await this.signMediator.isInSign(signMessage);
      signStatuses.push(isInSign);
    }

    return signStatuses.some((status) => status);
  };

  /**
   * submits a transaction to the blockchain
   * @param transaction the transaction
   */
  submitTransaction = async (
    transaction: PaymentTransaction,
  ): Promise<void> => {
    // deserialize transaction
    const tx = Serializer.deserialize(transaction.txBytes);

    // send transaction
    try {
      const response = await this.network.submitTransaction(tx);
      this.logger.info(
        `Dogecoin Transaction [${transaction.txId}] submitted. Response: ${response}`,
      );
    } catch (e) {
      this.logger.warn(
        `An error occurred while submitting Dogecoin transaction [${transaction.txId}]: ${e}`,
      );
      if (e instanceof Error && e.stack) {
        this.logger.warn(e.stack);
      }
    }
  };

  /**
   * checks if a transaction is in mempool (returns false if the chain has no mempool)
   * Note: the saved transaction is only resolved by its PSBT (no network lookup),
   * so if the saved PSBT is not signed, its signed tx id is unknown and the
   * transaction is assumed not to be in mempool
   * @param transactionId the transaction id (unsigned hash or signed tx id)
   * @returns true if the transaction is in mempool
   */
  isTxInMempool = async (transactionId: string): Promise<boolean> => {
    let signedTxId = transactionId;
    const savedTx = await this.getSavedTransactionById(transactionId);
    if (savedTx) {
      try {
        signedTxId = this.extractSignedTxId(
          Serializer.deserialize(savedTx.txBytes),
          transactionId,
        );
      } catch (e) {
        if (e instanceof TxNotSignedError) {
          this.logger.debug(
            `cannot check mempool for tx [${transactionId}] since its saved PSBT is not signed, assuming it is not in mempool`,
          );
          return false;
        }
        throw e;
      }
    }
    return await this.network.isTxInMempool(signedTxId);
  };

  /**
   * extracts the signed tx id of a PSBT
   * @param psbt the saved PSBT
   * @param hash the hash used to find the PSBT (for error message)
   * @returns the signed tx id
   * @throws TxNotSignedError if the PSBT cannot be extracted
   */
  protected extractSignedTxId = (psbt: Psbt, hash: string): string => {
    try {
      return psbt.extractTransaction(true).getId();
    } catch (e) {
      throw new TxNotSignedError(
        `failed to extract saved transaction [${hash}]: ${e}`,
      );
    }
  };

  /**
   * gets the actual id of a transaction by its txId
   * - throws if the saved PSBT is not signed and no transaction spending
   *   its input with the same inputs and outputs is found in the network
   * @param txId the unsigned hash or signed tx id
   * @returns the actual transaction id
   */
  getActualTxId = async (txId: string): Promise<string> => {
    const signedTxId = await this.resolveSignedTxId(txId);
    if (signedTxId === undefined)
      throw new Error(
        `Failed to get actual TxId for hash [${txId}]: saved transaction is not signed and no transaction matching it is found`,
      );
    return signedTxId;
  };

  /**
   * resolves the signed id of a transaction
   * - if no saved transaction exists, returns the given hash
   * - if the saved PSBT is signed, returns its signed tx id
   * - if the saved PSBT is not signed, looks for the network transaction
   *   that spends its first input and returns its id if it has the same
   *   inputs and outputs as the saved PSBT
   * @param hash the unsigned hash or signed tx id
   * @returns the signed tx id, or undefined if the saved PSBT is not signed
   * and no matching transaction is found
   */
  protected resolveSignedTxId = async (
    hash: string,
  ): Promise<string | undefined> => {
    const savedTx = await this.getSavedTransactionById(hash);
    if (!savedTx) return hash;
    const psbt = Serializer.deserialize(savedTx.txBytes);
    try {
      return this.extractSignedTxId(psbt, hash);
    } catch (e) {
      if (!(e instanceof TxNotSignedError)) throw e;
    }

    const firstInput = psbt.txInputs[0];
    const spentTx = await this.network.getSpentTransactionByInputId(
      firstInput.index,
      inputHashToTxId(firstInput.hash),
    );
    if (!spentTx) {
      this.logger.debug(
        `no tx is found spending the first input of tx [${hash}]`,
      );
      return undefined;
    }

    const sameInputs =
      psbt.txInputs.length === spentTx.inputs.length &&
      psbt.txInputs.every((input, i) => {
        const spentInput = spentTx.inputs[i];
        return (
          spentInput.txId === inputHashToTxId(input.hash) &&
          spentInput.index === input.index
        );
      });
    const sameOutputs =
      psbt.txOutputs.length === spentTx.outputs.length &&
      psbt.txOutputs.every((output, i) => {
        const spentOutput = spentTx.outputs[i];
        return (
          spentOutput.scriptPubKey ===
            Buffer.from(output.script).toString('hex') &&
          spentOutput.value === BigInt(output.value)
        );
      });
    if (sameInputs && sameOutputs) return spentTx.id;

    this.logger.debug(
      `tx [${spentTx.id}] spends the first input of tx [${hash}] but does not match it`,
    );
    return undefined;
  };

  /**
   * gets confirmation of a transaction from the network
   * (resolves the signed tx id before the network call)
   * @param transactionId the unsigned hash or signed tx id
   * @returns the transaction confirmation or -1 if tx is not in the blockchain
   */
  protected getTxConfirmation = async (
    transactionId: string,
  ): Promise<number> => {
    const signedTxId = await this.resolveSignedTxId(transactionId);
    if (signedTxId === undefined) return -1;
    return await this.network.getTxConfirmation(signedTxId);
  };

  /**
   * converts json representation of the payment transaction to PaymentTransaction
   * @returns PaymentTransaction object
   */
  PaymentTransactionFromJson = (jsonString: string): DogeTransaction =>
    DogeTransaction.fromJson(jsonString);

  /**
   * generates PaymentTransaction object from psbt hex string
   * @param psbtHex
   * @returns PaymentTransaction object
   */
  rawTxToPaymentTransaction = async (
    psbtHex: string,
  ): Promise<PaymentTransaction> => {
    const tx = Psbt.fromHex(psbtHex, { network: DOGE_NETWORK });
    const txBytes = Serializer.serialize(tx);
    const txId = Transaction.fromBuffer(tx.data.getTransaction()).getId();

    const inputBoxes: Array<DogeUtxo> = [];
    const inputs = tx.txInputs;
    for (let i = 0; i < inputs.length; i++) {
      const boxId = getPsbtTxInputBoxId(inputs[i]);
      const curUtxo = await this.network.getUtxo(boxId);
      inputBoxes.push(curUtxo);
    }

    const dogeTx = new DogeTransaction(
      txId,
      '',
      txBytes,
      TransactionType.manual,
      inputBoxes.map((box) => JsonBigInt.stringify(box)),
    );

    this.logger.info(`Parsed Dogecoin transaction [${txId}] successfully`);
    return dogeTx;
  };

  /**
   * generates mapping from input box id to serialized string of output box (filtered by address, containing the token)
   * @param address the address
   * @param tokenId the token id
   * @returns a Map from input box id to serialized string of output box
   */
  getMempoolBoxMapping = async (
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    address: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    tokenId?: string,
  ): Promise<Map<string, DogeUtxo | undefined>> => {
    // chaining transaction won't be done in DogeChain
    // due to redundant complexity
    return new Map<string, DogeUtxo | undefined>();
  };

  /**
   * gets the box id
   * @param box the box
   * @returns the box id
   */
  protected getBoxId = (box: DogeUtxo): string => box.txId + '.' + box.index;

  /**
   * generates mapping from input box id to serialized string of output box (filtered by address, containing the token)
   * @param txs list of transactions
   * @param address the address
   * @returns a Map from input box id to output box
   */
  protected getTransactionsBoxMapping = (
    txs: Psbt[],
    address: string,
  ): Map<string, DogeUtxo | undefined> => {
    const trackMap = new Map<string, DogeUtxo | undefined>();

    txs.forEach((tx) => {
      const txId = tx.extractTransaction(true).getId();
      // iterate over tx inputs
      tx.txInputs.forEach((input) => {
        let trackedBox: DogeUtxo | undefined = undefined;
        // iterate over tx outputs
        let index = 0;
        for (index = 0; index < tx.txOutputs.length; index++) {
          const output = tx.txOutputs[index];
          // check if box satisfy conditions
          if (output.address !== address) continue;

          // mark the tracked box
          trackedBox = {
            txId: txId,
            index: index,
            value: BigInt(output.value),
          };
          break;
        }

        // add input box to trackMap
        const boxId = getPsbtTxInputBoxId(input);
        trackMap.set(boxId, trackedBox);
      });
    });

    return trackMap;
  };

  /**
   * builds a signed transaction
   * @param txBytes
   * @param signatures
   * @returns a signed transaction
   */
  protected buildSignedTransaction = (
    txBytes: Uint8Array,
    signatures: string[],
  ): Psbt => {
    const psbt = Serializer.deserialize(txBytes);
    for (let i = 0; i < signatures.length; i++) {
      const signature = Buffer.from(signatures[i], 'hex');
      psbt.updateInput(i, {
        partialSig: [
          {
            pubkey: Buffer.from(this.configs.aggregatedPublicKey, 'hex'),
            signature: script.signature.encode(signature, 1),
          },
        ],
      });
    }
    return psbt;
  };

  /**
   * serializes the transaction of this chain into string
   */
  protected serializeTx = (tx: DogeTx): string => JsonBigInt.stringify(tx);

  /**
   * wraps doge amount
   * @param amount
   */
  protected wrapDoge = (amount: bigint): RosenAmount =>
    this.tokenMap.wrapAmount(this.NATIVE_TOKEN_ID, amount, this.CHAIN);

  /**
   * unwraps doge amount
   * @param amount
   */
  protected unwrapDoge = (amount: bigint): RosenAmount =>
    this.tokenMap.unwrapAmount(this.NATIVE_TOKEN_ID, amount, this.CHAIN);

  /**
   * verifies consistency within the PaymentTransaction object
   * - verify txId
   * - verify inputUtxos
   *   - verify input count
   *   - verify input box id
   *   - verify input box against the embedded parent transaction (nonWitnessUtxo)
   *     - parent transaction id
   *     - input box value
   *     - input box lock script
   * @param transaction the PaymentTransaction
   * @returns true if the transaction is verified
   */
  verifyPaymentTransaction = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const psbt = Serializer.deserialize(transaction.txBytes);
    const dogeTx = transaction as DogeTransaction;
    const baseError = `Tx [${transaction.txId}] is not verified: `;

    // verify txId
    const txId = Transaction.fromBuffer(psbt.data.getTransaction()).getId();
    if (transaction.txId !== txId) {
      this.logger.warn(
        baseError +
          `Transaction id is inconsistent (expected [${transaction.txId}] found [${txId}])`,
      );
      return false;
    }

    // verify inputUtxos
    if (dogeTx.inputUtxos.length !== psbt.inputCount) {
      this.logger.warn(
        baseError +
          `DogeTransaction object input counts is inconsistent [${dogeTx.inputUtxos.length} != ${psbt.inputCount}]`,
      );
      return false;
    }
    for (let i = 0; i < psbt.inputCount; i++) {
      const input = psbt.txInputs[i];
      const txId = Buffer.from(input.hash).reverse().toString('hex');
      const actualInputId = `${txId}.${input.index}`;
      const dogeInput = JsonBigInt.parse(dogeTx.inputUtxos[i]) as DogeUtxo;
      const expectedId = `${dogeInput.txId}.${dogeInput.index}`;
      if (expectedId !== actualInputId) {
        this.logger.warn(
          baseError +
            `Utxo id for input at index [${i}] is inconsistent [expected ${expectedId} found ${actualInputId}]`,
        );
        return false;
      }

      // verify input value and lock script using the embedded parent transaction
      const nonWitnessUtxo = psbt.data.inputs[i].nonWitnessUtxo;
      if (!nonWitnessUtxo) {
        this.logger.warn(
          baseError + `Input at index [${i}] has no nonWitnessUtxo`,
        );
        return false;
      }
      let parent: Transaction;
      try {
        parent = Transaction.fromBuffer(nonWitnessUtxo);
      } catch (e) {
        this.logger.warn(
          baseError +
            `nonWitnessUtxo of input at index [${i}] is not parsable: ${e}`,
        );
        return false;
      }
      if (parent.getId() !== dogeInput.txId) {
        this.logger.warn(
          baseError +
            `nonWitnessUtxo id of input at index [${i}] is inconsistent [expected ${dogeInput.txId} found ${parent.getId()}]`,
        );
        return false;
      }
      const parentOutput = parent.outs[dogeInput.index];
      if (parentOutput === undefined) {
        this.logger.warn(
          baseError +
            `nonWitnessUtxo of input at index [${i}] has no output at index [${dogeInput.index}]`,
        );
        return false;
      }
      if (BigInt(parentOutput.value) !== dogeInput.value) {
        this.logger.warn(
          baseError +
            `Utxo value for input at index [${i}] is inconsistent [expected ${dogeInput.value} found ${parentOutput.value}]`,
        );
        return false;
      }
      if (parentOutput.script.toString('hex') !== this.lockScript) {
        this.logger.warn(
          baseError +
            `Utxo script for input at index [${i}] is not the lock script`,
        );
        return false;
      }
    }

    return true;
  };
}

export default DogeChain;
