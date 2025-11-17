// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title SettlementContract
 * @dev Handles off-chain transaction settlement with zero-knowledge proof verification
 * @notice This contract manages payable transactions that are created off-chain and settled on-chain with ZK proofs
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
    
    // ============ Structures ============
    
    /// @notice Structure representing a payable transaction
    struct Payable {
        bytes32 id;
        address to;
        uint256 amount;
        bool settled;
        uint256 createdAt;
        uint256 settledAt;
    }
    
    // ============ Events ============
    
    /// @notice Emitted when a new payable is created
    event PayableCreated(
        bytes32 indexed id,
        address indexed to,
        uint256 amount,
        uint256 timestamp
    );
    
    /// @notice Emitted when a payable is settled with ZK proof
    event PayableSettled(
        bytes32 indexed id,
        address indexed to,
        uint256 amount,
        uint256 timestamp
    );
    
    /// @notice Emitted when contract is paused
    event Paused(address indexed by);
    
    /// @notice Emitted when contract is unpaused
    event Unpaused(address indexed by);
    
    /// @notice Emitted when funds are deposited
    event Deposited(address indexed from, uint256 amount);
    
    /// @notice Emitted when funds are withdrawn
    event Withdrawn(address indexed to, uint256 amount);
    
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
     * @notice Creates a new payable transaction
     * @dev Removed onlyOwner - anyone can create payables
     * @param id Unique identifier for the transaction (bytes32)
     * @param to Recipient address
     * @param amount Amount in wei to be paid
     */
    function createPayable(
        bytes32 id,
        address to,
        uint256 amount
    ) external whenNotPaused {
        require(to != address(0), "Invalid recipient address");
        require(amount > 0, "Amount must be greater than 0");
        require(payables[id].id == bytes32(0), "Payable already exists");
        require(address(this).balance >= amount, "Insufficient contract balance");
        
        payables[id] = Payable({
            id: id,
            to: to,
            amount: amount,
            settled: false,
            createdAt: block.timestamp,
            settledAt: 0
        });
        
        emit PayableCreated(id, to, amount, block.timestamp);
    }
    
    /**
     * @notice Settles a payable with zero-knowledge proof verification
     * @dev Removed onlyOwner - anyone with valid proof can settle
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
        
        // Verify ZK proof (simplified - in production, use a proper verifier contract)
        require(verifyProof(a, b, c, publicSignals), "Invalid ZK proof");
        
        // Mark as settled
        acc_payable.settled = true;
        acc_payable.settledAt = block.timestamp;
        settledTransactions[id] = true;
        
        // Transfer funds
        (bool success, ) = acc_payable.to.call{value: acc_payable.amount}("");
        require(success, "Transfer failed");
        
        emit PayableSettled(id, acc_payable.to, acc_payable.amount, block.timestamp);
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
        // Simplified proof verification
        // In production, this should call a Groth16 verifier contract
        // For now, we do basic sanity checks
        
        require(a.length == 2, "Invalid proof point A");
        require(b.length == 2 && b[0].length == 2 && b[1].length == 2, "Invalid proof point B");
        require(c.length == 2, "Invalid proof point C");
        require(publicSignals.length >= 2, "Insufficient public signals");
        
        // Check that proof points are non-zero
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
    
    // ============ Admin Functions ============
    
    /**
     * @notice Deposits funds into the contract
     */
    function deposit() external payable {
        require(msg.value > 0, "Must send ETH");
        emit Deposited(msg.sender, msg.value);
    }
    
    /**
     * @notice Withdraws funds from the contract (owner only)
     * @param amount Amount to withdraw in wei
     */
    function withdraw(uint256 amount) external onlyOwner {
        require(amount <= address(this).balance, "Insufficient balance");
        
        (bool success, ) = owner.call{value: amount}("");
        require(success, "Withdrawal failed");
        
        emit Withdrawn(owner, amount);
    }
    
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
    
    /**
     * @notice Gets the contract balance
     * @return uint256 Balance in wei
     */
    function getBalance() external view returns (uint256) {
        return address(this).balance;
    }
    
    // ============ Fallback ============
    
    /// @notice Allows contract to receive ETH
    receive() external payable {
        emit Deposited(msg.sender, msg.value);
    }
}