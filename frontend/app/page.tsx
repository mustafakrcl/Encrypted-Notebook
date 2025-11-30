"use client";

import { useState, useEffect } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, useWriteContract, useWaitForTransactionReceipt, usePublicClient, useReadContract } from "wagmi";
import { CONTRACT_ADDRESS } from "./constants";
import { CONTRACT_ABI } from "./constants"; 

// --- TACo Integration Imports ---
import { useEthersSigner } from "../utils/ethersAdapter"; // The bridge we created
import { encryptNote, decryptNote } from "../utils/tacoService"; // The TACo logic

// --- Types ---
type Room = {
  id: string; // Database ID (UUID)
  name: string;
  owner_address: string;
  blockchain_room_id?: number; // Blockchain'deki room ID (uint256)
};

type Note = {
  id: string;
  room_id: string;
  author_address: string;
  title: string; // Stores stringified Encrypted JSON
  body: string;  // Stores stringified Encrypted JSON
  created_at: string;
};

// Helper type to store decrypted content in UI state locally
type DecryptedContent = {
  [noteId: string]: {
    title: string;
    body: string;
  };
};

export default function Home() {
  // Wagmi Hooks
  const { address, isConnected } = useAccount();
  
  // 1. Get Ethers Signer (Crucial for TACo operations)
  // We use chainId 80002 for Polygon Amoy
  const signer = useEthersSigner({ chainId: 80002 });

  // Blockchain Write Hook
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();

  // --- State Management ---
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  
  // Decrypted Cache: Stores plain text notes temporarily after decryption
  const [decryptedCache, setDecryptedCache] = useState<DecryptedContent>({}); 
  
  // Forms
  const [newRoomName, setNewRoomName] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  
  // Loading States
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [isEncrypting, setIsEncrypting] = useState(false);
  const [isDecryptingAll, setIsDecryptingAll] = useState(false);

  // --- 2. Data Fetching ---

  // Fetch Rooms on Load
  useEffect(() => {
    fetch("http://localhost:3001/api/rooms")
      .then((res) => res.json())
      .then((data) => setRooms(data))
      .catch((err) => console.error("Error fetching rooms:", err));
  }, []);

  // Fetch Notes when a Room is selected
  useEffect(() => {
    if (!selectedRoom) return;
    
    // Clear previous decrypted cache when changing rooms for security
    setDecryptedCache({}); 
    
    fetch(`http://localhost:3001/api/rooms/${selectedRoom.id}/notes`)
      .then((res) => res.json())
      .then((data) => {
        setNotes(data);
      })
      .catch((err) => console.error("Error fetching notes:", err));
  }, [selectedRoom]);

  // --- 3. Actions ---

  /**
   * CREATE ROOM
   * Workflow: 
   * 1. Write to Smart Contract (On-Chain) -> This establishes ownership.
   * 2. Write to Database (Off-Chain) -> For UI listing and speed.
   */
  const handleCreateRoom = async () => {
    if (!newRoomName || !address || !publicClient) return;
    setIsCreatingRoom(true);

    try {
      console.log("1. Initiating Blockchain Transaction...");
      
      // A. Write to Smart Contract
      const hash = await writeContractAsync({
        address: "0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7",
        abi: CONTRACT_ABI,
        functionName: "createRoom",
        args: [newRoomName],
      });
      
      console.log("2. Waiting for transaction confirmation...");
      
      // B. Wait for transaction receipt and extract room ID from event
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      
      // C. Extract room ID from RoomCreated event
      let blockchainRoomId: number | undefined;
      const contractAddress = "0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7";
      
      if (receipt.logs) {
        try {
          // Find and decode RoomCreated event
          for (const log of receipt.logs) {
            if (log.address.toLowerCase() === contractAddress.toLowerCase()) {
              try {
                const decoded = publicClient.decodeEventLog({
                  abi: CONTRACT_ABI,
                  eventName: "RoomCreated",
                  data: log.data,
                  topics: log.topics,
                });
                blockchainRoomId = Number((decoded as any).roomId);
                console.log("✅ Extracted blockchain room ID:", blockchainRoomId);
                break;
              } catch (e) {
                // Not the RoomCreated event, continue searching
              }
            }
          }
        } catch (e) {
          console.warn("Could not decode RoomCreated event:", e);
        }
      }
      
      if (!blockchainRoomId) {
        console.warn("⚠️ Could not extract blockchain room ID from transaction. Room will be created without it.");
      }
      
      console.log("3. Saving to Database...", { blockchainRoomId });
      
      // D. Save to Database with blockchain room ID
      const res = await fetch("http://localhost:3001/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          name: newRoomName, 
          owner_address: address,
          blockchain_room_id: blockchainRoomId 
        }),
      });
      const data = await res.json();
      
      setRooms([...rooms, data.room]);
      setNewRoomName("");
      alert("Room created successfully! (On-Chain + DB) ⛓️💾");

    } catch (error) {
      console.error("Create Room Error:", error);
      alert("Failed to create room. Please check the console.");
    } finally {
      setIsCreatingRoom(false);
    }
  };

  /**
   * CREATE NOTE (ENCRYPTION)
   * Workflow:
   * 1. Encrypt Title and Body using TACo (Client-side).
   * 2. Send the Encrypted JSON (Ciphertext) to the Backend.
   */
  const handleCreateNote = async () => {
    if (!selectedRoom || !noteTitle || !noteBody || !signer) {
      alert("Please connect wallet and fill all fields.");
      return;
    }

    setIsEncrypting(true);
    try {
      console.log("🔒 Encrypting with TACo...");
      
      // 1. Encrypt Data
      // Use blockchain room ID for TACO encryption
      let blockchainRoomId = selectedRoom.blockchain_room_id;
      
      // If blockchain_room_id is missing, try to find it from contract events
      if (!blockchainRoomId && publicClient && address) {
        console.log("⚠️ Blockchain room ID not found. Attempting to find it from contract events...");
        try {
          // Try to find room ID by searching RoomCreated events for this owner
          const contractAddress = "0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7";
          const currentBlock = await publicClient.getBlockNumber();
          const fromBlock = currentBlock > BigInt(10000) ? currentBlock - BigInt(10000) : BigInt(0);
          
          const logs = await publicClient.getLogs({
            address: contractAddress as `0x${string}`,
            event: {
              type: "event",
              name: "RoomCreated",
              inputs: [
                { indexed: true, name: "roomId", type: "uint256" },
                { indexed: false, name: "name", type: "string" },
                { indexed: true, name: "owner", type: "address" }
              ]
            },
            args: {
              owner: address.toLowerCase() as `0x${string}`
            },
            fromBlock,
            toBlock: currentBlock
          });
          
          // Find the room that matches the selected room's name
          for (const log of logs) {
            try {
              const decoded = publicClient.decodeEventLog({
                abi: CONTRACT_ABI,
                eventName: "RoomCreated",
                data: log.data,
                topics: log.topics,
              });
              
              const decodedRoom = decoded as { roomId: bigint; name: string; owner: string };
              if (decodedRoom.name === selectedRoom.name && 
                  decodedRoom.owner.toLowerCase() === address.toLowerCase()) {
                blockchainRoomId = Number(decodedRoom.roomId);
                console.log("✅ Found blockchain room ID from events:", blockchainRoomId);
                
                // Update the room in state with the found blockchain room ID
                setRooms(rooms.map(room => 
                  room.id === selectedRoom.id 
                    ? { ...room, blockchain_room_id: blockchainRoomId }
                    : room
                ));
                break;
              }
            } catch (e) {
              // Continue searching
            }
          }
        } catch (error) {
          console.warn("Could not find blockchain room ID from events:", error);
        }
      }
      
      if (!blockchainRoomId) {
        // Ask user to manually enter blockchain room ID
        const userInput = prompt(
          "Blockchain room ID not found for this room.\n\n" +
          "Please enter the blockchain room ID (the number returned when you created this room on the blockchain):\n\n" +
          "You can find it by:\n" +
          "1. Checking the transaction receipt when you created the room\n" +
          "2. Looking at the RoomCreated event in the transaction\n" +
          "3. Or recreate the room to get a new blockchain room ID"
        );
        
        if (!userInput) {
          throw new Error("Blockchain room ID is required for encryption. Operation cancelled.");
        }
        
        const parsedId = parseInt(userInput.trim(), 10);
        if (isNaN(parsedId) || parsedId < 0) {
          throw new Error(`Invalid blockchain room ID: ${userInput}. Must be a positive number.`);
        }
        
        blockchainRoomId = parsedId;
        
        // Update the room in state with the manually entered blockchain room ID
        setRooms(rooms.map(room => 
          room.id === selectedRoom.id 
            ? { ...room, blockchain_room_id: blockchainRoomId }
            : room
        ));
        
        console.log("✅ Using manually entered blockchain room ID:", blockchainRoomId);
      }
      
      const encryptedTitleObj = await encryptNote(noteTitle, blockchainRoomId, signer);
      const encryptedBodyObj = await encryptNote(noteBody, blockchainRoomId, signer);

      // 2. Convert raw TACo objects to String for DB storage
      const encryptedTitleStr = JSON.stringify(encryptedTitleObj);
      const encryptedBodyStr = JSON.stringify(encryptedBodyObj);

      console.log("💾 Saving encrypted data to DB...");
      
      const res = await fetch("http://localhost:3001/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room_id: selectedRoom.id,
          author_address: address, // Wagmi address
          title: encryptedTitleStr,
          body: encryptedBodyStr,
        }),
      });
      
      const data = await res.json();
      setNotes([...notes, data.note]);
      setNoteTitle("");
      setNoteBody("");
      
      // We do NOT auto-decrypt here.
      // This ensures the user sees the lock icon, verifying encryption worked.
      alert("Note encrypted and saved! It will appear locked in the list.");

    } catch (error: any) {
      console.error("Encryption Error Details:", error);
      const errorMessage = error?.message || JSON.stringify(error);
      alert(`TACo Encryption Error:\n${errorMessage}`);
    } finally {
      setIsEncrypting(false);
    }
  };

  /**
   * DELETE ROOM
   * Deletes a room from the database (blockchain room remains)
   */
  const handleDeleteRoom = async (room: Room) => {
    if (!address) {
      alert("Please connect your wallet first.");
      return;
    }

    // Check if user is the owner
    if (room.owner_address.toLowerCase() !== address.toLowerCase()) {
      alert("Only the room owner can delete this room.");
      return;
    }

    if (!confirm(`Are you sure you want to delete "${room.name}"?\n\nThis will delete the room from the database, but the blockchain room will remain.`)) {
      return;
    }

    try {
      const res = await fetch(`http://localhost:3001/api/rooms/${room.id}?owner_address=${address}`, {
        method: "DELETE",
      });

      if (res.status === 204) {
        // Room deleted successfully
        setRooms(rooms.filter(r => r.id !== room.id));
        if (selectedRoom?.id === room.id) {
          setSelectedRoom(null);
          setNotes([]);
        }
        alert("Room deleted successfully from database.");
      } else {
        const error = await res.text();
        alert(`Failed to delete room: ${error}`);
      }
    } catch (error) {
      console.error("Delete room error:", error);
      alert("Failed to delete room. Please check the console.");
    }
  };

  /**
   * DECRYPT ALL NOTES
   * Iterates through fetched notes and attempts to decrypt them using the connected wallet.
   */
  const handleDecryptAll = async () => {
    if (!signer || notes.length === 0 || !selectedRoom || !address) return;
    
    setIsDecryptingAll(true);
    const newCache: DecryptedContent = { ...decryptedCache };

    try {
      // First, get blockchain room ID (try to find it if missing)
      let blockchainRoomId = selectedRoom.blockchain_room_id;
      
      // If blockchain_room_id is missing, try to find it from contract events
      if (!blockchainRoomId && publicClient && address) {
        console.log("⚠️ Blockchain room ID not found. Attempting to find it from contract events...");
        try {
          // Try to find room ID by searching RoomCreated events for this owner
          const contractAddress = "0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7";
          const currentBlock = await publicClient.getBlockNumber();
          const fromBlock = currentBlock > BigInt(10000) ? currentBlock - BigInt(10000) : BigInt(0);
          
          const logs = await publicClient.getLogs({
            address: contractAddress as `0x${string}`,
            event: {
              type: "event",
              name: "RoomCreated",
              inputs: [
                { indexed: true, name: "roomId", type: "uint256" },
                { indexed: false, name: "name", type: "string" },
                { indexed: true, name: "owner", type: "address" }
              ]
            },
            args: {
              owner: address.toLowerCase() as `0x${string}`
            },
            fromBlock,
            toBlock: currentBlock
          });
          
          // Find the room that matches the selected room's name
          for (const log of logs) {
            try {
              const decoded = publicClient.decodeEventLog({
                abi: CONTRACT_ABI,
                eventName: "RoomCreated",
                data: log.data,
                topics: log.topics,
              });
              
              const decodedRoom = decoded as { roomId: bigint; name: string; owner: string };
              if (decodedRoom.name === selectedRoom.name && 
                  decodedRoom.owner.toLowerCase() === address.toLowerCase()) {
                blockchainRoomId = Number(decodedRoom.roomId);
                console.log("✅ Found blockchain room ID from events:", blockchainRoomId);
                
                // Update the room in state with the found blockchain room ID
                setRooms(rooms.map(room => 
                  room.id === selectedRoom.id 
                    ? { ...room, blockchain_room_id: blockchainRoomId }
                    : room
                ));
                break;
              }
            } catch (e) {
              // Continue searching
            }
          }
        } catch (error) {
          console.warn("Could not find blockchain room ID from events:", error);
        }
      }
      
      // If still not found, ask user to manually enter
      if (!blockchainRoomId) {
        const userInput = prompt(
          "Blockchain room ID not found for this room.\n\n" +
          "Please enter the blockchain room ID (the number returned when you created this room on the blockchain):\n\n" +
          "You can find it by:\n" +
          "1. Checking the transaction receipt when you created the room\n" +
          "2. Looking at the RoomCreated event in the transaction\n" +
          "3. Or recreate the room to get a new blockchain room ID"
        );
        
        if (!userInput) {
          alert("Blockchain room ID is required for decryption. Operation cancelled.");
          setIsDecryptingAll(false);
          return;
        }
        
        const parsedId = parseInt(userInput.trim(), 10);
        if (isNaN(parsedId) || parsedId < 0) {
          alert(`Invalid blockchain room ID: ${userInput}. Must be a positive number.`);
          setIsDecryptingAll(false);
          return;
        }
        
        blockchainRoomId = parsedId;
        
        // Update the room in state with the manually entered blockchain room ID
        setRooms(rooms.map(room => 
          room.id === selectedRoom.id 
            ? { ...room, blockchain_room_id: blockchainRoomId }
            : room
        ));
        
        console.log("✅ Using manually entered blockchain room ID:", blockchainRoomId);
      }

      // Check if user is a member using the contract
      if (publicClient) {
        try {
          const isMember = await publicClient.readContract({
            address: "0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7" as `0x${string}`,
            abi: CONTRACT_ABI,
            functionName: "isMember",
            args: [BigInt(blockchainRoomId), address as `0x${string}`],
          });

          if (!isMember) {
            alert(`You are not a member of room ${blockchainRoomId}. Please ask the room owner to add you.`);
            setIsDecryptingAll(false);
            return;
          }
          console.log("✅ User is a member of the room");
        } catch (error) {
          console.warn("Could not verify membership:", error);
          // Continue anyway, TACO will check it
        }
      }

      for (const note of notes) {
        // Skip if already decrypted
        if (newCache[note.id]) continue;

        try {
          // Parse stringified JSON back to Object
          const titleCipher = JSON.parse(note.title);
          const bodyCipher = JSON.parse(note.body);

          // Call TACo Decrypt Service
          const plainTitle = await decryptNote(titleCipher, signer);
          const plainBody = await decryptNote(bodyCipher, signer);

          newCache[note.id] = { title: plainTitle, body: plainBody };
        } catch (e: any) {
          console.error(`Failed to decrypt note ${note.id}`, e);
          
          // More detailed error message
          let errorMsg = "You are not a member of this room.";
          if (e?.message) {
            if (e.message.includes("not a member")) {
              errorMsg = "You are not a member of this room. Please ask the room owner to add you.";
            } else if (e.message.includes("Access Denied")) {
              errorMsg = "Access Denied. You may not be a member of this room.";
            } else {
              errorMsg = `Decryption failed: ${e.message}`;
            }
          }
          
          newCache[note.id] = { title: "🚫 Access Denied", body: errorMsg };
        }
      }
      setDecryptedCache(newCache);
    } catch (error) {
      console.error("Bulk decryption error:", error);
    } finally {
      setIsDecryptingAll(false);
    }
  };

  // --- Render ---

  if (!isConnected) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white gap-4">
        <h1 className="text-4xl font-bold">Encrypted Research Notebook V3</h1>
        <p className="text-gray-400">Connect wallet to access encrypted storage.</p>
        <ConnectButton />
      </div>
    );
  }

  return (
    <main className="flex h-screen bg-gray-900 text-white">
      {/* LEFT PANEL: Rooms */}
      <div className="w-1/3 border-r border-gray-700 p-6 flex flex-col">
        <div className="flex justify-between items-center mb-6">
            <h1 className="text-xl font-bold text-blue-400">Notebook V3</h1>
            <ConnectButton chainStatus="icon" showBalance={false} accountStatus="avatar" />
        </div>
        
        {/* Create Room Form */}
        <div className="mb-6 flex gap-2">
          <input
            className="flex-1 bg-gray-800 border border-gray-600 p-2 rounded text-sm text-white"
            placeholder="New Room Name"
            value={newRoomName}
            onChange={(e) => setNewRoomName(e.target.value)}
          />
          <button 
            onClick={handleCreateRoom} 
            disabled={isCreatingRoom}
            className="bg-purple-600 hover:bg-purple-500 px-4 rounded font-bold disabled:opacity-50"
          >
            {isCreatingRoom ? "..." : "+"}
          </button>
        </div>

        {/* Room List */}
        <div className="flex-1 overflow-y-auto space-y-2">
          {rooms.map((room) => (
            <div
              key={room.id}
              className={`p-3 rounded transition ${
                selectedRoom?.id === room.id ? "bg-gray-700 border-l-4 border-blue-500" : "bg-gray-800"
              }`}
            >
              <div 
                onClick={() => setSelectedRoom(room)}
                className="cursor-pointer"
              >
                <div className="font-semibold">{room.name}</div>
                <div className="text-xs text-gray-400 truncate">Owner: {room.owner_address.slice(0,6)}...</div>
              </div>
              {address && room.owner_address.toLowerCase() === address.toLowerCase() && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteRoom(room);
                  }}
                  className="mt-2 text-xs bg-red-600 hover:bg-red-500 px-2 py-1 rounded"
                  title="Delete room (database only)"
                >
                  🗑️ Delete
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT PANEL: Notes */}
      <div className="w-2/3 p-8 flex flex-col">
        {selectedRoom ? (
          <>
            <div className="flex justify-between items-center mb-4 border-b border-gray-700 pb-2">
              <h2 className="text-xl font-bold">
                Room: <span className="text-blue-300">{selectedRoom.name}</span>
              </h2>
              {/* Decrypt Button */}
              <button 
                onClick={handleDecryptAll}
                disabled={isDecryptingAll || !signer}
                className="text-xs bg-gray-700 hover:bg-gray-600 px-3 py-1 rounded border border-gray-500"
              >
                {isDecryptingAll ? "Decrypting..." : "🔓 Decrypt Page"}
              </button>
            </div>

            {/* Create Note Form */}
            <div className="bg-gray-800 p-4 rounded mb-6 border border-gray-700">
              <input
                className="w-full bg-gray-900 border border-gray-600 p-2 rounded mb-2 text-sm text-white"
                placeholder="Secure Note Title"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
              />
              <textarea
                className="w-full bg-gray-900 border border-gray-600 p-2 rounded mb-2 text-sm h-20 text-white"
                placeholder="Write encrypted note..."
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
              />
              <button 
                onClick={handleCreateNote} 
                disabled={isEncrypting}
                className="bg-green-600 hover:bg-green-500 px-4 py-2 rounded text-sm font-bold w-full disabled:opacity-50"
              >
                {isEncrypting ? "Encrypting with TACo..." : "Encrypt & Save"}
              </button>
            </div>

            {/* Notes List */}
            <div className="space-y-4 overflow-y-auto flex-1">
              {notes.map((note) => {
                const decrypted = decryptedCache[note.id];
                return (
                  <div key={note.id} className="bg-gray-800 border border-gray-700 p-4 rounded">
                    <div className="flex justify-between items-start mb-2">
                      <h3 className="font-bold text-lg text-green-400">
                        {/* Show plain text if decrypted, otherwise show Lock icon */}
                        {decrypted ? decrypted.title : "🔒 Encrypted Title"}
                      </h3>
                      <span className="text-xs text-gray-500 text-right">
                          {new Date(note.created_at).toLocaleTimeString()}<br/>
                      </span>
                    </div>
                    <p className="text-gray-300 whitespace-pre-wrap">
                       {/* Show plain text if decrypted, otherwise show dots */}
                      {decrypted ? decrypted.body : "•••••••••••••••••••••••••"}
                    </p>
                  </div>
                );
              })}
              
              {notes.length === 0 && (
                <div className="text-center text-gray-500 mt-10">No notes in this room yet.</div>
              )}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-center h-full text-gray-500">
            Select a room to view encrypted notes
          </div>
        )}
      </div>
    </main>
  );
}