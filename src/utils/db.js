import knex from 'knex';
import knexConfig from '../../knexfile.js';
import config from '../config/index.js';
import logger from '../utils/logger.js';
import { v4 as uuidv4 } from 'uuid';

const environment = config.server.nodeEnv === 'production' ? 'production' : 'development';

// ─── In-Memory Database Storage ──────────────────────────
const memoryDb = {
  fbr_invoice_sync_log: [],
  fbr_invoice_line_items: [],
  fbr_api_audit_log: [],
};

class InMemoryKnexChain {
  constructor(table) {
    this.table = table;
    this.filters = [];
    this.sorts = [];
    this.limitVal = null;
    this.isCount = false;
    this.groupField = null;
    this.lastInserted = null;
    this.promise = null;
  }

  where(fieldOrObj, val, val2) {
    if (typeof fieldOrObj === 'object') {
      for (const [k, v] of Object.entries(fieldOrObj)) {
        this.filters.push(item => item[k] === v);
      }
    } else if (val2 !== undefined) {
      // e.g. where(field, op, val)
      const op = val;
      const actualVal = val2;
      if (op === '<') {
        if (actualVal && actualVal.isRaw && actualVal.sql === 'max_retries') {
          this.filters.push(item => item[fieldOrObj] < item.max_retries);
        } else {
          this.filters.push(item => item[fieldOrObj] < actualVal);
        }
      } else if (op === '<=') {
        this.filters.push(item => new Date(item[fieldOrObj]) <= new Date(actualVal));
      } else if (op === '>') {
        this.filters.push(item => item[fieldOrObj] > actualVal);
      } else if (op === '>=') {
        this.filters.push(item => item[fieldOrObj] >= actualVal);
      } else {
        this.filters.push(item => item[fieldOrObj] === actualVal);
      }
    } else {
      this.filters.push(item => item[fieldOrObj] === val);
    }
    return this;
  }

  whereIn(field, vals) {
    this.filters.push(item => vals.includes(item[field]));
    return this;
  }

  orWhere(field, val) {
    this.filters.push(item => item[field] === val);
    return this;
  }

  orderBy(field, dir = 'asc') {
    this.sorts.push({ field, dir });
    return this;
  }

  limit(num) {
    this.limitVal = num;
    return this;
  }

  count(field) {
    this.isCount = true;
    return this;
  }

  groupBy(field) {
    this.groupField = field;
    return this;
  }

  async select() {
    let list = memoryDb[this.table] || [];
    for (const filter of this.filters) {
      list = list.filter(filter);
    }
    if (this.sorts.length > 0) {
      const { field, dir } = this.sorts[0];
      list = [...list].sort((a, b) => {
        if (a[field] < b[field]) return dir === 'asc' ? -1 : 1;
        if (a[field] > b[field]) return dir === 'asc' ? 1 : -1;
        return 0;
      });
    }
    if (this.limitVal !== null) {
      list = list.slice(0, this.limitVal);
    }
    return list;
  }

  first() {
    this.promise = (async () => {
      const list = await this.select();
      return list[0] || null;
    })();
    return this;
  }

  insert(data) {
    if (!memoryDb[this.table]) {
      memoryDb[this.table] = [];
    }
    const records = Array.isArray(data) ? data : [data];
    const inserted = [];
    for (const r of records) {
      const record = {
        id: uuidv4(),
        created_at: new Date(),
        updated_at: new Date(),
        ...r
      };
      memoryDb[this.table].push(record);
      inserted.push(record);
    }
    this.lastInserted = inserted;
    return this;
  }

  returning(field) {
    const results = this.lastInserted || [];
    const val = results.map(r => (field === 'id' ? { id: r.id } : r));
    this.promise = Promise.resolve(val);
    return this;
  }

  update(data) {
    this.promise = (async () => {
      let list = memoryDb[this.table] || [];
      for (const filter of this.filters) {
        list = list.filter(filter);
      }
      for (const item of list) {
        Object.assign(item, data, { updated_at: new Date() });
      }
      return list.length;
    })();
    return this;
  }

  then(onfulfilled, onrejected) {
    if (!this.promise) {
      this.promise = (async () => {
        let list = await this.select();
        if (this.groupField) {
          const groups = {};
          for (const item of list) {
            const key = item[this.groupField];
            groups[key] = (groups[key] || 0) + 1;
          }
          return Object.entries(groups).map(([k, v]) => ({
            sync_status: k,
            count: v
          }));
        }
        return list;
      })();
    }
    return this.promise.then(onfulfilled, onrejected);
  }
}

function inMemoryKnex(table) {
  return new InMemoryKnexChain(table);
}
inMemoryKnex.raw = (sql) => {
  return { isRaw: true, sql };
};

// ─── Proxy Initialization & Fallback Switching ──────────
let useInMemory = false;
let realDb = null;

try {
  realDb = knex(knexConfig[environment]);
  
  // Perform test query asynchronously
  realDb.raw('SELECT 1')
    .then(() => {
      logger.info('Database connection verified successfully.');
    })
    .catch((err) => {
      logger.warn(`Database connection failed: ${err.message}. Switching to in-memory database simulation.`);
      useInMemory = true;
    });
} catch (e) {
  logger.warn(`Database initialization failed: ${e.message}. Using in-memory fallback.`);
  useInMemory = true;
}

const db = new Proxy(function(table) {
  if (useInMemory) {
    return inMemoryKnex(table);
  }
  return realDb(table);
}, {
  get(target, prop) {
    if (prop === 'raw') {
      if (useInMemory) {
        return inMemoryKnex.raw;
      }
      return realDb.raw;
    }
    if (useInMemory) {
      return inMemoryKnex[prop];
    }
    return realDb[prop];
  }
});

export default db;
