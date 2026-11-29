import { CARDANO_CHAIN } from '@rosen-chains/cardano';
import { ERGO_CHAIN } from '@rosen-chains/ergo';

import { getThreshold } from '../../src/coldStorage/utils';
import { mockGetLatestBridgeFee } from '../event/mocked/minimumFee.mock';

describe('getThreshold', () => {
  /**
   * @target getThreshold should use default multipliers
   * when token has no override
   * @dependencies
   * - TokenHandler
   * - MinimumFeeHandler
   * @scenario
   * - mock `getLatestBridgeFee`
   * - run test with ADA on Cardano
   * @expected
   * - low and high should be bridge fee times default multipliers
   */
  it('should use default multipliers when token has no override', () => {
    mockGetLatestBridgeFee(1000n);

    const result = getThreshold(CARDANO_CHAIN, 'ada');

    expect(result).toEqual({ low: 10000n, high: 30000n });
  });

  /**
   * @target getThreshold should use override multipliers
   * when token has an override
   * @dependencies
   * - TokenHandler
   * - MinimumFeeHandler
   * @scenario
   * - mock `getLatestBridgeFee`
   * - run test with COMET on Cardano
   * @expected
   * - low and high should be bridge fee times override multipliers
   */
  it('should use override multipliers when token has an override', () => {
    mockGetLatestBridgeFee(1000n);

    const result = getThreshold(
      CARDANO_CHAIN,
      'bb2250e4c589539fd141fbbd2c322d380f1ce2aaef812cd87110d61b.527374434f4d4554565465737432',
    );

    expect(result).toEqual({ low: 300000n, high: 44400000n });
  });

  /**
   * @target getThreshold should apply the override of
   * native residency id on every chain the token is supported on
   * @dependencies
   * - TokenHandler
   * - MinimumFeeHandler
   * @scenario
   * - mock `getLatestBridgeFee` to return a different fee for each chain
   * - run test with ERG on Ergo and wrapped ERG on Cardano
   * @expected
   * - both results should use the override of `erg`
   */
  it('should apply the override of native residency id on every chain the token is supported on', () => {
    mockGetLatestBridgeFee((tokenId, chain) =>
      chain === ERGO_CHAIN ? 1000n : 2000n,
    );

    const ergoResult = getThreshold(ERGO_CHAIN, 'erg');
    const cardanoResult = getThreshold(
      CARDANO_CHAIN,
      'd2f6eb37450a3d568de93d623e69bd0ba1238daacc883d75736abd23.527374457267565465737432',
    );

    expect(ergoResult).toEqual({ low: 12500000n, high: 56900000n });
    expect(cardanoResult).toEqual({ low: 25000000n, high: 113800000n });
  });

  /**
   * @target getThreshold should return undefined
   * when token is disabled
   * @dependencies
   * - TokenHandler
   * - MinimumFeeHandler
   * @scenario
   * - mock `getLatestBridgeFee`
   * - run test with RSN on Cardano (disabled by its Ergo id)
   * @expected
   * - returned value should be undefined
   */
  it('should return undefined when token is disabled', () => {
    mockGetLatestBridgeFee(1000n);

    const result = getThreshold(
      CARDANO_CHAIN,
      '45fdcb56b039bfba0028f350aaabe0508e4bb4d8c4d7c3c7d481c235.48',
    );

    expect(result).toBeUndefined();
  });

  /**
   * @target getThreshold should throw
   * when token is not in token map
   * @dependencies
   * - TokenHandler
   * @scenario
   * - run test with an unknown token
   * @expected
   * - function should throw
   */
  it('should throw when token is not in token map', () => {
    expect(() => getThreshold(CARDANO_CHAIN, 'unknown-token')).toThrow();
  });
});
