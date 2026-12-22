---
'@rosen-chains/firo-electrumx': patch
---

Treat an output of an unconfirmed transaction as unspent in `isBoxUnspentAndValid`, since it cannot be spent in a mined block yet
