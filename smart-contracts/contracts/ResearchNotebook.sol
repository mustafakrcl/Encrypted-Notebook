// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

contract ResearchNotebook {
    event RoomCreated(uint256 indexed roomId, string name, address indexed owner);
    event MemberAdded(uint256 indexed roomId, address indexed member);

    // Oda ID -> Üye Adresi -> Yetkili mi?
    mapping(uint256 => mapping(address => bool)) public roomMembers;
    // Oda ID -> Sahibi Kim?
    mapping(uint256 => address) public roomOwners;
    
    uint256 public nextRoomId = 1;

    function createRoom(string calldata _name) external returns (uint256) {
        uint256 roomId = nextRoomId++;
        roomOwners[roomId] = msg.sender;
        roomMembers[roomId][msg.sender] = true; 
        
        emit RoomCreated(roomId, _name, msg.sender);
        emit MemberAdded(roomId, msg.sender);
        return roomId;
    }

    function addMember(uint256 roomId, address newMember) external {
        require(msg.sender == roomOwners[roomId], "Only owner can add members");
        require(!roomMembers[roomId][newMember], "Address is already a member");

        roomMembers[roomId][newMember] = true;
        emit MemberAdded(roomId, newMember);
    }

    function isMember(uint256 roomId, address user) external view returns (bool) {
        return roomMembers[roomId][user];
    }
}