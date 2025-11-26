// frontend/utils/tacoService.ts

import { initialize, encrypt, decrypt, domains, conditions, ThresholdMessageKit, toBytes, fromBytes } from '@nucypher/taco';
import { EIP4361AuthProvider, USER_ADDRESS_PARAM_DEFAULT } from '@nucypher/taco-auth';
import { ethers } from "ethers";

// --- AYARLAR ---
const AMOY_CHAIN_ID = 80002;
const CONTRACT_ADDRESS = "0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7"; 
const RITUAL_ID = 6; 
const RPC_URL = "https://polygon-amoy.drpc.org";

/**
 * CONDITION (ContractCondition kullanıyoruz)
 * Özel kontrat metodları için ContractCondition kullanılmalı.
 * functionAbi kullanıldığında standardContractType tanımlanmamalı.
 */
const createAccessCondition = (roomId: number | string) => {
    // roomId'yi doğrula ve number'a çevir
    const roomIdNum = typeof roomId === 'string' ? parseInt(roomId, 10) : roomId;
    
    if (isNaN(roomIdNum) || roomIdNum < 0 || !Number.isInteger(roomIdNum)) {
        throw new Error(`Invalid roomId: ${roomId}. Must be a valid positive integer.`);
    }
    
    return new conditions.base.contract.ContractCondition({
        contractAddress: CONTRACT_ADDRESS,
        chain: AMOY_CHAIN_ID,
        method: 'isMember', 
        parameters: [
          roomIdNum,        // uint256 - number olarak geçiyoruz
          ':userAddress'    // address - context variable
        ],
        functionAbi: {
          name: 'isMember',
          type: 'function',
          stateMutability: 'view',
          inputs: [
            { internalType: 'uint256', name: 'roomId', type: 'uint256' },
            { internalType: 'address', name: 'user', type: 'address' }
          ],
          outputs: [
            { internalType: 'bool', name: '', type: 'bool' }
          ]
        },
        returnValueTest: {
          comparator: '==',
          value: true 
        }
    });
};

/**
 * ENCRYPT
 */
export const encryptNote = async (
  noteText: string, 
  roomId: number | string, 
  signer: ethers.Signer 
) => {
  try {
    await initialize();

    const polygonProvider = new ethers.providers.JsonRpcProvider(RPC_URL);
    
    // Condition oluştur (roomId doğrulaması içinde yapılıyor)
    const condition = createAccessCondition(roomId);
    
    const message = new TextEncoder().encode(noteText);

    console.log(`🔒 Encrypting... Ritual: ${RITUAL_ID}, Room: ${roomId}`);

    const messageKit = await encrypt(
      polygonProvider, 
      domains.TESTNET, 
      message,
      condition,
      RITUAL_ID,
      signer 
    );

    console.log("✅ Şifreleme Başarılı. Kit:", messageKit);

    // Serialize ThresholdMessageKit to bytes for storage
    // ThresholdMessageKit has a toBytes() method
    const bytes = messageKit.toBytes();
    const base64 = btoa(String.fromCharCode(...bytes));
    
    // Return as object with base64 string for storage
    return { 
      _type: 'ThresholdMessageKit',
      _data: base64 
    }; 
  } catch (error) {
    console.error("Encryption failed:", error);
    throw error;
  }
};

/**
 * DECRYPT
 */
export const decryptNote = async (encryptedData: any, signer: ethers.Signer) => {
  try {
    await initialize();

    const walletProvider = (signer as any).provider;
    if(!walletProvider) throw new Error("Wallet provider not found");

    // 1. Restore ThresholdMessageKit from JSON
    // ThresholdMessageKit is serialized as base64 string in our custom format
    let messageKit: ThresholdMessageKit;
    
    if (encryptedData instanceof ThresholdMessageKit) {
      messageKit = encryptedData;
    } else if (encryptedData && typeof encryptedData === 'object') {
      // Check if it's our custom serialized format
      if (encryptedData._type === 'ThresholdMessageKit' && encryptedData._data) {
        // Restore from base64 string
        const base64 = encryptedData._data;
        const binaryString = atob(base64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        // Restore ThresholdMessageKit from bytes
        messageKit = ThresholdMessageKit.fromBytes(bytes);
      } else {
        // Legacy format: try to find base64 data or bytes
        // This handles old data that might be stored differently
        throw new Error(
          "Invalid encrypted data format. Expected object with _type and _data properties. " +
          `Got: ${JSON.stringify(Object.keys(encryptedData))}. ` +
          "This note was encrypted with an older format. Please re-encrypt it."
        );
      }
    } else {
      throw new Error(`Invalid encrypted data type: ${typeof encryptedData}. Expected object.`);
    }

    // 2. MessageKit'i geri yükle
    const conditionContext = conditions.context.ConditionContext.fromMessageKit(messageKit);

    // 2. Auth Provider
    const authProvider = new EIP4361AuthProvider(
      walletProvider,
      signer
    );

    // 3. Auth Ekle
    conditionContext.addAuthProvider(USER_ADDRESS_PARAM_DEFAULT, authProvider);

    // 3. Decrypt
    const decryptedMessage = await decrypt(
      walletProvider,
      domains.TESTNET,
      messageKit,
      conditionContext
    );

    return new TextDecoder().decode(decryptedMessage);
  } catch (error) {
    console.error("Decryption failed:", error);
    throw error;
  }
};