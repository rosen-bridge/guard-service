import { AbstractUtxoChainNetwork, BoxStatus } from '../../lib';
import TestRosenDataExtractor from '../extractor/testRosenDataExtractor';

class TestUtxoChainNetwork extends AbstractUtxoChainNetwork<string, string> {
  extractor = new TestRosenDataExtractor();

  notImplemented = () => {
    throw Error('Not implemented');
  };

  getHeight = this.notImplemented;
  getAddressAssets = this.notImplemented;
  getTransaction = this.notImplemented;
  getBlockTransactionIds = this.notImplemented;
  getBlockInfo = this.notImplemented;
  submitTransaction = this.notImplemented;
  getMempoolTransactions = this.notImplemented;
  getTokenDetail = this.notImplemented;
  getTxConfirmation = this.notImplemented;
  getAddressBoxes = this.notImplemented;

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  getBoxStatus = (boxId: string): Promise<BoxStatus> => {
    throw Error('Not mocked');
  };
}

export default TestUtxoChainNetwork;
