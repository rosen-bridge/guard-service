---
'@rosen-chains/bitcoin-runes-rpc': patch
---

Throw `FailedError` on non-`-5` JSON-RPC errors in `BitcoinRunesRpcNetwork.getTxConfirmation` (both response-body and HTTP error paths) while continuing to return `-1` for JSON-RPC `-5` (no such mempool or blockchain transaction), null result without error, and unconfirmed transactions lacking `confirmations`
