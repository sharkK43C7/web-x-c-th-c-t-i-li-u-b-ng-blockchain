// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/**
 * @title DocumentNotary
 * @dev Smart Contract để lưu trữ và xác thực hash của tài liệu trên blockchain
 * @notice Ứng dụng minh họa tính bất biến và xác thực của blockchain
 */
contract DocumentNotary {
    // Event để phát ra khi một tài liệu được lưu trữ
    event DocumentStored(
        bytes32 indexed documentHash, 
        uint256 timestamp, 
        address indexed sender
    );
    
    // Struct để lưu thông tin chi tiết của tài liệu
    struct DocumentInfo {
        bytes32 hash;
        uint256 timestamp;
        address owner;
    }
    
    // Mapping để lưu hash và timestamp
    mapping(bytes32 => uint256) private documents;
    
    // Mapping để lưu owner của mỗi hash
    mapping(bytes32 => address) private documentOwners;
    
    // Mảng để lưu tất cả các hash đã được lưu (để có thể truy xuất danh sách)
    bytes32[] private allHashes;
    
    /**
     * @dev Lưu hash của tài liệu lên blockchain
     * @param _documentHash Hash SHA256 của tài liệu cần lưu trữ
     */
    function storeDocument(bytes32 _documentHash) public {
        require(_documentHash != 0, "Invalid document hash");
        require(documents[_documentHash] == 0, "Document already exists");
        
        documents[_documentHash] = block.timestamp;
        documentOwners[_documentHash] = msg.sender;
        allHashes.push(_documentHash);
        
        emit DocumentStored(_documentHash, block.timestamp, msg.sender);
    }
    
    /**
     * @dev Xác minh xem một tài liệu có tồn tại trên blockchain không
     * @param _documentHash Hash của tài liệu cần xác minh
     * @return exists Trả về true nếu tài liệu tồn tại
     * @return timestamp Thời gian lưu trữ (0 nếu không tìm thấy)
     * @return owner Địa chỉ của người đã lưu tài liệu
     */
    function verifyDocument(bytes32 _documentHash) 
        public 
        view 
        returns (bool exists, uint256 timestamp, address owner) 
    {
        timestamp = documents[_documentHash];
        exists = timestamp != 0;
        owner = documentOwners[_documentHash];
        return (exists, timestamp, owner);
    }
    
    /**
     * @dev Lấy tổng số tài liệu đã được lưu trữ
     * @return Tổng số hash đã lưu
     */
    function getTotalDocuments() public view returns (uint256) {
        return allHashes.length;
    }
    
    /**
     * @dev Lấy hash tại một vị trí cụ thể trong danh sách
     * @param index Vị trí trong mảng
     * @return Hash tại vị trí đó
     */
    function getHashAtIndex(uint256 index) public view returns (bytes32) {
        require(index < allHashes.length, "Index out of bounds");
        return allHashes[index];
    }
    
    /**
     * @dev Lấy thông tin chi tiết của một hash
     * @param _documentHash Hash cần lấy thông tin
     * @return info Thông tin chi tiết của tài liệu
     */
    function getDocumentInfo(bytes32 _documentHash) 
        public 
        view 
        returns (DocumentInfo memory info) 
    {
        require(documents[_documentHash] != 0, "Document does not exist");
        return DocumentInfo({
            hash: _documentHash,
            timestamp: documents[_documentHash],
            owner: documentOwners[_documentHash]
        });
    }
}
