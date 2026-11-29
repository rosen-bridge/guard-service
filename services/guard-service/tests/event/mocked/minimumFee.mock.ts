import { ChainMinimumFee } from '@rosen-bridge/minimum-fee';

import MinimumFeeHandler from '../../../src/handlers/minimumFeeHandler';

/**
 * mocks MinimumFee.getEventFeeConfig to return `result`
 * @param result
 */
const mockGetEventFeeConfig = (result: ChainMinimumFee) => {
  const functionSpy = vi.spyOn(MinimumFeeHandler, 'getEventFeeConfig');
  functionSpy.mockResolvedValue(result);
};

/**
 * mocks MinimumFeeHandler.getLatestBridgeFee
 * @param result bridge fee or a function that returns it
 */
const mockGetLatestBridgeFee = (
  result: bigint | ((tokenId: string, chain: string) => bigint),
) => {
  const functionSpy = vi.spyOn(MinimumFeeHandler, 'getLatestBridgeFee');
  functionSpy.mockImplementation(
    typeof result === 'function' ? result : () => result,
  );
};

export { mockGetEventFeeConfig, mockGetLatestBridgeFee };
