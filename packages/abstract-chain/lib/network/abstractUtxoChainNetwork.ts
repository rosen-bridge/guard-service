import { BoxStatus } from '../types';
import AbstractChainNetwork from './abstractChainNetwork';

abstract class AbstractUtxoChainNetwork<
  TxType,
  BoxType,
> extends AbstractChainNetwork<TxType> {
  /**
   * gets confirmed and unspent boxes of an address
   * @param address the address
   * @returns list of boxes
   */
  abstract getAddressBoxes: (
    address: string,
    offset: number,
    limit: number,
  ) => Promise<Array<BoxType>>;

  /**
   * gets the status of a box
   * - should throw if the status cannot be determined (e.g. API failure)
   * @param boxId the box id
   * @returns the box status
   */
  abstract getBoxStatus: (boxId: string) => Promise<BoxStatus>;
}

export default AbstractUtxoChainNetwork;
