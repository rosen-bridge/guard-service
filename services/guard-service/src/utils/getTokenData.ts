import GuardsErgoConfigs from '../configs/guardsErgoConfigs';
import { TokenHandler } from '../handlers/tokenHandler';
import { TokenData } from '../types/api';

/**
 * gets token data from tokenMap
 *  returns UnsupportedToken with 0 decimal if token is not found
 *  reads emission token data from config
 * @param sourceChain
 * @param sourceChainTokenId
 * @param targetChain
 * @param returnSignificantDecimal if true, returns tokens significant decimals instead of the actual decimals
 */
export const getTokenData = (
  sourceChain: string,
  sourceChainTokenId: string,
  targetChain: string,
  returnSignificantDecimal = false,
): TokenData => {
  // handle emission token
  if (sourceChainTokenId === GuardsErgoConfigs.emissionTokenId) {
    return {
      tokenId: sourceChainTokenId,
      name: GuardsErgoConfigs.emissionTokenName,
      decimals: GuardsErgoConfigs.emissionTokenDecimal,
      isNativeToken: false,
      amount: 0,
    };
  }

  const tokenSet = TokenHandler.getInstance()
    .getTokenMap()
    .getTokenSet(sourceChainTokenId, true);
  // `getTokenSet` searches only by token id, so the found set may belong to other
  // chains (e.g. `btc` on `bitcoin-runes` finds the token set of Bitcoin)
  if (!tokenSet?.[sourceChain]) {
    // token is not found on the source chain
    if (sourceChain === targetChain) {
      // source and target chain are same, return unsupported token
      return {
        tokenId: sourceChainTokenId,
        name: 'Unsupported token',
        decimals: 0,
        isNativeToken: false,
        amount: 0,
      };
    } else {
      // cannot fetch token data of another chain if token is not found
      throw Error(
        `Cannot get data of unsupported token [${sourceChainTokenId}] for two different chains [${sourceChain}] and [${targetChain}]`,
      );
    }
  } else {
    const tokenData = tokenSet[targetChain];
    if (!tokenData) {
      throw Error(
        `token [${sourceChainTokenId}] of chain [${sourceChain}] is not supported on chain [${targetChain}]`,
      );
    }
    const significantDecimals = TokenHandler.getInstance()
      .getTokenMap()
      .getSignificantDecimals(sourceChainTokenId);
    const decimals =
      returnSignificantDecimal && significantDecimals !== undefined
        ? significantDecimals
        : tokenData.decimals;
    return {
      tokenId: tokenData.tokenId,
      name: tokenData.name,
      amount: 0,
      decimals: decimals,
      isNativeToken: tokenData.type === 'native',
    };
  }
};
