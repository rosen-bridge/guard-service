import { isEqual } from 'lodash-es';

import { DefaultLogger } from '@rosen-bridge/abstract-logger';
import JsonBigInt from '@rosen-bridge/json-bigint';
import {
  ChainUtils,
  EventTrigger,
  ImpossibleBehavior,
  PaymentOrder,
  PaymentTransaction,
  SigningStatus,
  TransactionType,
} from '@rosen-chains/abstract-chain';

import { getThreshold } from '../coldStorage/utils';
import Configs from '../configs/configs';
import { DatabaseAction } from '../db/databaseAction';
import DatabaseHandler from '../db/databaseHandler';
import EventOrder from '../event/eventOrder';
import ChainHandler from '../handlers/chainHandler';
import MinimumFeeHandler from '../handlers/minimumFeeHandler';
import { TokenHandler } from '../handlers/tokenHandler';
import * as TransactionSerializer from '../transaction/transactionSerializer';
import { ChainNativeToken } from '../utils/constants';

const logger = DefaultLogger.getInstance().child(import.meta.url);

class TransactionVerifier {
  /**
   * verifies the transaction
   * conditions:
   * - PaymentTransaction object consistency is verified
   * - fee is verified
   * - verify no token is burned
   * - chain extra conditions are verified
   * @param tx the created payment transaction
   */
  static verifyTxCommonConditions = async (
    tx: PaymentTransaction,
  ): Promise<boolean> => {
    const chain = ChainHandler.getInstance().getChain(tx.network);

    // verify PaymentTransaction object consistency
    if (!(await chain.verifyPaymentTransaction(tx))) {
      logger.debug(
        `Transaction [${tx.txId}] is invalid: tx object has inconsistency`,
      );
      return false;
    }

    // verify tx fee
    if (!(await chain.verifyTransactionFee(tx))) {
      logger.debug(`Transaction [${tx.txId}] is invalid: Fee is not verified`);
      return false;
    }

    // verify no token is burned
    if (!(await chain.verifyNoTokenBurned(tx))) {
      logger.debug(
        `Transaction [${tx.txId}] is invalid: Some token are burned`,
      );
      return false;
    }

    // verify extra conditions
    if (
      !(await chain.verifyTransactionExtraConditions(
        tx,
        SigningStatus.UnSigned,
      ))
    ) {
      logger.debug(
        `Transaction [${tx.txId}] is invalid: Extra conditions are not verified`,
      );
      return false;
    }

    return true;
  };

  /**
   * verifies the transaction
   * conditions:
   * - tx order is equal to expected event order
   * @param tx the created payment transaction
   * @param event the event trigger
   * @param eventTxId the trigger transaction id
   * @returns true if conditions are met
   */
  static verifyEventTransaction = async (
    tx: PaymentTransaction,
    event: EventTrigger,
    eventTxId: string,
  ): Promise<boolean> => {
    const chain = ChainHandler.getInstance().getChain(tx.network);
    const dbAction = DatabaseAction.getInstance();

    // verify tx order
    const feeConfig = MinimumFeeHandler.getEventFeeConfig(event);
    const txOrder = chain.extractTransactionOrder(tx);
    const eventWIDs = (await dbAction.getEventCommitments(tx.eventId)).map(
      (commitment) => commitment.WID,
    );
    let expectedOrder: PaymentOrder = [];
    if (tx.txType === TransactionType.payment)
      expectedOrder = await EventOrder.createEventPaymentOrder(
        event,
        eventTxId,
        feeConfig,
        eventWIDs,
      );
    else {
      // get event payment transaction
      const eventTxs = await dbAction.getEventValidTxsByType(
        tx.eventId,
        TransactionType.payment,
      );
      if (eventTxs.length !== 1)
        throw new ImpossibleBehavior(
          `Received tx [${tx.txId}] for reward distribution of event [${tx.eventId}] but no payment tx found for the event in database`,
        );
      const paymentTxId = await ChainHandler.getInstance()
        .getChain(event.toChain)
        .getActualTxId(eventTxs[0].txId);
      expectedOrder = await EventOrder.createEventRewardOrder(
        event,
        eventTxId,
        feeConfig,
        paymentTxId,
        eventWIDs,
      );
    }
    if (!isEqual(txOrder, expectedOrder)) {
      logger.debug(
        `Transaction [${tx.txId}] is invalid: Tx extracted order is not verified`,
      );
      return false;
    }

    return true;
  };

  /**
   * verifies the cold storage transaction
   * conditions:
   * - tx order is to cold storage address
   * - no forbidden asset is transferred
   * - `maxNativeTransfer` is configured for the chain
   * - no active cold storage tx exist that is transferring the same token
   * - no transferring token is disabled and thresholds of all transferring
   *   tokens can be resolved
   * - transferring tokens are more than high threshold in the lock address and
   *   remain between low and high thresholds
   * - threshold of native token can be resolved (if it is not forbidden and
   *   it is a bridgeable token)
   * - native token remains between low and high thresholds if it is more
   *   than high threshold and tx is transferring it; otherwise at least one
   *   token requires transfer and transferring native token does not exceed
   *   `maxNativeTransfer`
   * @param tx the created payment transaction
   * @returns true if conditions are met
   */
  static verifyColdStorageTransaction = async (
    tx: PaymentTransaction,
  ): Promise<boolean> => {
    const chainHandler = ChainHandler.getInstance();
    const chain = chainHandler.getChain(tx.network);

    // verify target address
    const txOrder = chain.extractTransactionOrder(tx);
    const coldAddress = chain.getChainConfigs().addresses.cold;
    if (txOrder.length !== 1 || txOrder[0].address !== coldAddress) {
      logger.debug(
        `Transaction [${tx.txId}] is invalid: Tx extracted order is not verified`,
      );
      return false;
    }

    // verify transferring assets
    const forbiddenTokens =
      await DatabaseHandler.getWaitingEventsRequiredTokens();
    if (
      txOrder[0].assets.tokens.some((token) =>
        forbiddenTokens.includes(token.id),
      )
    ) {
      logger.debug(
        `Transaction [${
          tx.txId
        }] is invalid: Tx is transferring forbidden token. Forbidden tokens: ${JsonBigInt.stringify(
          forbiddenTokens,
        )}`,
      );
      return false;
    }
    const nativeTokenId = ChainNativeToken[tx.network];
    const isNativeTokenForbade = forbiddenTokens.includes(nativeTokenId);

    // verify maxNativeTransfer is configured for the chain
    const rawMaxNativeTransfer =
      Configs.coldStorageMaxNativeTransfer[tx.network];
    if (rawMaxNativeTransfer === undefined) {
      logger.debug(
        `Transaction [${tx.txId}] is invalid: No maxNativeTransfer is set for chain [${tx.network}]`,
      );
      return false;
    }
    const maxNativeTransfer = TokenHandler.getInstance()
      .getTokenMap()
      .wrapAmount(nativeTokenId, rawMaxNativeTransfer, tx.network).amount;

    // no active cold storage tx exist that is transferring the same token
    const transferringTokenIds = txOrder[0].assets.tokens.map(
      (token) => token.id,
    );
    const inProgressColdStorageTxs =
      await DatabaseAction.getInstance().getActiveColdStorageTxsInChain(
        tx.network,
      );
    for (const activeTx of inProgressColdStorageTxs) {
      if (activeTx.txId === tx.txId) continue;
      const activeTxOrder = chain.extractTransactionOrder(
        TransactionSerializer.fromJson(
          activeTx.txJson,
          ChainHandler.getInstance().getChain,
        ),
      );
      if (
        activeTxOrder[0].assets.tokens.some((token) =>
          transferringTokenIds.includes(token.id),
        )
      ) {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: Tx is transferring a token that is in transfer by tx [${activeTx.txId}]`,
        );
        return false;
      }
      if (
        txOrder[0].assets.nativeToken > maxNativeTransfer &&
        activeTxOrder[0].assets.nativeToken > maxNativeTransfer
      ) {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: Tx is transferring native token while it is also in transfer by tx [${activeTx.txId}]`,
        );
        return false;
      }
    }

    // verify address assets
    const lockedAssets = await chain.getLockAddressAssets();
    const remainingAssets = ChainUtils.subtractAssetBalance(
      lockedAssets,
      txOrder[0].assets,
    );

    // verify transfer conditions for tokens
    let isTransferRequired = false;
    for (const orderToken of txOrder[0].assets.tokens) {
      const tokenId = orderToken.id;
      const lockedBalance = lockedAssets.tokens.find(
        (token) => token.id === tokenId,
      );
      if (lockedBalance === undefined) {
        throw new ImpossibleBehavior(
          `Tx [${tx.txId}] is transferring token [${tokenId}] which is not in the lock address`,
        );
      }
      let threshold;
      try {
        threshold = getThreshold(tx.network, tokenId);
      } catch (e) {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: Failed to resolve threshold of token [${tokenId}]: ${e}`,
        );
        return false;
      }
      if (threshold === undefined) {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: Transferring disabled token [${tokenId}]`,
        );
        return false;
      }
      if (lockedBalance.value > threshold.high) {
        isTransferRequired = true;
        const remainingBalance = remainingAssets.tokens.find(
          (token) => token.id === tokenId,
        );
        if (remainingBalance === undefined) {
          logger.debug(
            `Transaction [${tx.txId}] is invalid: Expected token [${tokenId}] remains in lock address but found none`,
          );
          return false;
        } else {
          if (
            remainingBalance.value > threshold.high ||
            remainingBalance.value < threshold.low
          ) {
            logger.debug(
              `Transaction [${tx.txId}] is invalid: Token [${tokenId}] condition does not satisfy. Expected: [${threshold.high} > ${remainingBalance.value} > ${threshold.low}]`,
            );
            return false;
          }
        }
      } else {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: Transferring unexpected token [${tokenId}]`,
        );
        return false;
      }
    }

    // verify transfer conditions for native token
    let nativeThreshold;
    if (
      isNativeTokenForbade === false &&
      TokenHandler.getInstance().getTokenMap().getTokenSet(nativeTokenId) !==
        undefined
    ) {
      try {
        nativeThreshold = getThreshold(tx.network, nativeTokenId);
      } catch (e) {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: Failed to resolve threshold of native token [${nativeTokenId}]: ${e}`,
        );
        return false;
      }
    }
    // on EVM chains, each asset is transferred in a separate tx, so a tx that
    // is not transferring native token should not be rejected because of it
    if (
      nativeThreshold !== undefined &&
      lockedAssets.nativeToken > nativeThreshold.high &&
      txOrder[0].assets.nativeToken > 0n
    ) {
      if (
        remainingAssets.nativeToken > nativeThreshold.high ||
        remainingAssets.nativeToken < nativeThreshold.low
      ) {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: Native token condition does not satisfy. Expected: [${nativeThreshold.high} > ${remainingAssets.nativeToken} > ${nativeThreshold.low}]`,
        );
        return false;
      }
    } else {
      if (isTransferRequired === false) {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: No token nor native token require transfer`,
        );
        return false;
      }
      if (txOrder[0].assets.nativeToken > maxNativeTransfer) {
        logger.debug(
          `Transaction [${tx.txId}] is invalid: Transferring unexpected amount of native token [${txOrder[0].assets.nativeToken} > ${maxNativeTransfer}]`,
        );
        return false;
      }
    }

    return true;
  };

  /**
   * verifies the transaction
   * conditions:
   * - tx order is equal to the arbitrary order
   * @param tx the created payment transaction
   * @param orderJson encoded order
   * @returns true if conditions are met
   */
  static verifyArbitraryTransaction = async (
    tx: PaymentTransaction,
    orderJson: string,
  ): Promise<boolean> => {
    const chain = ChainHandler.getInstance().getChain(tx.network);

    // verify tx order
    const expectedOrder = ChainUtils.decodeOrder(orderJson);
    const txOrder = ChainUtils.decodeOrder(
      ChainUtils.encodeOrder(chain.extractTransactionOrder(tx)),
    );
    if (!isEqual(txOrder, expectedOrder)) {
      logger.debug(
        `Transaction [${tx.txId}] is invalid: Tx extracted order is not verified`,
      );
      return false;
    }

    return true;
  };
}

export default TransactionVerifier;
