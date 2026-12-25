import { BoxStatus, FailedError } from '../lib';
import TestUtxoChainNetwork from './network/testUtxoChainNetwork';
import { generateUtxoChainObject } from './testUtils';

describe('AbstractUtxoChain', () => {
  describe('checkInputsValidity', () => {
    const txId = 'tx-id';
    const boxIds = ['box-1', 'box-2', 'box-3'];

    /**
     * @target AbstractUtxoChain.checkInputsValidity should return true when all inputs are unspent
     * @dependencies
     * @scenario
     * - mock a network object to return unspent for all boxes
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return true with no details
     * - `getBoxStatus` should have been called for all inputs
     */
    it('should return true when all inputs are unspent', async () => {
      // Mock a network object to return unspent for all boxes
      const network = new TestUtxoChainNetwork();
      const getBoxStatusSpy = vi
        .spyOn(network, 'getBoxStatus')
        .mockResolvedValueOnce(BoxStatus.Unspent)
        .mockResolvedValueOnce(BoxStatus.Unspent)
        .mockResolvedValueOnce(BoxStatus.Unspent);

      // Run test
      const chain = generateUtxoChainObject(network);
      const result = await chain.callCheckInputsValidity(txId, boxIds);

      // Check returned value
      expect(result).toEqual({ isValid: true, details: undefined });

      // Check if function got called
      expect(getBoxStatusSpy).toHaveBeenCalledTimes(3);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(1, boxIds[0]);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(2, boxIds[1]);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(3, boxIds[2]);
    });

    /**
     * @target AbstractUtxoChain.checkInputsValidity should return false when at least one input is spent
     * @dependencies
     * @scenario
     * - mock a network object to return spent for the second box
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return false with expected details
     * - `getBoxStatus` should have been called only for the first two inputs
     */
    it('should return false when at least one input is spent', async () => {
      // Mock a network object to return spent for the second box
      const network = new TestUtxoChainNetwork();
      const getBoxStatusSpy = vi
        .spyOn(network, 'getBoxStatus')
        .mockResolvedValueOnce(BoxStatus.Unspent)
        .mockResolvedValueOnce(BoxStatus.Spent);

      // Run test
      const chain = generateUtxoChainObject(network);
      const result = await chain.callCheckInputsValidity(txId, boxIds);

      // Check returned value
      expect(result).toEqual({
        isValid: false,
        details: { reason: 'input [1] is [spent]', unexpected: false },
      });

      // Check if function got called
      expect(getBoxStatusSpy).toHaveBeenCalledTimes(2);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(1, boxIds[0]);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(2, boxIds[1]);
    });

    /**
     * @target AbstractUtxoChain.checkInputsValidity should return false when at least one input is invalid
     * @dependencies
     * @scenario
     * - mock a network object to return invalid for the second box
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return false with expected details
     * - `getBoxStatus` should have been called only for the first two inputs
     */
    it('should return false when at least one input is invalid', async () => {
      // Mock a network object to return invalid for the second box
      const network = new TestUtxoChainNetwork();
      const getBoxStatusSpy = vi
        .spyOn(network, 'getBoxStatus')
        .mockResolvedValueOnce(BoxStatus.Unspent)
        .mockResolvedValueOnce(BoxStatus.Invalid);

      // Run test
      const chain = generateUtxoChainObject(network);
      const result = await chain.callCheckInputsValidity(txId, boxIds);

      // Check returned value
      expect(result).toEqual({
        isValid: false,
        details: { reason: 'input [1] is [invalid]', unexpected: false },
      });

      // Check if function got called
      expect(getBoxStatusSpy).toHaveBeenCalledTimes(2);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(1, boxIds[0]);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(2, boxIds[1]);
    });

    /**
     * @target AbstractUtxoChain.checkInputsValidity should return true when inputs are not found
     * @dependencies
     * @scenario
     * - mock a network object to return not found for all boxes
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return true with no details
     * - `getBoxStatus` should have been called for all inputs
     */
    it('should return true when inputs are not found', async () => {
      // Mock a network object to return not found for all boxes
      const network = new TestUtxoChainNetwork();
      const getBoxStatusSpy = vi
        .spyOn(network, 'getBoxStatus')
        .mockResolvedValueOnce(BoxStatus.NotFound)
        .mockResolvedValueOnce(BoxStatus.NotFound)
        .mockResolvedValueOnce(BoxStatus.NotFound);

      // Run test
      const chain = generateUtxoChainObject(network);
      const result = await chain.callCheckInputsValidity(txId, boxIds);

      // Check returned value
      expect(result).toEqual({ isValid: true, details: undefined });

      // Check if function got called
      expect(getBoxStatusSpy).toHaveBeenCalledTimes(3);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(1, boxIds[0]);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(2, boxIds[1]);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(3, boxIds[2]);
    });

    /**
     * @target AbstractUtxoChain.checkInputsValidity should return false when an input is spent after a not found one
     * @dependencies
     * @scenario
     * - mock a network object to return not found for the first box and spent for the second one
     * - run test
     * - check returned value
     * - check if function got called
     * @expected
     * - it should return false with expected details
     * - `getBoxStatus` should have been called only for the first two inputs
     */
    it('should return false when an input is spent after a not found one', async () => {
      // Mock a network object to return not found for the first box and spent for the second one
      const network = new TestUtxoChainNetwork();
      const getBoxStatusSpy = vi
        .spyOn(network, 'getBoxStatus')
        .mockResolvedValueOnce(BoxStatus.NotFound)
        .mockResolvedValueOnce(BoxStatus.Spent);

      // Run test
      const chain = generateUtxoChainObject(network);
      const result = await chain.callCheckInputsValidity(txId, boxIds);

      // Check returned value
      expect(result).toEqual({
        isValid: false,
        details: { reason: 'input [1] is [spent]', unexpected: false },
      });

      // Check if function got called
      expect(getBoxStatusSpy).toHaveBeenCalledTimes(2);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(1, boxIds[0]);
      expect(getBoxStatusSpy).toHaveBeenNthCalledWith(2, boxIds[1]);
    });

    /**
     * @target AbstractUtxoChain.checkInputsValidity should throw error when
     * status of an input cannot be determined
     * @dependencies
     * @scenario
     * - mock a network object to throw error
     * - run test and expect exception thrown
     * @expected
     * - it should throw FailedError
     */
    it('should throw error when status of an input cannot be determined', async () => {
      // Mock a network object to throw error
      const network = new TestUtxoChainNetwork();
      vi.spyOn(network, 'getBoxStatus').mockRejectedValueOnce(
        new FailedError('TestError: request failed'),
      );

      // Run test and expect exception thrown
      const chain = generateUtxoChainObject(network);
      await expect(async () => {
        await chain.callCheckInputsValidity(txId, boxIds);
      }).rejects.toThrow(FailedError);
    });
  });
});
