# Blockchain Notary Backend API

Simple Express.js backend with LowDB JSON database for storing document metadata.

## Setup

1. Install dependencies:
```bash
cd backend
npm install
```

2. Start the server:
```bash
npm start
```

The server will run on `http://localhost:5000`

## API Endpoints

### POST /api/documents
Save a new document metadata.

**Request Body:**
```json
{
  "hash": "0x1234...",
  "fileName": "document.pdf",
  "wallet": "0xabcd..."
}
```

**Responses:**
- `201 Created` - Document saved successfully
- `400 Bad Request` - Missing required fields
- `409 Conflict` - Document already exists
- `500 Server Error` - RPC or server error

### GET /api/documents
Get all documents (newest first).

**Response:**
```json
{
  "message": "Documents retrieved successfully",
  "data": [...],
  "count": 10
}
```

### GET /api/documents/:hash
Get document by hash.

**Responses:**
- `200 OK` - Document found
- `404 Not Found` - Document not found
- `500 Server Error` - RPC or server error

### GET /health
Health check endpoint.

## Database

Data is stored in `db.json` file in the backend directory:
```json
{
  "documents": [
    {
      "hash": "0x...",
      "fileName": "...",
      "wallet": "0x...",
      "timestamp": "2025-12-08T10:30:00.000Z"
    }
  ]
}
```

## Notes

- The database file (`db.json`) is automatically created on first run
- Data persists between server restarts
- CORS is enabled for all origins (development only)










