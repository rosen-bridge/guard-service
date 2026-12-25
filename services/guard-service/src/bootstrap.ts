import '@rosen-bridge/extended-typeorm/bootstrap';

import axios from 'axios';

import { DefaultLogger } from '@rosen-bridge/abstract-logger';
import CallbackLogger from '@rosen-bridge/callback-logger';
import WinstonLogger from '@rosen-bridge/winston-logger';

import packageJson from '../package.json' with { type: 'json' };
import Configs from './configs/configs';
import { rosenConfig } from './configs/rosenConfig';

// axios has no timeout by default, so a request without response blocks its job forever
// TODO: Remove this global default when @rosen-clients packages support timeout,
//  and pass the configured timeouts to Koios, Ergo explorer and Ergo node clients
axios.defaults.timeout = Configs.defaultRequestTimeout * 1000;

const winston = WinstonLogger.createLogger(Configs.logs);
const callbackLogger = new CallbackLogger(winston);
DefaultLogger.init(callbackLogger);

const logger = DefaultLogger.getInstance().child(import.meta.url);
logger.info(`Guard version: ${packageJson.version}`);
logger.info(`Guard contract version: ${rosenConfig.contractVersion}`);
