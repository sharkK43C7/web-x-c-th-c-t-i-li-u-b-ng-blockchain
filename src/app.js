// ============================================
// Blockchain Notary Application
// Ứng dụng Xác thực Dữ liệu bằng Blockchain
// ============================================

// Khai báo biến toàn cục
let provider, signer, contract;
const contractAddress = '0xB62FCC777d5F8Ef67836bf587f3Ce07179590378'; // Thay đổi địa chỉ này sau khi deploy

// Contract ABI - Cập nhật theo Smart Contract mới
const contractABI = [
    {
        "inputs": [{"internalType": "bytes32", "name": "_documentHash", "type": "bytes32"}],
        "name": "storeDocument",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
    },
    {
        "inputs": [{"internalType": "bytes32", "name": "_documentHash", "type": "bytes32"}],
        "name": "verifyDocument",
        "outputs": [
            {"internalType": "bool", "name": "exists", "type": "bool"},
            {"internalType": "uint256", "name": "timestamp", "type": "uint256"},
            {"internalType": "address", "name": "owner", "type": "address"}
        ],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "inputs": [],
        "name": "getTotalDocuments",
        "outputs": [{"internalType": "uint256", "name": "", "type": "uint256"}],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "inputs": [{"internalType": "uint256", "name": "index", "type": "uint256"}],
        "name": "getHashAtIndex",
        "outputs": [{"internalType": "bytes32", "name": "", "type": "bytes32"}],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "inputs": [{"internalType": "bytes32", "name": "_documentHash", "type": "bytes32"}],
        "name": "getDocumentInfo",
        "outputs": [
            {
                "components": [
                    {"internalType": "bytes32", "name": "hash", "type": "bytes32"},
                    {"internalType": "uint256", "name": "timestamp", "type": "uint256"},
                    {"internalType": "address", "name": "owner", "type": "address"}
                ],
                "internalType": "struct DocumentNotary.DocumentInfo",
                "name": "info",
                "type": "tuple"
            }
        ],
        "stateMutability": "view",
        "type": "function"
    },
    {
        "anonymous": false,
        "inputs": [
            {"indexed": true, "internalType": "bytes32", "name": "documentHash", "type": "bytes32"},
            {"indexed": false, "internalType": "uint256", "name": "timestamp", "type": "uint256"},
            {"indexed": true, "internalType": "address", "name": "sender", "type": "address"}
        ],
        "name": "DocumentStored",
        "type": "event"
    }
];

// Biến lưu trữ dữ liệu hiện tại
let currentHash = null;
let currentData = null;
let currentFileName = null;

// Biến cho phân trang danh sách hash
let allDocuments = []; // Lưu tất cả documents
let currentPage = 1; // Trang hiện tại
const ITEMS_PER_PAGE = 5; // Số hash mỗi trang
let historyDocuments = []; // Lưu lịch sử từ database
let historyPage = 1;
const HISTORY_ITEMS_PER_PAGE = 5;

// Backend API configuration
const API_BASE = 'http://localhost:5000/api';

// API helper functions
async function apiRequest(endpoint, options = {}) {
    try {
        const response = await fetch(`${API_BASE}${endpoint}`, {
            headers: { 'Content-Type': 'application/json' },
            ...options,
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            const error = new Error(data.message || data.error || 'Yêu cầu thất bại');
            error.status = response.status;
            throw error;
        }
        
        return data;
    } catch (error) {
        if (error.status) {
            throw error;
        }
        throw new Error('Lỗi mạng: ' + error.message);
    }
}

const api = {
    saveDocument: (hash, fileName, wallet) => 
        apiRequest('/documents', {
            method: 'POST',
            body: JSON.stringify({ hash, fileName, wallet }),
        }),
    getAllDocuments: () => apiRequest('/documents'),
    getDocumentByHash: (hash) => apiRequest(`/documents/${encodeURIComponent(hash)}`),
};

// ============================================
// Transaction Status System
// ============================================

/**
 * Transaction Status Manager
 * Manages transaction states and UI updates
 */
class TransactionStatusManager {
    constructor() {
        this.state = 'idle';
        this.txHash = null;
        this.blockNumber = null;
        this.timestamp = null;
        this.error = null;
    }

    /**
     * Update transaction status
     */
    setState(state, data = {}) {
        this.state = state;
        if (data.txHash) this.txHash = data.txHash;
        if (data.blockNumber) this.blockNumber = data.blockNumber;
        if (data.timestamp) this.timestamp = data.timestamp;
        if (data.error) this.error = data.error;
        this.render();
    }

    /**
     * Reset to idle state
     */
    reset() {
        this.state = 'idle';
        this.txHash = null;
        this.blockNumber = null;
        this.timestamp = null;
        this.error = null;
        const card = document.getElementById('tx-status-card');
        const resetBtn = document.getElementById('tx-status-reset');
        if (card) card.style.display = 'none';
        if (resetBtn) resetBtn.style.display = 'none';
    }

    /**
     * Render status UI
     */
    render() {
        const card = document.getElementById('tx-status-card');
        const content = document.getElementById('tx-status-content');
        const resetBtn = document.getElementById('tx-status-reset');
        
        if (!card || !content) return;

        // Show card for all states except idle
        if (this.state !== 'idle') {
            card.style.display = 'block';
        }

        let html = '';
        let icon = '';
        let color = '';

        switch (this.state) {
            case 'idle':
                card.style.display = 'none';
                return;

            case 'waiting_for_wallet':
                icon = '<div class="spinner-border spinner-border-sm text-primary me-2" role="status"></div>';
                color = 'primary';
                html = `
                    <div class="d-flex align-items-center">
                        ${icon}
                        <div>
                            <strong>Đang chờ bạn ký giao dịch trong ví...</strong>
                            <p class="mb-0 small text-muted">Vui lòng xác nhận giao dịch trong MetaMask</p>
                        </div>
                    </div>
                `;
                break;

            case 'transaction_sent':
                icon = '<div class="spinner-border spinner-border-sm text-info me-2" role="status"></div>';
                color = 'info';
                const shortHash = this.txHash ? `${this.txHash.substring(0, 10)}...${this.txHash.substring(58)}` : '';
                html = `
                    <div class="d-flex align-items-center">
                        ${icon}
                        <div class="flex-grow-1">
                            <strong>Giao dịch đã được gửi lên mạng lưới</strong>
                            <p class="mb-0 small text-muted font-monospace">${shortHash}</p>
                        </div>
                    </div>
                `;
                break;

            case 'pending_confirmation':
                icon = '<div class="spinner-border spinner-border-sm text-warning me-2" role="status"></div>';
                color = 'warning';
                const pendingHash = this.txHash ? `${this.txHash.substring(0, 10)}...${this.txHash.substring(58)}` : '';
                html = `
                    <div class="d-flex align-items-center">
                        ${icon}
                        <div class="flex-grow-1">
                            <strong>Đang chờ blockchain xác nhận...</strong>
                            <p class="mb-0 small text-muted font-monospace">${pendingHash}</p>
                        </div>
                    </div>
                `;
                break;

            case 'confirmed':
                icon = '<i class="bi bi-check-circle-fill text-success me-2" style="font-size: 1.5rem;"></i>';
                color = 'success';
                const confirmedHash = this.txHash ? `${this.txHash.substring(0, 10)}...${this.txHash.substring(58)}` : '';
                
                // Detect network for Etherscan URL (default to Sepolia)
                let etherscanUrl = this.txHash ? `https://sepolia.etherscan.io/tx/${this.txHash}` : '#';
                if (this.txHash && window.ethereum) {
                    // Try to detect network, but don't block rendering
                    window.ethereum.request({ method: 'eth_chainId' }).then(chainId => {
                        const chainIdNum = parseInt(chainId, 16);
                        const card = document.getElementById('tx-status-card');
                        if (card) {
                            let url = `https://sepolia.etherscan.io/tx/${this.txHash}`;
                            if (chainIdNum === 5) { // Goerli
                                url = `https://goerli.etherscan.io/tx/${this.txHash}`;
                            } else if (chainIdNum === 1) { // Mainnet
                                url = `https://etherscan.io/tx/${this.txHash}`;
                            }
                            const link = card.querySelector('a[target="_blank"]');
                            if (link) link.href = url;
                        }
                    }).catch(() => {
                        // Keep default Sepolia URL
                    });
                }
                
                const localTime = this.timestamp ? new Date(this.timestamp).toLocaleString('vi-VN') : 'N/A';
                html = `
                    <div>
                        <div class="d-flex align-items-center mb-2">
                            ${icon}
                            <div>
                                <strong class="text-success">Giao dịch đã được xác nhận trên blockchain</strong>
                            </div>
                        </div>
                        <div class="ms-4">
                            <p class="mb-1"><strong>Hash giao dịch:</strong> <code class="font-monospace small">${confirmedHash}</code></p>
                            ${this.blockNumber ? `<p class="mb-1"><strong>Số block:</strong> ${this.blockNumber}</p>` : ''}
                            <p class="mb-1"><strong>Thời gian xác nhận:</strong> ${localTime}</p>
                            ${this.txHash ? `<p class="mb-0"><a href="${etherscanUrl}" target="_blank" class="btn btn-sm btn-outline-primary">Xem trên Etherscan <i class="bi bi-box-arrow-up-right"></i></a></p>` : ''}
                        </div>
                    </div>
                `;
                if (resetBtn) resetBtn.style.display = 'block';
                break;

            case 'rejected':
                icon = '<i class="bi bi-x-circle-fill text-warning me-2" style="font-size: 1.5rem;"></i>';
                color = 'warning';
                html = `
                    <div class="d-flex align-items-center">
                        ${icon}
                        <div>
                            <strong>Giao dịch đã bị hủy bởi người dùng</strong>
                            <p class="mb-0 small text-muted">Bạn đã hủy giao dịch trong MetaMask</p>
                        </div>
                    </div>
                `;
                if (resetBtn) resetBtn.style.display = 'block';
                break;

            case 'failed':
                icon = '<i class="bi bi-exclamation-triangle-fill text-danger me-2" style="font-size: 1.5rem;"></i>';
                color = 'danger';
                const errorMsg = this.error || 'Giao dịch thất bại (lỗi RPC hoặc contract)';
                html = `
                    <div>
                        <div class="d-flex align-items-center mb-2">
                            ${icon}
                            <div>
                                <strong class="text-danger">Giao dịch thất bại</strong>
                            </div>
                        </div>
                        <div class="ms-4">
                            <p class="mb-0 text-danger small">${errorMsg}</p>
                        </div>
                    </div>
                `;
                if (resetBtn) resetBtn.style.display = 'block';
                break;
        }

        content.innerHTML = html;
        content.className = `alert alert-${color} mb-0`;
    }
}

// Global transaction status manager instance
const txStatusManager = new TransactionStatusManager();

/**
 * Reset transaction status (global function for onclick handler)
 */
window.resetTransactionStatus = function() {
    txStatusManager.reset();
};

/**
 * Format error message for user
 */
function formatErrorMessage(error) {
    if (!error) return 'Đã xảy ra lỗi không xác định';
    
    // User rejection
    if (error.code === 4001) {
        return 'Giao dịch đã bị bạn hủy';
    }
    
    // RPC errors
    if (error.code === 'NETWORK_ERROR' || error.message?.includes('network')) {
        return 'Lỗi mạng: Vui lòng kiểm tra kết nối Internet';
    }
    
    // Contract errors
    if (error.code === 'CALL_EXCEPTION' || error.message?.includes('revert')) {
        return 'Lỗi contract: Giao dịch bị từ chối. Vui lòng kiểm tra trạng thái contract.';
    }
    
    // Insufficient funds
    if (error.message?.includes('insufficient funds') || error.code === 'INSUFFICIENT_FUNDS') {
        return 'Không đủ số dư: Không đủ ETH để trả phí gas';
    }
    
    // Generic error
    return error.message || 'Giao dịch thất bại (lỗi RPC hoặc contract)';
}

// ============================================
// Utility Functions
// ============================================

/**
 * Hiển thị thông báo trạng thái
 */
function updateStatus(message, type = 'info') {
    const alertDiv = document.getElementById('status-alert');
    if (!alertDiv) return;
    
    alertDiv.textContent = message;
    alertDiv.className = `alert alert-${type} show`;
    alertDiv.classList.remove('d-none');
    
    // Tự động ẩn sau 5 giây
    setTimeout(() => {
        alertDiv.classList.add('d-none');
    }, 5000);
}

/**
 * Tính SHA-256 hash của một chuỗi văn bản
 */
async function calculateHashFromText(text) {
    const msgBuffer = new TextEncoder().encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = '0x' + hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return hashHex;
}

/**
 * Tính SHA-256 hash của một file
 */
async function calculateHashFromFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const arrayBuffer = e.target.result;
                const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
                const hashArray = Array.from(new Uint8Array(hashBuffer));
                const hashHex = '0x' + hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
                resolve(hashHex);
            } catch (error) {
                reject(error);
            }
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
}

/**
 * Lấy dữ liệu hiện tại (text hoặc file) và tính hash
 */
async function getCurrentDataAndHash() {
    const textTab = document.getElementById('text-input');
    const fileTab = document.getElementById('file-input');
    const fileInput = document.getElementById('document-file');
    const textInput = document.getElementById('document-text');
    
    // Kiểm tra tab nào đang active
    const textTabActive = textTab.classList.contains('active');
    
    if (textTabActive) {
        // Lấy dữ liệu từ textarea
        const text = textInput.value.trim();
        if (!text) {
            throw new Error('Vui lòng nhập nội dung văn bản');
        }
        currentData = text;
        currentHash = await calculateHashFromText(text);
        currentFileName = 'text-input.txt';
        return { data: text, hash: currentHash, type: 'text', fileName: currentFileName };
    } else {
        // Lấy dữ liệu từ file
        const file = fileInput.files[0];
        if (!file) {
            throw new Error('Vui lòng chọn file');
        }
        currentData = file;
        currentHash = await calculateHashFromFile(file);
        currentFileName = file.name;
        return { data: file, hash: currentHash, type: 'file', fileName: currentFileName };
    }
}

/**
 * Format bytes thành đơn vị dễ đọc
 */
function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

/**
 * Format timestamp thành ngày giờ
 */
function formatTimestamp(timestamp) {
    if (!timestamp || timestamp === 0) return 'N/A';
    const date = new Date(timestamp * 1000);
    return date.toLocaleString('vi-VN');
}

/**
 * Format địa chỉ ví (rút gọn)
 */
function formatAddress(address) {
    if (!address) return 'N/A';
    return `${address.substring(0, 6)}...${address.substring(38)}`;
}

// ============================================
// MetaMask Connection
// ============================================

/**
 * Kết nối với MetaMask
 */
async function connectWallet() {
    console.log('connectWallet được gọi');
    
    if (!window.ethereum) {
        updateStatus('Vui lòng cài đặt MetaMask để sử dụng ứng dụng', 'danger');
        return false;
    }

    try {
        console.log('Đang yêu cầu kết nối MetaMask...');
        updateStatus('Đang mở cửa sổ MetaMask... Vui lòng xác nhận trong MetaMask', 'info');
        
        // Luôn gọi eth_requestAccounts - nếu chưa có quyền sẽ hiện popup, nếu đã có quyền sẽ tự động kết nối
        const accounts = await window.ethereum.request({ 
            method: 'eth_requestAccounts' 
        });

        console.log('Kết quả từ MetaMask:', accounts);

        if (accounts && accounts.length > 0) {
            console.log('Đã nhận được accounts:', accounts);
            
            // Khởi tạo provider, signer và contract
            provider = new ethers.providers.Web3Provider(window.ethereum);
            signer = provider.getSigner();
            contract = new ethers.Contract(contractAddress, contractABI, signer);
            
            // Cập nhật giao diện
            const walletButton = document.getElementById('connect-wallet');
            const walletAddress = document.getElementById('wallet-address');
            const shortAddress = formatAddress(accounts[0]);
            
            if (walletButton) {
                walletButton.innerHTML = '<i class="bi bi-check-circle"></i> Đã kết nối';
                walletButton.className = 'btn btn-success btn-sm';
            }
            
            if (walletAddress) {
                walletAddress.textContent = shortAddress;
                walletAddress.classList.remove('d-none');
            }
            
            updateStatus('Đã kết nối với MetaMask thành công!', 'success');
            
            // Không tự động load danh sách - để người dùng tự bấm nút "Làm mới"
            // loadStoredDocuments();
            
            return true;
        } else {
            updateStatus('Không nhận được tài khoản từ MetaMask', 'warning');
            return false;
        }
    } catch (error) {
        console.error('Lỗi kết nối ví:', error);
        if (error.code === 4001) {
            updateStatus('Bạn đã từ chối kết nối MetaMask', 'warning');
        } else {
            updateStatus('Kết nối thất bại: ' + (error.message || 'Không thể kết nối với MetaMask'), 'danger');
        }
        return false;
    }
}

/**
 * Kiểm tra kết nối khi tải trang - chỉ hiện thông báo, không tự động kết nối
 */
async function checkConnection() {
    // Đảm bảo UI ở trạng thái chưa kết nối
    const walletButton = document.getElementById('connect-wallet');
    const walletAddress = document.getElementById('wallet-address');
    
    if (walletButton) {
        walletButton.innerHTML = '<i class="bi bi-wallet2"></i> Kết nối MetaMask';
        walletButton.className = 'btn btn-light btn-sm';
    }
    
    if (walletAddress) {
        walletAddress.classList.add('d-none');
    }
    
    // Reset các biến kết nối
    contract = null;
    provider = null;
    signer = null;
    
    if (window.ethereum) {
        // Chỉ hiện thông báo, không tự động kết nối
        updateStatus('Vui lòng nhấn nút "Kết nối MetaMask" để bắt đầu', 'info');
    } else {
        updateStatus('Vui lòng cài đặt MetaMask để sử dụng ứng dụng', 'danger');
    }
    return false;
}

// ============================================
// Duplicate Detection
// ============================================

/**
 * Check for duplicates on both blockchain and database
 * Returns: { duplicate_on_chain: boolean, duplicate_in_database: boolean, blockchainInfo: {}, databaseInfo: {} }
 */
async function checkDuplicates(hash) {
    const result = {
        duplicate_on_chain: false,
        duplicate_in_database: false,
        blockchainInfo: null,
        databaseInfo: null
    };

    // STEP 1: Check blockchain
    try {
        if (contract) {
            const [exists, timestamp, owner] = await contract.verifyDocument(hash);
            if (exists) {
                result.duplicate_on_chain = true;
                result.blockchainInfo = {
                    exists: true,
                    timestamp: timestamp,
                    owner: owner
                };
            }
        }
    } catch (error) {
        console.error('Error checking blockchain for duplicates:', error);
        // Continue to check database even if blockchain check fails
    }

    // STEP 2: Check database
    try {
        const response = await api.getDocumentByHash(hash);
        if (response && response.data) {
            result.duplicate_in_database = true;
            result.databaseInfo = response.data;
        }
    } catch (error) {
        // 404 means not found in database, which is fine
        if (error.status !== 404) {
            console.error('Error checking database for duplicates:', error);
        }
    }

    return result;
}

/**
 * Show duplicate warning UI
 */
function showDuplicateWarning(duplicateInfo, hash) {
    const card = document.getElementById('duplicate-warning-card');
    const content = document.getElementById('duplicate-warning-content');
    
    if (!card || !content) return;

    let html = '';
    let scenario = '';

    // Determine scenario
    if (duplicateInfo.duplicate_on_chain) {
        scenario = 'on_chain';
    } else if (duplicateInfo.duplicate_in_database) {
        scenario = 'database_only';
    } else {
        // Should not happen, but handle gracefully
        hideDuplicateWarning();
        return;
    }

    if (scenario === 'on_chain') {
        // Case A: Exists on blockchain
        const blockchainInfo = duplicateInfo.blockchainInfo;
        const timestamp = blockchainInfo.timestamp ? formatTimestamp(blockchainInfo.timestamp) : 'N/A';
        const owner = blockchainInfo.owner ? formatAddress(blockchainInfo.owner) : 'N/A';
        
        html = `
            <div class="alert alert-warning mb-3">
                <h6 class="alert-heading">
                    <i class="bi bi-exclamation-triangle-fill"></i> 
                    This document has already been notarized on blockchain
                </h6>
                <hr>
                <p class="mb-2"><strong>Document Hash:</strong> <code class="font-monospace small">${hash}</code></p>
                <p class="mb-2"><strong>Original Wallet Address:</strong> <code class="font-monospace">${blockchainInfo.owner || 'N/A'}</code></p>
                <p class="mb-0"><strong>Notarized At:</strong> ${timestamp}</p>
            </div>
            <div class="alert alert-info mb-0">
                <small><i class="bi bi-info-circle"></i> This document cannot be stored again. The hash already exists on the blockchain.</small>
            </div>
        `;
    } else if (scenario === 'database_only') {
        // Case B: Exists in database only
        const dbInfo = duplicateInfo.databaseInfo;
        const timestamp = dbInfo.timestamp ? new Date(dbInfo.timestamp).toLocaleString('vi-VN') : 'N/A';
        const wallet = dbInfo.wallet ? formatAddress(dbInfo.wallet) : 'N/A';
        const fileName = dbInfo.fileName || 'Unknown';
        
        html = `
            <div class="alert alert-warning mb-3">
                <h6 class="alert-heading">
                    <i class="bi bi-exclamation-triangle-fill"></i> 
                    This document exists in local history but was not found on blockchain
                </h6>
                <hr>
                <p class="mb-2"><strong>Document Hash:</strong> <code class="font-monospace small">${hash}</code></p>
                <p class="mb-2"><strong>File Name:</strong> ${fileName}</p>
                <p class="mb-2"><strong>Wallet Address:</strong> <code class="font-monospace">${dbInfo.wallet || 'N/A'}</code></p>
                <p class="mb-0"><strong>Stored At:</strong> ${timestamp}</p>
            </div>
            <div class="alert alert-info mb-3">
                <small><i class="bi bi-info-circle"></i> This document exists in the local database but was not found on the blockchain. You can re-submit it to the blockchain.</small>
            </div>
            <div class="d-flex gap-2">
                <button class="btn btn-primary" onclick="proceedWithResubmit('${hash}')">
                    <i class="bi bi-check-circle"></i> Re-submit to Blockchain
                </button>
                <button class="btn btn-secondary" onclick="hideDuplicateWarning()">
                    Cancel
                </button>
            </div>
        `;
    }

    content.innerHTML = html;
    card.style.display = 'block';
    
    // Scroll to warning
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/**
 * Hide duplicate warning (global function for onclick handler)
 * Only hides the UI, does not clear state
 */
window.hideDuplicateWarning = function() {
    const card = document.getElementById('duplicate-warning-card');
    if (card) {
        card.style.display = 'none';
    }
};

/**
 * Proceed with re-submitting document to blockchain (for database-only duplicates)
 */
let pendingResubmitHash = null;
let isProcessingResubmit = false; // Flag to prevent multiple simultaneous calls

window.proceedWithResubmit = async function(hash) {
    // Prevent multiple simultaneous calls
    if (isProcessingResubmit) {
        console.log('Resubmit already in progress, ignoring duplicate call');
        return;
    }
    
    try {
        isProcessingResubmit = true;
        pendingResubmitHash = hash;
        hideDuplicateWarning();
        // Continue with normal storeDocument flow (await to handle errors properly)
        await storeDocument();
    } catch (error) {
        console.error('Error in proceedWithResubmit:', error);
        updateStatus('Lỗi khi re-submit: ' + (error.message || 'Unknown error'), 'danger');
    } finally {
        isProcessingResubmit = false;
        pendingResubmitHash = null; // Reset after processing
    }
};

// ============================================
// Blockchain Operations
// ============================================

/**
 * Lưu hash lên blockchain với transaction status tracking
 */
// Flag to prevent multiple simultaneous calls to storeDocument
let isStoringDocument = false;

async function storeDocument() {
    // Prevent multiple simultaneous calls
    if (isStoringDocument) {
        console.log('storeDocument already in progress, ignoring duplicate call');
        return;
    }
    
    // Reset previous status
    txStatusManager.reset();
    
    // Disable buttons during transaction
    const storeBtn = document.querySelector('button[onclick="storeDocument()"]') || 
                     Array.from(document.querySelectorAll('button')).find(btn => btn.textContent.includes('Lưu Hash'));
    const verifyBtn = document.querySelector('button[onclick="verifyDocument()"]') || 
                     Array.from(document.querySelectorAll('button')).find(btn => btn.textContent.includes('Kiểm tra'));
    const originalStoreText = storeBtn ? storeBtn.innerHTML : '';
    const originalVerifyText = verifyBtn ? verifyBtn.innerHTML : '';
    
    if (storeBtn) {
        storeBtn.disabled = true;
        storeBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Processing...';
    }
    if (verifyBtn) {
        verifyBtn.disabled = true;
        verifyBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Processing...';
    }

    try {
        isStoringDocument = true;
        
        if (storeBtn) {
            storeBtn.disabled = true;
            storeBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Processing...';
        }
        if (verifyBtn) {
            verifyBtn.disabled = true;
            verifyBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Processing...';
        }

        // Kiểm tra kết nối
        if (!window.ethereum) {
            updateStatus('Vui lòng cài đặt MetaMask', 'danger');
            return;
        }
        
        if (!contract) {
            updateStatus('Đang kết nối với MetaMask...', 'info');
            await connectWallet();
            if (!contract) {
                txStatusManager.setState('failed', { error: 'Failed to connect wallet' });
                return;
            }
        }

        // Lấy dữ liệu và tính hash
        updateStatus('Đang tính toán mã băm...', 'info');
        const { data, hash, type } = await getCurrentDataAndHash();
        
        // Kiểm tra hash hợp lệ
        if (!hash || hash === '0x0000000000000000000000000000000000000000000000000000000000000000' || hash === '0x') {
            updateStatus('Hash không hợp lệ. Vui lòng nhập nội dung hoặc chọn file.', 'danger');
            return;
        }

        // Check if this is a resubmit (user clicked "Re-submit to Blockchain" for database-only duplicate)
        const isResubmit = pendingResubmitHash === hash;
        
        if (!isResubmit) {
            // STEP 1: Check for duplicates BEFORE sending transaction (only for new submissions)
            updateStatus('Đang kiểm tra trùng lặp...', 'info');
            const duplicateInfo = await checkDuplicates(hash);
            
            // Case A: Exists on blockchain - STOP and show warning
            if (duplicateInfo.duplicate_on_chain) {
                updateStatus('Tài liệu này đã được notarize trên blockchain!', 'warning');
                showDuplicateWarning(duplicateInfo, hash);
                await showVerificationResult(hash);
                
                // Disable store button (document already exists)
                if (storeBtn) {
                    storeBtn.disabled = true;
                    storeBtn.title = 'Document already exists on blockchain';
                }
                // Re-enable verify button
                if (verifyBtn) {
                    verifyBtn.disabled = false;
                    verifyBtn.innerHTML = originalVerifyText;
                }
                return;
            }
            
            // Case B: Exists in database only - Show warning and ask for confirmation
            if (duplicateInfo.duplicate_in_database) {
                updateStatus('Tài liệu này tồn tại trong database nhưng chưa có trên blockchain', 'info');
                showDuplicateWarning(duplicateInfo, hash);
                // Re-enable buttons (user can cancel or proceed)
                if (storeBtn) {
                    storeBtn.disabled = false;
                    storeBtn.innerHTML = originalStoreText;
                }
                if (verifyBtn) {
                    verifyBtn.disabled = false;
                    verifyBtn.innerHTML = originalVerifyText;
                }
                // Wait for user to click "Re-submit" button
                return;
            }
        } else {
            // This is a resubmit - skip duplicate check and proceed directly
            updateStatus('Đang re-submit tài liệu lên blockchain...', 'info');
            pendingResubmitHash = null; // Reset flag after confirming it's a resubmit
        }
        
        // Case C: New document (or resubmit) - Proceed with transaction
        
        // Step 1: Waiting for wallet signature
        txStatusManager.setState('waiting_for_wallet');
        
        // Step 2: Send transaction
        const tx = await contract.storeDocument(hash);
        txStatusManager.setState('transaction_sent', { txHash: tx.hash });
        updateStatus('Transaction sent: ' + tx.hash.substring(0, 10) + '...', 'info');
        
        // Step 3: Waiting for confirmation
        txStatusManager.setState('pending_confirmation', { txHash: tx.hash });
        
        // Step 4: Wait for confirmation
        const receipt = await tx.wait();
        
        // Step 5: Confirmed
        const block = await provider.getBlock(receipt.blockNumber);
        txStatusManager.setState('confirmed', {
            txHash: receipt.transactionHash,
            blockNumber: receipt.blockNumber,
            timestamp: block.timestamp * 1000 // Convert to milliseconds
        });
        
        updateStatus('Tài liệu đã được lưu trữ thành công trên blockchain!', 'success');
        
        // Hide any duplicate warnings
        hideDuplicateWarning();
        
        // Lưu vào backend API
        try {
            if (!signer) {
                throw new Error('Signer not available');
            }
            const walletAddress = await signer.getAddress();
            updateStatus('Đang lưu metadata vào database...', 'info');
            await api.saveDocument(hash, currentFileName || 'unknown', walletAddress);
            updateStatus('Đã lưu thành công trên blockchain và database!', 'success');
        } catch (apiError) {
            console.error('Error saving to API:', apiError);
            if (apiError.status === 409) {
                updateStatus('Document already exists (409)', 'warning');
            } else if (apiError.status === 500) {
                updateStatus('RPC or server error (500)', 'danger');
            } else if (apiError.status === 400) {
                updateStatus('Missing required fields (400)', 'warning');
            } else {
                updateStatus('Lỗi khi lưu vào database: ' + (apiError.message || 'Unknown error'), 'warning');
            }
        }
        
        // Hiển thị kết quả
        await showVerificationResult(hash);
        
        // Làm mới danh sách blockchain và history
        loadStoredDocuments();
        loadHistory();
        
    } catch (error) {
        console.error('Error storing document:', error);
        
        // Handle user rejection
        if (error.code === 4001) {
            txStatusManager.setState('rejected');
            updateStatus('Bạn đã từ chối giao dịch trong MetaMask', 'warning');
        } else {
            // Handle other errors
            const errorMsg = formatErrorMessage(error);
            txStatusManager.setState('failed', { error: errorMsg });
            
            if (error.message && error.message.includes('already exists')) {
                updateStatus('Hash này đã được lưu trữ trên blockchain!', 'warning');
            } else if (error.message && error.message.includes('insufficient funds')) {
                updateStatus('Số dư không đủ để thực hiện giao dịch', 'danger');
            } else {
                updateStatus('Có lỗi xảy ra: ' + errorMsg, 'danger');
            }
        }
    } finally {
        // Always reset the flag to allow future calls
        isStoringDocument = false;
        
        // Re-enable buttons
        if (storeBtn) {
            storeBtn.disabled = false;
            storeBtn.innerHTML = originalStoreText;
        }
        if (verifyBtn) {
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = originalVerifyText;
        }
    }
}

/**
 * Xác minh tài liệu trên blockchain (read-only, no transaction)
 */
async function verifyDocument() {
    // Reset status for verification (read-only operation)
    txStatusManager.reset();
    
    // Disable buttons during verification
    const storeBtn = document.querySelector('button[onclick="storeDocument()"]') || 
                     Array.from(document.querySelectorAll('button')).find(btn => btn.textContent.includes('Lưu Hash'));
    const verifyBtn = document.querySelector('button[onclick="verifyDocument()"]') || 
                      Array.from(document.querySelectorAll('button')).find(btn => btn.textContent.includes('Kiểm tra'));
    const originalVerifyText = verifyBtn ? verifyBtn.innerHTML : '';
    const originalStoreText = storeBtn ? storeBtn.innerHTML : '';
    
    if (verifyBtn) {
        verifyBtn.disabled = true;
        verifyBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Verifying...';
    }
    if (storeBtn) {
        storeBtn.disabled = true;
        storeBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Processing...';
    }

    try {
        // Kiểm tra kết nối
        if (!window.ethereum) {
            updateStatus('Vui lòng cài đặt MetaMask', 'danger');
            return;
        }
        
        if (!contract) {
            updateStatus('Đang kết nối với MetaMask...', 'info');
            await connectWallet();
            if (!contract) {
                txStatusManager.setState('failed', { error: 'Failed to connect wallet' });
                return;
            }
        }

        // Lấy dữ liệu và tính hash
        updateStatus('Đang tính toán mã băm...', 'info');
        const { hash } = await getCurrentDataAndHash();
        
        // Kiểm tra hash hợp lệ
        if (!hash || hash === '0x0000000000000000000000000000000000000000000000000000000000000000' || hash === '0x') {
            updateStatus('Hash không hợp lệ. Vui lòng nhập nội dung hoặc chọn file.', 'danger');
            return;
        }
        
        // Show status: verifying (read-only, no transaction)
        const card = document.getElementById('tx-status-card');
        const content = document.getElementById('tx-status-content');
        if (card && content) {
            card.style.display = 'block';
            content.innerHTML = `
                <div class="d-flex align-items-center">
                    <div class="spinner-border spinner-border-sm text-info me-2" role="status"></div>
                    <div>
                        <strong>Verifying document on blockchain...</strong>
                        <p class="mb-0 small text-muted">Reading contract state (no transaction required)</p>
                    </div>
                </div>
            `;
            content.className = 'alert alert-info mb-0';
        }
        
        // Xác minh trên blockchain
        updateStatus('Đang xác minh trên blockchain...', 'info');
        await showVerificationResult(hash);
        
        // Hide status after verification (read-only operation)
        if (card) card.style.display = 'none';
        updateStatus('Xác minh hoàn tất', 'success');
        
    } catch (error) {
        console.error('Error verifying document:', error);
        
        const errorMsg = formatErrorMessage(error);
        txStatusManager.setState('failed', { error: errorMsg });
        
        if (error.message.includes('Vui lòng nhập') || error.message.includes('Vui lòng chọn')) {
            updateStatus(error.message, 'warning');
        } else {
            updateStatus('Có lỗi xảy ra: ' + errorMsg, 'danger');
        }
    } finally {
        // Re-enable buttons
        if (verifyBtn) {
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = originalVerifyText;
        }
        if (storeBtn) {
            storeBtn.disabled = false;
            storeBtn.innerHTML = originalStoreText;
        }
    }
}

/**
 * Hiển thị kết quả xác minh
 */
async function showVerificationResult(hash) {
    // Kiểm tra hash hợp lệ trước khi gọi contract
    if (!hash || hash === '0x0000000000000000000000000000000000000000000000000000000000000000' || hash === '0x') {
        updateStatus('Hash không hợp lệ. Vui lòng nhập nội dung hoặc chọn file.', 'danger');
        return;
    }
    
    if (!contract) {
        updateStatus('Vui lòng kết nối với MetaMask trước', 'warning');
        return;
    }
    
    try {
        const [exists, timestamp, owner] = await contract.verifyDocument(hash);
        
        // Hiển thị card kết quả
        const resultCard = document.getElementById('result-card');
        if (resultCard) {
            resultCard.style.display = 'block';
        }
        
        // Hiển thị hash
        const hashInput = document.getElementById('result-hash');
        if (hashInput) {
            hashInput.value = hash;
        }
        
        // Hiển thị trạng thái
        const statusDiv = document.getElementById('result-status');
        if (statusDiv) {
            if (exists) {
                statusDiv.className = 'alert alert-success';
                statusDiv.innerHTML = '<i class="bi bi-check-circle"></i> <strong>Đã xác minh</strong> - Tài liệu tồn tại trên blockchain';
            } else {
                statusDiv.className = 'alert alert-danger';
                statusDiv.innerHTML = '<i class="bi bi-x-circle"></i> <strong>Chưa xác minh</strong> - Không tìm thấy tài liệu trên blockchain';
            }
        }
        
        // Hiển thị timestamp
        const timestampDiv = document.getElementById('result-timestamp');
        if (timestampDiv) {
            timestampDiv.textContent = exists ? formatTimestamp(timestamp) : 'N/A';
        }
        
        // Hiển thị owner
        const ownerDiv = document.getElementById('result-owner');
        if (ownerDiv) {
            ownerDiv.textContent = exists ? formatAddress(owner) : 'N/A';
        }
    
        if (exists) {
            updateStatus('Xác minh thành công! Tài liệu đã được lưu trữ trên blockchain.', 'success');
        } else {
            updateStatus('Không tìm thấy tài liệu trên blockchain. Vui lòng lưu trữ trước.', 'warning');
        }
        
    } catch (error) {
        console.error('Error showing verification result:', error);
        if (error.code === 'CALL_EXCEPTION' || error.message.includes('revert')) {
            if (hash === '0x0000000000000000000000000000000000000000000000000000000000000000') {
                updateStatus('Hash không hợp lệ. Vui lòng nhập nội dung hoặc chọn file trước khi kiểm tra.', 'danger');
            } else {
                updateStatus('Lỗi khi gọi contract. Có thể contract chưa được deploy hoặc địa chỉ contract không đúng.', 'danger');
            }
        } else {
            updateStatus('Có lỗi khi xác minh: ' + error.message, 'danger');
        }
    }
}

/**
 * Tải danh sách hash đã lưu trữ
 */
async function loadStoredDocuments() {
    if (!contract) {
        updateStatus('Vui lòng kết nối với MetaMask trước', 'warning');
        return;
    }
    
    const listDiv = document.getElementById('documents-list');
    const loadingDiv = document.getElementById('documents-loading');
    
    if (!listDiv || !loadingDiv) {
        console.error('Không tìm thấy elements để hiển thị danh sách');
        return;
    }
    
    try {
        listDiv.innerHTML = '';
        loadingDiv.classList.remove('d-none');
        
        // Kiểm tra xem contract có tồn tại không bằng cách gọi một hàm đơn giản
        try {
            // Lấy tổng số tài liệu
            const total = await contract.getTotalDocuments();
        
            if (total.toString() === '0') {
                listDiv.innerHTML = `
                    <div class="text-center text-muted py-4">
                        <i class="bi bi-inbox" style="font-size: 3rem;"></i>
                        <p class="mt-2">Chưa có hash nào được lưu trữ</p>
                    </div>
                `;
                loadingDiv.classList.add('d-none');
                return;
            }
            
            // Lấy thông tin từng hash
            const documents = [];
            for (let i = 0; i < total; i++) { // Lấy tất cả documents
                try {
                    const hash = await contract.getHashAtIndex(i);
                    const info = await contract.getDocumentInfo(hash);
                    documents.push({
                        hash: hash,
                        timestamp: info.timestamp.toString(),
                        owner: info.owner
                    });
                } catch (error) {
                    console.error(`Error loading document ${i}:`, error);
                }
            }
            
            // Sắp xếp theo timestamp (mới nhất trước)
            documents.sort((a, b) => parseInt(b.timestamp) - parseInt(a.timestamp));
            
            // Lưu vào biến global
            allDocuments = documents;
            currentPage = 1; // Reset về trang đầu
            
            // Hiển thị trang đầu tiên
            renderDocumentsPage();
        } catch (contractError) {
            // Lỗi khi gọi contract - có thể do contract chưa deploy hoặc address sai
            console.error('Error calling contract:', contractError);
            if (contractError.code === 'CALL_EXCEPTION' || contractError.message.includes('revert')) {
                listDiv.innerHTML = `
                    <div class="alert alert-warning">
                        <i class="bi bi-exclamation-triangle"></i> 
                        <strong>Contract chưa được deploy hoặc địa chỉ contract không đúng!</strong><br>
                        <small>Vui lòng kiểm tra lại địa chỉ contract trong file app.js (dòng 8) và đảm bảo contract đã được deploy trên mạng hiện tại.</small>
                    </div>
                `;
                updateStatus('Lỗi: Contract không tồn tại hoặc chưa được deploy. Vui lòng kiểm tra địa chỉ contract.', 'danger');
                // Ẩn phân trang khi có lỗi
                const paginationDiv = document.getElementById('documents-pagination');
                if (paginationDiv) paginationDiv.classList.add('d-none');
            } else {
                throw contractError; // Ném lại lỗi khác để xử lý ở catch bên ngoài
            }
        }
        
    } catch (error) {
        console.error('Error loading documents:', error);
        listDiv.innerHTML = `
            <div class="alert alert-danger">
                <i class="bi bi-exclamation-triangle"></i> 
                <strong>Lỗi khi tải danh sách:</strong><br>
                ${error.message || 'Không thể kết nối đến contract'}
            </div>
        `;
        updateStatus('Lỗi khi tải danh sách hash: ' + (error.message || 'Không xác định'), 'danger');
        // Ẩn phân trang khi có lỗi
        const paginationDiv = document.getElementById('documents-pagination');
        if (paginationDiv) paginationDiv.classList.add('d-none');
    } finally {
        loadingDiv.classList.add('d-none');
    }
}

/**
 * Render documents cho trang hiện tại
 */
function renderDocumentsPage() {
    const listDiv = document.getElementById('documents-list');
    const paginationDiv = document.getElementById('documents-pagination');
    
    if (!listDiv) return;
    
    if (allDocuments.length === 0) {
        listDiv.innerHTML = `
            <div class="text-center text-muted py-4">
                <i class="bi bi-inbox" style="font-size: 3rem;"></i>
                <p class="mt-2">Chưa có hash nào được lưu trữ</p>
            </div>
        `;
        if (paginationDiv) paginationDiv.classList.add('d-none');
        return;
    }
    
    // Tính toán phân trang
    const totalPages = Math.ceil(allDocuments.length / ITEMS_PER_PAGE);
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const endIndex = Math.min(startIndex + ITEMS_PER_PAGE, allDocuments.length);
    const pageDocuments = allDocuments.slice(startIndex, endIndex);
    
    // Hiển thị documents
    listDiv.innerHTML = pageDocuments.map((doc, index) => {
        const globalIndex = startIndex + index + 1;
        // Escape hash for HTML attribute
        const hashEscaped = doc.hash.replace(/'/g, "\\'").replace(/"/g, '&quot;');
        return `
            <div class="list-group-item">
                <div class="d-flex justify-content-between align-items-start mb-2">
                    <span class="badge bg-primary">#${globalIndex}</span>
                    <small class="text-muted">${formatTimestamp(doc.timestamp)}</small>
                </div>
                <div class="hash-display mb-2">${doc.hash}</div>
                <div class="d-flex justify-content-between align-items-center">
                    <small class="text-muted">
                        <i class="bi bi-person"></i> ${formatAddress(doc.owner)}
                    </small>
                    <div class="btn-group btn-group-sm" role="group">
                        <button class="btn btn-outline-primary" onclick="copyHashToClipboard('${hashEscaped}')" title="Sao chép Hash">
                            <i class="bi bi-clipboard"></i>
                        </button>
                        <button class="btn btn-outline-info" onclick="viewDocumentDetails('${hashEscaped}')" title="Xem chi tiết tài liệu">
                            <i class="bi bi-eye"></i> Chi tiết
                        </button>
                        <button class="btn btn-outline-success" onclick="downloadCertificateFromHistory('${hashEscaped}')" title="Tải chứng nhận xác thực">
                            <i class="bi bi-download"></i> Chứng nhận
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
    
    // Cập nhật phân trang
    if (paginationDiv) {
        if (totalPages > 1) {
            paginationDiv.classList.remove('d-none');
            
            // Cập nhật thông tin trang
            const infoDiv = document.getElementById('pagination-info');
            if (infoDiv) {
                infoDiv.textContent = `Trang ${currentPage} / ${totalPages} (Tổng: ${allDocuments.length} hash)`;
            }
            
            // Cập nhật nút Previous
            const prevBtn = document.getElementById('pagination-prev');
            if (prevBtn) {
                prevBtn.disabled = currentPage === 1;
            }
            
            // Cập nhật nút Next
            const nextBtn = document.getElementById('pagination-next');
            if (nextBtn) {
                nextBtn.disabled = currentPage === totalPages;
            }
        } else {
            paginationDiv.classList.add('d-none');
        }
    }
}

/**
 * Chuyển sang trang trước
 */
window.previousPage = function() {
    if (currentPage > 1) {
        currentPage--;
        renderDocumentsPage();
    }
};

/**
 * Chuyển sang trang sau
 */
window.nextPage = function() {
    const totalPages = Math.ceil(allDocuments.length / ITEMS_PER_PAGE);
    if (currentPage < totalPages) {
        currentPage++;
        renderDocumentsPage();
    }
};

// ============================================
// API Functions (History & Lookup)
// ============================================

/**
 * Load history from API
 */
async function loadHistory() {
    const container = document.getElementById('history-table-container');
    const spinner = document.getElementById('history-loading-spinner');
    const paginationDiv = document.getElementById('history-pagination');
    
    if (!container) return;
    
    try {
        spinner.classList.remove('d-none');
        container.innerHTML = '<div class="text-center py-2"><small>Loading...</small></div>';
        
        const response = await api.getAllDocuments();
        const documents = response.data || [];
        
        historyDocuments = documents;
        historyPage = 1;
        renderHistoryPage();
        
        if (paginationDiv) {
            const totalPages = Math.ceil(historyDocuments.length / HISTORY_ITEMS_PER_PAGE);
            paginationDiv.classList.toggle('d-none', totalPages <= 1);
        }
        
        updateStatus(`Đã tải ${documents.length} tài liệu từ cơ sở dữ liệu`, 'success');
    } catch (error) {
        console.error('Error loading history:', error);
        let errorMsg = 'Error loading history';
        if (error.status === 500) {
            errorMsg = 'RPC or server error (500)';
        } else if (error.message) {
            errorMsg = error.message;
        }
        container.innerHTML = `
            <div class="alert alert-danger">
                <strong>Error:</strong> ${errorMsg}
            </div>
        `;
        updateStatus(errorMsg, 'danger');
    } finally {
        spinner.classList.add('d-none');
    }
}

/**
 * Render trang lịch sử
 */
function renderHistoryPage() {
    const container = document.getElementById('history-table-container');
    const paginationDiv = document.getElementById('history-pagination');
    const infoDiv = document.getElementById('history-pagination-info');
    const prevBtn = document.getElementById('history-pagination-prev');
    const nextBtn = document.getElementById('history-pagination-next');
    
    if (!container) return;
    
    if (historyDocuments.length === 0) {
        container.innerHTML = `
            <div class="text-center text-muted py-4">
                <small>Chưa có tài liệu nào trong cơ sở dữ liệu</small>
            </div>
        `;
        if (paginationDiv) paginationDiv.classList.add('d-none');
        return;
    }
    
    const totalPages = Math.ceil(historyDocuments.length / HISTORY_ITEMS_PER_PAGE);
    const startIndex = (historyPage - 1) * HISTORY_ITEMS_PER_PAGE;
    const endIndex = Math.min(startIndex + HISTORY_ITEMS_PER_PAGE, historyDocuments.length);
    const pageDocs = historyDocuments.slice(startIndex, endIndex);
    
    const tableHTML = `
        <div class="table-responsive">
            <table class="table table-striped table-hover">
                <thead>
                    <tr>
                        <th>#</th>
                        <th>Hash</th>
                        <th>Tên File</th>
                        <th>Ví</th>
                        <th>Thời gian</th>
                        <th>Thao tác</th>
                    </tr>
                </thead>
                <tbody>
                    ${pageDocs.map((doc, index) => {
                        const hashEscaped = doc.hash.replace(/'/g, "\\'").replace(/"/g, '&quot;');
                        const globalIndex = startIndex + index + 1;
                        return `
                        <tr>
                            <td>${globalIndex}</td>
                            <td class="font-monospace small">${doc.hash.substring(0, 20)}...</td>
                            <td>${doc.fileName || 'N/A'}</td>
                            <td class="font-monospace small">${formatAddress(doc.wallet)}</td>
                            <td class="small">${new Date(doc.timestamp).toLocaleString('vi-VN')}</td>
                            <td>
                                <div class="d-flex gap-1 flex-wrap">
                                    <button class="btn btn-sm btn-outline-primary" onclick="copyHashToClipboard('${hashEscaped}')" title="Sao chép Hash">
                                        <i class="bi bi-clipboard"></i> Copy
                                    </button>
                                    <button class="btn btn-sm btn-outline-info" onclick="viewDocumentDetails('${hashEscaped}')" title="Xem chi tiết tài liệu">
                                        <i class="bi bi-eye"></i> Chi tiết
                                    </button>
                                    <button class="btn btn-sm btn-outline-success" onclick="downloadCertificateFromHistory('${hashEscaped}')" title="Tải chứng nhận xác thực">
                                        <i class="bi bi-download"></i> Chứng nhận
                                    </button>
                                </div>
                            </td>
                        </tr>
                    `;
                    }).join('')}
                </tbody>
            </table>
        </div>
        <div class="text-muted small text-center mt-2">
            Tổng cộng: ${historyDocuments.length} tài liệu
        </div>
    `;
    
    container.innerHTML = tableHTML;
    
    if (paginationDiv && infoDiv && prevBtn && nextBtn) {
        paginationDiv.classList.toggle('d-none', totalPages <= 1);
        infoDiv.textContent = `Trang ${historyPage} / ${totalPages}`;
        prevBtn.disabled = historyPage <= 1;
        nextBtn.disabled = historyPage >= totalPages;
    }
}

window.previousHistoryPage = function() {
    if (historyPage > 1) {
        historyPage--;
        renderHistoryPage();
    }
};

window.nextHistoryPage = function() {
    const totalPages = Math.ceil(historyDocuments.length / HISTORY_ITEMS_PER_PAGE);
    if (historyPage < totalPages) {
        historyPage++;
        renderHistoryPage();
    }
};

/**
 * View document details page
 */
window.viewDocumentDetails = function(hash) {
    if (!hash) {
        updateStatus('Hash không hợp lệ', 'danger');
        return;
    }
    window.location.href = `document.html?id=${encodeURIComponent(hash)}`;
};

/**
 * Download certificate from history table
 */
window.downloadCertificateFromHistory = async function(hash) {
    if (!hash) {
        alert('Hash không hợp lệ');
        return;
    }

    try {
        // Get frontend URL for QR code
        const frontendUrl = window.location.origin;
        
        // Show loading
        updateStatus('Đang tạo chứng nhận...', 'info');
        
        // Chuẩn hóa base URL (loại bỏ /api để tránh /api/api)
        const apiRoot = API_BASE.replace(/\/api$/, '');
        // Call certificate API
        const response = await fetch(`${apiRoot}/api/certificate/${encodeURIComponent(hash)}?frontendUrl=${encodeURIComponent(frontendUrl)}`);
        
        if (!response.ok) {
            if (response.status === 404) {
                throw new Error('Tài liệu không tìm thấy trong database. Vui lòng lưu tài liệu vào database trước khi tải chứng nhận.');
            }
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.message || `Server error: ${response.status}`);
        }
        
        // Check if response is PDF
        const contentType = response.headers.get('content-type');
        if (!contentType || !contentType.includes('application/pdf')) {
            // Try to get error message from response
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.message || 'Response is not a PDF file');
        }
        
        // Get PDF blob
        const blob = await response.blob();
        
        // Create download link
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `certificate-${hash.substring(0, 16)}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        
        updateStatus('Đã tải chứng nhận thành công!', 'success');
    } catch (error) {
        console.error('Error downloading certificate:', error);
        const errorMsg = error.message || 'Lỗi không xác định';
        updateStatus('Lỗi khi tải chứng nhận: ' + errorMsg, 'danger');
        alert('Không thể tải chứng nhận:\n' + errorMsg);
    }
};

/**
 * Lookup document by hash
 */
async function lookupHash(event) {
    event.preventDefault();
    
    const input = document.getElementById('lookup-hash-input');
    const resultDiv = document.getElementById('lookup-result');
    const spinner = document.getElementById('lookup-loading-spinner');
    const btn = document.getElementById('lookup-btn');
    
    if (!input || !resultDiv) return;
    
    const hash = input.value.trim();
    
    if (!hash) {
        updateStatus('Vui lòng nhập hash', 'warning');
        return;
    }
    
    try {
        spinner.classList.remove('d-none');
        btn.disabled = true;
        resultDiv.innerHTML = '<div class="text-center py-2"><small>Looking up...</small></div>';
        
        const response = await api.getDocumentByHash(hash);
        const doc = response.data;
        
        resultDiv.innerHTML = `
            <div class="alert alert-success">
                <h6 class="alert-heading">✓ Đã tìm thấy tài liệu</h6>
                <hr>
                <p class="mb-1"><strong>Hash:</strong> <code class="font-monospace">${doc.hash}</code></p>
                <p class="mb-1"><strong>Tên file:</strong> ${doc.fileName}</p>
                <p class="mb-1"><strong>Ví:</strong> <code class="font-monospace">${doc.wallet}</code></p>
                <p class="mb-0"><strong>Thời gian:</strong> ${new Date(doc.timestamp).toLocaleString('vi-VN')}</p>
            </div>
        `;
        updateStatus('Đã tìm thấy tài liệu trong cơ sở dữ liệu', 'success');
    } catch (error) {
        console.error('Error looking up hash:', error);
        let errorMsg = 'Error looking up document';
        if (error.status === 404) {
            errorMsg = 'Document not found (404)';
            resultDiv.innerHTML = `
                <div class="alert alert-warning">
                    <h6 class="alert-heading">⚠ Document Not Found</h6>
                    <p class="mb-0">No document found with hash: <code class="font-monospace">${hash}</code></p>
                </div>
            `;
        } else if (error.status === 500) {
            errorMsg = 'RPC or server error (500)';
            resultDiv.innerHTML = `
                <div class="alert alert-danger">
                    <strong>Server Error:</strong> ${errorMsg}
                </div>
            `;
        } else {
            errorMsg = error.message || 'Unknown error';
            resultDiv.innerHTML = `
                <div class="alert alert-danger">
                    <strong>Error:</strong> ${errorMsg}
                </div>
            `;
        }
        updateStatus(errorMsg, 'danger');
    } finally {
        spinner.classList.add('d-none');
        btn.disabled = false;
    }
}

// ============================================
// UI Helper Functions
// ============================================

/**
 * Copy hash vào clipboard
 */
function copyHash() {
    const hashInput = document.getElementById('result-hash');
    if (hashInput && hashInput.value) {
        hashInput.select();
        document.execCommand('copy');
        updateStatus('Đã sao chép hash vào clipboard!', 'success');
    }
}

/**
 * Copy hash vào clipboard từ danh sách
 */
function copyHashToClipboard(hash) {
    navigator.clipboard.writeText(hash).then(() => {
        updateStatus('Đã sao chép hash vào clipboard!', 'success');
    }).catch(err => {
        console.error('Error copying hash:', err);
        updateStatus('Không thể sao chép hash', 'danger');
    });
}

/**
 * Xử lý khi chọn file
 */
function handleFileSelect(event) {
    const file = event.target.files[0];
    if (file) {
        const fileInfo = document.getElementById('file-info');
        const fileName = document.getElementById('file-name');
        const fileSize = document.getElementById('file-size');
        
        fileName.textContent = file.name;
        fileSize.textContent = formatBytes(file.size);
        fileInfo.classList.remove('d-none');
    } else {
        document.getElementById('file-info').classList.add('d-none');
    }
    
    // Clear duplicate warning when new file is selected
    clearDuplicateState(); // This already hides the warning
}

/**
 * Clear duplicate state and re-enable buttons
 * This function handles both hiding the warning and clearing state
 */
function clearDuplicateState() {
    pendingResubmitHash = null;
    
    // Hide the warning card directly (avoid circular call)
    const card = document.getElementById('duplicate-warning-card');
    if (card) {
        card.style.display = 'none';
    }
    
    // Re-enable store button
    const storeBtn = document.querySelector('button[onclick="storeDocument()"]') || 
                     Array.from(document.querySelectorAll('button')).find(btn => btn.textContent.includes('Lưu Hash'));
    if (storeBtn) {
        storeBtn.disabled = false;
        storeBtn.title = '';
    }
}

/**
 * Handle text input change - clear duplicate warning
 */
function handleTextInputChange() {
    clearDuplicateState();
}

// ============================================
// Event Listeners & Initialization
// ============================================

// Khởi tạo ứng dụng khi trang tải xong
document.addEventListener('DOMContentLoaded', () => {
    console.log('Đang khởi tạo ứng dụng Blockchain Notary...');
    
    // Thêm sự kiện cho file input
    const fileInput = document.getElementById('document-file');
    if (fileInput) {
        fileInput.addEventListener('change', handleFileSelect);
    }
    
    // Thêm sự kiện cho text input
    const textInput = document.getElementById('document-text');
    if (textInput) {
        textInput.addEventListener('input', handleTextInputChange);
        textInput.addEventListener('paste', () => setTimeout(handleTextInputChange, 100));
    }

    // Kiểm tra kết nối
    checkConnection().catch(console.error);
    
    // Load history on page load
    loadHistory().catch(console.error);

    // Lắng nghe sự kiện thay đổi tài khoản
    if (window.ethereum) {
        window.ethereum.on('accountsChanged', async (accounts) => {
            console.log('Phát hiện thay đổi tài khoản:', accounts);
            if (accounts.length === 0) {
                // Người dùng đã ngắt kết nối
                const walletButton = document.getElementById('connect-wallet');
                const walletAddress = document.getElementById('wallet-address');
                
                if (walletButton) {
                    walletButton.innerHTML = '<i class="bi bi-wallet2"></i> Kết nối MetaMask';
                    walletButton.className = 'btn btn-light btn-sm';
                }
                if (walletAddress) {
                    walletAddress.classList.add('d-none');
                }
                
                contract = null;
                provider = null;
                signer = null;
                
                updateStatus('Đã ngắt kết nối ví MetaMask. Vui lòng nhấn nút "Kết nối MetaMask" để kết nối lại', 'info');
            } else {
                // Tài khoản thay đổi - reset và yêu cầu kết nối lại
                contract = null;
                provider = null;
                signer = null;
                
                const walletButton = document.getElementById('connect-wallet');
                const walletAddress = document.getElementById('wallet-address');
                
                if (walletButton) {
                    walletButton.innerHTML = '<i class="bi bi-wallet2"></i> Kết nối MetaMask';
                    walletButton.className = 'btn btn-light btn-sm';
                }
                if (walletAddress) {
                    walletAddress.classList.add('d-none');
                }
                
                updateStatus('Tài khoản đã thay đổi. Vui lòng nhấn nút "Kết nối MetaMask" để kết nối lại', 'warning');
            }
        });

        // Lắng nghe sự kiện thay đổi mạng
        window.ethereum.on('chainChanged', (chainId) => {
            console.log('Phát hiện thay đổi mạng:', chainId);
            window.location.reload();
        });
    } else {
        console.warn('MetaMask không được phát hiện');
        updateStatus('Vui lòng cài đặt MetaMask', 'danger');
    }
});

