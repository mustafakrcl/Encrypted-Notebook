"use client";

import { useState, useEffect } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, useSignMessage, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import CryptoJS from "crypto-js";
import { CONTRACT_ADDRESS, CONTRACT_ABI } from "./constants"; // Yeni dosyamızdan import ettik

// --- Types ---
type Room = {
  id: string;
  name: string;
  owner_address: string;
};

type Note = {
  id: string;
  room_id: string;
  author_address: string;
  title: string;
  body: string;
  created_at: string;
};

export default function Home() {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  
  // Blockchain Yazma Hook'ları
  const { writeContractAsync } = useWriteContract();

  // State: App Logic
  const [rooms, setRooms] = useState<Room[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  
  // State: Forms
  const [newRoomName, setNewRoomName] = useState("");
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);

  // State: Encryption
  const [encryptionKey, setEncryptionKey] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);

  // --- 1. Unlock / Key Derivation ---
  const handleUnlock = async () => {
    if (!isConnected) return;
    setIsUnlocking(true);
    try {
      const signature = await signMessageAsync({
        message: "Unlock My Research Notebook - V0.5",
      });
      const derivedKey = CryptoJS.SHA256(signature).toString();
      setEncryptionKey(derivedKey);
    } catch (error) {
      console.error("Signature rejected:", error);
    }
    setIsUnlocking(false);
  };

  // --- 2. Data Fetching ---
  useEffect(() => {
    if (!encryptionKey) return;
    fetch("http://localhost:3001/api/rooms")
      .then((res) => res.json())
      .then((data) => setRooms(data))
      .catch((err) => console.error(err));
  }, [encryptionKey]);

  useEffect(() => {
    if (!selectedRoom || !encryptionKey) return;
    fetch(`http://localhost:3001/api/rooms/${selectedRoom.id}/notes`)
      .then((res) => res.json())
      .then((data) => setNotes(data))
      .catch((err) => console.error(err));
  }, [selectedRoom, encryptionKey]);

  // --- 3. Actions ---

  // 🔥 YENİ: Oda Oluşturma (Blockchain + Database)
  const handleCreateRoom = async () => {
    if (!newRoomName || !address) return;
    setIsCreatingRoom(true);

    try {
      console.log("1. Blockchain işlemi başlatılıyor...");
      // A. Önce Blockchain'e yaz
      const txHash = await writeContractAsync({
        address: "0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7",
        abi: CONTRACT_ABI,
        functionName: "createRoom",
        args: [newRoomName],
      });
      console.log("Tx Hash:", txHash);
      
      // Not: Gerçek uygulamada burada işlemin onaylanmasını bekleriz (wait)
      // Şimdilik hız için doğrudan DB'ye de yazıyoruz.

      console.log("2. Veritabanına kaydediliyor...");
      // B. Sonra Veritabanına yaz (Hızlı erişim için)
      const res = await fetch("http://localhost:3001/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newRoomName, owner_address: address }),
      });
      const data = await res.json();
      
      setRooms([...rooms, data.room]);
      setNewRoomName("");
      alert("Oda Blockchain'e ve Veritabanına kaydedildi! ⛓️💾");

    } catch (error) {
      console.error("Oda oluşturma hatası:", error);
      alert("Hata oluştu, konsola bak.");
    } finally {
      setIsCreatingRoom(false);
    }
  };

  const handleCreateNote = async () => {
    if (!selectedRoom || !noteTitle || !noteBody || !address || !encryptionKey) return;

    const encryptedBody = CryptoJS.AES.encrypt(noteBody, encryptionKey).toString();
    const encryptedTitle = CryptoJS.AES.encrypt(noteTitle, encryptionKey).toString();

    const res = await fetch("http://localhost:3001/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        room_id: selectedRoom.id,
        author_address: address,
        title: encryptedTitle,
        body: encryptedBody,
      }),
    });
    const data = await res.json();
    setNotes([...notes, data.note]);
    setNoteTitle("");
    setNoteBody("");
  };

  const decryptContent = (cipherText: string) => {
    if (!encryptionKey) return "Locked";
    try {
      const bytes = CryptoJS.AES.decrypt(cipherText, encryptionKey);
      const originalText = bytes.toString(CryptoJS.enc.Utf8);
      return originalText || "[Decryption Failed]";
    } catch (e) {
      return "[Invalid Data]";
    }
  };

  // --- Render ---

  if (!isConnected) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white gap-4">
        <h1 className="text-4xl font-bold">Notebook V2 (On-Chain)</h1>
        <p className="text-gray-400">Please connect your wallet.</p>
        <ConnectButton />
      </div>
    );
  }

  if (!encryptionKey) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white gap-4">
        <h1 className="text-2xl font-bold">Welcome, Researcher</h1>
        <button 
          onClick={handleUnlock}
          disabled={isUnlocking}
          className="bg-blue-600 hover:bg-blue-500 px-6 py-3 rounded font-bold transition"
        >
          {isUnlocking ? "Deriving..." : "Unlock Notebook"}
        </button>
      </div>
    );
  }

  return (
    <main className="flex h-screen bg-gray-900 text-white">
      {/* SOL PANEL */}
      <div className="w-1/3 border-r border-gray-700 p-6 flex flex-col">
        <div className="flex justify-between items-center mb-6">
            <h1 className="text-xl font-bold text-blue-400">Notebook V2</h1>
            <ConnectButton chainStatus="icon" showBalance={false} accountStatus="avatar" />
        </div>
        
        <div className="mb-6 flex gap-2">
          <input
            className="flex-1 bg-gray-800 border border-gray-600 p-2 rounded text-sm"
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

        <div className="flex-1 overflow-y-auto space-y-2">
          {rooms.map((room) => (
            <div
              key={room.id}
              onClick={() => setSelectedRoom(room)}
              className={`p-3 rounded cursor-pointer transition ${
                selectedRoom?.id === room.id ? "bg-gray-700 border-l-4 border-blue-500" : "bg-gray-800"
              }`}
            >
              <div className="font-semibold">{room.name}</div>
              <div className="text-xs text-gray-400 truncate">Owner: {room.owner_address.slice(0,6)}...</div>
            </div>
          ))}
        </div>
      </div>

      {/* SAĞ PANEL */}
      <div className="w-2/3 p-8 flex flex-col">
        {selectedRoom ? (
          <>
            <h2 className="text-xl font-bold mb-4 border-b border-gray-700 pb-2">
              Room: <span className="text-blue-300">{selectedRoom.name}</span>
            </h2>
            <div className="bg-gray-800 p-4 rounded mb-6 border border-gray-700">
              <input
                className="w-full bg-gray-900 border border-gray-600 p-2 rounded mb-2 text-sm"
                placeholder="Secure Note Title"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
              />
              <textarea
                className="w-full bg-gray-900 border border-gray-600 p-2 rounded mb-2 text-sm h-20"
                placeholder="Write encrypted note..."
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
              />
              <button onClick={handleCreateNote} className="bg-green-600 px-4 py-2 rounded text-sm font-bold w-full">
                Encrypt & Save
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto flex-1">
              {notes.map((note) => (
                <div key={note.id} className="bg-gray-800 border border-gray-700 p-4 rounded">
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-bold text-lg text-green-400">{decryptContent(note.title)}</h3>
                    <span className="text-xs text-gray-500 text-right">
                        {new Date(note.created_at).toLocaleTimeString()}<br/>
                        <span className="opacity-50 text-[10px]">Cipher: {note.body.slice(0, 10)}...</span>
                    </span>
                  </div>
                  <p className="text-gray-300 whitespace-pre-wrap">{decryptContent(note.body)}</p>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="flex items-center justify-center h-full text-gray-500">
            Select a room to view notes
          </div>
        )}
      </div>
    </main>
  );
}