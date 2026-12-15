import { CARDANO_CHAIN } from '@rosen-chains/cardano';

import MinimumFeeHandler from '../../src/handlers/minimumFeeHandler';
import { mockMinimumFees } from './testData';

describe('MinimumFeeHandler', () => {
  describe('getLatestBridgeFee', () => {
    /**
     * @target MinimumFeeHandler.getLatestBridgeFee should return the bridge fee
     * of the last fee entry
     * @dependencies
     * - MinimumFeeHandler
     * @scenario
     * - mock `getInstance` to return a handler with two fee entries
     * - run test
     * - check returned value
     * @expected
     * - returned value should be the bridge fee of the last entry
     */
    it('should return the bridge fee of the last fee entry', () => {
      vi.spyOn(MinimumFeeHandler, 'getInstance').mockReturnValue({
        getMinimumFeeBoxObject: () => ({
          getConfigs: () => mockMinimumFees,
        }),
      } as unknown as MinimumFeeHandler);

      const result = MinimumFeeHandler.getLatestBridgeFee(
        'tokenId',
        CARDANO_CHAIN,
      );

      expect(result).toEqual(200n);
    });

    /**
     * @target MinimumFeeHandler.getLatestBridgeFee should throw
     * when the box is not fetched
     * @dependencies
     * - MinimumFeeHandler
     * @scenario
     * - mock `getInstance` to return a handler with a box throwing in `getConfigs`
     * - run test
     * @expected
     * - function should throw
     */
    it('should throw when the box is not fetched', () => {
      vi.spyOn(MinimumFeeHandler, 'getInstance').mockReturnValue({
        getMinimumFeeBoxObject: () => ({
          getConfigs: () => {
            throw Error('Box is not fetched yet');
          },
        }),
      } as unknown as MinimumFeeHandler);

      expect(() =>
        MinimumFeeHandler.getLatestBridgeFee('tokenId', CARDANO_CHAIN),
      ).toThrow();
    });
  });
});
