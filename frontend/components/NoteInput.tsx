// frontend/components/NoteInput.tsx (Example)

"use client";

import { useState } from 'react';
import { useEthersSigner } from '@/utils/ethersAdapter'; // Import the adapter
import { encryptNote } from '@/utils/tacoService';

interface NoteInputProps {
  roomId: number;
}

export default function NoteInput({ roomId }: NoteInputProps) {
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  
  // Get the signer from Wagmi via our Adapter
  const signer = useEthersSigner({ chainId: 80002 }); // Amoy Chain ID

  const handleSave = async () => {
    if (!signer) {
      alert("Please connect your wallet first.");
      return;
    }

    try {
      setLoading(true);
      console.log("Encrypting note...");

      // Encrypt the data
      const encryptedData = await encryptNote(note, roomId, signer);
      
      console.log("Encrypted Output:", encryptedData);
      
      // TODO: Send 'encryptedData' to your Rust Backend (SQLx) here
      // await saveToBackend(encryptedData);

      alert("Note encrypted and saved successfully!");
      setNote("");
    } catch (error) {
      console.error(error);
      alert("Error processing note.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 border rounded shadow-sm">
      <h3 className="text-lg font-bold mb-2">Add New Note</h3>
      <textarea
        className="w-full p-2 border rounded text-black"
        rows={4}
        placeholder="Write your secret research note here..."
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button 
        onClick={handleSave}
        disabled={loading || !note}
        className="mt-2 px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-gray-400"
      >
        {loading ? "Encrypting..." : "Encrypt & Save"}
      </button>
    </div>
  );
}