# Post Delete Service

Simple Azure Service Bus message receiver that deletes posts from MongoDB.

## Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env` and add your credentials:

```bash
cp .env.example .env
```

Edit `.env`:
```
SERVICEBUS_CONNECTION_STRING=your-service-bus-connection-string
MONGODB_URI=your-mongodb-connection-string
QUEUE_NAME=postdeleteq
```

### 3. Run the Service
```bash
npm start
```

Development mode with auto-reload:
```bash
npm run dev
```

## How It Works

1. Listens for messages on Azure Service Bus queue
2. Extracts `postId` from message body
3. Deletes post from MongoDB using the ID
4. Completes message on success, keeps on error for retry

## Message Format

Send messages with this structure:

```json
{
  "postId": "507f1f77bcf86cd799439011"
}
```

Or with alternative field names:
```json
{
  "id": "507f1f77bcf86cd799439011"
}
```

## Error Handling

- **If deletion succeeds**: Message is removed from queue
- **If deletion fails**: Message stays in queue for automatic retry (Service Bus configured)
- **Automatic retries**: Up to 3 attempts with exponential backoff
- **Invalid postId**: Logged and message still completed

## Features

✓ Retry logic with exponential backoff  
✓ Connection pooling for MongoDB  
✓ Graceful shutdown (SIGTERM/SIGINT)  
✓ Error logging and monitoring  
✓ Supports 5 concurrent messages  

## Production Deployment

### Azure Functions

Create `function.json`:
```json
{
  "scriptFile": "receive.js",
  "bindings": [
    {
      "type": "serviceBusTrigger",
      "name": "message",
      "queueName": "postdeleteq",
      "connection": "ServiceBusConnection",
      "cardinality": "one"
    }
  ]
}
```

### Docker

```dockerfile
FROM node:20
WORKDIR /app
COPY package.json .
RUN npm install --production
COPY receive.js .
CMD ["node", "receive.js"]
```

## Troubleshooting

**Connection fails**: Check `SERVICEBUS_CONNECTION_STRING` and `MONGODB_URI`

**MongoDB not found**: Verify MongoDB is running and URI is correct

**No messages processed**: Check Service Bus queue name and that messages are being sent

**Memory issues**: Messages are logged but not stored, connection pool is limited to 20

## License

ISC

