---
'@rosen-chains/evm': patch
'@rosen-chains/evm-rpc': patch
'@rosen-chains/evm-op-stack-rpc': patch
---

- Include native-token payout amounts in `EvmChain.generateMultipleTransactions` balance pre-checks (`orderRequiredAssets`)
- Await `provider.getBlockNumber()` inside `EvmRpcNetwork.getHeight` so RPC rejections are wrapped in `UnexpectedApiError`
- Forward `transaction.value` to `provider.estimateGas` in `EvmRpcNetwork.getGasRequired` and `EvmOpStackRpcNetwork.estimateL2Gas`
