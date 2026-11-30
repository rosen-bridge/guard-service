---
'@rosen-chains/firo': patch
---

Verify each input's value and lock script against its `nonWitnessUtxo`, or its `witnessUtxo` and the network, in `verifyPaymentTransaction`, rejecting an unparsable `nonWitnessUtxo` or a missing parent output
