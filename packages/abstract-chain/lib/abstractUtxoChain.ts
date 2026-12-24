import { AbstractBoxSelection } from '@rosen-bridge/abstract-box-selection';

import AbstractChain from './abstractChain';
import AbstractUtxoChainNetwork from './network/abstractUtxoChainNetwork';
import { BoxStatus, ValidityStatus } from './types';

abstract class AbstractUtxoChain<
  TxType,
  BoxType,
> extends AbstractChain<TxType> {
  declare network: AbstractUtxoChainNetwork<TxType, BoxType>;
  protected abstract boxSelection: AbstractBoxSelection<BoxType>;

  /**
   * generates mapping from input box id to serialized string of output box (filtered by address, containing the token)
   * @param address the address
   * @param tokenId the token id
   * @returns a Map from input box id to serialized string of output box
   */
  abstract getMempoolBoxMapping: (
    address: string,
    tokenId?: string,
  ) => Promise<Map<string, BoxType | undefined>>;

  /**
   * checks if inputs of a transaction can still be spent
   * - a spent or invalid input makes the transaction invalid
   * - an input that is not found does NOT make the transaction invalid, since
   *   it may appear later
   * @param txId the transaction id
   * @param boxIds ids of the transaction input boxes
   * @returns the validity status of the transaction regarding its inputs
   */
  protected checkInputsValidity = async (
    txId: string,
    boxIds: Array<string>,
  ): Promise<ValidityStatus> => {
    for (let i = 0; i < boxIds.length; i++) {
      const boxStatus = await this.network.getBoxStatus(boxIds[i]);
      if (boxStatus === BoxStatus.Spent || boxStatus === BoxStatus.Invalid) {
        this.logger.info(
          `Tx [${txId}] is invalid: input box [${boxIds[i]}] at index [${i}] is [${boxStatus}]`,
        );
        return {
          isValid: false,
          details: {
            reason: `input [${i}] is [${boxStatus}]`,
            unexpected: false,
          },
        };
      }
      if (boxStatus === BoxStatus.NotFound) {
        this.logger.warn(
          `Input box [${boxIds[i]}] at index [${i}] of tx [${txId}] is not found`,
        );
      }
    }
    return {
      isValid: true,
      details: undefined,
    };
  };
}

export default AbstractUtxoChain;
