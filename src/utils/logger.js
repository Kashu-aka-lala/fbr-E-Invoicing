import winston from 'winston';
import config from '../config/index.js';

/**
 * Logger — Winston-based audit logger
 * ════════════════════════════════════
 * Structured JSON logging for audit compliance.
 * Separate transports for general logs and FBR-specific audit logs.
 */

const { combine, timestamp, printf, colorize, json } = winston.format;

const consoleFormat = printf(({ level, message, timestamp, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  return `${timestamp} [${level}]${metaStr} ${message}`;
});

const logger = winston.createLogger({
  level: config.server.nodeEnv === 'production' ? 'info' : 'debug',
  defaultMeta: {
    service: 'fbr-di-integration',
    environment: config.fbr.env,
  },
  transports: [
    // Console output (colored for dev)
    new winston.transports.Console({
      format: combine(
        colorize(),
        timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        consoleFormat
      ),
    }),

    // General application logs
    new winston.transports.File({
      filename: 'logs/app.log',
      maxsize: 10 * 1024 * 1024, // 10MB
      maxFiles: 5,
      format: combine(timestamp(), json()),
    }),

    // FBR-specific audit log (never rotated out)
    new winston.transports.File({
      filename: 'logs/fbr-audit.log',
      level: 'info',
      maxsize: 50 * 1024 * 1024, // 50MB
      maxFiles: 20,
      format: combine(timestamp(), json()),
    }),

    // Error-only log
    new winston.transports.File({
      filename: 'logs/error.log',
      level: 'error',
      maxsize: 10 * 1024 * 1024,
      maxFiles: 10,
      format: combine(timestamp(), json()),
    }),
  ],
});

export default logger;
