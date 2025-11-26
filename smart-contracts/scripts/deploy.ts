import { ethers } from "hardhat";

async function main() {
  console.log("🚀 Deploying ResearchNotebook contract...");

  // Kontrat fabrikasını al
  const ResearchNotebook = await ethers.getContractFactory("ResearchNotebook");
  
  // Deploy işlemini başlat
  const notebook = await ResearchNotebook.deploy();

  // Blockchain'e yazılmasını bekle
  await notebook.waitForDeployment();

  const address = await notebook.getAddress();
  
  console.log("----------------------------------------------------");
  console.log("✅ ResearchNotebook deployed to:", address);
  console.log("----------------------------------------------------");
  console.log("👉 BU ADRESİ BİR YERE KAYDET!"); 
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});