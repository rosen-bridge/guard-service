# @rosen-chains/handshake

## 4.0.0

### Major Changes

- Consider a transaction as valid when its inputs are not found in the network (only spent and invalid inputs invalidate it)

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@20.0.0

## 3.0.0

### Major Changes

- Move `getActualTxId` from the network to the chain

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@19.0.0

## 2.0.0

### Major Changes

- Make `verifyTransactionExtraConditions` async

### Patch Changes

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
