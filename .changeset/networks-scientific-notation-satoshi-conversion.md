---
'@rosen-chains/doge-rpc': patch
'@rosen-chains/bitcoin-runes-rpc': patch
'@rosen-chains/handshake-rpc': patch
---

Expand scientific-notation numbers via pure decimal-string manipulation with exact truncation in `convertToSatoshis` (`doge-rpc`, `bitcoin-runes-rpc`) and `convertDollarydoos` (`handshake-rpc`), avoiding `BigInt` `SyntaxError` on scientific notation and floating-point `toFixed` rounding drift
