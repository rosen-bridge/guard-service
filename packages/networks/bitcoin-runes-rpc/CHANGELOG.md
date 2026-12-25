# @rosen-chains/bitcoin-runes-rpc

## 3.0.0

### Major Changes

- Replace `isBoxUnspentAndValid` with `getBoxStatus` to distinguish spent, invalid and not-found boxes

### Minor Changes

- Add optional request timeout

### Patch Changes

- Update dependencies
  - @rosen-chains/bitcoin-runes@8.0.0
  - @rosen-chains/abstract-chain@20.0.0

## 2.0.10

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@19.0.0
  - @rosen-chains/bitcoin-runes@7.0.0

## 2.0.9

### Patch Changes

- Credit only Unisat `receive` rows in `getTransaction`
- Verify the address of each credited Unisat runes row in `getTransaction` against the address of the output it names
- Update dependencies
  - @rosen-chains/abstract-chain@18.0.0
  - @rosen-chains/bitcoin-runes@6.0.0

## 2.0.8

### Patch Changes

- Add `jsonrpc: '2.0'` to JSON-RPC requests so providers that require it no longer reject them
- Update dependencies
  - @rosen-chains/abstract-chain@17.0.1
  - @rosen-chains/bitcoin-runes@5.1.0

## 2.0.7

### Patch Changes

- Update dependencies
  - @rosen-chains/abstract-chain@17.0.0
  - @rosen-chains/bitcoin-runes@5.0.0

## 2.0.6

### Patch Changes

- Specify the client type
- Update dependencies
  - @rosen-chains/abstract-chain@16.0.1
  - @rosen-chains/bitcoin-runes@4.0.1
  - @rosen-clients/rate-limited-axios@2.0.1

## 2.0.5

### Patch Changes

- Fix bug where pagination was ignored while fetching address or transaction runes

## 2.0.4

### Patch Changes

- Update dependencies
  - @rosen-bridge/abstract-logger@4.0.0
  - @rosen-chains/abstract-chain@16.0.0
  - @rosen-chains/bitcoin-runes@4.0.0
  - @rosen-clients/rate-limited-axios@1.1.1

## 2.0.3

### Patch Changes

- Fix bug in the error handling of Bitcoin RPC

## 2.0.2

### Patch Changes

- Update dependencies
  - @rosen-chains/bitcoin-runes@3.0.2
  - @rosen-chains/abstract-chain@15.0.2

## 2.0.1

### Patch Changes

- Fix slight error in the `getFeeRatio` function
- Update dependencies
  - @rosen-chains/bitcoin-runes@3.0.1

## 2.0.0

### Major Changes

- Add pagination args to getAddressBtcBoxes and getRemainingBoxes

### Patch Changes

- Update dependencies
  - @rosen-chains/bitcoin-runes@3.0.0
  - @rosen-chains/abstract-chain@15.0.1

## 1.0.0

### Major Changes

- Update node version to 22.18
- Replace `@rosen-bridge/rate-limited-axios` with `@rosen-clients/rate-limited-axios`

### Patch Changes

- Add Unisat indexed height validation
- Fix authorization header for Unisat client
- Follow no-explicit-any eslint rule
- Sort imports
- Update dependencies
  - @rosen-bridge/abstract-logger@3.0.1
  - @rosen-bridge/tokens@4.0.1
  - @rosen-chains/bitcoin-runes@2.0.0
  - @rosen-chains/abstract-chain@15.0.0
