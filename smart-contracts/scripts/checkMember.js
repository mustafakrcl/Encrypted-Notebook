// smart-contracts/scripts/checkMember.js
const hre = require("hardhat");

async function main() {
  // --- SETTINGS ---
  const CONTRACT_ADDRESS = "0xC47174eba7AeEdb576B6Ab55356a3Fa8B6ddd1b7"; 
  const ROOM_ID = 1; 
  const MY_ADDRESS = "0x8E3cD0E8c6E572fB4B2884838c1F86e5e3247aa3"; 

  const Notebook = await hre.ethers.getContractFactory("ResearchNotebook"); 
  
  const contract = Notebook.attach(CONTRACT_ADDRESS);

  console.log(`\n🔍 STARTING CHECK...`);
  console.log(`📂 Room ID: ${ROOM_ID}`);
  console.log(`👤 User: ${MY_ADDRESS}`);

  // --- QUERY ---
  try {
    const isMember = await contract.isMember(ROOM_ID, MY_ADDRESS);

    console.log("\n---------------------------------------------------");
    if (isMember === true) {
        console.log("✅ RESULT: TRUE (Authorized)");
        console.log("-> You are a member. The issue is likely TACo/Network related.");
    } else {
        console.log("❌ RESULT: FALSE (Unauthorized)");
        console.log("-> You are NOT a member.");
        console.log("-> SOLUTION: Run the 'addMember' function on Polygonscan.");
    }
    console.log("---------------------------------------------------\n");

  } catch (error) {
    console.error("\n❌ ERROR OCCURRED:");
    console.error(error.message);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});