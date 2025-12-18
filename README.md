# Blockchain Notary Application

A Web3 application for notarizing documents on the Ethereum blockchain with a backend API for metadata storage.

## Features

- ✅ Store document hashes on Ethereum blockchain (via MetaMask)
- ✅ Verify document existence on-chain
- ✅ Backend API with JSON database (LowDB)
- ✅ History view of all stored documents
- ✅ Hash lookup functionality
- ✅ Improved UI/UX with loading states and error handling

## Project Structure

```
blockchain-notary/
├── backend/           # Express.js API server
│   ├── server.js      # Main server file
│   ├── package.json   # Backend dependencies
│   └── db.json        # JSON database (auto-created)
├── src/               # Frontend files
│   ├── index.html     # Main HTML
│   ├── app.js         # Frontend JavaScript
│   └── style.css      # Styles
└── contracts/         # Smart contracts
    └── Notary.sol     # Notary contract
```

## Quick Start

### 1. Setup Backend

```bash
cd backend
npm install
npm start
```

Backend runs on `http://localhost:5000`

### 2. Setup Frontend

```bash
cd src
npx http-server -p 8080
```

Frontend runs on `http://localhost:8080`

### 3. Deploy Smart Contract

1. Open Remix IDE: https://remix.ethereum.org/
2. Deploy `contracts/Notary.sol` to testnet (Sepolia/Goerli)
3. Update `contractAddress` in `src/app.js`

### 4. Use the App

1. Open `http://localhost:8080` in browser
2. Connect MetaMask
3. Enter text or upload file
4. Click "Lưu Hash lên Blockchain"
5. View history in the History section
6. Use lookup form to find documents by hash

## API Endpoints

- `POST /api/documents` - Save document metadata
- `GET /api/documents` - Get all documents
- `GET /api/documents/:hash` - Get document by hash
- `GET /health` - Health check

## Error Handling

The app handles the following errors:
- **409** - Document already exists
- **404** - Document not found
- **500** - RPC or server error

## Technologies

- Frontend: Vanilla JavaScript, Bootstrap 5, Ethers.js
- Backend: Node.js, Express.js, LowDB
- Blockchain: Ethereum, MetaMask

## License

ISC
