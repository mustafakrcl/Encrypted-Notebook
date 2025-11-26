'use client';

import { useState, useEffect } from 'react';
import { useWriteContract, useWaitForTransactionReceipt } from 'wagmi';
import { parseAbi } from 'viem';

const CONTRACT_ADDRESS = '0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7';

// ABI: Define only the functions we need (addMember)
const CONTRACT_ABI = parseAbi([
  'function addMember(uint256 roomId, address newMember) external'
]);

export default function AddMemberForm({ roomId }: { roomId: bigint }) {
  const [newMemberAddress, setNewMemberAddress] = useState('');
  
  const { data: hash, writeContract, isPending, error } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  useEffect(() => {
    if (isSuccess) {
      setNewMemberAddress('');
      // Show success alert
      alert('Member successfully added to the Blockchain!');
    }
  }, [isSuccess]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberAddress) return;
    
    writeContract({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'addMember',
      args: [roomId, newMemberAddress as `0x${string}`],
    });
  };

  return (
    <div className="p-4 bg-gray-100 rounded-lg shadow-sm border border-gray-200">
      <h3 className="text-md font-bold mb-3 text-gray-800">Add New Member</h3>
      
      <form onSubmit={handleAdd} className="flex flex-col gap-3">
        <input 
          type="text" 
          placeholder="0x... (Wallet Address)"
          value={newMemberAddress}
          onChange={(e) => setNewMemberAddress(e.target.value)}
          className="border p-2 rounded text-black w-full text-sm"
        />
        <button 
          type="submit" 
          disabled={isPending || isConfirming}
          className={`p-2 rounded text-white font-medium transition-colors text-sm
            ${(isPending || isConfirming) 
              ? 'bg-gray-400 cursor-not-allowed' 
              : 'bg-blue-600 hover:bg-blue-700'}`
          }
        >
          {isPending ? 'Waiting for Wallet...' : 
           isConfirming ? 'Confirming Transaction...' : 
           'Authorize Member'}
        </button>

        {/* Status Messages */}
        {isSuccess && <div className="text-xs text-green-600 font-bold mt-2">✓ Transaction Successful!</div>}
        {error && <div className="text-xs text-red-500 mt-2">Error: {error.message.slice(0, 50)}...</div>}
      </form>
    </div>
  );
}