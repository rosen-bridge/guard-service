---
'@rosen-chains/doge-rpc': patch
'@rosen-chains/bitcoin-runes-rpc': patch
'@rosen-chains/handshake-rpc': patch
'@rosen-chains/ergo-node-network': patch
'@rosen-chains/ergo-explorer-network': patch
'@rosen-chains/doge-esplora': patch
'@rosen-chains/doge-blockcypher': patch
'@rosen-chains/firo-electrumx': patch
---

- Fix scientific-notation conversion in `convertToSatoshis` / `convertDollarydoos` (`doge-rpc`, `bitcoin-runes-rpc`, `handshake-rpc`)
- Fix `getBoxesByTokenId` pagination slice end (`offset + limit`) in `ergo-node` and `ergo-explorer`
- Only return `-1` on JSON-RPC `-5` (tx not found) in `BitcoinRunesRpcNetwork.getTxConfirmation`, throwing `FailedError` on other RPC failures
- Verify exact input and output counts before matching a spent transaction in `getActualTxId` (`doge-esplora`, `doge-blockcypher`, `firo-electrumx`)
