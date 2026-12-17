const { connectDB } = require('../src/config/db');
const { createApp } = require('../src/app');

const app = createApp();

module.exports = async function handler(req, res) {
  try {
    await connectDB();
    return app(req, res);
  } catch (error) {
    return res.status(503).json({
      success: false,
      message: `Database connection error: ${error.message}`
    });
  }
};
