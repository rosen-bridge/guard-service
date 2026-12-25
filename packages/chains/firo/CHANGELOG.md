# @rosen-chains/firo

## 4.0.0

### Major Changes

- Consider a transaction as valid when its inputs are not found in the network (only spent and invalid inputs invalidate it)

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@20.0.0

## 3.0.0

### Major Changes

- Move `getActualTxId` and the `getSavedTransactionById` callback from the network to the chain
- Replace `getActualTxId` with the spending tx lookup in the abstract network

### Patch Changes

- Fix `isTxInMempool` to check the signed tx id instead of the unsigned hash
- Resolve the actual tx id before getting tx confirmation
- Update dependencies
  - @rosen-chains/abstract-chain@19.0.0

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
