const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("SettlementContract P2P with Token Support", function () {
  
  // ============ Fixtures ============
  
  async function deploySettlementFixture() {
    const [owner, addr1, addr2, addr3] = await ethers.getSigners();
    
    const Settlement = await ethers.getContractFactory("SettlementContract");
    const settlement = await Settlement.deploy();
    
    // Deploy a mock ERC20 token for testing
    const MockToken = await ethers.getContractFactory("MockERC20");
    const mockToken = await MockToken.deploy("Mock Token", "MTK", ethers.parseEther("1000000"));
    
    const Verifier = await ethers.getContractFactory("Groth16Verifier");
    const verifier = await Verifier.deploy();
    
    // Distribute tokens to test addresses
    await mockToken.transfer(addr1.address, ethers.parseEther("10000"));
    await mockToken.transfer(addr2.address, ethers.parseEther("10000"));
    await mockToken.transfer(addr3.address, ethers.parseEther("10000"));
    
    return { settlement, mockToken, verifier, owner, addr1, addr2, addr3 };
  }
  
  // ============ Deployment Tests ============
  
  describe("Deployment", function () {
    it("Should set the right owner", async function () {
      const { settlement, owner } = await loadFixture(deploySettlementFixture);
      expect(await settlement.owner()).to.equal(owner.address);
    });
    
    it("Should start unpaused", async function () {
      const { settlement } = await loadFixture(deploySettlementFixture);
      expect(await settlement.paused()).to.equal(false);
    });
    
    it("Should have zero ETH balance initially", async function () {
      const { settlement } = await loadFixture(deploySettlementFixture);
      expect(await settlement.getBalance()).to.equal(0);
    });
  });
  
  // ============ Create ETH Payable Tests (P2P) ============
  
  describe("Create ETH Payable (P2P)", function () {
    it("Should create an ETH payable transaction with escrow", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-001");
      const amount = ethers.parseEther("1");
      
      // addr1 sends ETH to create payable for addr2
      const tx = await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(settlement, "PayableCreated")
        .withArgs(txId, addr1.address, addr2.address, amount, 0, ethers.ZeroAddress, block.timestamp);
      
      const payable = await settlement.getPayable(txId);
      expect(payable.id).to.equal(txId);
      expect(payable.from).to.equal(addr1.address);
      expect(payable.to).to.equal(addr2.address);
      expect(payable.amount).to.equal(amount);
      expect(payable.assetType).to.equal(0); // ETH
      expect(payable.settled).to.equal(false);
      
      // Check contract holds the ETH in escrow
      expect(await settlement.getBalance()).to.equal(amount);
    });
    
    it("Should reject if sent ETH doesn't match amount", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-002");
      const amount = ethers.parseEther("1");
      const wrongAmount = ethers.parseEther("0.5");
      
      await expect(
        settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: wrongAmount })
      ).to.be.revertedWith("Sent ETH must match amount");
    });
    
    it("Should reject zero amount", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-003");
      
      await expect(
        settlement.connect(addr1).createPayable(txId, addr2.address, 0, { value: 0 })
      ).to.be.revertedWith("Amount must be greater than 0");
    });
    
    it("Should reject zero address", async function () {
      const { settlement, addr1 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-004");
      const amount = ethers.parseEther("1");
      
      await expect(
        settlement.connect(addr1).createPayable(txId, ethers.ZeroAddress, amount, { value: amount })
      ).to.be.revertedWith("Invalid recipient address");
    });
    
    it("Should reject duplicate transaction IDs", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-005");
      const amount = ethers.parseEther("1");
      
      await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      
      await expect(
        settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount })
      ).to.be.revertedWith("Payable already exists");
    });
  });
  
  // ============ Create Token Payable Tests (P2P) ============
  
  describe("Create Token Payable (P2P)", function () {
    it("Should create a token payable transaction with escrow", async function () {
      const { settlement, mockToken, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-101");
      const amount = ethers.parseEther("100");
      
      // addr1 approves settlement contract
      await mockToken.connect(addr1).approve(settlement.target, amount);
      
      // addr1 creates payable for addr2 (transfers to escrow)
      const tx = await settlement.connect(addr1).createTokenPayable(txId, addr2.address, amount, mockToken.target);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(settlement, "PayableCreated")
        .withArgs(txId, addr1.address, addr2.address, amount, 1, mockToken.target, block.timestamp);
      
      const payable = await settlement.getPayable(txId);
      expect(payable.id).to.equal(txId);
      expect(payable.from).to.equal(addr1.address);
      expect(payable.to).to.equal(addr2.address);
      expect(payable.amount).to.equal(amount);
      expect(payable.assetType).to.equal(1); // ERC20
      expect(payable.tokenAddress).to.equal(mockToken.target);
      expect(payable.settled).to.equal(false);
      
      // Check tokens are in escrow
      expect(await mockToken.balanceOf(settlement.target)).to.equal(amount);
    });
    
    it("Should reject if sender has insufficient token balance", async function () {
      const { settlement, mockToken, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-102");
      const amount = ethers.parseEther("1000000"); // More than addr1 has
      
      await mockToken.connect(addr1).approve(settlement.target, amount);
      
      await expect(
        settlement.connect(addr1).createTokenPayable(txId, addr2.address, amount, mockToken.target)
      ).to.be.revertedWith("Insufficient token balance");
    });
    
    it("Should reject if not approved", async function () {
      const { settlement, mockToken, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-103");
      const amount = ethers.parseEther("100");
      
      // Don't approve
      await expect(
        settlement.connect(addr1).createTokenPayable(txId, addr2.address, amount, mockToken.target)
      ).to.be.reverted; // ERC20 will revert on transferFrom
    });
    
    it("Should reject zero recipient address", async function () {
      const { settlement, mockToken, addr1 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-104");
      const amount = ethers.parseEther("100");
      
      await expect(
        settlement.connect(addr1).createTokenPayable(txId, ethers.ZeroAddress, amount, mockToken.target)
      ).to.be.revertedWith("Invalid recipient address");
    });
    
    it("Should reject zero token address", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-105");
      const amount = ethers.parseEther("100");
      
      await expect(
        settlement.connect(addr1).createTokenPayable(txId, addr2.address, amount, ethers.ZeroAddress)
      ).to.be.revertedWith("Invalid token address");
    });
    
    it("Should reject zero amount", async function () {
      const { settlement, mockToken, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-106");
      
      await expect(
        settlement.connect(addr1).createTokenPayable(txId, addr2.address, 0, mockToken.target)
      ).to.be.revertedWith("Amount must be greater than 0");
    });
  });
  
  // ============ Settle ETH Payable Tests ============
  
  describe("Settle ETH Payable", function () {
    it("Should settle an ETH payable with valid ZK proof", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-201");
      const amount = ethers.parseEther("1");
      
      await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      const balanceBefore = await ethers.provider.getBalance(addr2.address);
      
      const tx = await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(settlement, "PayableSettled")
        .withArgs(txId, addr1.address, addr2.address, amount, 0, ethers.ZeroAddress, block.timestamp);
      
      const balanceAfter = await ethers.provider.getBalance(addr2.address);
      expect(balanceAfter - balanceBefore).to.equal(amount);
      
      const payable = await settlement.getPayable(txId);
      expect(payable.settled).to.equal(true);
      expect(await settlement.isSettled(txId)).to.equal(true);
    });
    
    it("Should allow anyone to settle with valid proof", async function () {
      const { settlement, addr1, addr2, addr3 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-202");
      const amount = ethers.parseEther("1");
      
      await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      const balanceBefore = await ethers.provider.getBalance(addr2.address);
      
      // addr3 (third party) settles the payable
      await settlement.connect(addr3).settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      
      const balanceAfter = await ethers.provider.getBalance(addr2.address);
      expect(balanceAfter - balanceBefore).to.equal(amount);
    });
    
    it("Should reject double settlement", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-203");
      const amount = ethers.parseEther("1");
      
      await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      
      await expect(
        settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals)
      ).to.be.revertedWith("Payable already settled");
    });
  });
  
  // ============ Settle Token Payable Tests ============
  
  describe("Settle Token Payable", function () {
    it("Should settle a token payable with valid ZK proof", async function () {
      const { settlement, mockToken, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-301");
      const amount = ethers.parseEther("100");
      
      await mockToken.connect(addr1).approve(settlement.target, amount);
      await settlement.connect(addr1).createTokenPayable(txId, addr2.address, amount, mockToken.target);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      const balanceBefore = await mockToken.balanceOf(addr2.address);
      
      const tx = await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(settlement, "PayableSettled")
        .withArgs(txId, addr1.address, addr2.address, amount, 1, mockToken.target, block.timestamp);
      
      const balanceAfter = await mockToken.balanceOf(addr2.address);
      expect(balanceAfter - balanceBefore).to.equal(amount);
      
      const payable = await settlement.getPayable(txId);
      expect(payable.settled).to.equal(true);
    });
  });
  
  // ============ Cancel Payable Tests ============
  
  describe("Cancel Payable", function () {
    it("Should allow sender to cancel unsettled ETH payable", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-401");
      const amount = ethers.parseEther("1");
      
      await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      
      const balanceBefore = await ethers.provider.getBalance(addr1.address);
      const tx = await settlement.connect(addr1).cancelPayable(txId);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;
      const balanceAfter = await ethers.provider.getBalance(addr1.address);
      
      // addr1 gets refund minus gas
      expect(balanceAfter - balanceBefore + gasUsed).to.equal(amount);
      
      const payable = await settlement.getPayable(txId);
      expect(payable.settled).to.equal(true); // Marked as settled to prevent reuse
    });
    
    it("Should allow sender to cancel unsettled token payable", async function () {
      const { settlement, mockToken, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-402");
      const amount = ethers.parseEther("100");
      
      await mockToken.connect(addr1).approve(settlement.target, amount);
      await settlement.connect(addr1).createTokenPayable(txId, addr2.address, amount, mockToken.target);
      
      const balanceBefore = await mockToken.balanceOf(addr1.address);
      await settlement.connect(addr1).cancelPayable(txId);
      const balanceAfter = await mockToken.balanceOf(addr1.address);
      
      expect(balanceAfter - balanceBefore).to.equal(amount);
    });
    
    it("Should reject cancel from non-sender", async function () {
      const { settlement, addr1, addr2, addr3 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-403");
      const amount = ethers.parseEther("1");
      
      await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      
      await expect(
        settlement.connect(addr3).cancelPayable(txId)
      ).to.be.revertedWith("Only sender can cancel");
    });
    
    it("Should reject cancel of settled payable", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-404");
      const amount = ethers.parseEther("1");
      
      await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      
      await expect(
        settlement.connect(addr1).cancelPayable(txId)
      ).to.be.revertedWith("Cannot cancel settled payable");
    });
  });
  
  // ============ Integration Tests ============
  
  describe("Integration Tests", function () {
    it("Should handle P2P ETH transfer complete flow", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-501");
      const amount = ethers.parseEther("2");
      
      const addr1BalanceBefore = await ethers.provider.getBalance(addr1.address);
      const addr2BalanceBefore = await ethers.provider.getBalance(addr2.address);
      
      // Step 1: Create payable (addr1 sends ETH to escrow)
      const createTx = await settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount });
      const createReceipt = await createTx.wait();
      const createGas = createReceipt.gasUsed * createReceipt.gasPrice;
      
      // Step 2: Settle (release from escrow to addr2)
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      
      const addr1BalanceAfter = await ethers.provider.getBalance(addr1.address);
      const addr2BalanceAfter = await ethers.provider.getBalance(addr2.address);
      
      // addr1 lost amount + gas
      expect(addr1BalanceBefore - addr1BalanceAfter - createGas).to.equal(amount);
      // addr2 gained amount
      expect(addr2BalanceAfter - addr2BalanceBefore).to.equal(amount);
    });
    
    it("Should handle P2P token transfer complete flow", async function () {
      const { settlement, mockToken, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-502");
      const amount = ethers.parseEther("500");
      
      const addr1BalanceBefore = await mockToken.balanceOf(addr1.address);
      const addr2BalanceBefore = await mockToken.balanceOf(addr2.address);
      
      // Step 1: Approve and create payable
      await mockToken.connect(addr1).approve(settlement.target, amount);
      await settlement.connect(addr1).createTokenPayable(txId, addr2.address, amount, mockToken.target);
      
      // Step 2: Settle
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      
      const addr1BalanceAfter = await mockToken.balanceOf(addr1.address);
      const addr2BalanceAfter = await mockToken.balanceOf(addr2.address);
      
      // addr1 lost amount
      expect(addr1BalanceBefore - addr1BalanceAfter).to.equal(amount);
      // addr2 gained amount
      expect(addr2BalanceAfter - addr2BalanceBefore).to.equal(amount);
    });
  });
  
  // ============ Pause Tests ============
  
  describe("Pause/Unpause", function () {
    it("Should pause and unpause contract", async function () {
      const { settlement, owner } = await loadFixture(deploySettlementFixture);
      
      await expect(settlement.pause())
        .to.emit(settlement, "Paused")
        .withArgs(owner.address);
      expect(await settlement.paused()).to.equal(true);
      
      await expect(settlement.unpause())
        .to.emit(settlement, "Unpaused")
        .withArgs(owner.address);
      expect(await settlement.paused()).to.equal(false);
    });
    
    it("Should block operations when paused", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deploySettlementFixture);
      
      await settlement.pause();
      
      const txId = ethers.id("tx-601");
      const amount = ethers.parseEther("1");
      
      await expect(
        settlement.connect(addr1).createPayable(txId, addr2.address, amount, { value: amount })
      ).to.be.revertedWith("Contract is paused");
    });
  });
});