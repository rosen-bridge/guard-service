import { shuffle } from 'lodash-es';

import { AssetBalance, TransactionType } from '@rosen-chains/abstract-chain';
import { CARDANO_CHAIN } from '@rosen-chains/cardano';
import { DOGE_CHAIN } from '@rosen-chains/doge';
import { ERGO_CHAIN } from '@rosen-chains/ergo';
import { ETHEREUM_CHAIN } from '@rosen-chains/ethereum';
import { EvmChain } from '@rosen-chains/evm';

import ColdStorage from '../../src/coldStorage/coldStorage';
import { EventStatus, TransactionStatus } from '../../src/utils/constants';
import TxAgreementMock from '../agreement/mocked/txAgreement.mock';
import {
  mockErgoPaymentTransaction,
  mockPaymentTransaction,
} from '../agreement/testData';
import DatabaseActionMock from '../db/mocked/databaseAction.mock';
import { mockGetLatestBridgeFee } from '../event/mocked/minimumFee.mock';
import { mockTokenPaymentFromErgoEvent } from '../event/testData';
import ChainHandlerMock, {
  chainHandlerInstance,
} from '../handlers/chainHandler.mock';
import TestConfigs from '../testUtils/testConfigs';
import TestUtils from '../testUtils/testUtils';
import { mockGuardTurn } from '../utils/mocked/guardTurn.mock';
import ColdStorageMock from './coldStorage.mock';

// wrap `shuffle` so tests can override it, it's the original function by default
vi.mock('lodash-es', async (importOriginal) => {
  const original = await importOriginal<typeof import('lodash-es')>();
  return { ...original, shuffle: vi.fn(original.shuffle) };
});

describe('ColdStorage', () => {
  describe('chainColdStorageProcess', () => {
    beforeEach(async () => {
      await DatabaseActionMock.clearTables();
      ChainHandlerMock.resetMock();
      ColdStorageMock.restoreMocks();
      mockGetLatestBridgeFee(10000000n);
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should do nothing
     * when there is already an active cold storage tx for the chain
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock a transaction and insert into db
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets`
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `getLockAddressAssets` should NOT got called
     */
    it(`should do nothing when there is already an active cold storage tx for the chain`, async () => {
      // mock transaction and insert into db as 'approved'
      const tx = mockPaymentTransaction(TransactionType.coldStorage);
      await DatabaseActionMock.insertTxRecord(tx, TransactionStatus.approved);

      // mock ChainHandler `getChain`
      const chain = tx.network;
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        null,
        true,
      );

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(tx.network);

      // `getLockAddressAssets` should NOT got called
      expect(
        ChainHandlerMock.getChainMockedFunction(chain, 'getLockAddressAssets'),
      ).not.toHaveBeenCalled();
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should do nothing
     * when no maxNativeTransfer is set for the chain
     * @dependencies
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets`
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `getLockAddressAssets` should NOT got called
     */
    it(`should do nothing when no maxNativeTransfer is set for the chain`, async () => {
      // mock ChainHandler `getChain`
      const chain = DOGE_CHAIN;
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        null,
        true,
      );

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `getLockAddressAssets` should NOT got called
      expect(
        ChainHandlerMock.getChainMockedFunction(chain, 'getLockAddressAssets'),
      ).not.toHaveBeenCalled();
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should do nothing
     * when there is already an active cold storage tx for the chain
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets`
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should NOT got called
     */
    it(`should not generate transaction when no asset is more than it's high threshold`, async () => {
      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 200000000n,
        tokens: [
          {
            id: 'd2f6eb37450a3d568de93d623e69bd0ba1238daacc883d75736abd23.527374457267565465737432',
            value: 225000000000n,
          },
          {
            id: 'bb2250e4c589539fd141fbbd2c322d380f1ce2aaef812cd87110d61b.527374434f4d4554565465737432',
            value: 4000000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should NOT got called
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).not.toHaveBeenCalled();
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should generate transaction
     * when native token is more than it's high threshold
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets`
     *   - mock `getMinimumNativeToken`
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should got called with correct arguments
     */
    it(`should generate transaction when native token is more than it's high threshold`, async () => {
      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 400000000n,
        tokens: [
          {
            id: 'd2f6eb37450a3d568de93d623e69bd0ba1238daacc883d75736abd23.527374457267565465737432',
            value: 225000000000n,
          },
          {
            id: 'bb2250e4c589539fd141fbbd2c322d380f1ce2aaef812cd87110d61b.527374434f4d4554565465737432',
            value: 4000000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );
      // mock `getMinimumNativeToken`
      ChainHandlerMock.mockChainFunction(chain, 'getMinimumNativeToken', 100n);

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should got called with correct arguments
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).toHaveBeenCalledWith(
        { nativeToken: 300000000n, tokens: [] },
        chainHandlerInstance.getChain(chain),
        chain,
      );
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should generate transaction
     * when at least one token is more than it's high threshold
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets`
     *   - mock `getMinimumNativeToken`
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should got called with correct arguments
     */
    it(`should generate transaction when at least one token is more than it's high threshold`, async () => {
      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 200000000n,
        tokens: [
          {
            id: 'd2f6eb37450a3d568de93d623e69bd0ba1238daacc883d75736abd23.527374457267565465737432',
            value: 225000000000n,
          },
          {
            id: 'bb2250e4c589539fd141fbbd2c322d380f1ce2aaef812cd87110d61b.527374434f4d4554565465737432',
            value: 544000000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );
      // mock `getMinimumNativeToken`
      const minimumNativeToken = 10000000n;
      ChainHandlerMock.mockChainFunction(
        chain,
        'getMinimumNativeToken',
        minimumNativeToken,
      );

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should got called with correct arguments
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).toHaveBeenCalledWith(
        {
          nativeToken: minimumNativeToken,
          tokens: [
            {
              id: 'bb2250e4c589539fd141fbbd2c322d380f1ce2aaef812cd87110d61b.527374434f4d4554565465737432',
              value: 541000000000n,
            },
          ],
        },
        chainHandlerInstance.getChain(chain),
        chain,
      );
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should do nothing
     * when turn is over
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock a transaction and insert into db
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets`
     * - mock GuardTurn to return guard index + 1
     * - run test
     * - check if function got called
     * @expected
     * - `getLockAddressAssets` should NOT got called
     */
    it(`should do nothing when turn is over`, async () => {
      // mock transaction and insert into db as 'approved'
      const tx = mockPaymentTransaction(TransactionType.coldStorage);
      await DatabaseActionMock.insertTxRecord(tx, TransactionStatus.approved);

      // mock ChainHandler `getChain`
      const chain = tx.network;
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        null,
        true,
      );

      // mock GuardTurn to return guard index + 1
      mockGuardTurn(TestConfigs.guardIndex + 1);

      // run test
      await ColdStorage.chainColdStorageProcess(tx.network);

      // `getLockAddressAssets` should NOT got called
      expect(
        ChainHandlerMock.getChainMockedFunction(chain, 'getLockAddressAssets'),
      ).not.toHaveBeenCalled();
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should not generate transaction
     * when token is required in some waiting events
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock an event and insert mocked event into db as paymentWaiting
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets`
     *   - mock `getMinimumNativeToken` (event targetChainTokenId amount
     *     should be more than it's high threshold)
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should NOT got called
     */
    it(`should not generate transaction when token is required in some waiting events`, async () => {
      // mock an event and insert mocked event into db as paymentWaiting
      const event = mockTokenPaymentFromErgoEvent().event;
      await DatabaseActionMock.insertEventRecord(
        event,
        EventStatus.paymentWaiting,
      );

      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 200000000n,
        tokens: [
          {
            id: 'd2f6eb37450a3d568de93d623e69bd0ba1238daacc883d75736abd23.527374457267565465737432',
            value: 225000000000n,
          },
          {
            id: 'bb2250e4c589539fd141fbbd2c322d380f1ce2aaef812cd87110d61b.527374434f4d4554565465737432',
            value: 544000000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );
      // mock `getMinimumNativeToken`
      const minimumNativeToken = 10000000n;
      ChainHandlerMock.mockChainFunction(
        chain,
        'getMinimumNativeToken',
        minimumNativeToken,
      );

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should NOT got called
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).not.toHaveBeenCalled();
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should ignore waiting events
     * required tokens when processing tokens
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock an event and insert mocked event into db as paymentWaiting
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets`
     *   - mock `getMinimumNativeToken` (event targetChainTokenId amount
     *     should be more than it's high threshold)
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should got called with correct arguments
     */
    it(`should ignore waiting events required tokens when processing tokens`, async () => {
      // mock an event and insert mocked event into db as paymentWaiting
      const event = mockTokenPaymentFromErgoEvent().event;
      await DatabaseActionMock.insertEventRecord(
        event,
        EventStatus.paymentWaiting,
      );

      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 200000000n,
        tokens: [
          {
            id: 'd2f6eb37450a3d568de93d623e69bd0ba1238daacc883d75736abd23.527374457267565465737432',
            value: 726000000000n,
          },
          {
            id: 'bb2250e4c589539fd141fbbd2c322d380f1ce2aaef812cd87110d61b.527374434f4d4554565465737432',
            value: 544000000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );
      // mock `getMinimumNativeToken`
      const minimumNativeToken = 10000000n;
      ChainHandlerMock.mockChainFunction(
        chain,
        'getMinimumNativeToken',
        minimumNativeToken,
      );

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should got called with correct arguments
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).toHaveBeenCalledWith(
        {
          nativeToken: minimumNativeToken,
          tokens: [
            {
              id: 'd2f6eb37450a3d568de93d623e69bd0ba1238daacc883d75736abd23.527374457267565465737432',
              value: 601000000000n,
            },
          ],
        },
        chainHandlerInstance.getChain(chain),
        chain,
      );
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should not generate transaction
     * when the token more than its high threshold is disabled
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets` (disabled token amount is huge)
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should NOT got called
     */
    it(`should not generate transaction when the token more than its high threshold is disabled`, async () => {
      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 200000000n,
        tokens: [
          {
            id: '45fdcb56b039bfba0028f350aaabe0508e4bb4d8c4d7c3c7d481c235.48',
            value: 999000000000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );
      ChainHandlerMock.mockChainFunction(chain, 'getMinimumNativeToken', 100n);

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should NOT got called
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).not.toHaveBeenCalled();
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should abort the chain
     * when threshold of a token can not be resolved
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `getLockAddressAssets` (a token more than its high threshold)
     * - mock MinimumFeeHandler `getLatestBridgeFee` to throw for one token
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should NOT got called
     */
    it(`should abort the chain when threshold of a token can not be resolved`, async () => {
      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 200000000n,
        tokens: [
          {
            id: 'd2f6eb37450a3d568de93d623e69bd0ba1238daacc883d75736abd23.527374457267565465737432',
            value: 726000000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );
      ChainHandlerMock.mockChainFunction(chain, 'getMinimumNativeToken', 100n);

      // mock `getLatestBridgeFee` to throw for COMET
      mockGetLatestBridgeFee((tokenId) => {
        if (
          tokenId ===
          '0cd8c9f416e5b1ca9f986a7f10a84191dfb85941619e49e53c0dc30ebf83324b'
        )
          throw Error('Box is not fetched yet');
        return 10000000n;
      });

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should NOT got called
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).not.toHaveBeenCalled();
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should skip token when
     * eligible tokens for transfer exceed the limit on EVM chain
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - make the chain an EvmChain instance
     *   - mock `getChainConfigs`
     *   - mock `getLockAddressAssets`
     *   - mock `getMinimumNativeToken`
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock `shuffle` to keep the token map order
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should got called with only the
     *   first token in token map order
     */
    it(`should skip token when eligible tokens for transfer exceed the limit on EVM chain`, async () => {
      const chain = ETHEREUM_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      Object.setPrototypeOf(
        chainHandlerInstance.getChain(chain),
        EvmChain.prototype,
      );
      // mock `getChainConfigs`
      ChainHandlerMock.mockChainFunction(chain, 'getChainConfigs', {
        activeNonceLengthLimit: 2,
      });
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 0n,
        tokens: [
          {
            id: '0x96544b7c03c00da7bfddc560351429ee1376f7d8',
            value: 600000000000n,
          },
          {
            id: '0x0347618c0eec9e7a65d87e161673d77b6171f31f',
            value: 400000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );
      // mock `getMinimumNativeToken`
      ChainHandlerMock.mockChainFunction(chain, 'getMinimumNativeToken', 0n);

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock `shuffle` to keep the token map order
      vi.mocked(shuffle).mockImplementationOnce((items) => items as unknown[]);

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should got called with correct arguments
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).toHaveBeenCalledWith(
        {
          nativeToken: 0n,
          tokens: [
            {
              id: '0x96544b7c03c00da7bfddc560351429ee1376f7d8',
              value: 475000000000n,
            },
          ],
        },
        chainHandlerInstance.getChain(chain),
        chain,
      );
    });

    /**
     * @target ColdStorage.chainColdStorageProcess should skip native token
     * when eligible tokens for transfer exceed the limit on EVM chain
     * @dependencies
     * - database
     * - ChainHandler
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - make the chain an EvmChain instance
     *   - mock `getChainConfigs`
     *   - mock `getLockAddressAssets`
     *   - mock `getMinimumNativeToken`
     * - mock ColdStorage.generateColdStorageTransaction
     * - mock `shuffle` to keep the token map order
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateColdStorageTransaction` should got called with both tokens
     *   and without native token transfer
     */
    it(`should skip native token when eligible tokens for transfer exceed the limit on EVM chain`, async () => {
      const chain = ETHEREUM_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      Object.setPrototypeOf(
        chainHandlerInstance.getChain(chain),
        EvmChain.prototype,
      );
      // mock `getChainConfigs`
      ChainHandlerMock.mockChainFunction(chain, 'getChainConfigs', {
        activeNonceLengthLimit: 4,
      });
      // mock `getLockAddressAssets`
      const lockedAssets: AssetBalance = {
        nativeToken: 400000000n,
        tokens: [
          {
            id: '0x96544b7c03c00da7bfddc560351429ee1376f7d8',
            value: 600000000000n,
          },
          {
            id: '0x0347618c0eec9e7a65d87e161673d77b6171f31f',
            value: 400000000n,
          },
        ],
      };
      ChainHandlerMock.mockChainFunction(
        chain,
        'getLockAddressAssets',
        lockedAssets,
        true,
      );
      // mock `getMinimumNativeToken`
      ChainHandlerMock.mockChainFunction(chain, 'getMinimumNativeToken', 0n);

      // mock ColdStorage.generateColdStorageTransaction
      ColdStorageMock.mockFunction('generateColdStorageTransaction');

      // mock `shuffle` to keep the token map order
      vi.mocked(shuffle).mockImplementationOnce((items) => items as unknown[]);

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      await ColdStorage.chainColdStorageProcess(chain);

      // `generateColdStorageTransaction` should got called with correct arguments
      expect(
        ColdStorageMock.getMockedSpy('generateColdStorageTransaction'),
      ).toHaveBeenCalledWith(
        {
          nativeToken: 0n,
          tokens: [
            {
              id: '0x96544b7c03c00da7bfddc560351429ee1376f7d8',
              value: 475000000000n,
            },
            {
              id: '0x0347618c0eec9e7a65d87e161673d77b6171f31f',
              value: 300000000n,
            },
          ],
        },
        chainHandlerInstance.getChain(chain),
        chain,
      );
    });
  });

  describe(`generateColdStorageTransaction`, () => {
    beforeEach(async () => {
      await DatabaseActionMock.clearTables();
      ChainHandlerMock.resetMock();
      ColdStorageMock.restoreMocks();
      TxAgreementMock.resetMock();
      TxAgreementMock.mock();
    });

    /**
     * @target ColdStorage.generateColdStorageTransaction should generate
     * cold storage transaction for non-Ergo chain successfully
     * @dependencies
     * - database
     * - ChainHandler
     * - TxAgreement
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `generateMultipleTransactions`
     *   - mock `getChainConfigs`
     * - mock TxAgreement `getChainPendingTransactions` and `addTransactionToQueue`
     * - mock a transaction and insert into db as signed
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateMultipleTransactions` should got called with correct arguments
     * - `addTransactionToQueue` should got called
     */
    it(`should generate cold storage transaction for non-Ergo chain successfully`, async () => {
      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `generateMultipleTransactions`
      ChainHandlerMock.mockChainFunction(
        chain,
        'generateMultipleTransactions',
        [{ txId: TestUtils.generateRandomId() }],
        true,
      );
      // mock `getChainConfigs`
      const coldAddress = `coldAddress`;
      ChainHandlerMock.mockChainFunction(chain, 'getChainConfigs', {
        addresses: { cold: coldAddress },
      });

      // mock TxAgreement `getChainPendingTransactions` and `addTransactionToQueue`
      TxAgreementMock.mockGetChainPendingTransactions([]);
      TxAgreementMock.mockAddTransactionToQueue();

      // mock a transaction and insert into db as signed
      const signedTx = mockPaymentTransaction(TransactionType.payment, chain);
      await DatabaseActionMock.insertTxRecord(
        signedTx,
        TransactionStatus.signed,
      );

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      const transferringAssets = { nativeToken: 0n, tokens: [] };
      await ColdStorage.generateColdStorageTransaction(
        transferringAssets,
        chainHandlerInstance.getChain(chain),
        chain,
      );

      // `generateMultipleTransactions` should got called with correct arguments
      const expectedOrder = [
        {
          address: coldAddress,
          assets: transferringAssets,
        },
      ];
      expect(
        ChainHandlerMock.getChainMockedFunction(
          chain,
          'generateMultipleTransactions',
        ),
      ).toHaveBeenCalledWith(
        '',
        TransactionType.coldStorage,
        expectedOrder,
        [],
        [Buffer.from(signedTx.txBytes).toString('hex')],
        ...[],
      );

      // `addTransactionToQueue` should got called
      expect(
        TxAgreementMock.getMockedFunction('addTransactionToQueue'),
      ).toHaveBeenCalledOnce();
    });

    /**
     * @target ColdStorage.generateColdStorageTransaction should generate
     * cold storage transaction for Ergo chain successfully
     * @dependencies
     * - database
     * - ChainHandler
     * - TxAgreement
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `generateMultipleTransactions`
     *   - mock `getGuardsConfigBox`
     *   - mock `getChainConfigs`
     * - mock TxAgreement `getChainPendingTransactions` and `addTransactionToQueue`
     * - mock a transaction and insert into db as signed
     * - mock GuardTurn to return guard index
     * - run test
     * - check if function got called
     * @expected
     * - `generateMultipleTransactions` should got called with correct arguments
     * - `addTransactionToQueue` should got called
     */
    it(`should generate cold storage transaction for Ergo chain successfully`, async () => {
      const chain = ERGO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `generateMultipleTransactions`
      ChainHandlerMock.mockErgoFunctionReturnValue(
        'generateMultipleTransactions',
        [{ txId: TestUtils.generateRandomId() }],
        true,
      );
      // mock `getGuardsConfigBox`
      const guardConfigBox = 'serialized-box';
      ChainHandlerMock.mockErgoFunctionReturnValue(
        'getGuardsConfigBox',
        guardConfigBox,
        true,
      );
      // mock `getChainConfigs`
      const coldAddress = `coldAddress`;
      ChainHandlerMock.mockErgoFunctionReturnValue('getChainConfigs', {
        addresses: { cold: coldAddress },
      });

      // mock TxAgreement `getChainPendingTransactions` and `addTransactionToQueue`
      TxAgreementMock.mockGetChainPendingTransactions([]);
      TxAgreementMock.mockAddTransactionToQueue();

      // mock a transaction and insert into db as signed
      const signedTx = mockErgoPaymentTransaction(TransactionType.payment);
      await DatabaseActionMock.insertTxRecord(
        signedTx,
        TransactionStatus.signed,
      );

      // mock GuardTurn to return guard index
      mockGuardTurn(TestConfigs.guardIndex);

      // run test
      const transferringAssets = { nativeToken: 0n, tokens: [] };
      await ColdStorage.generateColdStorageTransaction(
        transferringAssets,
        chainHandlerInstance.getChain(chain),
        chain,
      );

      // `generateMultipleTransactions` should got called with correct arguments
      const expectedOrder = [
        {
          address: coldAddress,
          assets: transferringAssets,
        },
      ];
      expect(
        ChainHandlerMock.getErgoMockedFunction('generateMultipleTransactions'),
      ).toHaveBeenCalledWith(
        '',
        TransactionType.coldStorage,
        expectedOrder,
        [],
        [Buffer.from(signedTx.txBytes).toString('hex')],
        ...[[], [guardConfigBox]],
      );

      // `addTransactionToQueue` should got called
      expect(
        TxAgreementMock.getMockedFunction('addTransactionToQueue'),
      ).toHaveBeenCalledOnce();
    });

    /**
     * @target ColdStorage.generateColdStorageTransaction should generate
     * cold storage transaction but does not send it to agreement process when turn is over
     * @dependencies
     * - database
     * - ChainHandler
     * - TxAgreement
     * - GuardTurn
     * @scenario
     * - mock ChainHandler `getChain`
     *   - mock `generateMultipleTransactions`
     *   - mock `getChainConfigs`
     * - mock TxAgreement `getChainPendingTransactions` and `addTransactionToQueue`
     * - mock a transaction and insert into db as signed
     * - mock GuardTurn to return guard index + 1
     * - run test
     * - check if function got called
     * @expected
     * - `generateMultipleTransactions` should got called with correct arguments
     * - `addTransactionToQueue` should not got called
     */
    it(`should generate cold storage transaction but does not send it to agreement process when turn is over`, async () => {
      const chain = CARDANO_CHAIN;
      // mock ChainHandler `getChain`
      ChainHandlerMock.mockChainName(chain);
      // mock `generateMultipleTransactions`
      ChainHandlerMock.mockChainFunction(
        chain,
        'generateMultipleTransactions',
        [{ txId: TestUtils.generateRandomId() }],
        true,
      );
      // mock `getChainConfigs`
      const coldAddress = `coldAddress`;
      ChainHandlerMock.mockChainFunction(chain, 'getChainConfigs', {
        addresses: { cold: coldAddress },
      });

      // mock TxAgreement `getChainPendingTransactions` and `addTransactionToQueue`
      TxAgreementMock.mockGetChainPendingTransactions([]);
      TxAgreementMock.mockAddTransactionToQueue();

      // mock a transaction and insert into db as signed
      const signedTx = mockPaymentTransaction(TransactionType.payment, chain);
      await DatabaseActionMock.insertTxRecord(
        signedTx,
        TransactionStatus.signed,
      );

      // mock GuardTurn to return guard index + 1
      mockGuardTurn(TestConfigs.guardIndex + 1);

      // run test
      const transferringAssets = { nativeToken: 0n, tokens: [] };
      await ColdStorage.generateColdStorageTransaction(
        transferringAssets,
        chainHandlerInstance.getChain(chain),
        chain,
      );

      // `generateMultipleTransactions` should got called with correct arguments
      const expectedOrder = [
        {
          address: coldAddress,
          assets: transferringAssets,
        },
      ];
      expect(
        ChainHandlerMock.getChainMockedFunction(
          chain,
          'generateMultipleTransactions',
        ),
      ).toHaveBeenCalledWith(
        '',
        TransactionType.coldStorage,
        expectedOrder,
        [],
        [Buffer.from(signedTx.txBytes).toString('hex')],
        ...[],
      );

      // `addTransactionToQueue` should not got called
      expect(
        TxAgreementMock.getMockedFunction('addTransactionToQueue'),
      ).not.toHaveBeenCalled();
    });
  });
});
