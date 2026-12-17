const mongoose = require('mongoose');

/**
 * Resolves database options so bare URIs like `mongodb://localhost:27017/`
 * still target a dedicated database while respecting an explicit DB in the URI.
 */
function resolveConnectionOptions(uri) {
  const options = {};
  try {
    const parsed = new URL(uri);
    const hasExplicitDb = parsed.pathname && parsed.pathname !== '/';
    if (!hasExplicitDb) {
      options.dbName = process.env.MONGODB_DB_NAME || 'ecommerce_api';
    }
  } catch {
    if (process.env.MONGODB_DB_NAME) {
      options.dbName = process.env.MONGODB_DB_NAME;
    }
  }
  return options;
}

const cached = global.__mongooseCache || (global.__mongooseCache = { conn: null, promise: null });

async function connectDB(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error('MONGODB_URI is not defined in environment variables');
  }

  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const options = resolveConnectionOptions(uri);
    cached.promise = mongoose.connect(uri, options).then((conn) => {
      cached.conn = conn;
      return conn;
    });
  }

  try {
    return await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }
}

module.exports = { connectDB, resolveConnectionOptions };
