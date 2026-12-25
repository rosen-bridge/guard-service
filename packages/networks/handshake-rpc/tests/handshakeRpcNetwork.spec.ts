import { BoxStatus, FailedError } from '@rosen-chains/abstract-chain';

import { HandshakeRpcNetwork } from '../lib/handshakeRpcNetwork';
import {
  mockAxiosGet,
  mockAxiosGetToThrow,
  mockAxiosPost,
  mockAxiosPostRpcError,
  resetAxiosMock,
} from './mocked/rateLimitedAxios.mock';
import * as testData from './testData';

class TestHandshakeRpcNetwork extends HandshakeRpcNetwork {
  callConvertDollarydoos = (value: number): bigint =>
    this.convertDollarydoos(value);
}

describe('HandshakeRpcNetwork', () => {
  const URL = 'handshake-rpc-url';

  beforeEach(() => {
    resetAxiosMock();
  });

  describe('convertDollarydoos', () => {
    /**
     * @target `HandshakeRpcNetwork.convertDollarydoos` should convert sub-dollarydoo scientific-notation,
     * large, negative, and excess-precision decimals by truncation
     * @dependencies
     * - TestHandshakeRpcNetwork
     * @scenario
     * - instantiate TestHandshakeRpcNetwork exposing protected convertDollarydoos
     * - call convertDollarydoos with sub-dollarydoo scientific-notation values, zero,
     *   negative values, large decimals, and excess-precision decimals
     * @expected
     * - it should return exact truncated dollarydoo amounts as bigint without throwing or rounding drift
     */
    it('should convert sub-dollarydoo scientific-notation, large, negative, and excess-precision decimals by truncation', () => {
      const testNetwork = new TestHandshakeRpcNetwork(URL);

      expect(testNetwork.callConvertDollarydoos(0)).toEqual(0n);
      expect(testNetwork.callConvertDollarydoos(-0)).toEqual(0n);
      expect(testNetwork.callConvertDollarydoos(1e-7)).toEqual(0n);
      expect(testNetwork.callConvertDollarydoos(5.4e-7)).toEqual(0n);
      expect(testNetwork.callConvertDollarydoos(6e-7)).toEqual(0n);
      expect(testNetwork.callConvertDollarydoos(-6e-7)).toEqual(0n);
      expect(testNetwork.callConvertDollarydoos(1e-6)).toEqual(1n);
      expect(testNetwork.callConvertDollarydoos(5e-6)).toEqual(5n);
      expect(testNetwork.callConvertDollarydoos(1.234567)).toEqual(1234567n);
      expect(testNetwork.callConvertDollarydoos(1.2345679)).toEqual(1234567n);
      expect(testNetwork.callConvertDollarydoos(100000000.1)).toEqual(
        100000000100000n,
      );
      expect(testNetwork.callConvertDollarydoos(-1.23)).toEqual(-1230000n);
      expect(testNetwork.callConvertDollarydoos(-1e-6)).toEqual(-1n);
    });
  });

  describe('getHeight', () => {
    /**
     * @target `HandshakeRpcNetwork.getHeight` should return block height successfully
     * @dependencies
     * @scenario
     * - mock axios to return blockchain info
     * - run test
     * - check returned value
     * @expected
     * - it should be mocked block height
     */
    it('should return block height successfully', async () => {
      mockAxiosPost(testData.chainInfo);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getHeight();

      expect(result).toEqual(testData.blockHeight);
    });
  });

  describe('getTxConfirmation', () => {
    /**
     * @target `HandshakeRpcNetwork.getTxConfirmation` should return tx confirmation successfully
     * @dependencies
     * @scenario
     * - mock axios to return transaction
     * - run test
     * - check returned value
     * @expected
     * - it should be the confirmations reported by the node
     */
    it('should return tx confirmation successfully', async () => {
      mockAxiosPost(testData.rpcTxResponse);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getTxConfirmation(testData.txId);

      expect(result).toEqual(testData.txConfirmation);
    });

    /**
     * @target `HandshakeRpcNetwork.getTxConfirmation` should return -1
     * when transaction is not found
     * @dependencies
     * @scenario
     * - mock axios to return a failed rpc call
     * - run test
     * - check returned value
     * @expected
     * - it should be -1
     */
    it('should return -1 when transaction is not found', async () => {
      mockAxiosPostRpcError(
        testData.txNotFoundRpcError.code,
        testData.txNotFoundRpcError.message,
      );

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getTxConfirmation(testData.txId);

      expect(result).toEqual(-1);
    });

    /**
     * @target `HandshakeRpcNetwork.getTxConfirmation` should return -1
     * when transaction is unconfirmed
     * @dependencies
     * @scenario
     * - mock axios to return unconfirmed tx
     * - run test
     * - check returned value
     * @expected
     * - it should be -1
     */
    it('should return -1 when transaction is unconfirmed', async () => {
      mockAxiosPost(testData.unconfirmedRpcTxResponse);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getTxConfirmation(testData.txId);

      expect(result).toEqual(-1);
    });
  });

  describe('getBlockTransactionIds', () => {
    /**
     * @target `HandshakeRpcNetwork.getBlockTransactionIds` should return block tx ids successfully
     * @dependencies
     * @scenario
     * - mock axios to return block summary
     * - run test
     * - check returned value
     * @expected
     * - it should be mocked tx ids from block
     */
    it('should return block tx ids successfully', async () => {
      mockAxiosPost(testData.blockSummary);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getBlockTransactionIds(testData.blockHash);

      expect(result).toEqual(testData.blockSummary.tx);
    });
  });

  describe('getBlockInfo', () => {
    /**
     * @target `HandshakeRpcNetwork.getBlockInfo` should return block info successfully
     * @dependencies
     * @scenario
     * - mock axios to return block summary
     * - run test
     * - check returned value
     * @expected
     * - it should be mocked block info
     */
    it('should return block info successfully', async () => {
      mockAxiosPost(testData.blockSummary);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getBlockInfo(testData.blockHash);

      expect(result).toEqual(testData.blockInfo);
    });
  });

  describe('getTransaction', () => {
    /**
     * @target `HandshakeRpcNetwork.getTransaction` should return transaction successfully
     * @dependencies
     * @scenario
     * - mock axios to return transaction
     * - run test
     * - check returned value
     * @expected
     * - it should be mocked tx in HandshakeTx format
     */
    it('should return transaction successfully', async () => {
      mockAxiosPost(testData.rpcTxResponse);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getTransaction(
        testData.txId,
        testData.txBlockHash,
      );

      expect(result).toEqual(testData.handshakeTx);
    });

    /**
     * @target `HandshakeRpcNetwork.getTransaction` should return the transaction with non-zero covenant outputs successfully
     * @dependencies
     * @scenario
     * - mock axios to return transaction with a non-zero covenant output
     * - run test
     * - check returned value
     * @expected
     * - it should return the transaction with non-zero covenant outputs successfully
     */
    it('should return the transaction with non-zero covenant outputs successfully', async () => {
      mockAxiosPost(testData.rpcTxWithNonZeroCovenant);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getTransaction(
        testData.rpcTxWithNonZeroCovenant.txid,
        testData.txBlockHash,
      );

      expect(result).toEqual(testData.handshakeTxWithNonZeroCovenant);
    });

    /**
     * @target `HandshakeRpcNetwork.getTransaction` should throw error when
     * block id is not matched with tx block
     * @dependencies
     * @scenario
     * - mock axios to return transaction
     * - run test with wrong block hash and expect exception thrown
     * @expected
     * - it should throw FailedError
     */
    it('should throw error when block id is not matched with tx block', async () => {
      mockAxiosPost(testData.rpcTxResponse);

      const network = new HandshakeRpcNetwork(URL);
      await expect(async () => {
        await network.getTransaction(
          testData.txId,
          'wrongblockhash0000000000000000000000000000000000000000000000',
        );
      }).rejects.toThrow(FailedError);
    });
  });

  describe('getBoxStatus', () => {
    /**
     * @target `HandshakeRpcNetwork.getBoxStatus` should return unspent when box is unspent
     * @dependencies
     * @scenario
     * - mock `gettxout` to return the output
     * - run test
     * @expected
     * - it should return unspent
     */
    it('return unspent when box is unspent', async () => {
      mockAxiosPost(testData.getTxOutResponse);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.Unspent);
    });

    /**
     * @target `HandshakeRpcNetwork.getBoxStatus` should return spent when tx is mined and output is not in the utxo set
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to return a mined tx
     * - run test
     * @expected
     * - it should return spent
     */
    it('return spent when tx is mined and output is not in the utxo set', async () => {
      mockAxiosPost(null);
      mockAxiosPost(testData.rpcTxResponse);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.Spent);
    });

    /**
     * @target `HandshakeRpcNetwork.getBoxStatus` should return invalid when tx has no such output
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to return a mined tx
     * - run test with an out of range index
     * @expected
     * - it should return invalid
     */
    it('return invalid when tx has no such output', async () => {
      mockAxiosPost(null);
      mockAxiosPost(testData.rpcTxResponse);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.100`);

      expect(result).toEqual(BoxStatus.Invalid);
    });

    /**
     * @target `HandshakeRpcNetwork.getBoxStatus` should return unspent when tx is in mempool
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to return a tx without block
     * - run test
     * @expected
     * - it should return unspent
     */
    it('return unspent when tx is in mempool', async () => {
      mockAxiosPost(null);
      mockAxiosPost({
        ...testData.rpcTxResponse,
        blockhash: undefined,
        confirmations: undefined,
      });

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.Unspent);
    });

    /**
     * @target `HandshakeRpcNetwork.getBoxStatus` should return not found when tx is in an orphaned block
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to return a tx with a block and no confirmations
     * - run test
     * @expected
     * - it should return not found
     */
    it('return not found when tx is in an orphaned block', async () => {
      mockAxiosPost(null);
      mockAxiosPost({ ...testData.rpcTxResponse, confirmations: 0 });

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.NotFound);
    });

    /**
     * @target `HandshakeRpcNetwork.getBoxStatus` should return not found when tx is unknown
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to resolve with error code -1
     * - run test
     * @expected
     * - it should return not found
     */
    it('return not found when tx is unknown', async () => {
      mockAxiosPost(null);
      mockAxiosPostRpcError(-1, 'test error');

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getBoxStatus(`${testData.txId}.0`);

      expect(result).toEqual(BoxStatus.NotFound);
    });

    /**
     * @target `HandshakeRpcNetwork.getBoxStatus` should throw error when tx request fails with another RPC error
     * @dependencies
     * @scenario
     * - mock `gettxout` to return null
     * - mock `getrawtransaction` to resolve with error code -32603
     * - run test
     * @expected
     * - it should throw FailedError
     */
    it('throw error when tx request fails with another RPC error', async () => {
      mockAxiosPost(null);
      mockAxiosPostRpcError(-32603, 'test error');

      const network = new HandshakeRpcNetwork(URL);

      await expect(network.getBoxStatus(`${testData.txId}.0`)).rejects.toThrow(
        FailedError,
      );
    });
  });

  describe('getUtxo', () => {
    /**
     * @target `HandshakeRpcNetwork.getUtxo` should return utxo successfully
     * @dependencies
     * @scenario
     * - mock axios to return transaction
     * - run test
     * - check returned value
     * @expected
     * - it should be mocked utxo
     */
    it('should return utxo successfully', async () => {
      mockAxiosPost(testData.rpcTxResponse);

      const network = new HandshakeRpcNetwork(URL);
      const boxId = `${testData.txId}.0`;
      const result = await network.getUtxo(boxId);

      expect(result).toEqual(testData.utxo);
    });

    /**
     * @target `HandshakeRpcNetwork.getUtxo` should throw error when
     * tx is not found
     * @dependencies
     * @scenario
     * - mock axios to return a failed rpc call
     * - run test and expect exception thrown
     * @expected
     * - it should throw FailedError
     */
    it('should throw error when tx is not found', async () => {
      mockAxiosPostRpcError(
        testData.txNotFoundRpcError.code,
        testData.txNotFoundRpcError.message,
      );

      const network = new HandshakeRpcNetwork(URL);
      const boxId = `${testData.txId}.0`;
      await expect(async () => {
        await network.getUtxo(boxId);
      }).rejects.toThrow(FailedError);
    });

    /**
     * @target `HandshakeRpcNetwork.getUtxo` should throw error when
     * box index is more than number of tx outputs
     * @dependencies
     * @scenario
     * - mock axios to return transaction
     * - run test with invalid index and expect exception thrown
     * @expected
     * - it should throw FailedError
     */
    it('should throw error when box index is more than number of tx outputs', async () => {
      mockAxiosPost(testData.rpcTxResponse);

      const network = new HandshakeRpcNetwork(URL);
      const boxId = `${testData.txId}.10`;
      await expect(async () => {
        await network.getUtxo(boxId);
      }).rejects.toThrow(FailedError);
    });
  });

  describe('getFeeRatio', () => {
    /**
     * @target `HandshakeRpcNetwork.getFeeRatio` should return fee ratio successfully
     * @dependencies
     * @scenario
     * - mock axios to return fee estimates
     * - run test
     * - check returned value
     * @expected
     * - it should be fee estimation for 6 confirmation blocks
     */
    it('should return fee ratio successfully', async () => {
      mockAxiosPost(testData.estimateFeeResponse);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getFeeRatio();

      expect(result).toBeCloseTo(testData.targetFeeEstimation, 6);
    });

    /**
     * @target `HandshakeRpcNetwork.getFeeRatio` should not return a ratio below
     * the relay minimum
     * @dependencies
     * @scenario
     * - mock axios to return a fee estimate below the relay minimum
     * - run test
     * - check returned value
     * @expected
     * - it should be the relay minimum, so that built txs are relayable
     */
    it('should not return a ratio below the relay minimum', async () => {
      mockAxiosPost(testData.belowMinimumEstimateFeeResponse);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getFeeRatio();

      expect(result).toEqual(testData.minimumFeeEstimation);
    });
  });

  describe('getMempoolTxIds', () => {
    /**
     * @target `HandshakeRpcNetwork.getMempoolTxIds` should return mempool tx ids successfully
     * @dependencies
     * @scenario
     * - mock axios to return mempool tx ids
     * - run test
     * - check returned value
     * @expected
     * - it should be mocked mempool tx ids
     */
    it('should return mempool tx ids successfully', async () => {
      mockAxiosPost(testData.txIds);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getMempoolTxIds();

      expect(result).toEqual(testData.txIds);
    });
  });
  describe('getAddressAssets', () => {
    /**
     * @target `HandshakeRpcNetwork.getAddressAssets` should return address assets successfully
     * @dependencies
     * @scenario
     * - mock axios to return the height, address coins and the mempool transaction
     * - run test
     * - check returned value
     * @expected
     * - it should be the sum of the confirmed coin values, including the one spent in mempool
     * - it should exclude the name covenant and the mempool coin
     */
    it('should return address assets successfully', async () => {
      mockAxiosPost(testData.chainInfo);
      mockAxiosGet(testData.addressCoins);
      mockAxiosGet(testData.partialMempoolPaymentTx);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressAssets(testData.lockAddress);

      expect(result).toEqual({
        nativeToken: testData.addressBalance,
        tokens: [],
      });
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressAssets` should count coins spent by chained mempool transactions
     * @dependencies
     * @scenario
     * - mock axios to return the height, address coins and the chained mempool transactions
     * - run test
     * - check returned value
     * @expected
     * - it should be the address coin spent by the first transaction
     */
    it('should count coins spent by chained mempool transactions', async () => {
      mockAxiosPost(testData.chainInfo);
      mockAxiosGet(testData.chainedMempoolCoins);
      mockAxiosGet(testData.partialChainedMempoolTx2);
      mockAxiosGet(testData.partialChainedMempoolTx1);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressAssets(testData.lockAddress);

      expect(result).toEqual({
        nativeToken: testData.chainedMempoolBalance,
        tokens: [],
      });
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressAssets` should throw when a mempool transaction is dropped
     * @dependencies
     * @scenario
     * - mock axios to return the height, address coins and 404 for the mempool transaction
     * - run test and expect exception thrown
     * @expected
     * - it should throw FailedError
     */
    it('should throw when a mempool transaction is dropped', async () => {
      mockAxiosPost(testData.chainInfo);
      mockAxiosGet(testData.addressCoins);
      mockAxiosGetToThrow({ response: { status: 404, data: null } });

      const network = new HandshakeRpcNetwork(URL);

      await expect(
        network.getAddressAssets(testData.lockAddress),
      ).rejects.toThrow(FailedError);
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressAssets` should count the coins spent by a transaction mined since the height was fetched
     * @dependencies
     * @scenario
     * - mock axios to return the height, address coins and the mined transaction
     * - run test
     * - check returned value
     * @expected
     * - it should be the same balance as while the transaction was in the mempool
     */
    it('should count the coins spent by a transaction mined since the height was fetched', async () => {
      mockAxiosPost(testData.chainInfo);
      mockAxiosGet(testData.addressCoins);
      mockAxiosGet(testData.partialMinedPaymentTx);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressAssets(testData.lockAddress);

      expect(result).toEqual({
        nativeToken: testData.addressBalance,
        tokens: [],
      });
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressAssets` should not count coins confirmed after the fetched height
     * @dependencies
     * @scenario
     * - mock axios to return the height, a coin confirmed after it and the chained transactions mined with it
     * - run test
     * - check returned value
     * @expected
     * - it should be the address coin spent by the first transaction
     */
    it('should not count coins confirmed after the fetched height', async () => {
      mockAxiosPost(testData.chainInfo);
      mockAxiosGet(testData.minedChainedCoins);
      mockAxiosGet(testData.partialMinedChainedTx2);
      mockAxiosGet(testData.partialMinedChainedTx1);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressAssets(testData.lockAddress);

      expect(result).toEqual({
        nativeToken: testData.chainedMempoolBalance,
        tokens: [],
      });
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressAssets` should follow input coins confirmed after the fetched height
     * @dependencies
     * @scenario
     * - mock axios to return the height, address coins, the mempool transaction and its mined parent
     * - run test
     * - check returned value
     * @expected
     * - it should be the address coin spent by the parent
     */
    it('should follow input coins confirmed after the fetched height', async () => {
      mockAxiosPost(testData.chainInfo);
      mockAxiosGet(testData.chainedMempoolCoins);
      mockAxiosGet(testData.partialChainedMempoolTx2WithMinedParent);
      mockAxiosGet(testData.partialMinedChainedTx1);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressAssets(testData.lockAddress);

      expect(result).toEqual({
        nativeToken: testData.chainedMempoolBalance,
        tokens: [],
      });
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressAssets` should not count coins of another address with the same hash
     * @dependencies
     * @scenario
     * - mock axios to return the height, address coins including a version 1 address coin and the mempool transaction
     * - run test
     * - check returned value
     * @expected
     * - it should exclude the version 1 address coin
     */
    it('should not count coins of another address with the same hash', async () => {
      mockAxiosPost(testData.chainInfo);
      mockAxiosGet(testData.addressCoinsWithOtherVersion);
      mockAxiosGet(testData.partialMempoolPaymentTx);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressAssets(testData.lockAddress);

      expect(result).toEqual({
        nativeToken: testData.addressBalance,
        tokens: [],
      });
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressAssets` should accept the address in uppercase
     * @dependencies
     * @scenario
     * - mock axios to return the height, address coins and the mempool transaction
     * - run test with the address in uppercase
     * - check returned value
     * @expected
     * - it should be the same balance as for the lowercase address
     */
    it('should accept the address in uppercase', async () => {
      mockAxiosPost(testData.chainInfo);
      mockAxiosGet(testData.addressCoins);
      mockAxiosGet(testData.partialMempoolPaymentTx);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressAssets(
        testData.lockAddress.toUpperCase(),
      );

      expect(result).toEqual({
        nativeToken: testData.addressBalance,
        tokens: [],
      });
    });
  });

  describe('getAddressBoxes', () => {
    /**
     * @target `HandshakeRpcNetwork.getAddressBoxes` should return address boxes successfully
     * @dependencies
     * @scenario
     * - mock axios to return address coins
     * - run test
     * - check returned value
     * @expected
     * - it should be the confirmed coin outputs, valued in dollarydoos
     * - it should exclude the name covenant and the mempool coin
     */
    it('should return address boxes successfully', async () => {
      mockAxiosGet(testData.addressCoins);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressBoxes(testData.lockAddress, 0, 10);

      expect(result).toEqual(testData.addressUtxos);
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressBoxes` should apply offset and limit
     * @dependencies
     * @scenario
     * - mock axios to return address coins
     * - run test with an offset and a limit
     * - check returned value
     * @expected
     * - it should be the requested slice of the confirmed coin outputs
     */
    it('should apply offset and limit', async () => {
      mockAxiosGet(testData.addressCoins);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressBoxes(testData.lockAddress, 1, 1);

      expect(result).toEqual([testData.addressUtxos[1]]);
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressBoxes` should exclude coins of another address with the same hash
     * @dependencies
     * @scenario
     * - mock axios to return address coins including a version 1 address coin
     * - run test
     * - check returned value
     * @expected
     * - it should exclude the version 1 address coin
     */
    it('should exclude coins of another address with the same hash', async () => {
      mockAxiosGet(testData.addressCoinsWithOtherVersion);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressBoxes(testData.lockAddress, 0, 10);

      expect(result).toEqual(testData.addressUtxos);
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressBoxes` should accept the address in uppercase
     * @dependencies
     * @scenario
     * - mock axios to return address coins
     * - run test with the address in uppercase
     * - check returned value
     * @expected
     * - it should be the confirmed coin outputs of the address
     */
    it('should accept the address in uppercase', async () => {
      mockAxiosGet(testData.addressCoins);

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressBoxes(
        testData.lockAddress.toUpperCase(),
        0,
        10,
      );

      expect(result).toEqual(testData.addressUtxos);
    });

    /**
     * @target `HandshakeRpcNetwork.getAddressBoxes` should accept coins with the address in uppercase
     * @dependencies
     * @scenario
     * - mock axios to return address coins with the address in uppercase
     * - run test
     * - check returned value
     * @expected
     * - it should be the confirmed coin outputs of the address
     */
    it('should accept coins with the address in uppercase', async () => {
      mockAxiosGet(
        testData.addressCoins.map((coin) => ({
          ...coin,
          address: coin.address.toUpperCase(),
        })),
      );

      const network = new HandshakeRpcNetwork(URL);
      const result = await network.getAddressBoxes(testData.lockAddress, 0, 10);

      expect(result).toEqual(testData.addressUtxos);
    });
  });
});
