import { ImpossibleBehavior } from '@rosen-chains/abstract-chain';
import { ERGO_CHAIN } from '@rosen-chains/ergo';

import Configs from '../configs/configs';
import MinimumFeeHandler from '../handlers/minimumFeeHandler';
import { TokenHandler } from '../handlers/tokenHandler';
import { Threshold } from './types';

/**
 * gets the low and high thresholds of a token in a chain, derived from the
 * token's latest minimum bridge fee on that chain.
 * returns `undefined` if the token is disabled (never moved to cold storage).
 * throws if the bridge fee can not be resolved or is zero
 * @param chain
 * @param tokenId token id on `chain`
 */
export const getThreshold = (
  chain: string,
  tokenId: string,
): Threshold | undefined => {
  const tokenMap = TokenHandler.getInstance().getTokenMap();
  const tokenSet = tokenMap.getTokenSet(tokenId);
  if (!tokenSet)
    throw Error(`Token [${tokenId}] is not found in token map on [${chain}]`);

  const nativeResidencyToken = Object.values(tokenSet).find(
    (token) => token.residency === 'native',
  );
  if (!nativeResidencyToken)
    throw new ImpossibleBehavior(
      `Token [${tokenId}] has no native residency in token map`,
    );
  const nativeResidencyId = nativeResidencyToken.tokenId;
  const thresholds = Configs.coldStorageThresholds;
  if (thresholds.disabledTokens.includes(nativeResidencyId)) return undefined;
  const multipliers =
    thresholds.overrides[nativeResidencyId] ?? thresholds.default;

  const bridgeFee = MinimumFeeHandler.getLatestBridgeFee(
    tokenMap.getID(tokenSet, ERGO_CHAIN),
    chain,
  );
  if (bridgeFee === 0n)
    throw new ImpossibleBehavior(
      `Bridge fee of token [${tokenId}] on chain [${chain}] is zero`,
    );

  return {
    low: bridgeFee * multipliers.low,
    high: bridgeFee * multipliers.high,
  };
};
