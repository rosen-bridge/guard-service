# @rosen-chains/bitcoin

## 14.0.0

### Major Changes

- Consider a transaction as valid when its inputs are not found in the network (only spent and invalid inputs invalidate it)

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@20.0.0

## 13.0.0

### Major Changes

- Move `getActualTxId` from the network to the chain

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@19.0.0

## 12.0.0

### Major Changes

- Make `verifyTransactionExtraConditions` async

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@18.0.0

## 11.1.0

### Minor Changes

- Add `txMaxFee` config to cap the absolute tx fee allowed during verification, and reject transactions whose fee exceeds it regardless of slippage

### Patch Changes

- Update dependencies
  - @rosen-bridge/rosen-extractor@12.1.2
  - @rosen-chains/abstract-chain@17.0.1

## 11.0.0

### Major Changes

- Change transaction object toJson to sort object keys before stringifying

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@17.0.0

## 10.0.1

### Patch Changes

- Fix mismatch between required assets and covering assets where the minimum utxo value were considered twice
- Enable the selection class logs
- Rename the logger name for the Rosen extractor class
- Update dependencies
  - @rosen-bridge/rosen-extractor@12.1.1
  - @rosen-bridge/tokens@6.0.2
  - @rosen-chains/abstract-chain@16.0.1

## 10.0.0

### Major Changes

- Replace `signFunction` argument with `signMediator`, an object with the type of `EcdsaSignMediator`
  Remove `TssSignFunction` type
- Add `isTransactionInSign` function, which checks if the corresponding signer service is signing the transaction or not

### Patch Changes

- Update dependencies
  - @rosen-bridge/abstract-logger@4.0.0
  - @rosen-bridge/bitcoin-utxo-selection@2.0.3
  - @rosen-bridge/rosen-extractor@11.3.0
  - @rosen-bridge/tokens@6.0.0
  - @rosen-chains/abstract-chain@16.0.0

## 9.0.2

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@15.0.2

## 9.0.1

### Patch Changes

- Update dependencies
  - @rosen-bridge/rosen-extractor@11.0.0
  - @rosen-chains/abstract-chain@15.0.1

## 9.0.0

### Major Changes

- Update node version to 22.18

### Patch Changes

- Follow no-explicit-any eslint rule
- Improve `NotEnoughValidBoxesError` to display uncovered assets instead of required assets
- Sort imports
- Update dependencies
  - @rosen-bridge/abstract-logger@3.0.1
  - @rosen-bridge/bitcoin-utxo-selection@2.0.1
  - @rosen-bridge/json-bigint@1.1.0
  - @rosen-bridge/rosen-extractor@10.1.1
  - @rosen-bridge/tokens@4.0.1
  - @rosen-chains/abstract-chain@15.0.0

## 8.1.1

### Patch Changes

- Update box-selection packages
- Update Rosen utility packages
- Update dependencies
  - @rosen-chains/abstract-chain@14.0.1

## 8.1.0

### Minor Changes

- Integrate new Rosen box selection packages
- Add getActualTxId method to chains
- Export utility functions

### Patch Changes

- Update `@rosen-bridge/rosen-extractor`, `@rosen-bridge/tokens` and `@rosen-bridge/minimum-fee` packages to their latest version
- Update box-selection packages
- Update dependencies
  - @rosen-chains/abstract-chain@14.0.0

## 8.0.1

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@13.1.0

## 8.0.0

### Major Changes

- Update tokens package to v3 and rosen-extractor to 7.2.1

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@13.0.0

## 7.0.0

### Major Changes

- Update rosen-extractor and token packages

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@12.0.0

## 6.1.3

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@11.0.3

## 6.1.2

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@11.0.2

## 6.1.1

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@11.0.1

## 6.1.0

### Minor Changes

- Add signingStatus to verifyTransactionExtraConditions function arguments

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@11.0.0

## 6.0.0

### Major Changes

- Add arbitrary transaction type

### Minor Changes

- Add verifyPaymentTransaction function which checks data consistency within a PaymentTransaction Object

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@10.0.0

## 5.1.0

### Minor Changes

- Remove legacy and script address payment restrictions in BitcoinChain
- Set minimum satoshi to 546

## 5.0.2

### Patch Changes

- Improve logs
- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@9.0.2

## 5.0.1

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@9.0.1

## 5.0.0

### Major Changes

- Change `verifyLockTransactionExtraConditions` to async
- Add reason and expectation status to isTxValid result

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@9.0.0

## 4.0.0

### Major Changes

- Consider decimals drop
- Change `getBoxInfo` and `getCoveringBoxes` functions to protected

### Patch Changes

- Export bitcoin native token id var
- Add NATIVE_TOKEN_ID variable to BitcoinChain
- Update dependencies
  - @rosen-chains/abstract-chain@8.0.0

## 3.0.1

### Patch Changes

- Update rosen-extractor
- Update dependencies
  - @rosen-chains/abstract-chain@7.0.2

## 3.0.0

### Major Changes

- Update rosen-extractor (change fromAddress to first input box ID)

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@7.0.1

## 2.0.0

### Major Changes

- Update minimum-fee to v1 and remove feeRatioDivisor from constructor

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@7.0.0

## 1.0.0

### Major Changes

- Init rosen-extractor in chain and remove it from its network
- Add signatureRecovery to return data of required signFunction

### Minor Changes

- Change generateTransaction to generateMultipleTransaction due to its update in AbstractChain

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@6.0.0
