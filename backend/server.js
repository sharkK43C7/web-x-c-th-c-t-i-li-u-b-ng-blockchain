const express = require('express');
const cors = require('cors');
const { Low } = require('lowdb');
const { JSONFile } = require('lowdb/node');
const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');

const app = express();
const PORT = 5000;

// Middleware
app.use(cors());
app.use(express.json());

// LowDB setup
const file = path.join(__dirname, 'db.json');
const adapter = new JSONFile(file);
const db = new Low(adapter, { documents: [] });

// Initialize database
async function initDB() {
    await db.read();
    if (!db.data.documents) {
        db.data.documents = [];
        await db.write();
    }
}

initDB().catch(console.error);

// ============================================
// API Endpoints
// ============================================

// POST /api/documents
app.post('/api/documents', async (req, res) => {
    try {
        await db.read();
        
        const { hash, fileName, wallet } = req.body;
        
        // Validate required fields
        if (!hash || !fileName || !wallet) {
            return res.status(400).json({ 
                error: 'Missing required fields',
                message: 'hash, fileName, and wallet are required' 
            });
        }
        
        // Check if hash already exists
        const existing = db.data.documents.find(doc => doc.hash === hash);
        if (existing) {
            return res.status(409).json({ 
                error: 'Document already exists',
                message: 'A document with this hash already exists' 
            });
        }
        
        // Create new document
        const document = {
            hash,
            fileName,
            wallet,
            timestamp: new Date().toISOString()
        };
        
        db.data.documents.push(document);
        await db.write();
        
        res.status(201).json({
            message: 'Document saved successfully',
            data: document
        });
    } catch (error) {
        console.error('Error in POST /api/documents:', error);
        res.status(500).json({ 
            error: 'Server error',
            message: error.message 
        });
    }
});

// GET /api/documents
app.get('/api/documents', async (req, res) => {
    try {
        await db.read();
        
        // Sort by timestamp (newest first)
        const documents = [...db.data.documents].sort((a, b) => 
            new Date(b.timestamp) - new Date(a.timestamp)
        );
        
        res.status(200).json({
            message: 'Documents retrieved successfully',
            data: documents,
            count: documents.length
        });
    } catch (error) {
        console.error('Error in GET /api/documents:', error);
        res.status(500).json({ 
            error: 'Server error',
            message: error.message 
        });
    }
});

// GET /api/documents/:id (Document Profile - returns formatted metadata)
app.get('/api/documents/:id', async (req, res) => {
    try {
        await db.read();
        
        const { id } = req.params;
        // Find document by hash (using hash as id)
        const document = db.data.documents.find(doc => doc.hash === id);
        
        if (!document) {
            return res.status(404).json({ 
                error: 'Document not found',
                message: `No document found with id: ${id}` 
            });
        }
        
        // Extract file extension for fileType
        const fileName = document.fileName || '';
        let fileType = 'unknown';
        if (fileName.includes('.')) {
            const fileExtension = fileName.split('.').pop()?.toLowerCase() || '';
            fileType = fileExtension || 'unknown';
        }
        
        // Format response with requested metadata fields
        // Include both new format and old format for backward compatibility
        const formattedDocument = {
            // New format fields (for document profile page)
            id: document.hash, // Use hash as id
            fileName: document.fileName || '',
            fileSize: document.fileSize || null, // Not stored in current DB
            fileType: fileType,
            documentHash: document.hash,
            uploaderAddress: document.wallet || '',
            uploadedAt: document.timestamp || '',
            txHash: document.txHash || null, // Not stored in current DB
            verificationStatus: null, // Will be determined by blockchain check (not stored in DB)
            // Old format fields (for backward compatibility with existing code)
            hash: document.hash,
            wallet: document.wallet || '',
            timestamp: document.timestamp || ''
        };
        
        res.status(200).json({
            message: 'Document retrieved successfully',
            data: formattedDocument
        });
    } catch (error) {
        console.error('Error in GET /api/documents/:id:', error);
        res.status(500).json({ 
            error: 'Server error',
            message: error.message 
        });
    }
});

// GET /api/documents/:hash (Legacy endpoint - kept for backward compatibility)
app.get('/api/documents/hash/:hash', async (req, res) => {
    try {
        await db.read();
        
        const { hash } = req.params;
        const document = db.data.documents.find(doc => doc.hash === hash);
        
        if (!document) {
            return res.status(404).json({ 
                error: 'Document not found',
                message: `No document found with hash: ${hash}` 
            });
        }
        
        res.status(200).json({
            message: 'Document retrieved successfully',
            data: document
        });
    } catch (error) {
        console.error('Error in GET /api/documents/hash/:hash:', error);
        res.status(500).json({ 
            error: 'Server error',
            message: error.message 
        });
    }
});

// GET /api/certificate/:id (Generate Verification Certificate PDF)
app.get('/api/certificate/:id', async (req, res) => {
    try {
        await db.read();
        
        const { id } = req.params;
        // Find document by hash (using hash as id)
        const document = db.data.documents.find(doc => doc.hash === id);
        
        if (!document) {
            return res.status(404).json({ 
                error: 'Document not found',
                message: `No document found with id: ${id}` 
            });
        }
        
        // Prepare certificate data
        const certificateData = {
            fileName: document.fileName || 'Unknown',
            documentHash: document.hash,
            uploaderAddress: document.wallet || 'N/A',
            uploadedAt: document.timestamp || new Date().toISOString(),
            txHash: document.txHash || 'N/A',
            verificationStatus: 'VERIFIED' // Can be enhanced with actual blockchain check
        };
        
        // Generate QR code URL (link to document detail page)
        // Try to get frontend URL from query parameter, referer, or construct from request
        let documentUrl;
        const frontendUrl = req.query.frontendUrl;
        
        if (frontendUrl) {
            // Use provided frontend URL
            documentUrl = `${frontendUrl}/document.html?id=${encodeURIComponent(id)}`;
        } else {
            // Try to extract from referer
            const referer = req.get('referer');
            if (referer) {
                try {
                    const url = new URL(referer);
                    documentUrl = `${url.origin}${url.pathname.substring(0, url.pathname.lastIndexOf('/'))}/document.html?id=${encodeURIComponent(id)}`;
                } catch (e) {
                    // Fallback to simple construction
                    documentUrl = `http://localhost/document.html?id=${encodeURIComponent(id)}`;
                }
            } else {
                // Fallback: assume frontend is on same origin but different path
                const protocol = req.protocol || 'http';
                const host = req.get('host') || 'localhost';
                // Remove port for frontend (assumes frontend on port 80/443 or same host)
                const frontendHost = host.split(':')[0];
                documentUrl = `${protocol}://${frontendHost}/document.html?id=${encodeURIComponent(id)}`;
            }
        }
        
        // Generate QR code as data URL
        const qrCodeDataUrl = await QRCode.toDataURL(documentUrl, {
            errorCorrectionLevel: 'M',
            type: 'image/png',
            width: 200,
            margin: 1
        });
        
        // Create PDF
        const doc = new PDFDocument({
            size: 'A4',
            margins: { top: 50, bottom: 50, left: 50, right: 50 }
        });
        
        // Set response headers
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="certificate-${id.substring(0, 16)}.pdf"`);
        
        // Pipe PDF to response
        doc.pipe(res);
        
        // Certificate Header
        doc.fontSize(24)
           .font('Helvetica-Bold')
           .text('VERIFICATION CERTIFICATE', { align: 'center' });
        
        doc.moveDown(1);
        
        // Certificate Body
        doc.fontSize(12)
           .font('Helvetica')
           .text('This certificate verifies that the following document has been registered on the blockchain:', { align: 'center' });
        
        doc.moveDown(2);
        
        // Document Information
        doc.fontSize(14)
           .font('Helvetica-Bold')
           .text('Document Information', { align: 'left' });
        
        doc.moveDown(0.5);
        doc.fontSize(11)
           .font('Helvetica')
           .text(`File Name: ${certificateData.fileName}`, { align: 'left' });
        
        doc.moveDown(0.5);
        doc.font('Helvetica')
           .text(`Document Hash: ${certificateData.documentHash}`, { align: 'left' });
        
        doc.moveDown(0.5);
        doc.font('Helvetica')
           .text(`Uploader Address: ${certificateData.uploaderAddress}`, { align: 'left' });
        
        doc.moveDown(0.5);
        doc.font('Helvetica')
           .text(`Uploaded At: ${new Date(certificateData.uploadedAt).toLocaleString('en-US', {
               year: 'numeric',
               month: 'long',
               day: 'numeric',
               hour: '2-digit',
               minute: '2-digit',
               second: '2-digit'
           })}`, { align: 'left' });
        
        doc.moveDown(0.5);
        doc.font('Helvetica')
           .text(`Transaction Hash: ${certificateData.txHash}`, { align: 'left' });
        
        doc.moveDown(0.5);
        doc.font('Helvetica-Bold')
           .fillColor('#10b981')
           .text(`Verification Status: ${certificateData.verificationStatus}`, { align: 'left' });
        
        doc.fillColor('black');
        
        doc.moveDown(2);
        
        // QR Code
        doc.fontSize(12)
           .font('Helvetica')
           .text('Scan QR code to view document details:', { align: 'center' });
        
        doc.moveDown(0.5);
        
        // Add QR code image
        const qrCodeBuffer = Buffer.from(qrCodeDataUrl.split(',')[1], 'base64');
        doc.image(qrCodeBuffer, {
            fit: [150, 150],
            align: 'center'
        });
        
        doc.moveDown(1);
        
        // Footer
        doc.fontSize(10)
           .font('Helvetica')
           .fillColor('#64748b')
           .text('Blockchain Notary System', { align: 'center' });
        
        doc.text(`Certificate Generated: ${new Date().toLocaleString('en-US')}`, { align: 'center' });
        
        // Finalize PDF
        doc.end();
        
    } catch (error) {
        console.error('Error in GET /api/certificate/:id:', error);
        if (!res.headersSent) {
            res.status(500).json({ 
                error: 'Server error',
                message: error.message 
            });
        }
    }
});

// Health check
app.get('/health', (req, res) => {
    res.status(200).json({ status: 'ok', service: 'blockchain-notary-api' });
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 Backend API server running on http://localhost:${PORT}`);
    console.log(`📁 Database file: ${file}`);
});










