const hre = require("hardhat");

/**
 * Deployment script for SettlementContract and MockERC20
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
  
  // Deploy MockERC20
  console.log("\n📝 Deploying MockERC20...");
  const tokenName = "Mock Token";
  const tokenSymbol = "MTK";
  const initialSupply = hre.ethers.parseEther("1000000"); // 1 million tokens with 18 decimals
  
  const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
  const token = await MockERC20.deploy(tokenName, tokenSymbol, initialSupply);
  await token.waitForDeployment();
  const tokenAddress = await token.getAddress();
  
  console.log("✅ MockERC20 deployed to:", tokenAddress);
  console.log("   Token Name:", await token.name());
  console.log("   Token Symbol:", await token.symbol());
  console.log("   Total Supply:", hre.ethers.formatEther(await token.totalSupply()), "tokens");
  console.log("   Deployer (Token Holder):", deployer.address);
  console.log("   Deployer Balance:", hre.ethers.formatEther(await token.balanceOf(deployer.address)), "tokens");
  
  // Optional: Fund the settlement contract with initial ETH
  const initialFunding = hre.ethers.parseEther("1"); // 1 ETH
  console.log("\n💰 Funding SettlementContract with", hre.ethers.formatEther(initialFunding), "ETH...");
  const tx = await settlement.deposit({ value: initialFunding });
  await tx.wait();
  
  console.log("✅ SettlementContract funded successfully");
  console.log("Contract balance:", hre.ethers.formatEther(await settlement.getBalance()), "ETH");
  
  // Summary
  console.log("\n" + "=".repeat(70));
  console.log("DEPLOYMENT SUMMARY");
  console.log("=".repeat(70));
  console.log("Deployer:", deployer.address);
  console.log("Network:", hre.network.name);
  console.log("-".repeat(70));
  console.log("Groth16Verifier:", verifierAddress);
  console.log("SettlementContract:", settlementAddress);
  console.log("MockERC20:", tokenAddress);
  console.log("-".repeat(70));
  console.log("Settlement Balance:", hre.ethers.formatEther(await settlement.getBalance()), "ETH");
  console.log("Token Supply:", hre.ethers.formatEther(await token.totalSupply()), "tokens");
  console.log("Token Holder:", deployer.address);
  console.log("=".repeat(70));
  
  // Save deployment addresses
  const fs = require("fs");
  const deploymentInfo = {
    network: hre.network.name,
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
    contracts: {
      Groth16Verifier: verifierAddress,
      SettlementContract: settlementAddress,
      MockERC20: {
        address: tokenAddress,
        name: await token.name(),
        symbol: await token.symbol(),
        decimals: await token.decimals(),
        totalSupply: (await token.totalSupply()).toString(),
        initialHolder: deployer.address
      }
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
  
  // Create .env template
  console.log("\n📋 Add these to your .env file:");
  console.log(`SETTLEMENT_CONTRACT_ADDRESS=${settlementAddress}`);
  console.log(`VERIFIER_CONTRACT_ADDRESS=${verifierAddress}`);
  console.log(`TOKEN_CONTRACT_ADDRESS=${tokenAddress}`);
  
  // Verification instructions
  if (hre.network.name !== "hardhat" && hre.network.name !== "localhost") {
    console.log("\n🔍 To verify contracts on Etherscan:");
    console.log(`npx hardhat verify --network ${hre.network.name} ${verifierAddress}`);
    console.log(`npx hardhat verify --network ${hre.network.name} ${settlementAddress}`);
    console.log(`npx hardhat verify --network ${hre.network.name} ${tokenAddress} "${tokenName}" "${tokenSymbol}" ${initialSupply.toString()}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });