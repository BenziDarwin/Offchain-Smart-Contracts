const hre = require("hardhat");
const fs = require("fs");

/**
 * Script to interact with deployed SettlementContract
 * 
 * Usage:
 *   npx hardhat run scripts/interact.js --network localhost
 */
async function main() {
  // Load deployment info
  const network = hre.network.name;
  const deploymentPath = `./deployments/${network}.json`;
  
  if (!fs.existsSync(deploymentPath)) {
    console.error(`❌ No deployment found for network: ${network}`);
    console.log("Please deploy first using: npx hardhat run scripts/deploy.js");
    process.exit(1);
  }
  
  const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
  const settlementAddress = deployment.contracts.SettlementContract;
  
  console.log("Interacting with SettlementContract at:", settlementAddress);
  console.log("Network:", network);
  console.log("");
  
  const [signer] = await hre.ethers.getSigners();
  const Settlement = await hre.ethers.getContractFactory("SettlementContract");
  const settlement = Settlement.attach(settlementAddress);
  
  // Check contract balance
  console.log("📊 Contract Status:");
  const balance = await settlement.getBalance();
  console.log("  Balance:", hre.ethers.formatEther(balance), "ETH");
  console.log("  Owner:", await settlement.owner());
  console.log("  Paused:", await settlement.paused());
  console.log("");
  
  // Example 1: Deposit funds
  console.log("💰 Example 1: Depositing 0.1 ETH...");
  try {
    const depositTx = await settlement.deposit({ 
      value: hre.ethers.parseEther("0.1") 
    });
    await depositTx.wait();
    console.log("  ✅ Deposit successful");
    console.log("  New balance:", hre.ethers.formatEther(await settlement.getBalance()), "ETH");
  } catch (error) {
    console.log("  ⚠️ Deposit failed:", error.message);
  }
  console.log("");
  
  // Example 2: Create a payable
  console.log("📝 Example 2: Creating a payable transaction...");
  const txId = hre.ethers.id("demo-tx-" + Date.now());
  const recipient = signer.address; // For demo, send to self
  const amount = hre.ethers.parseEther("0.01");
  
  try {
    const createTx = await settlement.createPayable(txId, recipient, amount);
    await createTx.wait();
    console.log("  ✅ Payable created");
    console.log("  Transaction ID:", txId);
    console.log("  Recipient:", recipient);
    console.log("  Amount:", hre.ethers.formatEther(amount), "ETH");
    
    const payable = await settlement.getPayable(txId);
    console.log("  Status: Pending");
  } catch (error) {
    console.log("  ⚠️ Create failed:", error.message);
  }
  console.log("");
  
  // Example 3: Settle with ZK proof
  console.log("🔐 Example 3: Settling with ZK proof...");
  const mockProof = {
    a: [1, 2],
    b: [[3, 4], [5, 6]],
    c: [7, 8],
    publicSignals: [9, 10]
  };
  
  try {
    const balanceBefore = await hre.ethers.provider.getBalance(recipient);
    
    const settleTx = await settlement.settlePayable(
      txId,
      mockProof.a,
      mockProof.b,
      mockProof.c,
      mockProof.publicSignals
    );
    const receipt = await settleTx.wait();
    
    const balanceAfter = await hre.ethers.provider.getBalance(recipient);
    const received = balanceAfter - balanceBefore;
    
    console.log("  ✅ Settlement successful");
    console.log("  Gas used:", receipt.gasUsed.toString());
    console.log("  Recipient received:", hre.ethers.formatEther(received), "ETH");
    console.log("  Settlement status:", await settlement.isSettled(txId) ? "Settled ✓" : "Pending");
  } catch (error) {
    console.log("  ⚠️ Settlement failed:", error.message);
  }
  console.log("");
  
  // Example 4: Query payable
  console.log("🔍 Example 4: Querying payable details...");
  try {
    const payable = await settlement.getPayable(txId);
    console.log("  ID:", payable.id);
    console.log("  To:", payable.to);
    console.log("  Amount:", hre.ethers.formatEther(payable.amount), "ETH");
    console.log("  Settled:", payable.settled);
    console.log("  Created At:", new Date(Number(payable.createdAt) * 1000).toISOString());
    if (payable.settled) {
      console.log("  Settled At:", new Date(Number(payable.settledAt) * 1000).toISOString());
    }
  } catch (error) {
    console.log("  ⚠️ Query failed:", error.message);
  }
  console.log("");
  
  // Final status
  console.log("📊 Final Contract Status:");
  const finalBalance = await settlement.getBalance();
  console.log("  Balance:", hre.ethers.formatEther(finalBalance), "ETH");
  console.log("");
  
  console.log("✅ Interaction complete!");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
