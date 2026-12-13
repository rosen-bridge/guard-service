import { Buffer } from 'buffer';
import { shuffle } from 'lodash-es';

import { DefaultLogger } from '@rosen-bridge/abstract-logger';
import {
  AbstractChain,
  AssetBalance,
  PaymentOrder,
  TokenInfo,
  TransactionType,
} from '@rosen-chains/abstract-chain';
import { ERGO_CHAIN, ErgoChain } from '@rosen-chains/ergo';
import { EvmChain, EvmConfigs } from '@rosen-chains/evm';

import TxAgreement from '../agreement/txAgreement';
import Configs from '../configs/configs';
import { rosenConfig } from '../configs/rosenConfig';
import { DatabaseAction } from '../db/databaseAction';
import DatabaseHandler from '../db/databaseHandler';
import ChainHandler from '../handlers/chainHandler';
import GuardPkHandler from '../handlers/guardPkHandler';
import { TokenHandler } from '../handlers/tokenHandler';
import * as TransactionSerializer from '../transaction/transactionSerializer';
import { SUPPORTED_CHAINS } from '../utils/constants';
import GuardTurn from '../utils/guardTurn';
import Utils from '../utils/utils';
import { getThreshold } from './utils';

const logger = DefaultLogger.getInstance().child(import.meta.url);

class ColdStorage {
  private static isOverrideTokensChecked = false;

  /**
   * runs cold storage process for all chains
   */
  static processLockAddressAssets = async (): Promise<void> => {
    // on the first run, check that overridden tokens are native in token map
    if (!this.isOverrideTokensChecked) {
      const tokenMap = TokenHandler.getInstance().getTokenMap();
      const { overrides, disabledTokens } = Configs.coldStorageThresholds;
      [...Object.keys(overrides), ...disabledTokens].forEach((tokenId) => {
        const isNative = Object.values(
          tokenMap.getTokenSet(tokenId) ?? {},
        ).some(
          (token) => token.tokenId === tokenId && token.residency === 'native',
        );
        if (!isNative)
          logger.error(
            `Cold storage threshold override token [${tokenId}] is not found in token map with native residency`,
          );
      });
      this.isOverrideTokensChecked = true;
    }
    await Promise.all(
      SUPPORTED_CHAINS.map((chain) => this.chainColdStorageProcess(chain)),
    );
  };

  /**
   * process locked assets in a chain and generates a transaction if any assets is more than its high thresholds
   * @param chainName
   * @returns
   */
  static chainColdStorageProcess = async (chainName: string): Promise<void> => {
    if (GuardTurn.guardTurn() !== GuardPkHandler.getInstance().guardId) {
      logger.info(
        `Turn is over. Abort cold storage process on chain [${chainName}]`,
      );
      return;
    }
    try {
      logger.info(`Processing assets in [${chainName}] lock address`);
      const inProgressColdStorageTxs =
        await DatabaseAction.getInstance().getActiveColdStorageTxsInChain(
          chainName,
        );
      if (inProgressColdStorageTxs.length !== 0) {
        logger.info(
          `There is already an active cold storage transaction for chain [${chainName}]`,
        );
        return;
      }

      if (Configs.coldStorageMaxNativeTransfer[chainName] === undefined) {
        logger.info(
          `Abort cold storage process on chain [${chainName}] since no maxNativeTransfer is set for it`,
        );
        return;
      }

      const chain = ChainHandler.getInstance().getChain(chainName);
      const lockedAssets = await chain.getLockAddressAssets();

      let transferringNativeToken = 0n;
      const transferringTokens: TokenInfo[] = [];
      const forbiddenTokens =
        await DatabaseHandler.getWaitingEventsRequiredTokens();
      const chainTokens = shuffle(
        TokenHandler.getInstance()
          .getTokenMap()
          .getConfig()
          .filter((tokenSet) => tokenSet[chainName] !== undefined)
          .map((tokenSet) => tokenSet[chainName]),
      );

      // on EVM chains, each asset needs its own nonce, so limit the number of
      // assets per run to avoid exceeding `activeNonceLengthLimit`
      const maxAssets =
        chain instanceof EvmChain
          ? Math.max(
              1,
              Math.floor(
                (chain.getChainConfigs() as EvmConfigs).activeNonceLengthLimit /
                  2,
              ),
            )
          : undefined;
      let selectedAssetsCount = 0;
      const skippedAssets: string[] = [];
      chainTokens.forEach((chainToken) => {
        const tokenId = chainToken.tokenId;
        if (forbiddenTokens.includes(tokenId)) {
          logger.debug(
            `Skipped token [${tokenId}] in cold storage tx: token is required in some waiting events`,
          );
          return;
        }
        const threshold = getThreshold(chainName, tokenId);
        if (threshold === undefined) {
          logger.debug(
            `Skipped token [${tokenId}] in cold storage tx: token is disabled`,
          );
          return;
        }
        const isNativeToken = chainToken.type === 'native';
        if (isNativeToken) {
          if (lockedAssets.nativeToken > threshold.high) {
            if (maxAssets !== undefined && selectedAssetsCount >= maxAssets) {
              skippedAssets.push(tokenId);
              return;
            }
            selectedAssetsCount++;
            transferringNativeToken = lockedAssets.nativeToken - threshold.low;
          }
        } else {
          const tokenBalance = lockedAssets.tokens.find(
            (token) => token.id === tokenId,
          );
          if (tokenBalance === undefined)
            logger.warn(
              `Expected token [${tokenId}] exist in lock address but found none`,
            );
          else {
            if (tokenBalance.value > threshold.high) {
              if (maxAssets !== undefined && selectedAssetsCount >= maxAssets) {
                skippedAssets.push(tokenId);
                return;
              }
              selectedAssetsCount++;
              transferringTokens.push({
                id: tokenId,
                value: tokenBalance.value - threshold.low,
              });
            }
          }
        }
      });
      if (skippedAssets.length > 0)
        logger.debug(
          `Skipped assets [${skippedAssets.join(', ')}] in cold storage tx of chain [${chainName}]: at most [${maxAssets}] assets can be transferred per run`,
        );

      // generate cold storage transaction if any asset should be transferred
      if (
        transferringNativeToken > 0 ||
        Object.keys(transferringTokens).length > 0
      ) {
        const transferringAssets: AssetBalance = {
          nativeToken: Utils.maxBigint(
            transferringNativeToken,
            chain.getMinimumNativeToken(),
          ),
          tokens: transferringTokens,
        };
        await this.generateColdStorageTransaction(
          transferringAssets,
          chain,
          chainName,
        );
      }
    } catch (e) {
      logger.warn(
        `An error occurred while processing locked assets in chain [${chainName}]: ${e}`,
      );
      logger.warn(e.stack);
    }
  };

  /**
   * generates a transaction to transfer some assets to cold storage
   * @param assets transferring assets
   * @param chain chain object
   * @param chainName
   */
  static generateColdStorageTransaction = async (
    assets: AssetBalance,
    chain: AbstractChain<unknown>,
    chainName: string,
  ): Promise<void> => {
    // get guardsConfigBox if chain is ergo
    const extra: any[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    if (chainName === ERGO_CHAIN) {
      const guardsConfigBox = await (chain as ErgoChain).getGuardsConfigBox(
        rosenConfig.guardNFT,
        rosenConfig.guardSignAddress,
      );
      extra.push([], [guardsConfigBox]);
    }

    // generate order
    const order: PaymentOrder = [
      {
        address: chain.getChainConfigs().addresses.cold,
        assets: assets,
      },
    ];

    // get unsigned transactions in target chain
    const unsignedAgreementTransactions = (
      await TxAgreement.getInstance()
    ).getChainPendingTransactions(chainName);
    const unsignedQueueTransactions = (
      await DatabaseAction.getInstance().getUnsignedActiveTxsInChain(chainName)
    ).map((txEntity) =>
      TransactionSerializer.fromJson(
        txEntity.txJson,
        ChainHandler.getInstance().getChain,
      ),
    );
    // get signed transactions in target chain
    const signedTransactions = (
      await DatabaseAction.getInstance().getSignedActiveTxsInChain(chainName)
    ).map((txEntity) =>
      Buffer.from(
        TransactionSerializer.fromJson(
          txEntity.txJson,
          ChainHandler.getInstance().getChain,
        ).txBytes,
      ).toString('hex'),
    );

    // generate transaction
    const txs = await chain.generateMultipleTransactions(
      '',
      TransactionType.coldStorage,
      order,
      [...unsignedAgreementTransactions, ...unsignedQueueTransactions],
      signedTransactions,
      ...extra,
    );
    if (GuardTurn.guardTurn() === GuardPkHandler.getInstance().guardId) {
      const txAgreement = await TxAgreement.getInstance();
      for (const tx of txs) {
        txAgreement.addTransactionToQueue(tx);
      }
    } else {
      logger.info(
        `Cold storage txs [${txs
          .map((tx) => tx.txId)
          .join(
            ',',
          )}] on chain [${chainName}] are generated but turn is over. No tx will be added to Agreement queue`,
      );
    }
  };
}

export default ColdStorage;
