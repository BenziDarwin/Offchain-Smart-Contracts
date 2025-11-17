// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./SettlementVerifer.sol";

contract SettlementContract {
    ZKSettlementVerifier public verifier;

    struct Payable {
        address to;
        uint256 amount;
        bool paid;
    }

    mapping(bytes32 => Payable) public payables;

    event PayableCreated(bytes32 indexed id, address indexed to, uint256 amount);
    event PayableSettled(bytes32 indexed id, address indexed to, uint256 amount);

    constructor(address _verifier) {
        verifier = ZKSettlementVerifier(_verifier);
    }

    // Add a payable off-chain (OrbitDB ID)
    function createPayable(bytes32 id, address to, uint256 amount) external {
        require(payables[id].to == address(0), "Payable exists");

        payables[id] = Payable({
            to: to,
            amount: amount,
            paid: false
        });

        emit PayableCreated(id, to, amount);
    }

    // Settle a payable with ZK proof
    function settlePayable(
        bytes32 id,
        uint[2] memory a,
        uint[2][2] memory b,
        uint[2] memory c,
        uint[] memory publicSignals
    ) external {
        Payable storage p = payables[id];
        require(!p.paid, "Already paid");
        require(p.to != address(0), "Invalid payable");

        // Verify ZK proof
        require(verifier.verifyProof(a, b, c, publicSignals), "Invalid proof");

        p.paid = true;

        // Execute payment
        (bool sent, ) = p.to.call{value: p.amount}("");
        require(sent, "Payment failed");

        emit PayableSettled(id, p.to, p.amount);
    }

    // Contract can receive ETH
    receive() external payable {}
}
