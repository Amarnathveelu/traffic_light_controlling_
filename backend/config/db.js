/**
 * config/db.js
 * MongoDB connection using Mongoose with retry logic.
 */

const mongoose = require("mongoose");

const MAX_RETRIES = 5;
const RETRY_DELAY = 3000;

async function connectDB(attempt = 1) {
  const uri = process.env.MONGO_URI || "mongodb://localhost:27017/traffic_light";

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`[OK] MongoDB connected: ${mongoose.connection.host}`);
  } catch (err) {
    console.error(`[ERR] MongoDB connection failed (attempt ${attempt}/${MAX_RETRIES}): ${err.message}`);
    if (attempt < MAX_RETRIES) {
      console.log(`   Retrying in ${RETRY_DELAY / 1000}s...`);
      await new Promise((r) => setTimeout(r, RETRY_DELAY));
      return connectDB(attempt + 1);
    }
    console.error("MongoDB unavailable – proceeding without persistence.");
  }
}

module.exports = connectDB;
