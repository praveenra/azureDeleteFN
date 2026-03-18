import { ServiceBusClient } from "@azure/service-bus";
import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

// ============================================================
// CONFIGURATION
// ============================================================
const connectionString = process.env.servicesbusconnectionstring;
const mongodbUri = process.env.mongodburi;
const queueName = process.env.queuename || "postdeleteq";

if (!connectionString || !mongodbUri) {
  console.error("❌ Missing required environment variables");
  console.error("   - SERVICEBUS_CONNECTION_STRING");
  console.error("   - MONGODB_URI");
  process.exit(1);
}

// ============================================================
// MONGODB SCHEMA
// ============================================================
const postSchema = new mongoose.Schema(
  {
    _id: mongoose.Schema.Types.ObjectId,
    title: String,
    content: String,
    createdAt: Date,
    updatedAt: Date,
  },
  { collection: "posts" }
);

const Post = mongoose.model("Post", postSchema);

// ============================================================
// DATABASE FUNCTIONS
// ============================================================
async function connectDB() {
  try {
    await mongoose.connect(mongodbUri, {
      serverSelectionTimeoutMS: 15000,
      socketTimeoutMS: 60000,
      maxPoolSize: 20,
      minPoolSize: 5,
    });
    console.log("✓ Connected to MongoDB");
  } catch (err) {
    console.error("✗ MongoDB connection failed:", err.message);
    throw err;
  }
}

async function disconnectDB() {
  try {
    await mongoose.disconnect();
    console.log("✓ Disconnected from MongoDB");
  } catch (err) {
    console.error("✗ MongoDB disconnection failed:", err.message);
  }
}

async function deletePost(postId, attempt = 1) {
  const maxRetries = 3;

  try {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new Error(`Invalid postId: ${postId}`);
    }

    const result = await Post.findByIdAndDelete(postId);

    if (!result) {
      console.warn(`⚠️  Post ${postId} not found (already deleted)`);
      return true;
    }

    console.log(`✓ Post ${postId} deleted`);
    return true;

  } catch (err) {
    console.error(`✗ Delete attempt ${attempt}/${maxRetries}: ${err.message}`);

    if (attempt < maxRetries) {
      const delay = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
      await new Promise(resolve => setTimeout(resolve, delay));
      return deletePost(postId, attempt + 1);
    }

    throw err;
  }
}

// ============================================================
// MESSAGE PROCESSING
// ============================================================
async function processMessage(message, receiver) {
  const msgId = message.messageId || "unknown";
  const startTime = Date.now();

  try {
    console.log(`\n→ Processing: ${msgId}`);

    // Parse message body
    let body;
    if (typeof message.body === "string") {
      try {
        body = JSON.parse(message.body);
      } catch {
        body = { body: message.body };
      }
    } else {
      body = message.body;
    }

    // Extract postId
    const postId = body.postId || body.id || body._id;
    if (!postId) {
      throw new Error("postId not found in message");
    }

    // Delete from MongoDB
    await deletePost(postId);

    // Complete message
    await receiver.completeMessage(message);

    const time = Date.now() - startTime;
    console.log(`✓ Completed in ${time}ms`);

  } catch (err) {
    const time = Date.now() - startTime;
    console.error(`✗ Failed (${time}ms): ${err.message}`);
    console.log(`⚠️  Message will be reprocessed`);
  }
}

// ============================================================
// START RECEIVER
// ============================================================
async function startReceiver() {
  await connectDB();

  const sbClient = new ServiceBusClient(connectionString);
  const receiver = sbClient.createReceiver(queueName);

  console.log("\n" + "=".repeat(60));
  console.log("🚀 Post Delete Service Started");
  console.log("   Queue:", queueName);
  console.log("   Status: Listening...");
  console.log("=".repeat(60) + "\n");

  try {
    await receiver.subscribe(
      {
        processMessage: (msg) => processMessage(msg, receiver),
        processError: (err) => console.error("✗ Handler error:", err?.message || err || "Unknown error"),
      },
      {
        autoCompleteMessages: false,
        maxConcurrentCalls: 5,
      }
    );

    // Graceful shutdown
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);

    async function shutdown() {
      console.log("\n⏹️  Shutting down...");
      await sbClient.close();
      await disconnectDB();
      process.exit(0);
    }

  } catch (err) {
    console.error("✗ Fatal error:", err.message);
    await sbClient.close();
    await disconnectDB();
    throw err;
  }
}

// ============================================================
// EXECUTE
// ============================================================
startReceiver().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
