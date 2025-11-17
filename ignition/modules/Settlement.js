const { buildModule } = require("@nomicfoundation/hardhat-ignition/modules");

/**
 * Hardhat Ignition deployment module for SettlementContract
 * 
 * Usage:
 *   npx hardhat ignition deploy ignition/modules/Settlement.js --network localhost
 *   npx hardhat ignition deploy ignition/modules/Settlement.js --network sepolia
 */
module.exports = buildModule("SettlementModule", (m) => {
  
  // Optional: Get initial funding amount from parameters
  const initialFunding = m.getParameter("initialFunding", 0n);
  
  // Deploy Groth16Verifier first (if using separate verifier contract)
  const verifier = m.contract("Groth16Verifier");
  
  // Deploy SettlementContract
  const settlement = m.contract("SettlementContract");
  
  // If initial funding is provided, send ETH to the contract
  if (initialFunding > 0n) {
    m.call(settlement, "deposit", [], {
      value: initialFunding,
    });
  }
  
  return { 
    settlement,
    verifier 
  };
});
