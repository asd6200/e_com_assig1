require('dotenv').config();

const { connectDB } = require('./config/db');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    const conn = await connectDB();
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);

    const app = createApp();
    app.listen(PORT, () => {
      console.log(`E-Commerce API server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error.message);
    process.exit(1);
  }
}

startServer();
