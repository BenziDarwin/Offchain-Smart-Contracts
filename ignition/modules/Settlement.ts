import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("Settlement", (m) => {
  // Deploy ZKSettlementVerifier first
  const verifier = m.contract("ZKSettlementVerifier");

  // Deploy SettlementContract with verifier.address as constructor arg
  const settlement = m.contract("SettlementContract", [verifier]);

  // Example: create a dummy payable (normally you would pass real OrbitDB ID)
  const dummyId = "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";
  const toAddress = m.getAccount(1); // example recipient
  const amount = 1n * 10n ** 18n; // 1 ETH

  m.call(settlement, "createPayable", [dummyId, toAddress, amount]);

  // Example: settle the payable with dummy ZK proof
  // Normally you would generate a real proof from Circom/snarkjs
  const a = [0n, 0n] as [bigint, bigint];
  const b = [
    [0n, 0n],
    [0n, 0n],
  ] as [[bigint, bigint], [bigint, bigint]];
  const c = [0n, 0n] as [bigint, bigint];
  const publicSignals: bigint[] = [];

  m.call(settlement, "settlePayable", [dummyId, a, b, c, publicSignals]);

  return { verifier, settlement };
});
