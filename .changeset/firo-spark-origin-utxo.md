---
'@rosen-chains/firo': patch
---

Fix transaction generation for UTXOs created by Firo special transactions (e.g. Spark spends) by attaching `witnessUtxo` instead of `nonWitnessUtxo` to inputs that don't spend a signed transaction
