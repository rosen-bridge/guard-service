# guard-service

## 13.0.2

### Patch Changes

- Set timeout for HTTP requests to prevent jobs from freezing when an API does not respond
- Update last check height of a sent transaction when it is not found but still valid
- Update dependencies
  - @rosen-chains/bitcoin@14.0.0
  - @rosen-chains/bitcoin-runes@8.0.0
  - @rosen-chains/cardano@20.0.0
  - @rosen-chains/doge@8.0.0
  - @rosen-chains/ergo@18.0.0
  - @rosen-chains/firo@4.0.0
  - @rosen-chains/handshake@4.0.0
  - @rosen-chains/bitcoin-esplora@6.0.0
  - @rosen-chains/bitcoin-runes-rpc@3.0.0
  - @rosen-chains/cardano-blockfrost-network@11.0.0
  - @rosen-chains/cardano-koios-network@14.0.0
  - @rosen-chains/doge-blockcypher@3.0.0
  - @rosen-chains/doge-esplora@4.0.0
  - @rosen-chains/doge-rpc@2.0.0
  - @rosen-chains/ergo-explorer-network@11.0.0
  - @rosen-chains/ergo-node-network@11.0.0
  - @rosen-chains/firo-electrumx@2.0.0
  - @rosen-chains/handshake-rpc@1.0.0
  - @rosen-chains/abstract-chain@20.0.0
  - @rosen-chains/evm@12.0.1
  - @rosen-chains/evm-rpc@5.0.1
  - @rosen-chains/binance@5.0.1
  - @rosen-chains/ethereum@5.0.1

## 13.0.1

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@19.0.0
  - @rosen-chains/bitcoin@13.0.0
  - @rosen-chains/bitcoin-runes@7.0.0
  - @rosen-chains/cardano@19.0.0
  - @rosen-chains/ergo@17.0.0
  - @rosen-chains/handshake@3.0.0
  - @rosen-chains/doge@7.0.0
  - @rosen-chains/firo@3.0.0
  - @rosen-chains/doge-esplora@3.0.0
  - @rosen-chains/doge-blockcypher@2.0.0
  - @rosen-chains/firo-electrumx@1.0.0
  - @rosen-chains/evm@12.0.0
  - @rosen-chains/binance@5.0.0
  - @rosen-chains/ethereum@5.0.0
  - @rosen-chains/evm-rpc@5.0.0
  - @rosen-chains/bitcoin-esplora@5.0.8
  - @rosen-chains/bitcoin-runes-rpc@2.0.10
  - @rosen-chains/cardano-blockfrost-network@10.0.7
  - @rosen-chains/cardano-koios-network@13.0.7
  - @rosen-chains/doge-rpc@1.0.8
  - @rosen-chains/ergo-explorer-network@10.0.8
  - @rosen-chains/ergo-node-network@10.0.8
  - @rosen-chains/handshake-rpc@0.1.2

## 13.0.0

### Major Changes

- Fix approvals from guards with a different minor/patch protocol version being ignored when verifying tx-agreement approval signatures
- Derive cold storage thresholds from the minimum bridge fee using the new `coldStorage.thresholds` and `coldStorage.maxNativeTransfer` configs instead of the thresholds file

### Minor Changes

- Add `activeNonceLengthLimit` config for Ethereum and Binance

### Patch Changes

- Limit assets transferred per cold storage run on EVM chains to half of `activeNonceLengthLimit`
- Fix rejection of cold storage token transactions on EVM chains when the native token is also more than its high threshold
- Randomizes the selection order of assets transferred to cold storage.
- Update dependencies
- Fix Docker Build No such file or directory problems
- Update dependencies
  - @rosen-bridge/communication@4.0.0
  - @rosen-bridge/detection@4.0.0
  - @rosen-bridge/ergo-multi-sig@5.0.0
  - @rosen-bridge/tss@7.0.0
  - @rosen-chains/abstract-chain@18.0.0
  - @rosen-chains/binance@4.0.4
  - @rosen-chains/bitcoin@12.0.0
  - @rosen-chains/bitcoin-esplora@5.0.7
  - @rosen-chains/bitcoin-runes@6.0.0
  - @rosen-chains/bitcoin-runes-rpc@2.0.9
  - @rosen-chains/cardano@18.0.0
  - @rosen-chains/cardano-blockfrost-network@10.0.6
  - @rosen-chains/cardano-koios-network@13.0.6
  - @rosen-chains/doge@6.0.0
  - @rosen-chains/doge-blockcypher@1.0.7
  - @rosen-chains/doge-esplora@2.0.7
  - @rosen-chains/doge-rpc@1.0.7
  - @rosen-chains/ergo@16.0.0
  - @rosen-chains/ergo-explorer-network@10.0.7
  - @rosen-chains/ergo-node-network@10.0.7
  - @rosen-chains/evm-rpc@4.0.8
  - @rosen-chains/ethereum@4.0.4
  - @rosen-chains/evm@11.0.0
  - @rosen-chains/firo@2.0.0
  - @rosen-chains/firo-electrumx@0.1.4
  - @rosen-chains/handshake@2.0.0
  - @rosen-chains/handshake-rpc@0.1.1

## 12.0.1

### Patch Changes

- Patch the `@rosen-bridge/rosen-extractor` to fix Handshake lock address detection

## 12.0.0

### Major Changes

- Integrate Handshake

### Minor Changes

- Add `extractors.initializeCommitments` config to enable initial sync for the commitment extractor, alongside the existing `extractors.initializeEventTriggers` (both disabled by default)
- Add `firo.electrumx.useTls` config to toggle between SSL and plain TCP ElectrumX connections (defaults to `true`, preserving current behavior)
- Add `scanners.blockCleanup.isActiveForErgoChain` and `scanners.blockCleanup.isActiveForNonErgoChains` config to enable periodic pruning of old scanned blocks

### Patch Changes

- Increase the default `txFeeSlippage` tolerance for Bitcoin and Bitcoin Runes transactions
- Fix the `logDuration` argument of the `LogLevelHealthCheck` where it was passed as milliseconds while expecting seconds
- Fix event synchronization quorum to count responses by `txId` and approve the transaction that reached the required count
- Set `lastCheck` to the current chain height when a transaction is inserted into the database, instead of leaving it at `0`, and update it whenever a sign-failed transaction is revalidated and resent for signing
- `lastCheck` is no longer updated when a transaction is signed, since signing doesn't verify anything on-chain.
- Reject event synchronization responses whose transaction network differs from the event target chain
- Update dependencies
  - @rosen-bridge/abstract-scanner@4.1.0
  - @rosen-bridge/ergo-scanner@2.0.2
  - @rosen-bridge/evm-address-tx-extractor@4.0.1
  - @rosen-bridge/evm-scanner@2.0.2
  - @rosen-bridge/watcher-data-extractor@16.1.0
  - @rosen-chains/abstract-chain@17.0.1
  - @rosen-chains/bitcoin@11.1.0
  - @rosen-chains/bitcoin-runes@5.1.0
  - @rosen-chains/cardano-blockfrost-network@10.0.5
  - @rosen-chains/cardano-koios-network@13.0.5
  - @rosen-chains/cardano@17.0.1
  - @rosen-chains/ergo@15.0.1
  - @rosen-chains/evm@10.0.3
  - @rosen-chains/firo-electrumx@0.1.3
  - @rosen-chains/handshake-rpc@0.0.2
  - @rosen-chains/bitcoin-runes-rpc@2.0.8
  - @rosen-chains/doge-rpc@1.0.6
  - @rosen-chains/evm-rpc@4.0.7
  - @rosen-chains/handshake@1.0.1
  - @rosen-chains/doge@5.0.1
  - @rosen-chains/firo@1.0.1
  - @rosen-chains/bitcoin-esplora@5.0.6
  - @rosen-chains/doge-blockcypher@1.0.6
  - @rosen-chains/doge-esplora@2.0.6
  - @rosen-chains/ergo-explorer-network@10.0.6
  - @rosen-chains/ergo-node-network@10.0.6
  - @rosen-chains/binance@4.0.3
  - @rosen-chains/ethereum@4.0.3
  - @types/lodash-es@4.17.12
  - lodash-es@4.18.1

## 11.0.2

### Patch Changes

- Patch a bug in `@rosen-bridge/ergo-multi-sig` package where nonce could be reused
- Remove `maxPriorityFeePerGas` verification from `EvmChain.verifyTransactionFee`

## 11.0.1

### Patch Changes

- Update dependencies
  - @rosen-bridge/communication@3.0.1
  - @rosen-bridge/detection@3.0.1
  - @rosen-bridge/ergo-multi-sig@3.0.1
  - @rosen-bridge/tss@6.0.1

## 11.0.0

### Major Changes

- `TxAgreement`, `EventReprocess` and `EventSynchronization` now each declare a `protocolVersion`, 1.0.0, and signed/enforced by `Communicator`
- Guards now sign (and verify) a hash of the serialized `PaymentTransaction` (`txDataHash`) instead of `txId`, and approve the transaction they independently verified and hold in memory instead of the one included in the received approval message, verifying its data hash matches beforehand
- Add trust key validation to all P2P routes and the TSS sign callback route. The trust key must be provided via the `Api-Key` request header (the same header used for API-key authentication) instead of the request body.

### Patch Changes

- Improve `getConfirmedUnsavedRevenueEvents` and `getEventCommitments` methods in `DatabaseAction` to use parameterized queries instead of string interpolation/concatenation
- Update dependencies
  - @rosen-bridge/communication@3.0.0
  - @rosen-bridge/detection@3.0.0
  - @rosen-bridge/ergo-multi-sig@3.0.0
  - @rosen-bridge/tss@6.0.0
  - @rosen-chains/bitcoin-runes@5.0.0
  - @rosen-chains/abstract-chain@17.0.0
  - @rosen-chains/bitcoin@11.0.0
  - @rosen-chains/cardano@17.0.0
  - @rosen-chains/doge@5.0.0
  - @rosen-chains/ergo@15.0.0
  - @rosen-chains/firo@1.0.0
  - @rosen-chains/ergo-explorer-network@10.0.5
  - @rosen-chains/ergo-node-network@10.0.5
  - @rosen-chains/firo-electrumx@0.1.2
  - @rosen-chains/bitcoin-runes-rpc@2.0.7
  - @rosen-chains/evm@10.0.2
  - @rosen-chains/bitcoin-esplora@5.0.5
  - @rosen-chains/cardano-blockfrost-network@10.0.4
  - @rosen-chains/cardano-koios-network@13.0.4
  - @rosen-chains/doge-blockcypher@1.0.5
  - @rosen-chains/doge-esplora@2.0.5
  - @rosen-chains/doge-rpc@1.0.5
  - @rosen-chains/evm-rpc@4.0.6
  - @rosen-chains/binance@4.0.2
  - @rosen-chains/ethereum@4.0.2

## 10.0.1

### Patch Changes

- Update dependencies
  - @rosen-chains/firo-electrumx@0.1.1

## 10.0.0

### Major Changes

- Integrate Firo
- The `EventReprocess` now works with the trigger transaction ID instead of the event ID

### Minor Changes

- Add log level health-check parameter
- Integrate Public Event Status feature: guard now can send status of events and their txs to Rosen app, makes the event progress publicly available
- Integrate Fast-Forward feature for EVM scanners: scanner now scans a block batch only when it might have a related transaction
- Replace fastify with `@rosen-bridge/fastify-enhanced` for API functionality, Replace TypeBox with zod for validations
- Add `format`, `serviceName`, `createSymlink`, and `symlinkName` options to the file log configuration
- Add a new API route for validating an API key
- Guard now stores the rejected (invalid) events in a separate table, fixing a bug that events with multiple trigger boxes were not processed if the first trigger was rejected
- Implement `AddressEntity` and `address` API
- Add rate limit config for `arbitrary`, `reprocess` and `signTx` API routes
- Improve the size of Docker image:
  - improve GA for using cache while building the image
  - improve Docker build to use cache as much as possible and avoid storing unneeded files in the image

### Patch Changes

- Use trigger tx id for tracking public status records
- Fix circular dependency between `transactionSerializer` and `ChainHandler` modules
- Fix circular dependency between `EventVerifier` and `EventSynchronization` modules
- Use `RejectedEventEntity` in `PublicStatusHandler` when event status is set to rejected
- Fix `/revenue/chart` API data
- Replace `await-semaphore` with `@rosen-bridge/semaphore` package
- Update `EventView` and event APIs to use `RejectedEventEntity` for status calculation of API response schema
- Improve the `ColdStorage` module to ignore a chain even when it's not included in the `thresholds.json` config file
- Integrate and initialize the `AddressManager` which is required in the new version of Rosen extractor packages (used in all chains to verify events)
- Add coerce to number fields in querystring schemas of API
- Fix updating balances of an empty address, removing outdated balance records from database
- Add `|| true` for husky in prepare to work with `NODE_ENV=production` set before `npm ci`
- Move `tsx` from `devDependencies` to `dependencies`
- Update dependencies
  - @rosen-bridge/abstract-scanner@2.0.3
  - @rosen-bridge/address-codec@2.1.0
  - @rosen-bridge/asset-check@6.2.2
  - @rosen-bridge/ergo-multi-sig@2.2.1
  - @rosen-bridge/ergo-scanner@1.1.3
  - @rosen-bridge/evm-address-tx-extractor@3.0.2
  - @rosen-bridge/evm-scanner@1.1.3
  - @rosen-bridge/extended-typeorm@1.1.0
  - @rosen-bridge/fastify-enhanced@3.3.0
  - @rosen-bridge/minimum-fee@4.0.1
  - @rosen-bridge/node-sync-check@3.0.3
  - @rosen-bridge/scanner-interfaces@1.0.0
  - @rosen-bridge/tokens@6.0.2
  - @rosen-bridge/tss@5.2.0
  - @rosen-bridge/watcher-data-extractor@13.0.10
  - @rosen-bridge/winston-logger@3.1.0
  - @rosen-chains/abstract-chain@16.0.1
  - @rosen-chains/binance@4.0.1
  - @rosen-chains/bitcoin@10.0.1
  - @rosen-chains/bitcoin-esplora@5.0.4
  - @rosen-chains/bitcoin-runes@4.0.1
  - @rosen-chains/bitcoin-runes-rpc@2.0.6
  - @rosen-chains/cardano@16.0.1
  - @rosen-chains/cardano-koios-network@13.0.3
  - @rosen-chains/cardano-blockfrost-network@10.0.3
  - @rosen-chains/doge@4.0.1
  - @rosen-chains/doge-blockcypher@1.0.4
  - @rosen-chains/doge-esplora@2.0.4
  - @rosen-chains/doge-rpc@1.0.4
  - @rosen-chains/ergo@14.1.0
  - @rosen-chains/ergo-explorer-network@10.0.4
  - @rosen-chains/ergo-node-network@10.0.4
  - @rosen-chains/ethereum@4.0.1
  - @rosen-chains/evm@10.0.1
  - @rosen-chains/evm-rpc@4.0.5
  - @rosen-chains/firo@0.1.0
  - @rosen-chains/firo-electrumx@0.1.0
  - @rosen-clients/rate-limited-axios@2.0.1

## 9.1.1

### Patch Changes

- Update dependencies
  - @rosen-chains/bitcoin-runes-rpc@2.0.5

## 9.1.0

### Minor Changes

- Update contract version to v7.0.0

## 9.0.0

### Major Changes

- Add Custom Fee Distribution feature: Enables sending the bridge fee to multiple addresses based on the source chain of the event

### Minor Changes

- Add `curveSignTimeout` for ECDSA signer and `edwardSignTimeout` for EdDSA signer to config
- Add Sign Status Pulling feature: Now the transaction processor asks the status of sign process for a transaction from the corresponding signer instead of checking the elapsed signing duration
- Add TSS signature cache TTL to config
- Remove `txSignTimeout` config
  - The `TransactionProcessor` will use the Sign Status Pulling feature and no longer need sign timeout config
  - The `MultiSigHandler` has its own sign timeout config (`ergoMultiSig.signTimeout`)

### Patch Changes

- Change default timeout value for all signers (Multisig and TSS) from 5 minutes to 10
- Update RosenConfig and ContractConfig to support new contracts config format
- Add dependency
  - @rosen-bridge/abstract-logger@4.0.0
- Update dependencies
  - @rosen-bridge/abstract-scanner@1.0.1
  - @rosen-bridge/asset-check@6.2.0
  - @rosen-bridge/callback-logger@2.0.0
  - @rosen-bridge/communication@2.0.2
  - @rosen-bridge/detection@2.0.2
  - @rosen-bridge/dialer@0.3.0
  - @rosen-bridge/ergo-multi-sig@2.2.0
  - @rosen-bridge/ergo-scanner@1.0.1
  - @rosen-bridge/evm-address-tx-extractor@2.0.1
  - @rosen-bridge/evm-scanner@1.0.1
  - @rosen-bridge/minimum-fee@3.1.2
  - @rosen-bridge/node-sync-check@3.0.1
  - @rosen-bridge/rosenet-utils@0.5.0
  - @rosen-bridge/scanner-interfaces@0.2.2
  - @rosen-bridge/scanner-sync-check@8.2.0
  - @rosen-bridge/tokens@6.0.0
  - @rosen-bridge/tss@5.1.0
  - @rosen-bridge/watcher-data-extractor@13.0.3
  - @rosen-bridge/winston-logger@3.0.0
  - @rosen-clients/rate-limited-axios@1.1.1
  - @rosen-chains/abstract-chain@16.0.0
  - @rosen-chains/binance@4.0.0
  - @rosen-chains/bitcoin@10.0.0
  - @rosen-chains/bitcoin-esplora@5.0.3
  - @rosen-chains/bitcoin-runes@4.0.0
  - @rosen-chains/bitcoin-runes-rpc@2.0.4
  - @rosen-chains/cardano@16.0.0
  - @rosen-chains/cardano-blockfrost-network@10.0.2
  - @rosen-chains/cardano-koios-network@13.0.2
  - @rosen-chains/doge@4.0.0
  - @rosen-chains/doge-blockcypher@1.0.3
  - @rosen-chains/doge-esplora@2.0.3
  - @rosen-chains/doge-rpc@1.0.3
  - @rosen-chains/ergo@14.0.0
  - @rosen-chains/ergo-explorer-network@10.0.3
  - @rosen-chains/ergo-node-network@10.0.3
  - @rosen-chains/ethereum@4.0.0
  - @rosen-chains/evm@10.0.0
  - @rosen-chains/evm-rpc@4.0.4

## 8.1.0

### Minor Changes

- Update contract version to v5.1.0
  - Add `USE` and `NIGHT` tokens
  - Add Ethereum and Binance cold addresses

## 8.0.2

### Patch Changes

- Adjust default thresholds for BTC asset health check
- Adjust default transaction confirmations
  - Bitcoin (6 to 2)
  - Binance (200 to 900)
  - Cardano (120 to 40)
  - Doge (40 to 20)
  - Ergo
    - 20 to 5 for event trigger transactions
    - 20 to 14 for other transactions
  - Ethereum (50, unchanged)
- Update dependencies
  - @rosen-bridge/communication@2.0.1
  - @rosen-bridge/detection@2.0.1
  - @rosen-bridge/encryption@1.0.1
  - @rosen-bridge/ergo-multi-sig@2.1.0
  - @rosen-bridge/tss@5.0.1

## 8.0.1

### Patch Changes

- Remove public ip access on rosenet for direct message
- Change Bitcoin Runes asset check label from `bitcoin` to `bitcoin-runes`
- Update dependencies
  - @rosen-chains/bitcoin-runes-rpc@2.0.3

## 8.0.0

### Major Changes

- Add filters and pagination query parameters to balance API
- Integrate Bitcoin Runes
- Integrate Rosenet into the guard-service
- Integrate `@rosen-bridge/ergo-multi-sig`
- Move balance section out of `/info` route into a separate `/balance` route
- Remove assets API
- Update node version to 22.18
- Use the actual transaction id of the payment transaction in reward distribution instead of unsigned id (this change affects events targeted to EVM chains and Doge)

### Minor Changes

- Add Balance Handler feature: A new module that periodically fetches assets from lock and cold addresses and stores them in the database
- Add `actualTxId` to event synchronization response
- Add RPS configuration for Doge Blockcypher and RPC networks
- Add `EventTriggerExtractor` initialization to config
- Remove redundant `networkType` from config of each chain (only name of contract files were using it which are always `mainnet`)
- Replace default logger with `CallbackLogger`
- Replace `axios` with `@rosen-clients/rate-limited-axios`

### Patch Changes

- Fix a bug in `DatabaseHandler` while inserting a new transaction where it should throw error if there is an advanced transaction for the event/order of the new transaction
- Fix bug where service should have stopped when database initialization or migrations are failed
- Fix `TxAgreement` memory clean up for Arbitrary Order transactions
- Remove `tokenId` from `/revenue` route query parameter (it had no effect as it was unused)
- Replace `@rosen-bridge/operation` with `@rosen-bridge/cli` in .github/workflows
- Sort imports
- Update winston patch
- Remove unused health-check parameter packages from dependencies
  - @rosen-bridge/log-level-check
  - @rosen-bridge/p2p-network-check
- Remove redundant dependencies
  - @blockfrost/blockfrost-js
  - @emurgo/cardano-serialization-lib-nodejs
  - axios
  - big-integer
  - cross-env
  - discord.js
  - json-bigint
  - process
  - reflect-metadata
  - secp256k1
- Update dependencies
  - @rosen-bridge/abstract-notification@1.0.0
  - @rosen-bridge/abstract-scanner@0.2.2
  - @rosen-bridge/asset-check@6.0.0
  - @rosen-bridge/callback-logger@1.0.1
  - @rosen-bridge/communication@2.0.0
  - @rosen-bridge/detection@2.0.0
  - @rosen-bridge/dialer@0.2.1
  - @rosen-bridge/discord-notification@1.0.0
  - @rosen-bridge/encryption@1.0.0
  - @rosen-bridge/ergo-multi-sig@2.0.0
  - @rosen-bridge/ergo-scanner@0.1.3
  - @rosen-bridge/event-progress-check@2.0.0
  - @rosen-bridge/evm-address-tx-extractor@1.2.3
  - @rosen-bridge/evm-scanner@0.1.3
  - @rosen-bridge/extended-typeorm@1.0.1
  - @rosen-bridge/health-check@8.0.0
  - @rosen-bridge/minimum-fee@3.1.0
  - @rosen-bridge/node-sync-check@3.0.0
  - @rosen-bridge/rosenet-utils@0.4.1
  - @rosen-bridge/scanner-interfaces@0.2.1
  - @rosen-bridge/scanner-sync-check@8.1.0
  - @rosen-bridge/tokens@4.0.1
  - @rosen-bridge/tss@5.0.0
  - @rosen-bridge/tx-progress-check@3.0.0
  - @rosen-bridge/watcher-data-extractor@12.3.0
  - @rosen-bridge/winston-logger@2.0.1
  - @rosen-chains/abstract-chain@15.0.2
  - @rosen-chains/binance@3.0.2
  - @rosen-chains/bitcoin@9.0.2
  - @rosen-chains/bitcoin-esplora@5.0.2
  - @rosen-chains/bitcoin-runes@3.0.2
  - @rosen-chains/bitcoin-runes-rpc@2.0.2
  - @rosen-chains/cardano@15.0.1
  - @rosen-chains/cardano-blockfrost-network@10.0.1
  - @rosen-chains/cardano-koios-network@13.0.1
  - @rosen-chains/doge@3.0.2
  - @rosen-chains/doge-blockcypher@1.0.2
  - @rosen-chains/doge-esplora@2.0.2
  - @rosen-chains/doge-rpc@1.0.2
  - @rosen-chains/ergo@13.0.2
  - @rosen-chains/ergo-explorer-network@10.0.2
  - @rosen-chains/ergo-node-network@10.0.2
  - @rosen-chains/ethereum@3.0.2
  - @rosen-chains/evm@9.0.2
  - @rosen-chains/evm-rpc@4.0.3
  - @rosen-clients/rate-limited-axios@1.1.0

## 7.0.1

### Major Changes

- Update tokens package to v3
- Integrate Doge network
- Integrate new TSS package with new detection structure

### Patch Changes

- Add error handling to NotificationHandler
- Fix bug where arbitrary order is not arranged before inserting
- Reduce number of confirmation check for Doge transactions by randomness
- Fix cold storage tx verification failure when threshold is not defined for the native token
- Improve Cold Storage process to skip the chain when no threshold config is set for it
- Fix p2p restart after broken period
- (Docker only) Fix Doge lock address
- (_v7.0.0 to v7.0.1_) Remove Doge balance check

~~## 7.0.0~~

## 6.0.2

### Patch Changes

- Support new tokens
  - PALM
  - SOCKZ

## 6.0.1

### Patch Changes

- Patch @rosen-bridge/evm-address-tx-extractor to improve speed

## 6.0.0

### Major Changes

- Integrate binance

### Minor Changes

- Add Event Reprocess feature: Allow requesting other guards through API to reprocess an event where its status is either 'timeout', 'rejected', 'payment-waiting' or 'reward-waiting'
- Add Event Synchronization feature: Communicate with other guards to get the payment transaction of an event and move it to reward distribution
- Add Arbitrary Order feature: Submit a request in guard to consensus on a transaction to satisfy it
- Migrate from node 18.17 to 20.11
- Add event progress health-check parameter

### Patch Changes

- Catch errors in NotificationHandler
- Schedule transaction and scanned-events jobs on start instead of running them
- Add transaction network validation in case of event transactions
- Use @rosen-bridge/extended-typeorm to prevent db transaction conflicts
- Fix event status on `/events` API when event is just scanned
- Fix p2p connection check to restart the guard
- Notable updates in rosen-chains packages:
  - Add verifyPaymentTransaction function which checks data consistency within a PaymentTransaction Object
  - Rethrow any unexpected errors while verifying events
  - Fix EVM gas estimation so that only required fields are sent to the RPC

## 5.0.8

### Patch Changes

- Add logger for GuardDetection instances

## 5.0.7

### Patch Changes

- Set default gasLimit 30M before gasEstimate due to an issue on rpc call gasEstimate with data field

## 5.0.6

### Patch Changes

- Support new tokens
  - AHT
  - BANA
  - Bober
  - COS
  - CYPX
  - EPOS
  - ErgOne
  - GIF
  - GluonW GAU
  - GluonW GAUC
  - MEW
  - MNT
  - NIKEPIG
  - Paideia
  - QUACKS
  - SUGAR
  - O
  - Troll
  - WALRUS
  - DIS
  - sOADA
  - OADA

## 5.0.5

### Patch Changes

- Patch JS floating error in BitcoinRpcRosenExtractor

## 5.0.4

### Patch Changes

- Fix termination bug in APIs
- Add creation height validation to ErgoChain

## 5.0.3

### Patch Changes

- Fix commitment verification

## 5.0.2

### Patch Changes

- Validate not merged commitments before create reward transaction

## 5.0.1

### Patch Changes

- Change default maxAllowedErrorCount to 35
- Fix RPC auth token and ETH decimals in asset health-check
- Fix health-check notification repeat
- Fix reading event ID in tx-progress health-check parameter
- Fix logger
- Fix emission token name and decimals in revenue API
- Fix health-check error handling

## 5.0.0

### Major Changes

- Integrate ethereum
- Change paymentTxId format in R4 from hex string to string
- Support contract and tokensMap version and update info controller for version configs
- Consider decimals drop

### Minor Changes

- Update health-check APIs regarding to latest changes
- Consider reason of invalidation while marking txs as invalid
- Limit number of try for events based on their unexpected failures
- Add notification to health-check
- Add warn level to logger health parameter and tune the thresholds
- Add tx progress health-check parameter
- Refactor cold storage tx verification and its insertion handler to support parallel cold storage txs

### Patch Changes

- Update notification handler
- Send notification whenever a transaction becomes invalid
- Change ergo scanner sync health-check thresholds
- Add guard current version to logs
- Update dependencies
- Add TSS parallel sign limit to config
- Change default requeue waiting events interval to 6 hours
- Catch scanner errors to avoid crash
- Fix bug in TransactionProcessor while recognizing a potential signed tx as unsigned
- Skip tx reinsertion for invalid txs
- Change default tx processor interval to 1 minute
- Fix unhandled promise in TransactionVerifier

## 4.1.2

### Patch Changes

- Patch koios client

## 4.1.1

### Patch Changes

- Fix handling invalid cold storage tx as active ones

## 4.1.0

### Minor Changes

- Refactor cold storage config structure and verification process

## 4.0.0

### Major Changes

- Configurable emission token

### Patch Changes

- Remove keygen scenario from guard-service
- Read cold address from contract files

## 3.0.1

### Patch Changes

- Patch release version

## 3.0.0

### Major Changes

- Integrate bitcoin
- Update tss to latest version and add ecdsa signer
- Update minimum-fee to v1

### Minor Changes

- Register bitcoin health check parameters
- Register bitcoin scanner and extractors
- Change payment box index in ErgoTransactions
- Revamp tss key configs

### Patch Changes

- Update dependencies
- Improve rewardTxId and paymentTxId columns in events history API
- Update scanner and watcher-data-extractor
- Update health-check and network packages
- Update typeorm to latest

## 2.1.1

### Patch Changes

- Fix a bug when `constructor` or `__proto__` exists system can not process transaction
- Update @fastify/swagger-ui to latest version

## 2.1.0

### Minor Changes

- Add Cors headers to all apis according to config
- Add rate limit to all apis
- Add trust key to Tss

### Patch Changes

- Add salt to the apiKey to prevent precomputed hash attacks

## 2.0.0

### Major Changes

- Update guard according to contracts_V3 changes

### Patch Changes

- Add version to /info api
