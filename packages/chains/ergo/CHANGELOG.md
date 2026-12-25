# @rosen-chains/ergo

## 18.0.0

### Major Changes

- Consider a transaction as valid when its inputs are not found in the network (only spent and invalid inputs invalidate it)

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@20.0.0

## 17.0.0

### Major Changes

- Move `getActualTxId` from the network to the chain

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@19.0.0

## 16.0.0

### Major Changes

- Make `verifyTransactionExtraConditions` async

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@18.0.0

## 15.0.1

### Patch Changes

- Reject transactions with more than one fee box or a fee box containing tokens in `verifyTransactionFee`
- Update dependencies
  - @rosen-bridge/rosen-extractor@12.1.2
  - @rosen-chains/abstract-chain@17.0.1

## 15.0.0

### Major Changes

- Change transaction object toJson to sort object keys before stringifying

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@17.0.0

## 14.1.0

### Minor Changes

- Export `decodeRegister`, a function that decodes Ergo box register value from encoded ErgoTree hex string

### Patch Changes

- Enable the selection class logs
- Rename the logger name for the Rosen extractor class
- Update dependencies
  - @rosen-bridge/rosen-extractor@12.1.1
  - @rosen-bridge/tokens@6.0.2
  - @rosen-chains/abstract-chain@16.0.1

## 14.0.0

### Major Changes

- Replace `signFunction` argument with `signMediator`, an object with the type of `ErgoSignMediator`
- Add `isTransactionInSign` function, which checks if the corresponding signer service is signing the transaction or not

### Patch Changes

- Update dependencies
  - @rosen-bridge/abstract-logger@4.0.0
  - @rosen-bridge/ergo-box-selection@2.1.1
  - @rosen-bridge/rosen-extractor@11.3.0
  - @rosen-bridge/tokens@6.0.0
  - @rosen-chains/abstract-chain@16.0.0

## 13.0.2

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@15.0.2

## 13.0.1

### Patch Changes

- Update dependencies
  - @rosen-bridge/rosen-extractor@11.0.0
  - @rosen-chains/abstract-chain@15.0.1

## 13.0.0

### Major Changes

- Update node version to 22.18

### Patch Changes

- Follow no-explicit-any eslint rule
- Improve `NotEnoughValidBoxesError` to display uncovered assets instead of required assets
- Sort imports
- Update dependencies
  - @rosen-bridge/abstract-logger@3.0.1
  - @rosen-bridge/ergo-box-selection@2.0.1
  - @rosen-bridge/json-bigint@1.1.0
  - @rosen-bridge/rosen-extractor@10.1.1
  - @rosen-bridge/tokens@4.0.1
  - @rosen-chains/abstract-chain@15.0.0

## 12.1.1

### Patch Changes

- Update box-selection packages
- Update Rosen utility packages
- Update dependencies
  - @rosen-chains/abstract-chain@14.0.1

## 12.1.0

### Minor Changes

- Integrate new Rosen box selection packages
- Add getActualTxId method to chains

### Patch Changes

- Update `@rosen-bridge/rosen-extractor`, `@rosen-bridge/tokens` and `@rosen-bridge/minimum-fee` packages to their latest version
- Update box-selection packages
- Update dependencies
  - @rosen-chains/abstract-chain@14.0.0

## 12.0.1

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@13.1.0

## 12.0.0

### Major Changes

- Update tokens package to v3 and rosen-extractor to 7.2.1

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@13.0.0

## 11.0.0

### Major Changes

- Update rosen-extractor and token packages

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@12.0.0

## 10.1.4

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@11.0.3

## 10.1.3

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@11.0.2

## 10.1.2

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@11.0.1

## 10.1.1

### Patch Changes

- Add creation height verification

## 10.1.0

### Minor Changes

- Add signingStatus to verifyTransactionExtraConditions function arguments

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@11.0.0

## 10.0.0

### Major Changes

- Add arbitrary transaction type

### Minor Changes

- Add verifyPaymentTransaction function which checks data consistency within a PaymentTransaction Object

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@10.0.0

## 9.0.2

### Patch Changes

- Improve logs
- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@9.0.2

## 9.0.1

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@9.0.1

## 9.0.0

### Major Changes

- Change `verifyLockTransactionExtraConditions` to async
- Add reason and expectation status to isTxValid result

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@9.0.0

## 8.0.0

### Major Changes

- Consider decimals drop
- Change `getBoxInfo` and `getCoveringBoxes` functions to protected

### Patch Changes

- Add NATIVE_TOKEN_ID variable to ErgoChain
- Update dependencies
  - @rosen-chains/abstract-chain@8.0.0

## 7.0.2

### Patch Changes

- Update rosen-extractor
- Update dependencies
  - @rosen-chains/abstract-chain@7.0.2

## 7.0.1

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@7.0.1

## 7.0.0

### Major Changes

- Update minimum-fee to v1 and remove feeRatioDivisor from constructor

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@7.0.0

## 6.0.0

### Major Changes

- Init rosen-extractor in chain and remove it from its network

### Minor Changes

- Change generateTransaction to generateMultipleTransaction due to its update in AbstractChain
- Update generators and verifiers to support multiple change box

### Patch Changes

- Update rosen-extractor version
- Update dependencies
  - @rosen-chains/abstract-chain@6.0.0

## 5.0.0

### Major Changes

- Change verifyTransactionFee to async

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@5.0.0

## 4.0.0

### Major Changes

- Change register type in generateTransaction function
- Update dependencies
  - @rosen-chains/abstract-chain@4.0.0
