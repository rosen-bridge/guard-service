# @rosen-chains/firo-electrumx

## 2.0.0

### Major Changes

- Replace `isBoxUnspentAndValid` with `getBoxStatus` to distinguish spent, invalid and not-found boxes

### Patch Changes

- Update dependencies
  - @rosen-chains/firo@4.0.0
  - @rosen-chains/abstract-chain@20.0.0

## 1.0.0

### Major Changes

- Remove `getActualTxId` and the `getSavedTransactionById` constructor argument
- Make `getTxConfirmation` accept only the signed tx id

### Minor Changes

- Make the spending tx lookup public

### Patch Changes

- Pass `include_mempool = false` to `blockchain.scripthash.listunspent` in `getAddressBoxes` and `isBoxUnspentAndValid`, so both consider mined blocks only. Requires an ElectrumX server that supports this argument
- Treat an output of an unconfirmed transaction as unspent in `isBoxUnspentAndValid`, since it cannot be spent in a mined block yet
- Update dependencies
  - @rosen-chains/abstract-chain@19.0.0
  - @rosen-chains/firo@3.0.0

## 0.1.4

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@18.0.0
  - @rosen-chains/firo@2.0.0

## 0.1.3

### Patch Changes

- Update dependencies
  - @rosen-bridge/firo-scanner@1.0.2
  - @rosen-chains/abstract-chain@17.0.1
  - @rosen-chains/firo@1.0.1

## 0.1.2

### Patch Changes

- Fix fee ratio rounding in `getFeeRatio`
- Update dependencies
  - @rosen-chains/abstract-chain@17.0.0
  - @rosen-chains/firo@1.0.0

## 0.1.1

### Patch Changes

- Fix a bug where the "transaction not found" case was not handled correctly

## 0.1.0

### Minor Changes

- Initialize the package
