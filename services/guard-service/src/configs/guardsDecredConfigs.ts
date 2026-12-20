import config from 'config';

import { DECRED_CHAIN, DecredConfigs } from '@rosen-chains/decred';

import { getChainNetworkName, getConfigIntKeyOrDefault } from './configs';
import { rosenConfig } from './rosenConfig';

const parseDecredDcrdataRps = (): number => {
  const rps = getConfigIntKeyOrDefault('decred.dcrdata.rps', 10);
  if (rps < 0) {
    throw Error(`Invalid value ${rps} for decred.dcrdata.rps`);
  }
  return rps;
};

class GuardsDecredConfigs {
  // service configs
  static chainNetworkName = getChainNetworkName('decred.chainNetwork', [
    'dcrdata',
  ]);
  static dcrdata = {
    url: config.get<string>('decred.dcrdata.url'),
    timeout: config.get<number>('decred.dcrdata.timeout'), // seconds
    rps: parseDecredDcrdataRps(),
  };

  // value configs
  static txFeeSlippage = config.get<number>('decred.txFeeSlippage');

  // confirmation configs
  static observationConfirmation = getConfigIntKeyOrDefault(
    'decred.confirmation.observation',
    2,
  );
  static paymentConfirmation = getConfigIntKeyOrDefault(
    'decred.confirmation.payment',
    2,
  );
  static coldTxConfirmation = getConfigIntKeyOrDefault(
    'decred.confirmation.cold',
    2,
  );
  static manualTxConfirmation = getConfigIntKeyOrDefault(
    'decred.confirmation.manual',
    2,
  );
  static arbitraryTxConfirmation = getConfigIntKeyOrDefault(
    'decred.confirmation.arbitrary',
    2,
  );

  // the decred-related contract, addresses and tokens in rosen bridge
  static decredContractConfig = rosenConfig.contractReader(DECRED_CHAIN);

  // decred addresses
  static aggregatedPublicKey = config.get<string>('decred.bankPublicKey');

  // tss related configs
  static tssChainCode = config.get<string>('decred.tssChainCode');
  static derivationPath = config.get<number[]>('decred.derivationPath');

  // DecredChain required configs
  static chainConfigs: DecredConfigs = {
    fee: 0n, // fee config is not used in Decred
    confirmations: {
      observation: this.observationConfirmation,
      payment: this.paymentConfirmation,
      cold: this.coldTxConfirmation,
      manual: this.manualTxConfirmation,
      arbitrary: this.arbitraryTxConfirmation,
    },
    addresses: {
      lock: this.decredContractConfig.addresses.lock,
      cold: this.decredContractConfig.addresses.cold,
      permit: this.decredContractConfig.addresses.WatcherPermit,
      fraud: this.decredContractConfig.addresses.Fraud,
    },
    rwtId: this.decredContractConfig.tokens.RWTId,
    aggregatedPublicKey: this.aggregatedPublicKey,
    txFeeSlippage: this.txFeeSlippage,
  };
}

export default GuardsDecredConfigs;
