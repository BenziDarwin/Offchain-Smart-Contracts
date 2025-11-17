const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("SettlementContract", function () {
  
  // ============ Fixtures ============
  
  async function deploySettlementFixture() {
    const [owner, addr1, addr2, addr3] = await ethers.getSigners();
    
    const Settlement = await ethers.getContractFactory("SettlementContract");
    const settlement = await Settlement.deploy();
    
    const Verifier = await ethers.getContractFactory("Groth16Verifier");
    const verifier = await Verifier.deploy();
    
    return { settlement, verifier, owner, addr1, addr2, addr3 };
  }
  
  async function deployWithFundsFixture() {
    const fixture = await deploySettlementFixture();
    const { settlement, owner } = fixture;
    
    // Fund the contract with 10 ETH
    await settlement.deposit({ value: ethers.parseEther("10") });
    
    return fixture;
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
    
    it("Should have zero balance initially", async function () {
      const { settlement } = await loadFixture(deploySettlementFixture);
      expect(await settlement.getBalance()).to.equal(0);
    });
  });
  
  // ============ Deposit Tests ============
  
  describe("Deposits", function () {
    it("Should accept ETH deposits", async function () {
      const { settlement, addr1 } = await loadFixture(deploySettlementFixture);
      
      const depositAmount = ethers.parseEther("1");
      await expect(settlement.connect(addr1).deposit({ value: depositAmount }))
        .to.emit(settlement, "Deposited")
        .withArgs(addr1.address, depositAmount);
      
      expect(await settlement.getBalance()).to.equal(depositAmount);
    });
    
    it("Should accept deposits via receive function", async function () {
      const { settlement, addr1 } = await loadFixture(deploySettlementFixture);
      
      const depositAmount = ethers.parseEther("2");
      await expect(
        addr1.sendTransaction({
          to: await settlement.getAddress(),
          value: depositAmount
        })
      ).to.emit(settlement, "Deposited");
      
      expect(await settlement.getBalance()).to.equal(depositAmount);
    });
    
    it("Should reject zero deposits", async function () {
      const { settlement, addr1 } = await loadFixture(deploySettlementFixture);
      
      await expect(
        settlement.connect(addr1).deposit({ value: 0 })
      ).to.be.revertedWith("Must send ETH");
    });
  });
  
  // ============ Create Payable Tests ============
  
  describe("Create Payable", function () {
    it("Should create a payable transaction", async function () {
      const { settlement, owner, addr1 } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-001");
      const amount = ethers.parseEther("1");
      
      const tx = await settlement.createPayable(txId, addr1.address, amount);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(settlement, "PayableCreated")
        .withArgs(txId, addr1.address, amount, block.timestamp);
      
      const payable = await settlement.getPayable(txId);
      expect(payable.id).to.equal(txId);
      expect(payable.to).to.equal(addr1.address);
      expect(payable.amount).to.equal(amount);
      expect(payable.settled).to.equal(false);
    });
    
    it("Should allow non-owner to create payable", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-002");
      const amount = ethers.parseEther("1");
      
      // Non-owner can now create payables
      const tx = await settlement.connect(addr1).createPayable(txId, addr2.address, amount);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(settlement, "PayableCreated")
        .withArgs(txId, addr2.address, amount, block.timestamp);
      
      const payable = await settlement.getPayable(txId);
      expect(payable.to).to.equal(addr2.address);
    });
    
    it("Should reject zero amount", async function () {
      const { settlement, addr1 } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-003");
      
      await expect(
        settlement.createPayable(txId, addr1.address, 0)
      ).to.be.revertedWith("Amount must be greater than 0");
    });
    
    it("Should reject zero address", async function () {
      const { settlement } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-004");
      const amount = ethers.parseEther("1");
      
      await expect(
        settlement.createPayable(txId, ethers.ZeroAddress, amount)
      ).to.be.revertedWith("Invalid recipient address");
    });
    
    it("Should reject duplicate transaction IDs", async function () {
      const { settlement, addr1 } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-005");
      const amount = ethers.parseEther("1");
      
      await settlement.createPayable(txId, addr1.address, amount);
      
      await expect(
        settlement.createPayable(txId, addr1.address, amount)
      ).to.be.revertedWith("Payable already exists");
    });
    
    it("Should reject if insufficient contract balance", async function () {
      const { settlement, addr1 } = await loadFixture(deploySettlementFixture);
      
      const txId = ethers.id("tx-006");
      const amount = ethers.parseEther("1");
      
      await expect(
        settlement.createPayable(txId, addr1.address, amount)
      ).to.be.revertedWith("Insufficient contract balance");
    });
  });
  
  // ============ Settle Payable Tests ============
  
  describe("Settle Payable", function () {
    it("Should settle a payable with valid ZK proof", async function () {
      const { settlement, addr1 } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-101");
      const amount = ethers.parseEther("1");
      
      // Create payable
      await settlement.createPayable(txId, addr1.address, amount);
      
      // Mock ZK proof components
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      const balanceBefore = await ethers.provider.getBalance(addr1.address);
      
      // Settle payable
      const tx = await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(settlement, "PayableSettled")
        .withArgs(txId, addr1.address, amount, block.timestamp);
      
      const balanceAfter = await ethers.provider.getBalance(addr1.address);
      expect(balanceAfter - balanceBefore).to.equal(amount);
      
      // Check payable is marked as settled
      const payable = await settlement.getPayable(txId);
      expect(payable.settled).to.equal(true);
      expect(await settlement.isSettled(txId)).to.equal(true);
    });
    
    it("Should allow non-owner to settle with valid proof", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-102");
      const amount = ethers.parseEther("1");
      
      await settlement.createPayable(txId, addr2.address, amount);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      const balanceBefore = await ethers.provider.getBalance(addr2.address);
      
      // Non-owner can now settle with valid proof
      const tx = await settlement.connect(addr1).settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      const receipt = await tx.wait();
      const block = await ethers.provider.getBlock(receipt.blockNumber);
      
      await expect(tx)
        .to.emit(settlement, "PayableSettled")
        .withArgs(txId, addr2.address, amount, block.timestamp);
      
      const balanceAfter = await ethers.provider.getBalance(addr2.address);
      expect(balanceAfter - balanceBefore).to.equal(amount);
    });
    
    it("Should reject settlement of non-existent payable", async function () {
      const { settlement } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-999");
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      await expect(
        settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals)
      ).to.be.revertedWith("Payable does not exist");
    });
    
    it("Should reject double settlement", async function () {
      const { settlement, addr1 } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-103");
      const amount = ethers.parseEther("1");
      
      await settlement.createPayable(txId, addr1.address, amount);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      // First settlement
      await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      
      // Second settlement attempt
      await expect(
        settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals)
      ).to.be.revertedWith("Payable already settled");
    });
    
    it("Should reject invalid ZK proof", async function () {
      const { settlement, addr1 } = await loadFixture(deployWithFundsFixture);
      
      const txId = ethers.id("tx-104");
      const amount = ethers.parseEther("1");
      
      await settlement.createPayable(txId, addr1.address, amount);
      
      // Invalid proof - zero points
      const invalidProof = {
        a: [0, 0],
        b: [[1, 2], [3, 4]],
        c: [0, 0],
        publicSignals: [9, 10]
      };
      
      await expect(
        settlement.settlePayable(txId, invalidProof.a, invalidProof.b, invalidProof.c, invalidProof.publicSignals)
      ).to.be.revertedWith("Proof point A is zero");
    });
  });
  
  // ============ ZK Proof Verification Tests ============
  
  describe("ZK Proof Verification", function () {
    it("Should verify valid proof structure", async function () {
      const { settlement } = await loadFixture(deploySettlementFixture);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      expect(
        await settlement.verifyProof(proof.a, proof.b, proof.c, proof.publicSignals)
      ).to.equal(true);
    });
    
    it("Should reject proof with zero point A", async function () {
      const { settlement } = await loadFixture(deploySettlementFixture);
      
      const proof = {
        a: [0, 0],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      await expect(
        settlement.verifyProof(proof.a, proof.b, proof.c, proof.publicSignals)
      ).to.be.revertedWith("Proof point A is zero");
    });
    
    it("Should reject proof with zero point C", async function () {
      const { settlement } = await loadFixture(deploySettlementFixture);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [0, 0],
        publicSignals: [9, 10]
      };
      
      await expect(
        settlement.verifyProof(proof.a, proof.b, proof.c, proof.publicSignals)
      ).to.be.revertedWith("Proof point C is zero");
    });
    
    it("Should reject proof with insufficient public signals", async function () {
      const { settlement } = await loadFixture(deploySettlementFixture);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9] // Only 1 signal, need at least 2
      };
      
      await expect(
        settlement.verifyProof(proof.a, proof.b, proof.c, proof.publicSignals)
      ).to.be.revertedWith("Insufficient public signals");
    });
  });
  
  // ============ Admin Functions Tests ============
  
  describe("Admin Functions", function () {
    it("Should allow owner to withdraw", async function () {
      const { settlement, owner } = await loadFixture(deployWithFundsFixture);
      
      const withdrawAmount = ethers.parseEther("2");
      const balanceBefore = await ethers.provider.getBalance(owner.address);
      
      const tx = await settlement.withdraw(withdrawAmount);
      const receipt = await tx.wait();
      const gasUsed = receipt.gasUsed * receipt.gasPrice;
      
      const balanceAfter = await ethers.provider.getBalance(owner.address);
      
      expect(balanceAfter - balanceBefore + gasUsed).to.equal(withdrawAmount);
    });
    
    it("Should reject withdrawal from non-owner", async function () {
      const { settlement, addr1 } = await loadFixture(deployWithFundsFixture);
      
      await expect(
        settlement.connect(addr1).withdraw(ethers.parseEther("1"))
      ).to.be.revertedWith("Only owner can call this function");
    });
    
    it("Should reject withdrawal exceeding balance", async function () {
      const { settlement } = await loadFixture(deployWithFundsFixture);
      
      const balance = await settlement.getBalance();
      const excessAmount = balance + ethers.parseEther("1");
      
      await expect(
        settlement.withdraw(excessAmount)
      ).to.be.revertedWith("Insufficient balance");
    });
    
    it("Should pause and unpause contract", async function () {
      const { settlement, owner } = await loadFixture(deploySettlementFixture);
      
      // Pause
      await expect(settlement.pause())
        .to.emit(settlement, "Paused")
        .withArgs(owner.address);
      expect(await settlement.paused()).to.equal(true);
      
      // Unpause
      await expect(settlement.unpause())
        .to.emit(settlement, "Unpaused")
        .withArgs(owner.address);
      expect(await settlement.paused()).to.equal(false);
    });
    
    it("Should block operations when paused", async function () {
      const { settlement, addr1 } = await loadFixture(deployWithFundsFixture);
      
      await settlement.pause();
      
      const txId = ethers.id("tx-200");
      const amount = ethers.parseEther("1");
      
      await expect(
        settlement.createPayable(txId, addr1.address, amount)
      ).to.be.revertedWith("Contract is paused");
    });
    
    it("Should transfer ownership", async function () {
      const { settlement, addr1 } = await loadFixture(deploySettlementFixture);
      
      await settlement.transferOwnership(addr1.address);
      expect(await settlement.owner()).to.equal(addr1.address);
    });
    
    it("Should reject ownership transfer to zero address", async function () {
      const { settlement } = await loadFixture(deploySettlementFixture);
      
      await expect(
        settlement.transferOwnership(ethers.ZeroAddress)
      ).to.be.revertedWith("Invalid new owner");
    });
    
    it("Should reject pause from non-owner", async function () {
      const { settlement, addr1 } = await loadFixture(deploySettlementFixture);
      
      await expect(
        settlement.connect(addr1).pause()
      ).to.be.revertedWith("Only owner can call this function");
    });
    
    it("Should reject unpause from non-owner", async function () {
      const { settlement, owner, addr1 } = await loadFixture(deploySettlementFixture);
      
      // Owner pauses first
      await settlement.pause();
      
      // Non-owner tries to unpause
      await expect(
        settlement.connect(addr1).unpause()
      ).to.be.revertedWith("Only owner can call this function");
    });
  });
  
  // ============ Integration Tests ============
  
  describe("Integration Tests", function () {
    it("Should handle multiple payables", async function () {
      const { settlement, addr1, addr2, addr3 } = await loadFixture(deployWithFundsFixture);
      
      const transactions = [
        { id: ethers.id("tx-301"), to: addr1.address, amount: ethers.parseEther("1") },
        { id: ethers.id("tx-302"), to: addr2.address, amount: ethers.parseEther("2") },
        { id: ethers.id("tx-303"), to: addr3.address, amount: ethers.parseEther("0.5") }
      ];
      
      // Create all payables
      for (const tx of transactions) {
        await settlement.createPayable(tx.id, tx.to, tx.amount);
      }
      
      // Settle all payables
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      for (const tx of transactions) {
        await settlement.settlePayable(tx.id, proof.a, proof.b, proof.c, proof.publicSignals);
        expect(await settlement.isSettled(tx.id)).to.equal(true);
      }
    });
    
    it("Should handle full lifecycle", async function () {
      const { settlement, addr1 } = await loadFixture(deploySettlementFixture);
      
      // 1. Deposit funds
      await settlement.deposit({ value: ethers.parseEther("5") });
      expect(await settlement.getBalance()).to.equal(ethers.parseEther("5"));
      
      // 2. Create payable
      const txId = ethers.id("tx-400");
      const amount = ethers.parseEther("2");
      await settlement.createPayable(txId, addr1.address, amount);
      
      // 3. Settle payable
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      const balanceBefore = await ethers.provider.getBalance(addr1.address);
      await settlement.settlePayable(txId, proof.a, proof.b, proof.c, proof.publicSignals);
      const balanceAfter = await ethers.provider.getBalance(addr1.address);
      
      expect(balanceAfter - balanceBefore).to.equal(amount);
      expect(await settlement.getBalance()).to.equal(ethers.parseEther("3"));
    });
    
    it("Should allow anyone to settle their own payables", async function () {
      const { settlement, addr1, addr2 } = await loadFixture(deployWithFundsFixture);
      
      const txId1 = ethers.id("tx-500");
      const txId2 = ethers.id("tx-501");
      const amount = ethers.parseEther("1");
      
      // Create payables
      await settlement.connect(addr1).createPayable(txId1, addr1.address, amount);
      await settlement.connect(addr2).createPayable(txId2, addr2.address, amount);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        publicSignals: [9, 10]
      };
      
      // Each address settles their own
      await settlement.connect(addr1).settlePayable(txId1, proof.a, proof.b, proof.c, proof.publicSignals);
      await settlement.connect(addr2).settlePayable(txId2, proof.a, proof.b, proof.c, proof.publicSignals);
      
      expect(await settlement.isSettled(txId1)).to.equal(true);
      expect(await settlement.isSettled(txId2)).to.equal(true);
    });
  });
});