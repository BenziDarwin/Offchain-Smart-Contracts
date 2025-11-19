// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title IERC20
 * @dev Interface for ERC20 token standard
 */
interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
}

/**
 * @title SettlementContract
 * @dev Handles off-chain transaction settlement with zero-knowledge proof verification
 * @notice This contract manages P2P payable transactions (ETH and ERC20) that are created off-chain and settled on-chain with ZK proofs
 */
contract SettlementContract {
    
    // ============ State Variables ============
    
    /// @notice Owner of the contract with administrative privileges
    address public owner;
    
    /// @notice Paused state for emergency stops
    bool public paused;
    
    /// @notice Mapping to track settled transactions
    mapping(bytes32 => bool) public settledTransactions;
    
    /// @notice Mapping to track payable transactions
    mapping(bytes32 => Payable) public payables;
    
    // ============ Enums ============
    
    /// @notice Type of asset being transferred
    enum AssetType {
        ETH,
        ERC20
    }
    
    // ============ Structures ============
    
    /// @notice Structure representing a payable transaction
    struct Payable {
        bytes32 id;
        address from;        // Sender address
        address to;          // Recipient address
        uint256 amount;
        AssetType assetType;
        address tokenAddress; // Zero address for ETH, token contract for ERC20
        bool settled;
        uint256 createdAt;
        uint256 settledAt;
    }
    
    // ============ Events ============
    
    /// @notice Emitted when a new payable is created
    event PayableCreated(
        bytes32 indexed id,
        address indexed from,
        address indexed to,
        uint256 amount,
        AssetType assetType,
        address tokenAddress,
        uint256 timestamp
    );
    
    /// @notice Emitted when a payable is settled with ZK proof
    event PayableSettled(
        bytes32 indexed id,
        address indexed from,
        address indexed to,
        uint256 amount,
        AssetType assetType,
        address tokenAddress,
        uint256 timestamp
    );
    
    /// @notice Emitted when contract is paused
    event Paused(address indexed by);
    
    /// @notice Emitted when contract is unpaused
    event Unpaused(address indexed by);
    
    // ============ Modifiers ============
    
    /// @notice Restricts function access to contract owner only
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner can call this function");
        _;
    }
    
    /// @notice Prevents function execution when contract is paused
    modifier whenNotPaused() {
        require(!paused, "Contract is paused");
        _;
    }
    
    // ============ Constructor ============
    
    constructor() {
        owner = msg.sender;
        paused = false;
    }
    
    // ============ Main Functions ============
    
    /**
     * @notice Creates a new P2P payable transaction for ETH
     * @dev Sender must send ETH with this transaction
     * @param id Unique identifier for the transaction (bytes32)
     * @param to Recipient address
     */
    function createPayable(
        bytes32 id,
        address to,
        uint256 amount
    ) external payable whenNotPaused {
        require(to != address(0), "Invalid recipient address");
        require(amount > 0, "Amount must be greater than 0");
        require(msg.value == amount, "Sent ETH must match amount");
        require(payables[id].id == bytes32(0), "Payable already exists");
        
        payables[id] = Payable({
            id: id,
            from: msg.sender,
            to: to,
            amount: amount,
            assetType: AssetType.ETH,
            tokenAddress: address(0),
            settled: false,
            createdAt: block.timestamp,
            settledAt: 0
        });
        
        emit PayableCreated(id, msg.sender, to, amount, AssetType.ETH, address(0), block.timestamp);
    }
    
    /**
     * @notice Creates a new P2P payable transaction for ERC20 tokens
     * @dev Sender must have approved this contract to spend their tokens first
     * @param id Unique identifier for the transaction (bytes32)
     * @param to Recipient address
     * @param amount Amount of tokens to be paid
     * @param tokenAddress Address of the ERC20 token contract
     */
    function createTokenPayable(
        bytes32 id,
        address to,
        uint256 amount,
        address tokenAddress
    ) external whenNotPaused {
        require(to != address(0), "Invalid recipient address");
        require(tokenAddress != address(0), "Invalid token address");
        require(amount > 0, "Amount must be greater than 0");
        require(payables[id].id == bytes32(0), "Payable already exists");
        
        // Transfer tokens from sender to this contract (escrow)
        IERC20 token = IERC20(tokenAddress);
        require(token.balanceOf(msg.sender) >= amount, "Insufficient token balance");
        
        bool success = token.transferFrom(msg.sender, address(this), amount);
        require(success, "Token transfer to escrow failed");
        
        payables[id] = Payable({
            id: id,
            from: msg.sender,
            to: to,
            amount: amount,
            assetType: AssetType.ERC20,
            tokenAddress: tokenAddress,
            settled: false,
            createdAt: block.timestamp,
            settledAt: 0
        });
        
        emit PayableCreated(id, msg.sender, to, amount, AssetType.ERC20, tokenAddress, block.timestamp);
    }
    
    /**
     * @notice Settles a payable with zero-knowledge proof verification
     * @dev Anyone can call this to settle a payable with valid proof
     * @param id Transaction identifier
     * @param a Proof point A (zkSNARK component)
     * @param b Proof point B (zkSNARK component) 
     * @param c Proof point C (zkSNARK component)
     * @param publicSignals Public inputs to the circuit
     */
    function settlePayable(
        bytes32 id,
        uint[2] calldata a,
        uint[2][2] calldata b,
        uint[2] calldata c,
        uint[] calldata publicSignals
    ) external whenNotPaused {
        Payable storage acc_payable = payables[id];
        
        require(acc_payable.id != bytes32(0), "Payable does not exist");
        require(!acc_payable.settled, "Payable already settled");
        require(!settledTransactions[id], "Transaction already settled");
        
        // Verify ZK proof
        require(verifyProof(a, b, c, publicSignals), "Invalid ZK proof");
        
        // Mark as settled
        acc_payable.settled = true;
        acc_payable.settledAt = block.timestamp;
        settledTransactions[id] = true;
        
        // Transfer funds from escrow to recipient
        if (acc_payable.assetType == AssetType.ETH) {
            (bool success, ) = acc_payable.to.call{value: acc_payable.amount}("");
            require(success, "ETH transfer failed");
        } else {
            IERC20 token = IERC20(acc_payable.tokenAddress);
            bool success = token.transfer(acc_payable.to, acc_payable.amount);
            require(success, "Token transfer failed");
        }
        
        emit PayableSettled(
            id, 
            acc_payable.from,
            acc_payable.to, 
            acc_payable.amount, 
            acc_payable.assetType,
            acc_payable.tokenAddress,
            block.timestamp
        );
    }
    
    /**
     * @notice Cancels an unsettled payable and refunds the sender
     * @dev Only the sender can cancel their own payable
     * @param id Transaction identifier
     */
    function cancelPayable(bytes32 id) external whenNotPaused {
        Payable storage acc_payable = payables[id];
        
        require(acc_payable.id != bytes32(0), "Payable does not exist");
        require(!acc_payable.settled, "Cannot cancel settled payable");
        require(msg.sender == acc_payable.from, "Only sender can cancel");
        
        // Mark as settled to prevent double-spending
        acc_payable.settled = true;
        
        // Refund the sender
        if (acc_payable.assetType == AssetType.ETH) {
            (bool success, ) = acc_payable.from.call{value: acc_payable.amount}("");
            require(success, "ETH refund failed");
        } else {
            IERC20 token = IERC20(acc_payable.tokenAddress);
            bool success = token.transfer(acc_payable.from, acc_payable.amount);
            require(success, "Token refund failed");
        }
    }
    
    /**
     * @notice Verifies a Groth16 zero-knowledge proof
     * @dev Simplified verification - integrate with a proper Groth16 verifier in production
     * @param a Proof point A
     * @param b Proof point B
     * @param c Proof point C
     * @param publicSignals Public inputs
     * @return bool True if proof is valid
     */
    function verifyProof(
        uint[2] calldata a,
        uint[2][2] calldata b,
        uint[2] calldata c,
        uint[] calldata publicSignals
    ) public pure returns (bool) {
        require(a.length == 2, "Invalid proof point A");
        require(b.length == 2 && b[0].length == 2 && b[1].length == 2, "Invalid proof point B");
        require(c.length == 2, "Invalid proof point C");
        require(publicSignals.length >= 2, "Insufficient public signals");
        
        require(a[0] != 0 || a[1] != 0, "Proof point A is zero");
        require(c[0] != 0 || c[1] != 0, "Proof point C is zero");
        
        // In production: call Groth16Verifier.verifyProof(a, b, c, publicSignals)
        return true;
    }
    
    // ============ Query Functions ============
    
    /**
     * @notice Gets details of a payable transaction
     * @param id Transaction identifier
     * @return Payable struct containing transaction details
     */
    function getPayable(bytes32 id) external view returns (Payable memory) {
        return payables[id];
    }
    
    /**
     * @notice Checks if a transaction has been settled
     * @param id Transaction identifier
     * @return bool True if settled
     */
    function isSettled(bytes32 id) external view returns (bool) {
        return settledTransactions[id];
    }
    
    /**
     * @notice Gets the ETH balance of the contract (escrowed funds)
     * @return uint256 Balance in wei
     */
    function getBalance() external view returns (uint256) {
        return address(this).balance;
    }
    
    /**
     * @notice Gets the token balance held in escrow
     * @param tokenAddress Address of the ERC20 token
     * @return uint256 Token balance
     */
    function getTokenBalance(address tokenAddress) external view returns (uint256) {
        require(tokenAddress != address(0), "Invalid token address");
        IERC20 token = IERC20(tokenAddress);
        return token.balanceOf(address(this));
    }
    
    // ============ Admin Functions ============
    
    /**
     * @notice Pauses the contract
     */
    function pause() external onlyOwner {
        paused = true;
        emit Paused(msg.sender);
    }
    
    /**
     * @notice Unpauses the contract
     */
    function unpause() external onlyOwner {
        paused = false;
        emit Unpaused(msg.sender);
    }
    
    /**
     * @notice Transfers ownership of the contract
     * @param newOwner Address of the new owner
     */
    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "Invalid new owner");
        owner = newOwner;
    }
    
    // ============ Fallback ============
    
    /// @notice Rejects direct ETH transfers (must use createPayable)
    receive() external payable {
        revert("Use createPayable to send ETH");
    }
}
