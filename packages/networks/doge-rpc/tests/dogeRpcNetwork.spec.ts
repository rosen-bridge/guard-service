import { vi, describe, it, expect, beforeEach } from 'vitest';

import {
  BoxStatus,
  FailedError,
  NetworkError,
} from '@rosen-chains/abstract-chain';

import DogeRpcNetwork from '../lib/dogeRpcNetwork';
import { resetAxiosMock, axiosInstance } from './mocked/rateLimitedAxios.mock';
import * as testData from './testData';

class TestDogeRpcNetwork extends DogeRpcNetwork {
  callConvertToSatoshis = (value: number): bigint =>
    this.convertToSatoshis(value);
}

describe('DogeRpcNetwork', () => {
  const URL = 'doge-rpc-url';

  beforeEach(() => {
    resetAxiosMock();
  });

  /**
   * @target `DogeBlockcypherNetwork` should not contain "not implemented" error logic in implemented functions
   * @dependencies
   * @scenario
   * - Create instance of DogeRpcNetwork
   * - Check specific functions that are not implemented
   * @expected
   * - Those functions should contain the 'not implemented' error message
   */
  it('should not contain "not implemented" error logic in implemented functions', () => {
    const network = new DogeRpcNetwork(URL);
    // For each function in the implements array
    network.implements.forEach((funcName) => {
      // Get the function from the network instance
      const method = network[funcName as keyof typeof network];

      // The method should exist and be a function
      expect(method, `Method ${funcName} should be defined`).toBeDefined();
      expect(typeof method, `Method ${funcName} should be a function`).toBe(
        'function',
      );

      // Convert method to string to check its implementation
      const methodStr = method.toString();

      // Should not contain the "not implemented" error message
      expect(methodStr).not.toContain('not implemented');
      expect(methodStr).not.toContain('notImplemented');
    });
  });

  describe('convertToSatoshis', () => {
    /**
     * @target `DogeRpcNetwork.convertToSatoshis` should convert scientific-notation,
     * large, negative, and excess-precision decimals by truncation
     * @dependencies
     * - TestDogeRpcNetwork
     * @scenario
     * - instantiate TestDogeRpcNetwork exposing protected convertToSatoshis
     * - call convertToSatoshis with scientific-notation values, zero, negative values,
     *   large decimals, and excess-precision decimals
     * @expected
     * - it should return exact truncated satoshi amounts as bigint without rounding drift
     */
    it('should convert scientific-notation, large, negative, and excess-precision decimals by truncation', () => {
      const testNetwork = new TestDogeRpcNetwork(URL);

      expect(testNetwork.callConvertToSatoshis(0)).toEqual(0n);
      expect(testNetwork.callConvertToSatoshis(-0)).toEqual(0n);
      expect(testNetwork.callConvertToSatoshis(1e-8)).toEqual(1n);
      expect(testNetwork.callConvertToSatoshis(5.4e-7)).toEqual(54n);
      expect(testNetwork.callConvertToSatoshis(1.23456789e-7)).toEqual(12n);
      expect(testNetwork.callConvertToSatoshis(5.46e-6)).toEqual(546n);
      expect(testNetwork.callConvertToSatoshis(12.3456789)).toEqual(
        1234567890n,
      );
      expect(testNetwork.callConvertToSatoshis(1.000000009)).toEqual(
        100000000n,
      );
      expect(testNetwork.callConvertToSatoshis(100000000.1)).toEqual(
        10000000010000000n,
      );
      expect(testNetwork.callConvertToSatoshis(-1.23)).toEqual(-123000000n);
      expect(testNetwork.callConvertToSatoshis(-1e-8)).toEqual(-1n);
    });
  });

  describe('getHeight', () => {
    /**
     * @target `DogeRpcNetwork.getHeight` should return block height successfully
     * @dependencies
     * @scenario
     * - mock axios to return blockchain info
     * - run test
     * - check returned value
     * @expected
     * - it should be mocked block height
     */
    it('should return block height successfully', async () => {
      // Set up the mock for this specific test
      axiosInstance.post.mockImplementation((url, data) => {
        const { id } = data;
        return Promise.resolve({
          data: {
            ...testData.blockHeightResponse,
            id: id,
          },
        });
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getHeight();

      expect(result).toEqual(testData.blockHeightResponse.result.blocks);
    });

    /**
     * @target `DogeRpcNetwork.getHeight` should throw FailedError when API returns error
     * @dependencies
     * @scenario
     * - mock axios to return error response
     * - run test
     * @expected
     * - it should throw FailedError
     */
    it('should throw FailedError when API returns error', async () => {
      axiosInstance.post.mockRejectedValueOnce({
        response: {
          data: {
            error: 'Server error',
          },
        },
      });

      const network = new DogeRpcNetwork(URL);
      await expect(network.getHeight()).rejects.toThrow(FailedError);
    });

    /**
     * @target `DogeRpcNetwork.getHeight` should throw NetworkError when network error occurs
     * @dependencies
     * @scenario
     * - mock axios to throw network error
     * - run test
     * @expected
     * - it should throw NetworkError
     */
    it('should throw NetworkError when network error occurs', async () => {
      axiosInstance.post.mockRejectedValueOnce({
        request: {},
        message: 'Network error',
      });

      const network = new DogeRpcNetwork(URL);
      await expect(network.getHeight()).rejects.toThrow(NetworkError);
    });
  });

  describe('getBlockTransactionIds', () => {
    /**
     * @target `DogeRpcNetwork.getBlockTransactionIds` should return block tx ids successfully
     * @dependencies
     * @scenario
     * - mock axios to return block data
     * - run test
     * - check returned value
     * @expected
     * - it should be mocked tx ids
     */
    it('should return block tx ids successfully', async () => {
      axiosInstance.post.mockImplementation((url, data) => {
        const { id } = data;
        return Promise.resolve({
          data: {
            ...testData.blockResponse,
            id: id,
          },
        });
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBlockTransactionIds(testData.blockHash);

      expect(result).toEqual(testData.blockResponse.result.tx);
    });
  });

  describe('getBlockInfo', () => {
    /**
     * @target `DogeRpcNetwork.getBlockInfo` should return block info successfully
     * @dependencies
     * @scenario
     * - mock axios to return block data
     * - run test
     * - check returned value
     * @expected
     * - it should match mocked block info
     */
    it('should return block info successfully', async () => {
      axiosInstance.post.mockImplementation((url, data) => {
        const { id } = data;
        return Promise.resolve({
          data: {
            ...testData.blockResponse,
            id: id,
          },
        });
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBlockInfo(testData.blockHash);

      expect(result).toEqual(testData.blockInfo);
    });
  });

  describe('getTransaction', () => {
    /**
     * @target `DogeRpcNetwork.getTransaction` should return transaction successfully
     * @dependencies
     * @scenario
     * - mock axios to return transaction data
     * - run test
     * - check returned value
     * @expected
     * - it should match expected transaction format
     */
    it('should return transaction successfully', async () => {
      axiosInstance.post.mockImplementation((url, data) => {
        const { id } = data;
        return Promise.resolve({
          data: {
            ...testData.txResponse,
            id: id,
          },
        });
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getTransaction(
        testData.txId,
        testData.txBlockHash,
      );

      expect(result).toEqual(testData.dogeTx);
    });
  });

  describe('getBoxStatus', () => {
    /**
     * mocks the next RPC call to resolve with given result and error
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mockRpc = (result: any, error: any = null) =>
      axiosInstance.post.mockImplementationOnce((url, data) =>
        Promise.resolve({ data: { result, error, id: data.id } }),
      );

    /**
     * @target `DogeRpcNetwork.getBoxStatus` should return unspent when box is unspent
     * @dependencies
     * @scenario
     * - mock `gettxout` to return the output
     * - run test
     * @expected
     * - it should return unspent
     */
    it('return unspent when box is unspent', async () => {
      mockRpc(testData.txOutResponse.result);

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.Unspent);
    });

    /**
     * @target `DogeRpcNetwork.getBoxStatus` should return spent when tx is mined and output is not in the utxo set
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to return a mined tx
     * - run test
     * @expected
     * - it should return spent
     */
    it('return spent when tx is mined and output is not in the utxo set', async () => {
      mockRpc(null);
      mockRpc(testData.txResponse.result);

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.Spent);
    });

    /**
     * @target `DogeRpcNetwork.getBoxStatus` should return invalid when tx has no such output
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to return a mined tx
     * - run test with an out of range index
     * @expected
     * - it should return invalid
     */
    it('return invalid when tx has no such output', async () => {
      mockRpc(null);
      mockRpc(testData.txResponse.result);

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.100`);

      expect(result).toEqual(BoxStatus.Invalid);
    });

    /**
     * @target `DogeRpcNetwork.getBoxStatus` should return unspent when tx is in mempool
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to return a tx without block
     * - run test
     * @expected
     * - it should return unspent
     */
    it('return unspent when tx is in mempool', async () => {
      mockRpc(null);
      mockRpc({
        ...testData.txResponse.result,
        blockhash: undefined,
        confirmations: undefined,
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.Unspent);
    });

    /**
     * @target `DogeRpcNetwork.getBoxStatus` should return not found when tx is in an orphaned block
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to return a tx with a block and no confirmations
     * - run test
     * @expected
     * - it should return not found
     */
    it('return not found when tx is in an orphaned block', async () => {
      mockRpc(null);
      mockRpc({ ...testData.txResponse.result, confirmations: 0 });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.NotFound);
    });

    /**
     * @target `DogeRpcNetwork.getBoxStatus` should return not found when tx is unknown and error is in the body of a successful response
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to resolve with error code -5
     * - run test
     * @expected
     * - it should return not found
     */
    it('return not found when tx is unknown and error is in the body of a successful response', async () => {
      mockRpc(null);
      mockRpc(null, { code: -5, message: 'test error' });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.NotFound);
    });

    /**
     * @target `DogeRpcNetwork.getBoxStatus` should return not found when tx is unknown and response is failed
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to reject with error code -5
     * - run test
     * @expected
     * - it should return not found
     */
    it('return not found when tx is unknown and response is failed', async () => {
      mockRpc(null);
      axiosInstance.post.mockRejectedValueOnce({
        response: { data: { error: { code: -5, message: 'test error' } } },
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.NotFound);
    });

    /**
     * @target `DogeRpcNetwork.getBoxStatus` should throw error when tx request fails with another RPC error
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to resolve with error code -32603
     * - run test
     * @expected
     * - it should throw FailedError
     */
    it('throw error when tx request fails with another RPC error', async () => {
      mockRpc(null);
      mockRpc(null, { code: -32603, message: 'test error' });

      const network = new DogeRpcNetwork(URL);

      await expect(network.getBoxStatus(`${testData.txId}.0`)).rejects.toThrow(
        FailedError,
      );
    });
  });

  describe('getUtxo', () => {
    /**
     * @target `DogeRpcNetwork.getUtxo` should return UTXO data successfully
     * @dependencies
     * @scenario
     * - mock axios for transaction and UTXO check
     * - run test
     * - check returned value
     * @expected
     * - it should match expected UTXO format
     */
    it('should return UTXO data successfully', async () => {
      axiosInstance.post.mockImplementation((url, data) => {
        const { method, id } = data;

        if (method === 'getrawtransaction') {
          return Promise.resolve({
            data: {
              ...testData.txResponse,
              id: id,
            },
          });
        } else if (method === 'gettxout') {
          return Promise.resolve({
            data: {
              ...testData.txOutResponse,
              id: id,
            },
          });
        }

        return Promise.reject(new Error(`Unexpected method: ${method}`));
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getUtxo(`${testData.txId}.0`);

      expect(result.txId).toEqual(testData.txId);
      expect(result.index).toEqual(0);
      expect(result.value).toEqual(testData.dogeUtxo.value);
    });
  });

  describe('getFeeRatio', () => {
    /**
     * @target `DogeRpcNetwork.getFeeRatio` should return fee ratio successfully
     * @dependencies
     * @scenario
     * - mock axios to return fee estimation
     * - run test
     * - check returned value
     * @expected
     * - it should return calculated fee ratio (satoshis/byte)
     */
    it('should return fee ratio successfully', async () => {
      axiosInstance.post.mockImplementation((url, data) => {
        const { id } = data;
        return Promise.resolve({
          data: {
            ...testData.estimateSmartFeeResponse,
            id: id,
          },
        });
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getFeeRatio();

      // Convert DOGE/kB to satoshis/byte
      const expectedFeeRate = Math.ceil(
        (testData.estimateSmartFeeResponse.result.feerate * 100000000) / 1024,
      );
      expect(result).toEqual(expectedFeeRate);
    });
  });

  describe('isTxInMempool', () => {
    /**
     * @target `DogeRpcNetwork.isTxInMempool` should return true when tx is in mempool
     * @dependencies
     * @scenario
     * - mock axios to return success for mempool query
     * - run test
     * - check returned value
     * @expected
     * - it should return true
     */
    it('should return true when tx is in mempool', async () => {
      axiosInstance.post.mockImplementation((url, data) => {
        const { id } = data;
        return Promise.resolve({
          data: {
            result: { fees: 0.1 },
            error: null,
            id: id,
          },
        });
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.isTxInMempool(testData.txId);

      expect(result).toEqual(true);
    });

    /**
     * @target `DogeRpcNetwork.isTxInMempool` should return false when tx is not in mempool
     * @dependencies
     * @scenario
     * - mock axios to return error for tx not in mempool
     * - run test
     * - check returned value
     * @expected
     * - it should return false
     */
    it('should return false when tx is not in mempool', async () => {
      axiosInstance.post.mockRejectedValueOnce({
        response: {
          data: {
            ...testData.txNotInMempoolResponse,
          },
        },
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.isTxInMempool(testData.txId);

      expect(result).toEqual(false);
    });
  });

  describe('getTransactionHex', () => {
    /**
     * @target `DogeRpcNetwork.getTransactionHex` should return transaction hex successfully
     * @dependencies
     * @scenario
     * - mock axios to return transaction hex
     * - run test
     * - check returned value
     * @expected
     * - it should match expected transaction hex
     */
    it('should return transaction hex successfully', async () => {
      axiosInstance.post.mockImplementation((url, data) => {
        const { id } = data;
        return Promise.resolve({
          data: {
            ...testData.txHexResponse,
            id: id,
          },
        });
      });

      const network = new DogeRpcNetwork(URL);
      const result = await network.getTransactionHex(testData.txId);

      expect(result).toEqual(testData.txHexResponse.result);
    });
  });

  describe('submitTransaction', () => {
    /**
     * @target `DogeRpcNetwork.submitTransaction` should submit transaction successfully
     * @dependencies
     * @scenario
     * - mock Psbt for transaction extraction
     * - mock axios response for submission
     * - run test
     * @expected
     * - it should not throw error
     */
    it('should submit transaction successfully', async () => {
      axiosInstance.post.mockImplementation((url, data) => {
        const { id } = data;
        return Promise.resolve({
          data: {
            result: testData.txId,
            error: null,
            id: id,
          },
        });
      });

      // Create a mock PSBT
      const mockPsbt = {
        finalizeAllInputs: vi.fn(),
        extractTransaction: vi.fn().mockReturnValue({
          toHex: vi.fn().mockReturnValue('01000000...'),
        }),
      };

      const network = new DogeRpcNetwork(URL);
      // This should not throw an error
      await expect(
        network.submitTransaction(mockPsbt as any), // eslint-disable-line @typescript-eslint/no-explicit-any
      ).resolves.not.toThrow();
    });
  });
});
