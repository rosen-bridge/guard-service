---
'@rosen-chains/evm-rpc': patch
---

Await `provider.getBlockNumber()` in `EvmRpcNetwork.getHeight` so RPC rejections are wrapped in `UnexpectedApiError`
