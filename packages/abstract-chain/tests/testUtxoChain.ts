import { AbstractUtxoChain } from '../lib';
import TestRosenDataExtractor from './extractor/testRosenDataExtractor';

class TestUtxoChain extends AbstractUtxoChain<string, string> {
  NATIVE_TOKEN_ID = 'test-utxo-native-token';
  CHAIN = 'test-utxo';
  protected extractor = new TestRosenDataExtractor();

  notImplemented = () => {
    throw Error('Not implemented');
  };

  protected boxSelection = {
    selectCoveringBoxes: this.notImplemented,
  } as never;
  generateMultipleTransactions = this.notImplemented;
  getTransactionAssets = this.notImplemented;
  extractTransactionOrder = this.notImplemented;
  verifyTransactionFee = this.notImplemented;
  verifyTransactionExtraConditions = async () => this.notImplemented();
  isTxValid = this.notImplemented;
  signTransaction = this.notImplemented;
  isTransactionInSign = this.notImplemented;
  submitTransaction = this.notImplemented;
  isTxInMempool = this.notImplemented;
  getMempoolBoxMapping = this.notImplemented;
  getMinimumNativeToken = this.notImplemented;
  PaymentTransactionFromJson = this.notImplemented;
  rawTxToPaymentTransaction = this.notImplemented;
  verifyPaymentTransaction = this.notImplemented;
  getActualTxId = this.notImplemented;

  serializeTx = (tx: string) => tx;

  callCheckInputsValidity = async (txId: string, boxIds: Array<string>) =>
    this.checkInputsValidity(txId, boxIds);
}

export default TestUtxoChain;
