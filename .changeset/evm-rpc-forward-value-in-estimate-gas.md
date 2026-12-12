---
'@rosen-chains/evm-rpc': patch
'@rosen-chains/evm-op-stack-rpc': patch
---

Forward `transaction.value` to `provider.estimateGas` in `EvmRpcNetwork.getGasRequired` and `EvmOpStackRpcNetwork.estimateL2Gas`
