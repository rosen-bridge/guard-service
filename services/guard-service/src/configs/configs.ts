import config from 'config';
import { cloneDeep } from 'lodash-es';

import { ECDSA } from '@rosen-bridge/encryption';
import { TransportOptions } from '@rosen-bridge/winston-logger';

import {
  ColdStorageMultipliersConfig,
  ColdStorageThresholdOverrideConfig,
  ColdStorageThresholds,
  Threshold,
} from '../coldStorage/types';
import { BalanceHandlerConfig } from '../types/config';
import { ConfigError } from '../utils/errors';
import Utils from '../utils/utils';

/**
 * reads a numerical config, set default value if it does not exits
 * @param key
 * @param defaultValue
 */
const getConfigIntKeyOrDefault = (key: string, defaultValue: number) => {
  if (config.has(key)) {
    const val: string = config.get(key);
    if (val !== undefined) {
      const valNum = parseInt(val);
      if (isNaN(valNum)) {
        throw Error(`Invalid value ${val} for ${key}`);
      }
      return valNum;
    }
  }
  return defaultValue;
};

/**
 * reads chain network config, throws error if it is not supported
 * @param key
 * @param supportedNetworks
 */
const getChainNetworkName = (key: string, supportedNetworks: string[]) => {
  const network: string = config.get(key);
  if (network && supportedNetworks.includes(network)) return network;
  throw Error(`chain network [${network}] is not supported.`);
};

/**
 * reads an optional config, returns default value if it does not exits
 * @param key
 * @param defaultValue
 */
const getOptionalConfig = <T>(key: string, defaultValue: T) => {
  if (config.has(key)) {
    return config.get<T>(key);
  }
  return defaultValue;
};

/**
 * parses a positive integer from config value
 * @param path config path (used in error message)
 * @param value
 */
const parsePositiveBigInt = (
  path: string,
  value: number | undefined,
): bigint => {
  let parsed: bigint;
  try {
    parsed = BigInt(String(value));
  } catch {
    throw new ConfigError(path, value);
  }
  if (parsed <= 0n) throw new ConfigError(path, value);
  return parsed;
};

/**
 * parses and validates `low` and `high` cold storage multipliers (0 < low < high)
 * @param path config path (used in error message)
 * @param value
 */
const parseColdStorageMultipliers = (
  path: string,
  value: Partial<ColdStorageMultipliersConfig>,
): Threshold => {
  const low = parsePositiveBigInt(`${path}.low`, value.low);
  const high = parsePositiveBigInt(`${path}.high`, value.high);
  if (low >= high) throw new ConfigError(path, value);
  return { low, high };
};

class Configs {
  // express config
  static apiPort = getConfigIntKeyOrDefault('api.port', 8080);
  static apiHost = getOptionalConfig<string>('api.host', 'localhost');

  static publicStatusBaseUrl = config.get<string>('publicStatus.baseUrl');

  private static getAllowedOrigins = () => {
    const allowedOrigins = config.get<Array<string>>('api.allowedOrigins');
    if (
      !Array.isArray(allowedOrigins) ||
      allowedOrigins.some((origin) => typeof origin !== 'string')
    ) {
      throw new Error('ImproperlyConfigured. Api allowed origins is invalid.');
    }
    if (allowedOrigins.find((origin) => origin === '*')) {
      console.warn(
        'An allowed origin header with value "*" will cause all origins to be able to request this service, which may cause security issues',
      );
    }
    return allowedOrigins;
  };
  static apiAllowedOrigins = Configs.getAllowedOrigins();

  static apiKeyHash = config.get<string>('api.apiKeyHash');

  static apiBodyLimit =
    getConfigIntKeyOrDefault('api.jsonBodyLimit', 50) * 1024 * 1024; // value in MB
  static apiMaxRequestsPerMinute = getConfigIntKeyOrDefault(
    'api.maxRequestsPerMinute',
    100_000,
  );
  static isManualTxRequestActive = getOptionalConfig<boolean>(
    'api.isManualTxRequestActive',
    false,
  );
  static isArbitraryOrderRequestActive = getOptionalConfig<boolean>(
    'api.isArbitraryOrderRequestActive',
    false,
  );

  static apiMaxRequestsPerMinutePostRoutes = getConfigIntKeyOrDefault(
    'api.maxRequestsPerMinutePostRoutes',
    10,
  );

  // config of API's route
  static MAX_LENGTH_CHANNEL_SIZE = 200;

  // tss configs
  static tssExecutionPath = config.get<string>('tss.path');
  static tssConfigPath = config.get<string>('tss.configPath');
  static tssUrl = config.get<string>('tss.url');
  static tssPort = config.get<string>('tss.port');
  static tssBaseCallBackUrl = `http://${this.apiHost}:${this.apiPort}/tss/sign`;
  static tssParallelSignCount = config.get<number>('tss.parallelSign');
  static tssKeys = {
    encryptor: new ECDSA(config.get<string>('tss.secret')),
    pubs: config.get<
      Array<{
        curvePub: string;
        curveShareId: string;
        edwardShareId: string;
      }>
    >('tss.pubs'),
  };
  static curveSignTimeout = getConfigIntKeyOrDefault(
    'tss.curveSignTimeout',
    10 * 60,
  ); // seconds
  static edwardSignTimeout = getConfigIntKeyOrDefault(
    'tss.edwardSignTimeout',
    10 * 60,
  ); // seconds
  static signCacheTtl = getConfigIntKeyOrDefault(
    'tss.signCacheTtl',
    24 * 60 * 60,
  ); // seconds

  // event synchronization
  static parallelSyncLimit = getConfigIntKeyOrDefault(
    'eventSync.parallelSyncLimit',
    3,
  );
  static parallelRequestCount = getConfigIntKeyOrDefault(
    'eventSync.parallelRequestCount',
    3,
  );
  static eventSyncTimeout = getConfigIntKeyOrDefault('eventSync.timeout', 3600);
  static eventSyncInterval = getConfigIntKeyOrDefault('eventSync.interval', 60);

  // event reprocess
  static eventReprocessCooldown = getConfigIntKeyOrDefault(
    'eventReprocessCooldown',
    43200,
  );

  // scanners
  static scannersBlockCleanup = {
    isActiveForErgoChain: getOptionalConfig<boolean>(
      'scanners.blockCleanup.isActiveForErgoChain',
      false,
    ),
    isActiveForNonErgoChains: getOptionalConfig<boolean>(
      'scanners.blockCleanup.isActiveForNonErgoChains',
      true,
    ),
  };

  // extractors
  static initializeEventTriggers = getOptionalConfig<boolean>(
    'extractors.initializeEventTriggers',
    false,
  );
  static initializeCommitments = getOptionalConfig<boolean>(
    'extractors.initializeCommitments',
    false,
  );

  // guards configs
  static guardMnemonic = config.get<string>('guard.mnemonic');
  static guardSecretHex = Utils.convertMnemonicToSecretKey(this.guardMnemonic);
  static guardSecretEcdsa = new ECDSA(this.guardSecretHex);
  static guardConfigUpdateInterval = getConfigIntKeyOrDefault(
    'guard.configUpdateInterval',
    180,
  );

  static contractsPath = config.get<string>('contractsPath');

  static tokensPath = config.get<string>('tokensPath');

  // cold storage configs
  static coldStorageMaxNativeTransfer: Record<string, bigint> =
    Object.fromEntries(
      Object.entries(
        getOptionalConfig<Record<string, number | string>>(
          'coldStorage.maxNativeTransfer',
          {},
        ),
      ).map(([chain, value]) => {
        const path = `coldStorage.maxNativeTransfer.${chain}`;
        try {
          return [chain, BigInt(String(value))];
        } catch {
          throw new ConfigError(path, value);
        }
      }),
    );

  static coldStorageThresholds: ColdStorageThresholds = (() => {
    const defaultMultipliers = config.get<ColdStorageMultipliersConfig>(
      'coldStorage.thresholds.default',
    );
    const overrides = getOptionalConfig<ColdStorageThresholdOverrideConfig[]>(
      'coldStorage.thresholds.overrides',
      [],
    );
    const result: ColdStorageThresholds = {
      default: parseColdStorageMultipliers(
        'coldStorage.thresholds.default',
        defaultMultipliers,
      ),
      overrides: {},
      disabledTokens: [],
    };
    overrides.forEach((override, index) => {
      if (override.enabled === false)
        result.disabledTokens.push(override.tokenId);
      else
        result.overrides[override.tokenId] = parseColdStorageMultipliers(
          `coldStorage.thresholds.overrides.${index}`,
          override,
        );
    });
    return result;
  })();

  // timeout configs
  static eventTimeout = getConfigIntKeyOrDefault('eventTimeout', 24 * 60 * 60); // seconds
  static orderTimeout = getConfigIntKeyOrDefault('orderTimeout', 48 * 60 * 60); // seconds

  static defaultRequestTimeout = getConfigIntKeyOrDefault(
    'defaultRequestTimeout',
    60,
  ); // seconds

  // jobs configs
  static scannedEventProcessorInterval = 120; // seconds, 2 minutes
  static txProcessorInterval = getConfigIntKeyOrDefault(
    'intervals.txProcessorInterval',
    180,
  ); // seconds
  static agreementQueueInterval = 5; // seconds
  static txResendInterval = 25; // seconds
  static approvalResendDelay = 5; // seconds
  static multiSigCleanUpInterval = 120; // seconds
  static multiSigHandleTurnInterval = 30; // seconds
  static tssInstanceRestartGap = 5; // seconds
  static tssUpdateInterval = 10; // seconds
  static detectionUpdateInterval = 10; // seconds
  static timeoutProcessorInterval = getConfigIntKeyOrDefault(
    'intervals.timeoutProcessorInterval',
    3600,
  ); // seconds
  static requeueWaitingEventsInterval = getConfigIntKeyOrDefault(
    'intervals.requeueWaitingEventsInterval',
    43200,
  ); // seconds
  static minimumFeeUpdateInterval = getConfigIntKeyOrDefault(
    'intervals.minimumFeeUpdateInterval',
    300,
  ); // seconds

  // logs configs
  static logs;
  static {
    const logs = config.get<TransportOptions[]>('logs');
    const clonedLogs = cloneDeep(logs);
    const wrongLogTypeIndex = clonedLogs.findIndex((log) => {
      const logTypeValidation = ['console', 'file', 'loki'].includes(log.type);
      let loggerChecks = true;
      if (log.type === 'loki') {
        const overrideLokiBasicAuth = getOptionalConfig(
          'overrideLokiBasicAuth',
          '',
        );
        if (overrideLokiBasicAuth !== '') log.basicAuth = overrideLokiBasicAuth;
        loggerChecks =
          log.host != undefined &&
          typeof log.host === 'string' &&
          log.level != undefined &&
          typeof log.level === 'string' &&
          (log.serviceName ? typeof log.serviceName === 'string' : true) &&
          (log.basicAuth ? typeof log.basicAuth === 'string' : true);
      } else if (log.type === 'file') {
        loggerChecks =
          log.path != undefined &&
          typeof log.path === 'string' &&
          log.level != undefined &&
          typeof log.level === 'string' &&
          log.maxSize != undefined &&
          typeof log.maxSize === 'string' &&
          log.maxFiles != undefined &&
          typeof log.maxFiles === 'string' &&
          (log.format ? typeof log.format === 'string' : true) &&
          (log.createSymlink ? typeof log.createSymlink === 'boolean' : true) &&
          (log.symlinkName ? typeof log.symlinkName === 'string' : true) &&
          (log.serviceName ? typeof log.serviceName === 'string' : true);
      }
      return !(loggerChecks && logTypeValidation);
    });
    if (wrongLogTypeIndex >= 0) {
      throw new ConfigError(
        `logs[${wrongLogTypeIndex}]`,
        logs[wrongLogTypeIndex],
      );
    }
    this.logs = clonedLogs;
  }

  // Database Configs
  static dbType = getOptionalConfig('database.type', '');
  static dbPath = getOptionalConfig('database.path', '');
  static dbHost = getOptionalConfig('database.host', '');
  static dbPort = getOptionalConfig('database.port', 5432);
  static dbUser = getOptionalConfig('database.user', '');
  static dbPassword = getOptionalConfig('database.password', '');
  static dbName = getOptionalConfig('database.name', '');

  // HealthCheck Configs
  static healthUpdateInterval = getConfigIntKeyOrDefault(
    'healthCheck.interval',
    60,
  );
  static healthCheckTimeout = getConfigIntKeyOrDefault(
    'healthCheck.timeout',
    20,
  );
  static ergWarnThreshold = BigInt(
    config.get<string>('healthCheck.asset.erg.warnThreshold'),
  );
  static ergCriticalThreshold = BigInt(
    config.get<string>('healthCheck.asset.erg.criticalThreshold'),
  );
  static emissionTokenWarnThreshold = BigInt(
    config.get<string>('healthCheck.asset.emissionToken.warnThreshold'),
  );
  static emissionTokenCriticalThreshold = BigInt(
    config.get<string>('healthCheck.asset.emissionToken.criticalThreshold'),
  );
  static adaWarnThreshold = BigInt(
    config.get<string>('healthCheck.asset.ada.warnThreshold'),
  );
  static adaCriticalThreshold = BigInt(
    config.get<string>('healthCheck.asset.ada.criticalThreshold'),
  );
  static btcWarnThreshold = BigInt(
    config.get<string>('healthCheck.asset.btc.warnThreshold'),
  );
  static btcCriticalThreshold = BigInt(
    config.get<string>('healthCheck.asset.btc.criticalThreshold'),
  );
  static firoWarnThreshold = BigInt(
    config.get<string>('healthCheck.asset.firo.warnThreshold'),
  );
  static firoCriticalThreshold = BigInt(
    config.get<string>('healthCheck.asset.firo.criticalThreshold'),
  );
  static dogeWarnThreshold = BigInt(
    config.get<string>('healthCheck.asset.doge.warnThreshold'),
  );
  static dogeCriticalThreshold = BigInt(
    config.get<string>('healthCheck.asset.doge.criticalThreshold'),
  );
  static ethWarnThreshold = BigInt(
    config.get<string>('healthCheck.asset.eth.warnThreshold'),
  );
  static ethCriticalThreshold = BigInt(
    config.get<string>('healthCheck.asset.eth.criticalThreshold'),
  );
  static bnbWarnThreshold = BigInt(
    config.get<string>('healthCheck.asset.bnb.warnThreshold'),
  );
  static bnbCriticalThreshold = BigInt(
    config.get<string>('healthCheck.asset.bnb.criticalThreshold'),
  );
  static ergoScannerWarnDiff = getConfigIntKeyOrDefault(
    'healthCheck.ergoScanner.warnDifference',
    5,
  );
  static ergoScannerCriticalDiff = getConfigIntKeyOrDefault(
    'healthCheck.ergoScanner.criticalDifference',
    20,
  );
  static ethereumScannerWarnDiff = getConfigIntKeyOrDefault(
    'healthCheck.ethereumScanner.warnDifference',
    50,
  );
  static ethereumScannerCriticalDiff = getConfigIntKeyOrDefault(
    'healthCheck.ethereumScanner.criticalDifference',
    200,
  );
  static binanceScannerWarnDiff = getConfigIntKeyOrDefault(
    'healthCheck.binanceScanner.warnDifference',
    200,
  );
  static binanceScannerCriticalDiff = getConfigIntKeyOrDefault(
    'healthCheck.binanceScanner.criticalDifference',
    800,
  );
  static ergoNodeMaxHeightDiff = getConfigIntKeyOrDefault(
    'healthCheck.ergoNode.maxHeightDifference',
    2,
  );
  static ergoNodeMaxBlockTime =
    getConfigIntKeyOrDefault('healthCheck.ergoNode.maxBlockTime', 1800) / 60;
  static ergoNodeMinPeerCount = getConfigIntKeyOrDefault(
    'healthCheck.ergoNode.minPeerCount',
    10,
  );
  static ergoNodeMaxPeerHeightDifference = getConfigIntKeyOrDefault(
    'healthCheck.ergoNode.maxPeerHeightDifference',
    2,
  );
  static logDuration = getConfigIntKeyOrDefault(
    'healthCheck.logs.duration',
    600,
  );
  static errorLogAllowedCount = getConfigIntKeyOrDefault(
    'healthCheck.logs.maxAllowedErrorCount',
    10,
  );
  static warnLogAllowedCount = getConfigIntKeyOrDefault(
    'healthCheck.logs.maxAllowedWarnCount',
    12,
  );
  static p2pDefectConfirmationTimeWindow = getConfigIntKeyOrDefault(
    'healthCheck.p2p.defectConfirmationTimeWindow',
    120,
  );
  static p2pBrokenTimeAllowed =
    getConfigIntKeyOrDefault('p2p.brokenTimeAllowed', 1200) * 1000;
  static txSignFailedWarnThreshold = getConfigIntKeyOrDefault(
    'healthCheck.txSignFailed.warnThreshold',
    3,
  );
  static txSignFailedCriticalThreshold = getConfigIntKeyOrDefault(
    'healthCheck.txSignFailed.criticalThreshold',
    7,
  );
  static eventDurationWarnThreshold = getConfigIntKeyOrDefault(
    'healthCheck.eventDuration.warnThreshold',
    7200, // 2 hours
  );
  static eventDurationCriticalThreshold = getConfigIntKeyOrDefault(
    'healthCheck.eventDuration.criticalThreshold',
    18000, // 5 hours
  );

  // Revenue Config
  static revenueUpdateInterval = getConfigIntKeyOrDefault(
    'revenue.interval',
    120,
  );

  // Notification Configs
  static discordWebHookUrl = config.get<string>('discordWebHookUrl');
  static historyCleanupThreshold = config.get<number>(
    'notification.historyCleanupThreshold',
  );
  static hasBeenUnstableForAWhileWindowDuration = config.get<number>(
    'notification.windowDurations.hasBeenUnstableForAWhile',
  );
  static hasBeenUnknownForAWhileWindowDuration = config.get<number>(
    'notification.windowDurations.hasBeenUnknownForAWhile',
  );
  static isStillUnhealthyWindowDuration = config.get<number>(
    'notification.windowDurations.isStillUnhealthy',
  );

  // Ergo MultiSig Configs
  static multiSigTurnTime = config.has('ergoMultiSig.turnTime')
    ? config.get<number>('ergoMultiSig.turnTime')
    : undefined;
  static multiSigSignTimeout = getConfigIntKeyOrDefault(
    'ergoMultiSig.signTimeout',
    10 * 60,
  ); // seconds
  static multiSigTurnStartDelay = config.has('ergoMultiSig.turnStartDelay')
    ? config.get<number>('ergoMultiSig.turnStartDelay')
    : undefined; // seconds

  // balance handler configs
  static balanceHandler;
  static {
    const loadedConfig = config.get<BalanceHandlerConfig>('balanceHandler');
    const balanceHandler: BalanceHandlerConfig = {};

    Object.keys(loadedConfig).forEach((key) => {
      if (key === 'default') return;
      balanceHandler[key] = {
        updateInterval:
          loadedConfig[key].updateInterval ??
          loadedConfig.default.updateInterval,
        updateBatchInterval:
          loadedConfig[key].updateBatchInterval ??
          loadedConfig.default.updateBatchInterval,
        tokensPerIteration: loadedConfig[key].tokensPerIteration,
      };
    });
    this.balanceHandler = balanceHandler;
  }
}

export default Configs;
export { getConfigIntKeyOrDefault, getChainNetworkName };
