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
    // Fall back to explicit dbName only when configured separately
    if (process.env.MONGODB_DB_NAME) {
      options.dbName = process.env.MONGODB_DB_NAME;
    }
  }
  return options;
}

async function connectDB(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error('MONGODB_URI is not defined in environment variables');
  }

  const options = resolveConnectionOptions(uri);
  const conn = await mongoose.connect(uri, options);
  return conn;
}

module.exports = { connectDB, resolveConnectionOptions };
