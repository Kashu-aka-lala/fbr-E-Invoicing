import 'dotenv/config';

/**
 * knexfile.js — Database configuration for FBR DI Sync Manager
 * Supports PostgreSQL for production audit logging & sync queue.
 */
export default {
  development: {
    client: 'pg',
    connection: {
      host:     process.env.DB_HOST || 'localhost',
      port:     parseInt(process.env.DB_PORT || '5432'),
      database: process.env.DB_NAME || 'fbr_di_integration',
      user:     process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || '',
    },
    migrations: {
      directory: './migrations',
    },
    seeds: {
      directory: './seeds',
    },
    pool: { min: 2, max: 10 },
  },

  production: {
    client: 'pg',
    connection: {
      host:     process.env.DB_HOST,
      port:     parseInt(process.env.DB_PORT || '5432'),
      database: process.env.DB_NAME,
      user:     process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      ssl:      { rejectUnauthorized: false },
    },
    migrations: {
      directory: './migrations',
    },
    pool: { min: 2, max: 20 },
  },
};
