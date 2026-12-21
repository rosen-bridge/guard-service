---
'@rosen-chains/firo-electrumx': patch
---

Pass `include_mempool = false` to `blockchain.scripthash.listunspent` in `getAddressBoxes` and `isBoxUnspentAndValid`, so both consider mined blocks only. Requires an ElectrumX server that supports this argument
