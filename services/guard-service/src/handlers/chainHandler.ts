import { DatabaseAction } from 'src/db/databaseAction';

import { DefaultLogger } from '@rosen-bridge/abstract-logger';
import { chainDecoders, chainValidators } from '@rosen-bridge/address-codec';
import { AddressManager } from '@rosen-bridge/address-manager';
import {
  AbstractChain,
  PaymentTransaction,
} from '@rosen-chains/abstract-chain';
import { BINANCE_CHAIN, BinanceChain } from '@rosen-chains/binance';
import {
  AbstractBitcoinNetwork,
  BITCOIN_CHAIN,
  BitcoinChain,
} from '@rosen-chains/bitcoin';
import BitcoinEsploraNetwork from '@rosen-chains/bitcoin-esplora';
import {
  BitcoinRunesChain,
  AbstractBitcoinRunesNetwork,
  BITCOIN_RUNES_CHAIN,
} from '@rosen-chains/bitcoin-runes';
import { BitcoinRunesRpcNetwork } from '@rosen-chains/bitcoin-runes-rpc';
import {
  AbstractCardanoNetwork,
  CARDANO_CHAIN,
  CardanoChain,
} from '@rosen-chains/cardano';
import CardanoBlockFrostNetwork, {
  BLOCKFROST_NETWORK,
} from '@rosen-chains/cardano-blockfrost-network';
import CardanoKoiosNetwork, {
  KOIOS_NETWORK,
} from '@rosen-chains/cardano-koios-network';
import {
  AbstractDecredNetwork,
  DECRED_CHAIN,
  DecredChain,
} from '@rosen-chains/decred';
import { DecredDcrdataNetwork } from '@rosen-chains/decred-dcrdata';
import {
  AbstractDogeNetwork,
  DOGE_CHAIN,
  DogeChain,
  CombinedDogeNetwork,
} from '@rosen-chains/doge';
import { DogeBlockcypherNetwork } from '@rosen-chains/doge-blockcypher';
import { DogeEsploraNetwork } from '@rosen-chains/doge-esplora';
import { DogeRpcNetwork } from '@rosen-chains/doge-rpc';
import { AbstractErgoNetwork, ERGO_CHAIN, ErgoChain } from '@rosen-chains/ergo';
import ErgoExplorerNetwork, {
  EXPLORER_NETWORK,
} from '@rosen-chains/ergo-explorer-network';
import ErgoNodeNetwork, { NODE_NETWORK } from '@rosen-chains/ergo-node-network';
import { ETHEREUM_CHAIN, EthereumChain } from '@rosen-chains/ethereum';
import { AbstractEvmNetwork } from '@rosen-chains/evm';
import EvmRpcNetwork from '@rosen-chains/evm-rpc';
import { FIRO_CHAIN, FiroChain } from '@rosen-chains/firo';
import { FiroElectrumXNetwork } from '@rosen-chains/firo-electrumx';
import { HANDSHAKE_CHAIN, HandshakeChain } from '@rosen-chains/handshake';
import { HandshakeRpcNetwork } from '@rosen-chains/handshake-rpc';
import { RateLimitedAxiosConfig } from '@rosen-clients/rate-limited-axios';

import GuardsBinanceConfigs from '../configs/guardsBinanceConfigs';
import GuardsBitcoinConfigs from '../configs/guardsBitcoinConfigs';
import GuardsBitcoinRunesConfigs from '../configs/guardsBitcoinRunesConfigs';
import GuardsCardanoConfigs from '../configs/guardsCardanoConfigs';
import GuardsDecredConfigs from '../configs/guardsDecredConfigs';
import GuardsDogeConfigs from '../configs/guardsDogeConfigs';
import GuardsErgoConfigs from '../configs/guardsErgoConfigs';
import GuardsEthereumConfigs from '../configs/guardsEthereumConfigs';
import GuardsFiroConfigs from '../configs/guardsFiroConfigs';
import GuardsHandshakeConfigs from '../configs/guardsHandshakeConfigs';
import { dataSource } from '../db/dataSource';
import * as TransactionSerializer from '../transaction/transactionSerializer';
import { TransactionStatus } from '../utils/constants';
import MultiSigHandler from './multiSigHandler';
import { TokenHandler } from './tokenHandler';
import TssHandler from './tssHandler';

const logger = DefaultLogger.getInstance().child(import.meta.url);

class ChainHandler {
  private static instance: ChainHandler;
  private readonly ergoChain: ErgoChain;
  private readonly cardanoChain: CardanoChain;
  private readonly bitcoinChain: BitcoinChain;
  private readonly dogeChain: DogeChain;
  private readonly firoChain: FiroChain;
  private readonly handshakeChain: HandshakeChain;
  private readonly decredChain: DecredChain;
  private readonly ethereumChain: EthereumChain;
  private readonly binanceChain: BinanceChain;
  private readonly bitcoinRunesChain: BitcoinRunesChain;

  private constructor() {
    AddressManager.init(
      chainValidators,
      chainDecoders,
      DefaultLogger.getInstance().child('AddressManager'),
    );
    this.ergoChain = this.generateErgoChain();
    this.cardanoChain = this.generateCardanoChain();
    this.bitcoinChain = this.generateBitcoinChain();
    this.dogeChain = this.generateDogeChain();
    this.firoChain = this.generateFiroChain();
    this.handshakeChain = this.generateHandshakeChain();
    this.decredChain = this.generateDecredChain();
    this.ethereumChain = this.generateEthereumChain();
    this.binanceChain = this.generateBinanceChain();
    this.bitcoinRunesChain = this.generateBitcoinRunesChain();
    logger.info('ChainHandler instantiated');
  }

  /**
   * generates a ChainHandler object if it doesn't exist
   * @returns ChainHandler instance
   */
  public static getInstance = () => {
    if (!ChainHandler.instance) {
      logger.debug("ChainHandler instance didn't exist. Creating a new one");
      ChainHandler.instance = new ChainHandler();
    }
    return ChainHandler.instance;
  };

  /**
   * generates Ergo network and chain objects using configs
   * @returns ErgoChain object
   */
  private generateErgoChain = (): ErgoChain => {
    let network: AbstractErgoNetwork;
    switch (GuardsErgoConfigs.chainNetworkName) {
      case NODE_NETWORK:
        network = new ErgoNodeNetwork({
          nodeBaseUrl: GuardsErgoConfigs.node.url,
          logger: DefaultLogger.getInstance().child('nodeNetwork'),
        });
        break;
      case EXPLORER_NETWORK:
        network = new ErgoExplorerNetwork({
          explorerBaseUrl: GuardsErgoConfigs.explorer.url,
          logger: DefaultLogger.getInstance().child('explorerNetwork'),
        });
        break;
      default:
        throw Error(
          `No case is defined for network [${GuardsErgoConfigs.chainNetworkName}]`,
        );
    }
    const ergoSignMediator = {
      isInSign: MultiSigHandler.getInstance().getErgoMultiSig().isInSign,
      sign: MultiSigHandler.getInstance().getErgoMultiSig().sign,
    };
    return new ErgoChain(
      network,
      GuardsErgoConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      ergoSignMediator,
      DefaultLogger.getInstance().child('ergoChain'),
    );
  };

  /**
   * generates Cardano network and chain objects using configs
   * @returns CardanoChain object
   */
  private generateCardanoChain = (): CardanoChain => {
    let network: AbstractCardanoNetwork;
    switch (GuardsCardanoConfigs.chainNetworkName) {
      case KOIOS_NETWORK:
        network = new CardanoKoiosNetwork(
          GuardsCardanoConfigs.koios.url,
          GuardsCardanoConfigs.koios.authToken,
          DefaultLogger.getInstance().child('koiosNetwork'),
        );
        break;
      case BLOCKFROST_NETWORK:
        network = new CardanoBlockFrostNetwork(
          GuardsCardanoConfigs.blockfrost.projectId,
          GuardsCardanoConfigs.blockfrost.url,
          DefaultLogger.getInstance().child('blockFrostNetwork'),
        );
        break;
      default:
        throw Error(
          `No case is defined for network [${GuardsCardanoConfigs.chainNetworkName}]`,
        );
    }
    const chainCode = GuardsCardanoConfigs.tssChainCode;
    const cardanoSignMediator =
      TssHandler.getInstance().wrapEdwardSignMediator(chainCode);
    return new CardanoChain(
      network,
      GuardsCardanoConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      cardanoSignMediator,
      DefaultLogger.getInstance().child('cardanoChain'),
    );
  };

  /**
   * generates Bitcoin network and chain objects using configs
   * @returns BitcoinChain object
   */
  private generateBitcoinChain = (): BitcoinChain => {
    let network: AbstractBitcoinNetwork;
    switch (GuardsBitcoinConfigs.chainNetworkName) {
      case 'esplora':
        network = new BitcoinEsploraNetwork(
          GuardsBitcoinConfigs.esplora.url,
          DefaultLogger.getInstance().child('esploraNetwork'),
        );
        break;
      default:
        throw Error(
          `No case is defined for network [${GuardsBitcoinConfigs.chainNetworkName}]`,
        );
    }
    const chainCode = GuardsBitcoinConfigs.tssChainCode;
    const derivationPath = GuardsBitcoinConfigs.derivationPath;
    const bitcoinSignMediator = TssHandler.getInstance().wrapCurveSignMediator(
      chainCode,
      derivationPath,
    );
    return new BitcoinChain(
      network,
      GuardsBitcoinConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      bitcoinSignMediator,
      DefaultLogger.getInstance().child('bitcoinChain'),
    );
  };

  /**
   * gets a saved transaction from the database by its id
   * @param txId the transaction id (unsigned hash)
   * @returns the saved PaymentTransaction, or undefined if not found
   */
  private getSavedTransactionById = async (
    txId: string,
  ): Promise<PaymentTransaction | undefined> => {
    const tx = await DatabaseAction.getInstance().getTxById(txId);
    if (tx === null) return undefined;
    return TransactionSerializer.fromJson(tx.txJson, this.getChain);
  };

  /**
   * gets an active (non-invalid) saved Decred transaction from the database by its id
   * @param txId the transaction id
   * @returns the saved PaymentTransaction, or undefined if missing, non-Decred, or invalidated
   */
  private getActiveSavedDecredTransactionById = async (
    txId: string,
  ): Promise<PaymentTransaction | undefined> => {
    const tx = await DatabaseAction.getInstance().getTxById(txId);
    if (
      tx === null ||
      tx.chain !== DECRED_CHAIN ||
      tx.status === TransactionStatus.invalid
    )
      return undefined;
    return TransactionSerializer.fromJson(tx.txJson, this.getChain);
  };

  /**
   * generates Doge network and chain objects using configs
   * @returns DogeChain object
   */
  private generateDogeChain = (): DogeChain => {
    let network: AbstractDogeNetwork;
    switch (GuardsDogeConfigs.chainNetworkName) {
      case 'esplora':
        network = new DogeEsploraNetwork(
          GuardsDogeConfigs.esplora.url,
          DefaultLogger.getInstance().child('dogeEsploraNetwork'),
        );
        break;
      case 'rpc-blockcypher': {
        const rpc = new DogeRpcNetwork(
          GuardsDogeConfigs.rpc.url,
          DefaultLogger.getInstance().child('dogeRpcNetwork'),
          {
            username: GuardsDogeConfigs.rpc.username,
            password: GuardsDogeConfigs.rpc.password,
            apiKey: GuardsDogeConfigs.rpc.apiKey,
          },
        );
        const blockcypher = new DogeBlockcypherNetwork(
          GuardsDogeConfigs.blockcypher.url,
          DefaultLogger.getInstance().child('blockcypherNetwork'),
        );
        network = new CombinedDogeNetwork([rpc, blockcypher]);
        if (GuardsDogeConfigs.blockcypher.rps !== undefined)
          RateLimitedAxiosConfig.addRule(
            GuardsDogeConfigs.blockcypher.url,
            GuardsDogeConfigs.blockcypher.rps,
            1,
            GuardsDogeConfigs.blockcypher.timeout,
          );
        if (GuardsDogeConfigs.rpc.rps !== undefined)
          RateLimitedAxiosConfig.addRule(
            GuardsDogeConfigs.rpc.url,
            GuardsDogeConfigs.rpc.rps,
            1,
            GuardsDogeConfigs.rpc.timeout,
          );
        break;
      }
      default:
        throw Error(
          `No case is defined for network [${GuardsDogeConfigs.chainNetworkName}]`,
        );
    }
    const chainCode = GuardsDogeConfigs.tssChainCode;
    const derivationPath = GuardsDogeConfigs.derivationPath;
    const dogeSignMediator = TssHandler.getInstance().wrapCurveSignMediator(
      chainCode,
      derivationPath,
    );
    return new DogeChain(
      network,
      GuardsDogeConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      dogeSignMediator,
      this.getSavedTransactionById,
      DefaultLogger.getInstance().child('dogeChain'),
    );
  };

  /**
   * generates Firo network and chain objects using configs
   * @returns FiroChain object
   */
  private generateFiroChain = (): FiroChain => {
    const network = new FiroElectrumXNetwork(
      GuardsFiroConfigs.electrumx.host,
      GuardsFiroConfigs.electrumx.port,
      GuardsFiroConfigs.electrumx.reconnectDelay,
      GuardsFiroConfigs.electrumx.timeout,
      GuardsFiroConfigs.electrumx.useTls,
      DefaultLogger.getInstance().child('firoElectrumXNetwork'),
    );
    const chainCode = GuardsFiroConfigs.tssChainCode;
    const derivationPath = GuardsFiroConfigs.derivationPath;
    const firoSignMediator = TssHandler.getInstance().wrapCurveSignMediator(
      chainCode,
      derivationPath,
    );
    return new FiroChain(
      network,
      GuardsFiroConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      firoSignMediator,
      this.getSavedTransactionById,
      DefaultLogger.getInstance().child('firoChain'),
    );
  };

  /**
   * generates Handshake network and chain objects using configs
   * @returns HandshakeChain object
   */
  private generateHandshakeChain = (): HandshakeChain => {
    const network = new HandshakeRpcNetwork(
      GuardsHandshakeConfigs.rpc.url,
      DefaultLogger.getInstance().child('handshakeRpcNetwork'),
      {
        username: GuardsHandshakeConfigs.rpc.username,
        password: GuardsHandshakeConfigs.rpc.password,
        apiKey: GuardsHandshakeConfigs.rpc.apiKey,
      },
    );
    if (GuardsHandshakeConfigs.rpc.rps !== undefined)
      RateLimitedAxiosConfig.addRule(
        GuardsHandshakeConfigs.rpc.url,
        GuardsHandshakeConfigs.rpc.rps,
        1,
        GuardsHandshakeConfigs.rpc.timeout,
      );
    const chainCode = GuardsHandshakeConfigs.tssChainCode;
    const derivationPath = GuardsHandshakeConfigs.derivationPath;
    const handshakeSignMediator =
      TssHandler.getInstance().wrapCurveSignMediator(chainCode, derivationPath);
    return new HandshakeChain(
      network,
      GuardsHandshakeConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      handshakeSignMediator,
      DefaultLogger.getInstance().child('handshakeChain'),
    );
  };

  /**
   * generates Decred network and chain objects using configs
   * @returns DecredChain object
   */
  private generateDecredChain = (): DecredChain => {
    let network: AbstractDecredNetwork;
    switch (GuardsDecredConfigs.chainNetworkName) {
      case 'dcrdata':
        network = new DecredDcrdataNetwork(
          GuardsDecredConfigs.dcrdata.url,
          DefaultLogger.getInstance().child('decredDcrdataNetwork'),
          this.getActiveSavedDecredTransactionById,
          GuardsDecredConfigs.dcrdata.timeout * 1000,
        );
        if (
          GuardsDecredConfigs.dcrdata.rps !== undefined &&
          GuardsDecredConfigs.dcrdata.rps > 0
        )
          RateLimitedAxiosConfig.addRule(
            GuardsDecredConfigs.dcrdata.url,
            GuardsDecredConfigs.dcrdata.rps,
            1,
            GuardsDecredConfigs.dcrdata.timeout,
          );
        break;
      default:
        throw Error(
          `No case is defined for network [${GuardsDecredConfigs.chainNetworkName}]`,
        );
    }
    const chainCode = GuardsDecredConfigs.tssChainCode;
    const derivationPath = GuardsDecredConfigs.derivationPath;
    const decredSignMediator = TssHandler.getInstance().wrapCurveSignMediator(
      chainCode,
      derivationPath,
    );
    return new DecredChain(
      network,
      GuardsDecredConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      decredSignMediator,
      DefaultLogger.getInstance().child('decredChain'),
    );
  };

  /**
   * generates Ethereum network and chain objects using configs
   * @returns EthereumChain object
   */
  private generateEthereumChain = (): EthereumChain => {
    let network: AbstractEvmNetwork;
    switch (GuardsEthereumConfigs.chainNetworkName) {
      case 'rpc':
        network = new EvmRpcNetwork(
          ETHEREUM_CHAIN,
          GuardsEthereumConfigs.rpc.url,
          GuardsEthereumConfigs.ethereumContractConfig.addresses.lock,
          GuardsEthereumConfigs.rpc.authToken,
          DefaultLogger.getInstance().child('ethereumRpcNetwork'),
        );
        break;
      default:
        throw Error(
          `No case is defined for network [${GuardsEthereumConfigs.chainNetworkName}]`,
        );
    }
    const chainCode = GuardsEthereumConfigs.tssChainCode;
    const derivationPath = GuardsEthereumConfigs.derivationPath;
    const ethereumSignMediator = TssHandler.getInstance().wrapCurveSignMediator(
      chainCode,
      derivationPath,
    );
    return new EthereumChain(
      network,
      GuardsEthereumConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      ethereumSignMediator,
      dataSource,
      DefaultLogger.getInstance().child('ethereumChain'),
    );
  };

  /**
   * generates Binance network and chain objects using configs
   * @returns BinanceChain object
   */
  private generateBinanceChain = (): BinanceChain => {
    let network: AbstractEvmNetwork;
    switch (GuardsBinanceConfigs.chainNetworkName) {
      case 'rpc':
        network = new EvmRpcNetwork(
          BINANCE_CHAIN,
          GuardsBinanceConfigs.rpc.url,
          GuardsBinanceConfigs.binanceContractConfig.addresses.lock,
          GuardsBinanceConfigs.rpc.authToken,
          DefaultLogger.getInstance().child('binanceRpcNetwork'),
        );
        break;
      default:
        throw Error(
          `No case is defined for network [${GuardsBinanceConfigs.chainNetworkName}]`,
        );
    }
    const chainCode = GuardsBinanceConfigs.tssChainCode;
    const derivationPath = GuardsBinanceConfigs.derivationPath;
    const binanceSignMediator = TssHandler.getInstance().wrapCurveSignMediator(
      chainCode,
      derivationPath,
    );
    return new BinanceChain(
      network,
      GuardsBinanceConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      binanceSignMediator,
      dataSource,
      DefaultLogger.getInstance().child('binanceChain'),
    );
  };

  /**
   * generates BitcoinRunes network and chain objects using configs
   * @returns BitcoinRunesChain object
   */
  private generateBitcoinRunesChain = (): BitcoinRunesChain => {
    let network: AbstractBitcoinRunesNetwork;
    switch (GuardsBitcoinRunesConfigs.chainNetworkName) {
      case 'rpc': {
        network = new BitcoinRunesRpcNetwork(
          {
            url: GuardsBitcoinRunesConfigs.rpc.url,
            rpcUsername: GuardsBitcoinRunesConfigs.rpc.username,
            rpcPassword: GuardsBitcoinRunesConfigs.rpc.password,
            rpcApiKey: GuardsBitcoinRunesConfigs.rpc.apiKey,
          },
          {
            url: GuardsBitcoinRunesConfigs.unisat.url,
            unisatApiKey: GuardsBitcoinRunesConfigs.unisat.apiKey,
          },
          DefaultLogger.getInstance().child('bitcoinRunesRpcNetwork'),
        );
        if (GuardsBitcoinRunesConfigs.rpc.rps !== undefined)
          RateLimitedAxiosConfig.addRule(
            GuardsBitcoinRunesConfigs.rpc.url,
            GuardsBitcoinRunesConfigs.rpc.rps,
            1,
            GuardsBitcoinRunesConfigs.rpc.timeout,
          );
        if (GuardsBitcoinRunesConfigs.unisat.rps !== undefined)
          RateLimitedAxiosConfig.addRule(
            GuardsBitcoinRunesConfigs.unisat.url,
            GuardsBitcoinRunesConfigs.unisat.rps,
            1,
            GuardsBitcoinRunesConfigs.unisat.timeout,
          );
        break;
      }
      default:
        throw Error(
          `No case is defined for network [${GuardsBitcoinRunesConfigs.chainNetworkName}]`,
        );
    }
    const chainCode = GuardsBitcoinRunesConfigs.tssChainCode;
    const derivationPath = GuardsBitcoinRunesConfigs.derivationPath;
    const bitcoinRunesSignMediator =
      TssHandler.getInstance().wrapCurveSignMediator(chainCode, derivationPath);
    return new BitcoinRunesChain(
      network,
      GuardsBitcoinRunesConfigs.chainConfigs,
      TokenHandler.getInstance().getTokenMap(),
      bitcoinRunesSignMediator,
      DefaultLogger.getInstance().child('bitcoinRunesChain'),
    );
  };

  /**
   * gets chain object by name
   * @param chain chain name
   * @returns chain object
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getChain = (chain: string): AbstractChain<any> => {
    switch (chain) {
      case ERGO_CHAIN:
        return this.ergoChain;
      case CARDANO_CHAIN:
        return this.cardanoChain;
      case BITCOIN_CHAIN:
        return this.bitcoinChain;
      case DOGE_CHAIN:
        return this.dogeChain;
      case FIRO_CHAIN:
        return this.firoChain;
      case HANDSHAKE_CHAIN:
        return this.handshakeChain;
      case DECRED_CHAIN:
        return this.decredChain;
      case ETHEREUM_CHAIN:
        return this.ethereumChain;
      case BINANCE_CHAIN:
        return this.binanceChain;
      case BITCOIN_RUNES_CHAIN:
        return this.bitcoinRunesChain;
      default:
        throw Error(`Chain [${chain}] is not implemented`);
    }
  };

  /**
   * gets ergo chain object
   * @returns chain object
   */
  getErgoChain = (): ErgoChain => {
    return this.ergoChain;
  };
}

export default ChainHandler;
