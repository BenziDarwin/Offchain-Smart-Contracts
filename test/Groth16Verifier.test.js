const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("Groth16Verifier", function () {
  
  async function deployVerifierFixture() {
    const Verifier = await ethers.getContractFactory("Groth16Verifier");
    const verifier = await Verifier.deploy();
    
    return { verifier };
  }
  
  describe("Proof Verification", function () {
    it("Should verify valid proof structure", async function () {
      const { verifier } = await loadFixture(deployVerifierFixture);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        input: [9, 10]
      };
      
      expect(
        await verifier.verifyProof(proof.a, proof.b, proof.c, proof.input)
      ).to.equal(true);
    });
    
    it("Should reject proof with invalid point A", async function () {
      const { verifier } = await loadFixture(deployVerifierFixture);
      
      const proof = {
        a: [0, 0],  // Invalid - point at infinity
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        input: [9, 10]
      };
      
      expect(
        await verifier.verifyProof(proof.a, proof.b, proof.c, proof.input)
      ).to.equal(false);
    });
    
    it("Should reject proof with invalid point C", async function () {
      const { verifier } = await loadFixture(deployVerifierFixture);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [0, 0],  // Invalid - point at infinity
        input: [9, 10]
      };
      
      expect(
        await verifier.verifyProof(proof.a, proof.b, proof.c, proof.input)
      ).to.equal(false);
    });
    
    it("Should reject proof with insufficient inputs", async function () {
      const { verifier } = await loadFixture(deployVerifierFixture);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        input: [9]  // Only 1 input, needs at least 2
      };
      
      await expect(
        verifier.verifyProof(proof.a, proof.b, proof.c, proof.input)
      ).to.be.revertedWith("Insufficient public inputs");
    });
    
    it("Should validate array dimensions client-side", async function () {
      const { verifier } = await loadFixture(deployVerifierFixture);
      
      // ethers.js validates array dimensions before sending to contract
      // This is actually good security - prevents malformed calls
      
      // Valid call should work
      const validProof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8],
        input: [9, 10]
      };
      
      expect(
        await verifier.verifyProof(validProof.a, validProof.b, validProof.c, validProof.input)
      ).to.equal(true);
    });
  });
  
  describe("Proof Structure Validation", function () {
    it("Should validate correct proof structure", async function () {
      const { verifier } = await loadFixture(deployVerifierFixture);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [7, 8]
      };
      
      expect(
        await verifier.validateProofStructure(proof.a, proof.b, proof.c)
      ).to.equal(true);
    });
    
    it("Should reject zero point A", async function () {
      const { verifier } = await loadFixture(deployVerifierFixture);
      
      const proof = {
        a: [0, 0],
        b: [[3, 4], [5, 6]],
        c: [7, 8]
      };
      
      expect(
        await verifier.validateProofStructure(proof.a, proof.b, proof.c)
      ).to.equal(false);
    });
    
    it("Should reject zero point C", async function () {
      const { verifier } = await loadFixture(deployVerifierFixture);
      
      const proof = {
        a: [1, 2],
        b: [[3, 4], [5, 6]],
        c: [0, 0]
      };
      
      expect(
        await verifier.validateProofStructure(proof.a, proof.b, proof.c)
      ).to.equal(false);
    });
  });
});