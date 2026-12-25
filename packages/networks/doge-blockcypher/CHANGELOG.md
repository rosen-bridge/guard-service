# @rosen-chains/doge-blockcypher

## 3.0.0

### Major Changes

- Replace `isBoxUnspentAndValid` with `getBoxStatus` to distinguish spent, invalid and not-found boxes

### Minor Changes

- Add optional request timeout

### Patch Changes

- Update dependencies
  - @rosen-chains/doge@8.0.0
  - @rosen-chains/abstract-chain@20.0.0

## 2.0.0

### Major Changes

- Remove `getActualTxId` and the `getSavedTransactionById` constructor argument
- Make `getTxConfirmation` accept only the signed tx id

### Minor Changes

- Make the spending tx lookup public

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@19.0.0
  - @rosen-chains/doge@7.0.0

## 1.0.7

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@18.0.0
  - @rosen-chains/doge@6.0.0

## 1.0.6

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@17.0.1
  - @rosen-chains/doge@5.0.1

## 1.0.5

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@17.0.0
  - @rosen-chains/doge@5.0.0

## 1.0.4

### Patch Changes

- Specify the client type
- Update dependencies
  - @rosen-chains/abstract-chain@16.0.1
  - @rosen-chains/doge@4.0.1
  - @rosen-clients/rate-limited-axios@2.0.1

## 1.0.3

### Patch Changes

- Update dependencies
  - @rosen-bridge/abstract-logger@4.0.0
  - @rosen-chains/abstract-chain@16.0.0
  - @rosen-chains/doge@4.0.0
  - @rosen-clients/rate-limited-axios@1.1.1

## 1.0.2

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@15.0.2
  - @rosen-chains/doge@3.0.2

## 1.0.1

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@15.0.1
  - @rosen-chains/doge@3.0.1

## 1.0.0

### Major Changes

- Update node version to 22.18

### Minor Changes

- Replace `axios` and `axios-rate-limit` with `@rosen-clients/rate-limited-axios@1.1.0`

### Patch Changes

- Fix `implements` variable
- Follow no-explicit-any eslint rule
- Sort imports
- Update dependencies
  - @rosen-bridge/abstract-logger@3.0.1
  - @rosen-bridge/tokens@4.0.1
  - @rosen-chains/doge@3.0.0
  - @rosen-chains/abstract-chain@15.0.0

## 0.2.1

### Patch Changes

- Update Rosen utility packages
- Update dependencies
  - @rosen-chains/abstract-chain@14.0.1
  - @rosen-chains/doge@2.2.1

## 0.2.0

### Minor Changes

- Add getActualTxId method to chains

### Patch Changes

- Update dependencies
  - @rosen-chains/doge@2.2.0
  - @rosen-chains/abstract-chain@14.0.0

## 0.1.3

### Patch Changes

- Update dependencies
  - @rosen-chains/doge@2.1.1

## 0.1.2

### Patch Changes

- Add error handling to the `getAddressBoxes`
- Improve the `getTxConfirmations` method to avoid extra requests to the explorer when the transaction is finalized.
- Inherit partial doge network
- Fix transaction submission
- Update dependencies
  - @rosen-chains/doge@2.1.0

## 0.1.1

### Patch Changes

- Enhance logging and fix undefined issue for the txrefs field
- Filter out unconfirmed txs
- Update dependencies
  - @rosen-chains/doge@2.0.1
