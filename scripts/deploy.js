const hre = require("hardhat");

/**
 * Deployment script for SettlementContract
 * 
 * Usage:
 *   npx hardhat run scripts/deploy.js --network localhost
 *   npx hardhat run scripts/deploy.js --network sepolia
 */
async function main() {
  const [deployer] = await hre.ethers.getSigners();
  
  console.log("Deploying contracts with the account:", deployer.address);
  console.log("Account balance:", (await hre.ethers.provider.getBalance(deployer.address)).toString());
  
  // Deploy Groth16Verifier
  console.log("\n📝 Deploying Groth16Verifier...");
  const Verifier = await hre.ethers.getContractFactory("Groth16Verifier");
  const verifier = await Verifier.deploy();
  await verifier.waitForDeployment();
  const verifierAddress = await verifier.getAddress();
  
  console.log("✅ Groth16Verifier deployed to:", verifierAddress);
  
  // Deploy SettlementContract
  console.log("\n📝 Deploying SettlementContract...");
  const Settlement = await hre.ethers.getContractFactory("SettlementContract");
  const settlement = await Settlement.deploy();
  await settlement.waitForDeployment();
  const settlementAddress = await settlement.getAddress();
  
  console.log("✅ SettlementContract deployed to:", settlementAddress);
  
  // Optional: Fund the contract with initial ETH
  const initialFunding = hre.ethers.parseEther("1"); // 1 ETH
  console.log("\n💰 Funding contract with", hre.ethers.formatEther(initialFunding), "ETH...");
  const tx = await settlement.deposit({ value: initialFunding });
  await tx.wait();
  
  console.log("✅ Contract funded successfully");
  console.log("Contract balance:", hre.ethers.formatEther(await settlement.getBalance()), "ETH");
  
  // Summary
  console.log("\n" + "=".repeat(60));
  console.log("DEPLOYMENT SUMMARY");
  console.log("=".repeat(60));
  console.log("Deployer:", deployer.address);
  console.log("Network:", hre.network.name);
  console.log("Groth16Verifier:", verifierAddress);
  console.log("SettlementContract:", settlementAddress);
  console.log("Contract Balance:", hre.ethers.formatEther(await settlement.getBalance()), "ETH");
  console.log("=".repeat(60));
  
  // Save deployment addresses
  const fs = require("fs");
  const deploymentInfo = {
    network: hre.network.name,
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
    contracts: {
      Groth16Verifier: verifierAddress,
      SettlementContract: settlementAddress
    }
  };
  
  const deploymentsDir = "./deployments";
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir);
  }
  
  fs.writeFileSync(
    `${deploymentsDir}/${hre.network.name}.json`,
    JSON.stringify(deploymentInfo, null, 2)
  );
  
  console.log("\n📄 Deployment info saved to:", `${deploymentsDir}/${hre.network.name}.json`);
  
  // Verification instructions
  if (hre.network.name !== "hardhat" && hre.network.name !== "localhost") {
    console.log("\n📋 To verify contracts on Etherscan:");
    console.log(`npx hardhat verify --network ${hre.network.name} ${verifierAddress}`);
    console.log(`npx hardhat verify --network ${hre.network.name} ${settlementAddress}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
