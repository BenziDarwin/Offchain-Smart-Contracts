# Off-Chain Settlement Smart Contracts

Zero-knowledge proof-based settlement system for off-chain transactions on Ethereum.

## 🏗️ Architecture

This system consists of two main contracts:

1. **SettlementContract** - Manages payable transactions and handles settlement with ZK proof verification
2. **Groth16Verifier** - Template for zero-knowledge proof verification (requires production implementation)

## 📋 Prerequisites

- Node.js >= 18.0.0
- npm or yarn
- Hardhat

## 🚀 Installation

```bash
npm install
```

## 🔧 Configuration

1. Copy the environment template:
```bash
cp .env.example .env
```

2. Fill in your configuration:
   - RPC URLs for your target networks
   - Private key for deployment
   - Etherscan API key for verification

## 🧪 Testing

Run the complete test suite:

```bash
npx hardhat test
```

Run with gas reporting:

```bash
REPORT_GAS=true npx hardhat test
```

Run specific test file:

```bash
npx hardhat test test/SettlementContract.test.js
```

## 📦 Compilation

```bash
npx hardhat compile
```

## 🚢 Deployment

### Option 1: Using Hardhat Ignition (Recommended)

```bash
# Local network
npx hardhat ignition deploy ignition/modules/Settlement.js --network localhost

# Testnet (Sepolia)
npx hardhat ignition deploy ignition/modules/Settlement.js --network sepolia

# With initial funding
npx hardhat ignition deploy ignition/modules/Settlement.js --network sepolia --parameters '{"initialFunding": "1000000000000000000"}'
```

### Option 2: Using deployment script

```bash
# Local network
npx hardhat run scripts/deploy.js --network localhost

# Testnet
npx hardhat run scripts/deploy.js --network sepolia

# Mainnet (use with caution!)
npx hardhat run scripts/deploy.js --network mainnet
```

## 📝 Contract Interaction

### Using Hardhat Console

```bash
npx hardhat console --network localhost
```

```javascript
// Get contract instance
const Settlement = await ethers.getContractFactory("SettlementContract");
const settlement = await Settlement.attach("YOUR_CONTRACT_ADDRESS");

// Deposit funds
await settlement.deposit({ value: ethers.parseEther("1") });

// Create a payable
const txId = ethers.id("tx-001");
await settlement.createPayable(txId, "0xRecipientAddress", ethers.parseEther("0.5"));

// Settle with ZK proof
const proof = {
  a: [1, 2],
  b: [[3, 4], [5, 6]],
  c: [7, 8],
  publicSignals: [9, 10]
};
await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
```

## 🔐 Contract Verification

After deployment, verify on Etherscan:

```bash
npx hardhat verify --network sepolia YOUR_CONTRACT_ADDRESS
```

## 📚 Contract Functions

### SettlementContract

#### Public Functions
- `createPayable(bytes32 id, address to, uint256 amount)` - Create new payable transaction
- `settlePayable(bytes32 id, uint[2] a, uint[2][2] b, uint[2] c, uint[] publicSignals)` - Settle with ZK proof
- `deposit()` - Deposit ETH into contract
- `withdraw(uint256 amount)` - Withdraw ETH (owner only)
- `pause()` / `unpause()` - Emergency controls (owner only)
- `getPayable(bytes32 id)` - Get payable details
- `isSettled(bytes32 id)` - Check settlement status
- `getBalance()` - Get contract balance

### Groth16Verifier

#### Public Functions
- `verifyProof(uint[2] a, uint[2][2] b, uint[2] c, uint[] input)` - Verify ZK proof
- `validateProofStructure(uint[2] a, uint[2][2] b, uint[2] c)` - Validate proof format

## 🔒 Security Considerations

1. **ZK Proof Verification**: The current `Groth16Verifier` is a template. For production:
   - Generate actual circuit using Circom
   - Use snarkjs to export proper Solidity verifier
   - Replace template with generated verifier

2. **Access Control**: 
   - Only owner can create and settle payables
   - Implement multi-sig for production

3. **Pausability**: Emergency pause mechanism for critical situations

4. **Reentrancy**: Uses checks-effects-interactions pattern

## 🛣️ Production Roadmap

### Phase 1: ZK Circuit Implementation
- [ ] Design transaction circuit in Circom
- [ ] Generate trusted setup
- [ ] Export Solidity verifier
- [ ] Integrate verifier with SettlementContract

### Phase 2: Security Audit
- [ ] Complete security audit
- [ ] Implement recommended fixes
- [ ] Bug bounty program

### Phase 3: Deployment
- [ ] Deploy to testnet
- [ ] Extensive testing
- [ ] Deploy to mainnet

## 📊 Gas Estimates

| Function | Gas Cost (approx) |
|----------|-------------------|
| createPayable | ~80,000 |
| settlePayable | ~120,000 |
| deposit | ~45,000 |
| withdraw | ~30,000 |

*Note: Actual gas costs depend on network conditions and transaction parameters*

## 🧩 Integration with Rust Backend

The smart contracts are designed to work with the Rust off-chain system:

1. Rust generates ZK proofs using ark-groth16
2. Proofs are submitted to `settlePayable()` function
3. Contract verifies and executes settlement

### Contract Address Configuration

Set in your Rust `.env`:
```bash
SETTLEMENT_CONTRACT_ADDRESS=0xYourDeployedContractAddress
```

## 📄 License

MIT

## 🤝 Contributing

1. Fork the repository
2. Create your feature branch
3. Write tests for new features
4. Ensure all tests pass
5. Submit a pull request

## 📞 Support

For issues and questions:
- Open an issue on GitHub
- Check existing issues for solutions

## ⚠️ Disclaimer

This software is provided as-is. Use at your own risk. Always audit smart contracts before deploying to mainnet with real funds.
