# @rosen-chains/firo

## 2.0.0

### Major Changes

- Make `verifyTransactionExtraConditions` async

### Patch Changes

- Fix transaction generation for UTXOs created by Firo special transactions
- Verify each input's value and lock script against its `nonWitnessUtxo`, or its `witnessUtxo` and the network
- Update dependencies
  - @rosen-chains/abstract-chain@18.0.0

## 1.0.1

### Patch Changes

- Update dependencies
  - @rosen-bridge/rosen-extractor@12.1.2
  - @rosen-chains/abstract-chain@17.0.1

## 1.0.0

### Major Changes

- Change transaction object toJson to sort object keys before stringifying

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@17.0.0

## 0.1.0

### Minor Changes

- Initialize the package
