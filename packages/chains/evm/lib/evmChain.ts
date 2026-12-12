import { Signature, Transaction } from 'ethers';

import { AbstractLogger } from '@rosen-bridge/abstract-logger';
import { DataSource } from '@rosen-bridge/extended-typeorm';
import JSONBigInt from '@rosen-bridge/json-bigint';
import JsonBigInt from '@rosen-bridge/json-bigint';
import { EvmRosenExtractor } from '@rosen-bridge/rosen-extractor';
import { TokenMap } from '@rosen-bridge/tokens';
import {
  AbstractChain,
  ChainUtils,
  NotEnoughAssetsError,
  PaymentOrder,
  PaymentTransaction,
  SigningStatus,
  TransactionAssetBalance,
  TransactionType,
  PaymentTransactionJsonModel,
  AssetBalance,
  AssetNotSupportedError,
  BlockInfo,
  ImpossibleBehavior,
  TransactionFormatError,
  TokenInfo,
  ValidityStatus,
  EcdsaSignMediator,
  ValueError,
} from '@rosen-chains/abstract-chain';

import AddressTxAction from './addressTxAction';
import { MaxActiveNonceExceededError } from './errors';
import * as EvmUtils from './evmUtils';
import AbstractEvmNetwork from './network/abstractEvmNetwork';
import Serializer from './serializer';
import { EvmConfigs, EvmTxStatus } from './types';

abstract class EvmChain extends AbstractChain<Transaction> {
  declare network: AbstractEvmNetwork;
  declare configs: EvmConfigs;
  abstract CHAIN_ID: bigint;
  evmTxType: number;
  extractor: EvmRosenExtractor | undefined;

  supportedTokens: Array<string> = [];
  protected signMediator: EcdsaSignMediator;
  protected dbAction: AddressTxAction;

  constructor(
    network: AbstractEvmNetwork,
    configs: EvmConfigs,
    tokens: TokenMap,
    signMediator: EcdsaSignMediator,
    dataSource: DataSource,
    CHAIN: string,
    NATIVE_TOKEN_ID: string,
    evmTxType = 0,
    logger?: AbstractLogger,
  ) {
    super(network, configs, tokens, logger);
    if (
      !Number.isInteger(configs.activeNonceLengthLimit) ||
      configs.activeNonceLengthLimit < 1
    )
      throw new ValueError(
        `Invalid activeNonceLengthLimit [expected a positive integer, found ${configs.activeNonceLengthLimit}]`,
      );
    this.evmTxType = evmTxType;
    this.signMediator = signMediator;
    this.dbAction = new AddressTxAction(
      this.configs.addresses.lock,
      dataSource,
      logger,
    );
    this.extractor = new EvmRosenExtractor(
      this.configs.addresses.lock,
      tokens,
      CHAIN,
      NATIVE_TOKEN_ID,
      logger?.child(`evmRosenExtractor`),
    );
    const updateSupportedTokens = () => {
      const supportedTokens = tokens
        .getConfig()
        .filter(
          (tokenSet) =>
            Object.keys(tokenSet).includes(CHAIN) &&
            tokenSet[CHAIN].type !== 'native',
        )
        .map((tokenSet) => tokenSet[CHAIN].tokenId);
      this.supportedTokens = supportedTokens;
    };
    // update supported tokens with current token map
    updateSupportedTokens();
    // register a callback on token map to update supported tokens on next updates
    tokens.registerCallback(updateSupportedTokens);
  }

  /**
   * generates single or multiple unsigned PaymentTransactions for a payment order
   * performs the following checks before:
   * - in case of erc-20 transfer, the tokenId must be in our supported list
   * - number of pending transactions per nonce shouldn't exceed our maxParallelTx
   * - the last assigned nonce must be within activeNonceLengthLimit of the next available
   *   nonce (otherwise MaxActiveNonceExceededError is thrown)
   * - lock address should have enough balance
   * - nonces must be set in sequential order starting from next available nonce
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
  ): Promise<PaymentTransaction[]> => {
    // split orders and aggregate
    const orders = EvmUtils.splitPaymentOrders(order);
    let orderRequiredAssets: AssetBalance = {
      nativeToken: 0n,
      tokens: [],
    };
    orders.forEach((singleOrder) => {
      if (singleOrder.assets.tokens.length === 1) {
        const assetId = singleOrder.assets.tokens[0].id;
        if (!this.supportedTokens.includes(assetId)) {
          throw new AssetNotSupportedError(
            `Asset id [${assetId}] is not supported`,
          );
        }
        orderRequiredAssets = ChainUtils.sumAssetBalance(
          orderRequiredAssets,
          singleOrder.assets,
        );
      }
    });
    this.logger.debug(
      `Order required assets: ${JsonBigInt.stringify(orderRequiredAssets)}`,
    );

    // check the number of parallel transactions won't be exceeded
    let nextNonce = await this.network.getAddressNextAvailableNonce(
      this.configs.addresses.lock,
    );
    const firstAvailableNonce = nextNonce;
    const nonceCount = new Map<number, number>();
    unsignedTransactions.forEach((tx) => {
      const nonce = Serializer.deserialize(tx.txBytes).nonce;
      const count = nonceCount.get(nonce);
      if (count !== undefined) nonceCount.set(nonce, count + 1);
      else nonceCount.set(nonce, 1);
    });
    serializedSignedTransactions.forEach((tx) => {
      const nonce = Serializer.deserialize(
        Uint8Array.from(Buffer.from(tx, 'hex')),
      ).nonce;
      const count = nonceCount.get(nonce);
      if (count !== undefined) nonceCount.set(nonce, count + 1);
      else nonceCount.set(nonce, 1);
    });
    while ((nonceCount.get(nextNonce) ?? 0) >= this.configs.maxParallelTx) {
      nextNonce++;
    }

    // the last order gets nonce `nextNonce + orders.length - 1`
    const lastNonce = nextNonce + orders.length - 1;
    if (
      lastNonce >=
      firstAvailableNonce + this.configs.activeNonceLengthLimit
    ) {
      throw new MaxActiveNonceExceededError(
        lastNonce,
        firstAvailableNonce,
        this.configs.activeNonceLengthLimit,
      );
    }

    const feeData = await this.network.getFeeData();
    let requiredNativeToken = 0n;
    let txFeeData;
    if (this.evmTxType === 2) {
      if (
        feeData.maxFeePerGas === null ||
        feeData.maxPriorityFeePerGas === null
      ) {
        throw new ImpossibleBehavior(
          `Tx type is 2 but max fee variables are null`,
        );
      }
      requiredNativeToken =
        this.configs.gasLimitCap * BigInt(orders.length) * feeData.maxFeePerGas;
      txFeeData = {
        maxFeePerGas: feeData.maxFeePerGas,
        maxPriorityFeePerGas: feeData.maxPriorityFeePerGas,
      };
    } else if (this.evmTxType === 0) {
      if (feeData.gasPrice === null) {
        throw new ImpossibleBehavior(`Tx type is 0 but gas price is null`);
      } else {
        requiredNativeToken =
          this.configs.gasLimitCap * BigInt(orders.length) * feeData.gasPrice;
        txFeeData = {
          gasPrice: feeData.gasPrice,
        };
      }
    } else {
      throw new ImpossibleBehavior(
        `Type ${this.evmTxType} transaction is not supported in EvmChain`,
      );
    }

    // check the balance in the lock address
    const requiredAssets: AssetBalance = ChainUtils.sumAssetBalance(
      orderRequiredAssets,
      {
        nativeToken: this.tokenMap.wrapAmount(
          this.NATIVE_TOKEN_ID,
          requiredNativeToken,
          this.CHAIN,
        ).amount,
        tokens: [],
      },
    );
    this.logger.debug(
      `Required assets: ${JsonBigInt.stringify(requiredAssets)}`,
    );

    if (!(await this.hasLockAddressEnoughAssets(requiredAssets))) {
      const unwrappedRequiredAssets = ChainUtils.unwrapAssetBalance(
        requiredAssets,
        this.tokenMap,
        this.NATIVE_TOKEN_ID,
        this.CHAIN,
      );
      const neededETH = unwrappedRequiredAssets.nativeToken.toString();
      const neededTokens = JSONBigInt.stringify(unwrappedRequiredAssets.tokens);
      throw new NotEnoughAssetsError(
        `Locked assets cannot cover required assets. native: ${neededETH}, erc-20: ${neededTokens}`,
      );
    }

    // try to generate transactions
    const evmTrxs: Array<PaymentTransaction> = [];
    for (const singleOrder of orders) {
      let trx;
      if (singleOrder.assets.nativeToken !== 0n) {
        const value = this.tokenMap.unwrapAmount(
          this.NATIVE_TOKEN_ID,
          singleOrder.assets.nativeToken,
          this.CHAIN,
        ).amount;
        trx = Transaction.from({
          type: this.evmTxType,
          to: singleOrder.address,
          nonce: nextNonce,
          data: '0x' + eventId,
          value: value,
          chainId: this.CHAIN_ID,
          ...txFeeData,
        });
      } else {
        const token = singleOrder.assets.tokens[0];
        const tokenValue = this.tokenMap.unwrapAmount(
          token.id,
          token.value,
          this.CHAIN,
        ).amount;
        const data = EvmUtils.encodeTransferCallData(
          token.id,
          singleOrder.address,
          tokenValue,
        );

        trx = Transaction.from({
          type: this.evmTxType,
          to: token.id,
          nonce: nextNonce,
          data: data + eventId,
          value: 0n,
          chainId: this.CHAIN_ID,
          ...txFeeData,
        });
      }
      let estimatedRequiredGas = await this.network.getGasRequired(trx);
      if (estimatedRequiredGas > this.configs.gasLimitCap) {
        this.logger.warn(
          `Estimated required gas is more than gas limit cap config and cap is used for the tx [${estimatedRequiredGas} > ${this.configs.gasLimitCap}]`,
        );
        estimatedRequiredGas = this.configs.gasLimitCap;
      }
      trx.gasLimit = estimatedRequiredGas * this.configs.gasLimitMultiplier;

      evmTrxs.push(
        new PaymentTransaction(
          this.CHAIN,
          trx.unsignedHash,
          eventId,
          Serializer.serialize(trx),
          txType,
        ),
      );
      nextNonce += 1;
    }

    // report result
    evmTrxs.forEach((trx) => {
      this.logger.info(
        `${this.CHAIN} transaction [${trx.txId}] as type [${trx.txType}] generated for event [${trx.eventId}]`,
      );
    });

    return evmTrxs;
  };

  /**
   * gets input and output assets of a PaymentTransaction
   * @param transaction the PaymentTransaction
   * @returns an object containing the amount of input and output assets
   */
  getTransactionAssets = async (
    transaction: PaymentTransaction,
  ): Promise<TransactionAssetBalance> => {
    const tx = Serializer.deserialize(transaction.txBytes);

    if (tx.to === null) {
      throw new TransactionFormatError(
        `Transaction [${transaction.txId}] does not have \`to\``,
      );
    }

    const assets: AssetBalance = {
      nativeToken: 0n,
      tokens: [],
    };

    let networkFee = tx.gasLimit;
    if (tx.type === 2) {
      if (tx.maxFeePerGas === null)
        throw new ImpossibleBehavior(
          "Type 2 transaction doesn't have null maxFeePerGas or maxPriorityFeePerGas",
        );
      networkFee *= tx.maxFeePerGas;
    } else if (tx.type === 0) {
      if (tx.gasPrice === null)
        throw new ImpossibleBehavior(
          "Type 0 transaction doesn't have null gasPrice",
        );
      networkFee *= tx.gasPrice;
    } else {
      throw new ImpossibleBehavior(
        `Type ${this.evmTxType} transaction is not supported in EvmChain`,
      );
    }
    assets.nativeToken = tx.value + networkFee;

    if (EvmUtils.isTransfer(tx.to, tx.data)) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const [_, amount] = EvmUtils.decodeTransferCallData(tx.to, tx.data);
      assets.tokens.push({
        id: tx.to.toLowerCase(),
        value: amount,
      });
    }

    const wrappedAssets = ChainUtils.wrapAssetBalance(
      assets,
      this.tokenMap,
      this.NATIVE_TOKEN_ID,
      this.CHAIN,
    );
    // no need to calculate outputAssets separately, they are always equal in account-based
    return {
      inputAssets: wrappedAssets,
      outputAssets: structuredClone(wrappedAssets),
    };
  };

  /**
   * extracts payment order of a PaymentTransaction
   * @param transaction the PaymentTransaction
   * @returns the transaction payment order (list of single payments)
   */
  extractTransactionOrder = (transaction: PaymentTransaction): PaymentOrder => {
    const tx = Serializer.deserialize(transaction.txBytes);

    if (tx.to === null) {
      throw new TransactionFormatError(
        `Transaction [${transaction.txId}] does not have \`to\``,
      );
    }

    const payment: PaymentOrder = [];
    // native-token transfer
    if (tx.value !== 0n) {
      payment[0] = {
        address: tx.to.toLowerCase(),
        assets: {
          nativeToken: tx.value,
          tokens: [],
        },
      };
    }

    if (EvmUtils.isTransfer(tx.to, tx.data)) {
      // erc-20 transfer
      const [to, amount] = EvmUtils.decodeTransferCallData(tx.to, tx.data);
      if (amount !== 0n) {
        if (payment.length === 1 && to.toLowerCase() === tx.to.toLowerCase()) {
          payment[0].assets.tokens = [
            {
              id: to.toLowerCase(),
              value: amount,
            },
          ];
        } else {
          payment.push({
            address: to.toLowerCase(),
            assets: {
              nativeToken: 0n,
              tokens: [
                {
                  id: tx.to.toLowerCase(),
                  value: amount,
                },
              ],
            },
          });
        }
      }
    }
    return payment.map((singleOrder) => {
      singleOrder.assets = ChainUtils.wrapAssetBalance(
        singleOrder.assets,
        this.tokenMap,
        this.NATIVE_TOKEN_ID,
        this.CHAIN,
      );
      return singleOrder;
    });
  };

  /**
   * verifies transaction fee for a PaymentTransaction
   * - `to` shouldn't be null
   * - transaction type must be as expected
   * - gasLimit must be as expected
   * - for type 2 transactions
   *   - maxFeePerGas shouldn't be different than current network condition by more than slippage
   * - for type 0 transactions
   *   - gasPrice shouldn't be different than current network condition by more than slippage
   * @param transaction the PaymentTransaction
   * @returns true if the transaction fee is verified
   */
  verifyTransactionFee = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    let tx: Transaction;
    const baseError = `Tx [${transaction.txId}] is not verified: `;
    try {
      tx = Serializer.deserialize(transaction.txBytes);
    } catch (error) {
      this.logger.warn(
        `Failed to deserialize tx [${transaction.txId}]: ${error}`,
      );
      return false;
    }

    if (tx.to === null) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: does not have \`to\``,
      );
      return false;
    }

    if (tx.type !== this.evmTxType) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: expected type [${this.evmTxType}] found [${tx.type}]`,
      );
      return false;
    }

    // check gas limit
    let estimatedRequiredGas = await this.network.getGasRequired(tx);
    if (estimatedRequiredGas > this.configs.gasLimitCap) {
      this.logger.info(
        `Estimated required gas is more than gas limit cap config and cap is used for verification [${estimatedRequiredGas} > ${this.configs.gasLimitCap}]`,
      );
      estimatedRequiredGas = this.configs.gasLimitCap;
    }
    const gasRequired = estimatedRequiredGas * this.configs.gasLimitMultiplier;
    const gasLimitSlippage =
      (gasRequired * BigInt(this.configs.gasLimitSlippage)) / 100n;
    const gasDifference =
      tx.gasLimit >= gasRequired
        ? tx.gasLimit - gasRequired
        : gasRequired - tx.gasLimit;

    if (gasDifference > gasLimitSlippage) {
      this.logger.warn(
        baseError +
          `Transaction gas limit [${tx.gasLimit}] is too far from calculated gas limit [${gasRequired}]`,
      );
      return false;
    }

    // check fees
    const feeData = await this.network.getFeeData();
    if (tx.type === 2) {
      if (tx.maxFeePerGas === null || tx.maxPriorityFeePerGas === null)
        throw new ImpossibleBehavior(
          "Type 2 transaction can't have null maxFeePerGas or maxPriorityFeePerGas",
        );
      if (feeData.maxFeePerGas === null)
        throw new ImpossibleBehavior(
          'Chain is using type 2 transactions but network is replying with null maxFeePerGas',
        );

      const networkMaxFee = feeData.maxFeePerGas;
      const maxFeeSlippage =
        (networkMaxFee * this.configs.gasPriceSlippage) / 100n;
      const maxFeeDifference =
        tx.maxFeePerGas >= networkMaxFee
          ? tx.maxFeePerGas - networkMaxFee
          : networkMaxFee - tx.maxFeePerGas;

      if (maxFeeDifference > maxFeeSlippage) {
        this.logger.warn(
          baseError +
            `Transaction max fee [${tx.maxFeePerGas}] is too far from network's max fee [${networkMaxFee}]`,
        );
        return false;
      }
    } else if (tx.type === 0) {
      if (tx.gasPrice === null)
        throw new ImpossibleBehavior(
          "Type 0 transaction can't have null gasPrice",
        );
      if (feeData.gasPrice === null)
        throw new ImpossibleBehavior(
          'Chain is using type 0 transactions but network is replying with null gasPrice',
        );

      const networkGasPrice = feeData.gasPrice;
      const gasPriceSlippage =
        (networkGasPrice * this.configs.gasPriceSlippage) / 100n;
      const gasPriceDifference =
        tx.gasPrice >= networkGasPrice
          ? tx.gasPrice - networkGasPrice
          : networkGasPrice - tx.gasPrice;

      if (gasPriceDifference > gasPriceSlippage) {
        this.logger.warn(
          baseError +
            `Transaction gas price [${tx.gasPrice}] is too far from network's gas price [${networkGasPrice}]`,
        );
        return false;
      }
    } else {
      throw new ImpossibleBehavior(
        `Type ${this.evmTxType} transaction is not supported in EvmChain`,
      );
    }
    return true;
  };

  /**
   * checks if a transaction is still valid and can be sent to the network
   * - transaction should not be failed in blockchain
   * - transaction's nonce should be still available
   * @param transaction the transaction
   * @param signingStatus
   * @returns true if the transaction is still valid
   */
  isTxValid = async (
    transaction: PaymentTransaction,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    signingStatus: SigningStatus,
  ): Promise<ValidityStatus> => {
    let trx: Transaction;

    try {
      trx = Serializer.deserialize(transaction.txBytes);
    } catch (error) {
      this.logger.warn(
        `Tx [${transaction.txId}] is invalid: failed to deserialized due to error: ${error}`,
      );
      return {
        isValid: false,
        details: {
          reason: `failed to deserialize tx`,
          unexpected: false,
        },
      };
    }

    // check if tx is failed
    const txStatus = await this.network.getTransactionStatus(
      await this.resolveSignedTxId(transaction.txId),
    );
    if (txStatus === EvmTxStatus.failed) {
      this.logger.info(
        `Tx [${transaction.txId}] is invalid: tx is failed in blockchain`,
      );
      return {
        isValid: false,
        details: {
          reason: `tx is failed in blockchain`,
          unexpected: true,
        },
      };
    }

    // check the nonce wasn't increased
    const nextNonce = await this.network.getAddressNextAvailableNonce(
      this.configs.addresses.lock,
    );
    if (nextNonce > trx.nonce) {
      const txRecord = await this.dbAction.getTxByNonce(trx.nonce);
      if (txRecord.unsignedHash === trx.unsignedHash) {
        return {
          isValid: true,
          details: undefined,
        };
      }
      this.logger.info(
        `Tx [${transaction.txId}] is invalid: Transaction's nonce [${trx.nonce}] is not available anymore according to address's current nonce [${nextNonce}]`,
      );
      return {
        isValid: false,
        details: {
          reason: `nonce [${trx.nonce}] is not available anymore`,
          unexpected: false,
        },
      };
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
  signTransaction = async (
    transaction: PaymentTransaction,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    requiredSign: number,
  ): Promise<PaymentTransaction> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const hash =
      tx.unsignedHash.slice(0, 2) === '0x'
        ? tx.unsignedHash.slice(2)
        : tx.unsignedHash;
    return this.signMediator
      .sign(Uint8Array.from(Buffer.from(hash, 'hex')))
      .then((res) => {
        const r = '0x' + res.signature.slice(0, 64);
        const s = '0x' + res.signature.slice(64, 128);
        const yParity = Number(res.signatureRecovery);
        if (yParity !== 0 && yParity !== 1)
          throw new ImpossibleBehavior(
            `non-binary signature recovery: ${res.signatureRecovery}`,
          );
        const signature = Signature.from({
          r,
          s,
          yParity: yParity,
        });
        tx.signature = signature;
        return new PaymentTransaction(
          transaction.network,
          transaction.txId,
          transaction.eventId,
          Serializer.signedSerialize(tx),
          transaction.txType,
        );
      });
  };

  /**
   * checks if the corresponding signer service is signing the transaction or not
   * @param transaction the transaction
   * @returns true if the signer is still signing it, otherwise false
   */
  isTransactionInSign = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const hash =
      tx.unsignedHash.slice(0, 2) === '0x'
        ? tx.unsignedHash.slice(2)
        : tx.unsignedHash;
    return this.signMediator.isInSign(
      Uint8Array.from(Buffer.from(hash, 'hex')),
    );
  };

  /**
   * submits a transaction to the blockchain
   * checks the following conditions before:
   * - fees are set appropriately according to the current network's condition
   * - lock address still have enough funds
   * @param transaction the transaction
   */
  submitTransaction = async (
    transaction: PaymentTransaction,
  ): Promise<void> => {
    // deserialize transaction
    let tx: Transaction;
    try {
      tx = Serializer.deserialize(transaction.txBytes);
    } catch (error) {
      this.logger.warn(
        `Failed to deserialize tx [${transaction.txId}]: ${error}`,
      );
      return;
    }

    try {
      // check fees
      const gasRequired = await this.network.getGasRequired(tx);
      if (gasRequired > tx.gasLimit) {
        this.logger.warn(
          `Cannot submit transaction [${transaction.txId}]: Transaction gas limit [${tx.gasLimit}] is less than the required gas [${gasRequired}]`,
        );
        return;
      }

      // check lock still has enough assets
      const txAssets = await this.getTransactionAssets(transaction);
      if (!(await this.hasLockAddressEnoughAssets(txAssets.inputAssets))) {
        this.logger.warn(
          `Cannot submit transaction [${
            transaction.txId
          }]: Locked assets cannot cover transaction assets: ${JSONBigInt.stringify(
            txAssets.inputAssets,
          )}`,
        );
        return;
      }
    } catch (e) {
      this.logger.warn(
        `An error occurred while checking transaction [${transaction.txId}] for submission: ${e}`,
      );
      if (e instanceof Error && e.stack) {
        this.logger.warn(e.stack);
      }
      return;
    }

    // send transaction
    try {
      const response = await this.network.submitTransaction(tx);
      this.logger.info(
        `${this.CHAIN} Transaction [${transaction.txId}] submitted. Response: ${response}`,
      );
    } catch (e) {
      this.logger.warn(
        `An error occurred while submitting ${this.CHAIN} transaction [${transaction.txId}]: ${e}`,
      );
      if (e instanceof Error && e.stack) {
        this.logger.warn(e.stack);
      }
    }
  };

  /**
   * checks if a transaction is in mempool (returns false if the chain has no mempool)
   * @param transactionId the transaction id
   * @returns true if the transaction is in mempool
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  isTxInMempool = async (transactionId: string): Promise<boolean> => {
    // we ignore mempool as it doesn't affect us
    return false;
  };

  /**
   * gets the actual id of a transaction by its txId
   * - resolves the unsigned hash to the signed tx id
   * - throws if the transaction is not found in the network
   * @param txId the unsigned hash or ID of the transaction
   * @returns the actual transaction id
   */
  getActualTxId = async (txId: string): Promise<string> => {
    const signedTxId = await this.resolveSignedTxId(txId);
    const status = await this.network.getTransactionStatus(signedTxId);
    if (status === EvmTxStatus.notFound)
      throw new Error(
        `Failed to get actual TxId for hash [${txId}]: Transaction [${signedTxId}] is not found`,
      );
    return signedTxId;
  };

  /**
   * resolves the signed id of a transaction
   * @param hash the unsigned hash or ID of the transaction
   * @returns the id of the lock address tx with this unsigned hash in database,
   * or the given hash if no such tx is found
   */
  protected resolveSignedTxId = async (hash: string): Promise<string> => {
    const txRecord = await this.dbAction.getTxByUnsignedHash(hash);
    return txRecord === null ? hash : txRecord.signedHash;
  };

  /**
   * gets confirmation of a transaction from the network
   * (resolves the signed tx id before the network call)
   * @param transactionId the unsigned hash or ID of the transaction
   * @returns the transaction confirmation or -1 if tx is not in the blockchain
   */
  protected getTxConfirmation = async (
    transactionId: string,
  ): Promise<number> =>
    this.network.getTxConfirmation(await this.resolveSignedTxId(transactionId));

  /**
   * gets the minimum amount of native token for transferring asset
   * @returns the minimum amount
   */
  getMinimumNativeToken = (): bigint => 0n;

  /**
   * converts json representation of the payment transaction to PaymentTransaction
   * @param jsonString the payment transaction's json representation
   * @returns PaymentTransaction object
   */
  PaymentTransactionFromJson = (jsonString: string): PaymentTransaction => {
    const obj = JSON.parse(jsonString) as PaymentTransactionJsonModel;
    return new PaymentTransaction(
      this.CHAIN,
      obj.txId,
      obj.eventId,
      Uint8Array.from(Buffer.from(obj.txBytes, 'hex')),
      obj.txType as TransactionType,
    );
  };

  /**
   * generates PaymentTransaction object from raw tx json string
   * also checks the transaction type
   * @param rawTxJsonString
   * @returns PaymentTransaction object
   */
  rawTxToPaymentTransaction = async (
    rawTxJsonString: string,
  ): Promise<PaymentTransaction> => {
    const trx = Transaction.from(JSON.parse(rawTxJsonString));
    if (trx.type !== this.evmTxType) {
      throw new TransactionFormatError(
        `Expected type [${this.evmTxType}] transaction while parsing raw transaction, found type [${trx.type}]`,
      );
    }
    const evmTx = new PaymentTransaction(
      this.CHAIN,
      trx.unsignedHash,
      '',
      Serializer.serialize(trx),
      TransactionType.manual,
    );

    this.logger.info(
      `Parsed ${this.CHAIN} transaction [${trx.unsignedHash}] successfully`,
    );
    return evmTx;
  };

  /**
   * verifies additional conditions for a PaymentTransaction
   * - `to` shouldn't be null
   * - `data` shouldn't be null
   * - `data` length must be either:
   *     native-token transfer: 2 (0x) + eventId.length
   *     erc-20 transfer: 2 (0x) + 136 (`transfer` data) + eventId.length
   * - eventId must be at the end of the `data`
   * - multiple payments are not allowed in one transaction
   * - in case of erc-20 transfer, `data` must be appropriately parsed with the `transfer` ABI
   * - nonce must be lower than next available nonce + activeNonceLengthLimit
   *   (no lower bound, since already mined transactions are verified too)
   * @param transaction the PaymentTransaction
   * @param signingStatus the signing status of transaction
   * @returns true if the transaction is verified
   */
  verifyTransactionExtraConditions = async (
    transaction: PaymentTransaction,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    signingStatus: SigningStatus = SigningStatus.UnSigned,
  ): Promise<boolean> => {
    let tx: Transaction;
    try {
      tx = Serializer.deserialize(transaction.txBytes);
    } catch (error) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: failed to deserialized due to error: ${error}`,
      );
      return false;
    }

    if (tx.chainId !== this.CHAIN_ID) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified: unexpected chainId ` +
          `[expected ${this.CHAIN_ID} found ${tx.chainId}]`,
      );
      return false;
    }

    if (tx.to === null) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified. \`to\` is null`,
      );
      return false;
    }

    if (tx.data === null) {
      throw new ImpossibleBehavior('Transaction `data` can not be null');
    }

    const eidlen = transaction.eventId.length;

    // tx data must have correct length
    if (![eidlen + 2, eidlen + 2 + 136].includes(tx.data.length)) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified. Unexpected \`data\` bytes length [${tx.data.length}]`,
      );
      return false;
    }

    // eventId must be at the end of `data`
    const eventId = tx.data.substring(tx.data.length - eidlen);
    if (eventId !== transaction.eventId) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified. Encoded eventId [${eventId}] does not match with the expected one [${transaction.eventId}]`,
      );
      return false;
    }

    // must be a single payment
    if (
      (tx.value === 0n && tx.data.length === eidlen + 2) ||
      (tx.value !== 0n && tx.data.length === 136 + eidlen + 2)
    ) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified. It both transfers native-token and has extra data.`,
      );
      return false;
    }

    // only erc-20 `transfer` is allowed
    if (tx.value === 0n) {
      if (!EvmUtils.isTransfer(tx.to, tx.data)) {
        this.logger.warn(
          `Tx [${transaction.txId}] is not verified. \`data\` field [${tx.data}] can not be parsed with 'transfer' ABI.`,
        );
        return false;
      }
    }

    // nonce must not be too far from the next available nonce
    const nextNonce = await this.network.getAddressNextAvailableNonce(
      this.configs.addresses.lock,
    );
    const maxNonce = nextNonce + this.configs.activeNonceLengthLimit;
    if (tx.nonce >= maxNonce) {
      this.logger.warn(
        `Tx [${transaction.txId}] is not verified. Nonce [${tx.nonce}] is not lower than the allowed bound [${maxNonce}] (next available nonce [${nextNonce}] + activeNonceLengthLimit [${this.configs.activeNonceLengthLimit}])`,
      );
      return false;
    }

    return true;
  };

  /**
   * verifies additional conditions for a event lock transaction
   * - the lock transaction should not be failed in the blockchain
   * @param transaction the lock transaction
   * @param blockInfo
   * @returns true if the transaction is verified
   */
  verifyLockTransactionExtraConditions = async (
    transaction: Transaction,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    blockInfo: BlockInfo,
  ): Promise<boolean> => {
    // check if tx is failed
    if (!transaction.hash)
      throw new ImpossibleBehavior(
        `failed to get txId of the lock transaction while verifying the event`,
      );
    const txStatus = await this.network.getTransactionStatus(transaction.hash);
    if (txStatus !== EvmTxStatus.succeed) {
      this.logger.error(
        `Lock tx [${transaction.hash}] is not succeed (failed or unexpected status)`,
      );
      return false;
    }
    return true;
  };

  /**
   * serializes the transaction of this chain into string
   */
  protected serializeTx = (tx: Transaction): string =>
    tx.serialized.substring(2);

  /**
   * gets the address balance for native token and all supported tokens
   * @param address
   * @param tokenIds
   * @returns an object containing the amount of each asset
   */
  getAddressAssets = async (
    address: string,
    tokenIds?: string[],
  ): Promise<AssetBalance> => {
    if (address === '') {
      this.logger.debug(`returning empty assets for empty address`);
      return { nativeToken: 0n, tokens: [] };
    }
    const nativeTokenBalance =
      await this.network.getAddressBalanceForNativeToken(address);
    const targetAssets =
      tokenIds === undefined
        ? this.supportedTokens
        : this.supportedTokens.filter((id) => tokenIds.includes(id));
    const tokens: Array<TokenInfo> = await Promise.all(
      targetAssets.map(async (tokenId) => {
        const balance = await this.network.getAddressBalanceForERC20Asset(
          address,
          tokenId,
        );
        return {
          id: tokenId,
          value: balance,
        };
      }),
    );
    const wrappedAssets = ChainUtils.wrapAssetBalance(
      {
        nativeToken: nativeTokenBalance,
        tokens: tokens,
      },
      this.tokenMap,
      this.NATIVE_TOKEN_ID,
      this.CHAIN,
    );
    return wrappedAssets;
  };

  /**
   * verifies consistency within the PaymentTransaction object
   * @param transaction the PaymentTransaction
   * @returns true if the transaction is verified
   */
  verifyPaymentTransaction = async (
    transaction: PaymentTransaction,
  ): Promise<boolean> => {
    const tx = Serializer.deserialize(transaction.txBytes);
    const baseError = `Tx [${transaction.txId}] is not verified: `;

    // verify txId
    if (transaction.txId !== tx.unsignedHash) {
      this.logger.warn(
        baseError +
          `Transaction id is inconsistent (expected [${transaction.txId}] found [${tx.unsignedHash}])`,
      );
      return false;
    }

    return true;
  };
}

export default EvmChain;
