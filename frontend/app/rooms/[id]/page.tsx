'use client';

import { useParams } from 'next/navigation';
import AddMemberForm from '@/components/AddMemberForm';
import { useEffect, useState } from 'react';

export default function RoomDetailPage() {
  // Fetching ID using useParams hook (Client Component approach)
  const params = useParams();
  const [roomId, setRoomId] = useState<bigint | null>(null);

  useEffect(() => {
    // If params exists and contains an id
    if (params && params.id) {
      // params.id can sometimes be an array, ensure it's a string
      const idString = Array.isArray(params.id) ? params.id[0] : params.id;
      try {
        setRoomId(BigInt(idString));
      } catch (e) {
        console.error("Error parsing ID:", e);
      }
    }
  }, [params]);

  return (
    <main className="min-h-screen p-8 bg-white">
      <div className="max-w-4xl mx-auto">
        
        <header className="mb-8 border-b pb-4">
          <h1 className="text-3xl font-bold text-gray-900">
            Research Room #{params?.id}
          </h1>
          <p className="text-gray-500 mt-2">
             Data in this room is encrypted and only accessible by authorized members.
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          
          {/* Left Column: Notes Area */}
          <div className="md:col-span-2 space-y-4">
            <div className="p-6 border rounded-lg bg-gray-50 h-64 flex items-center justify-center text-gray-400">
              Notes Area (V3 Integration Pending)
            </div>
          </div>

          {/* Right Column: Admin Panel */}
          <div className="md:col-span-1">
            {/* Show form only when roomId is ready */}
            {roomId !== null ? (
              <AddMemberForm roomId={roomId} />
            ) : (
              <div className="text-gray-500">Loading...</div>
            )}
          </div>

        </div>
      </div>
    </main>
  );
}