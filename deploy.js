import { ethers } from 'ethers';
import fs from 'fs';
import readline from 'readline';
import 'dotenv/config';

// ===== ENV =====
const RPC_URL = process.env.RPC_URL;
const GAS_TOKEN = process.env.GAS_TOKEN || "ETH";

// ===== CLI =====
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function ask(q) {
  return new Promise(res => rl.question(q, res));
}

// ===== MAIN =====
async function main() {
  if (!RPC_URL) throw new Error("❌ RPC_URL belum di set");

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const network = await provider.getNetwork();

  console.log(`🌐 RPC: ${RPC_URL}`);
  console.log(`🧠 Chain ID: ${network.chainId}`);

  // ===== INPUT TOKEN =====
  const tokenName = await ask("Nama Token : ");
  const tokenSymbol = await ask("Ticker : ");
  const totalSupplyInput = await ask("Jumlah : ");

  rl.close();

  const totalSupply = ethers.parseUnits(totalSupplyInput, 18);

  // ===== WALLET =====
  let pk = fs.readFileSync('privatekey.txt', 'utf-8').trim();
  if (!pk.startsWith('0x')) pk = '0x' + pk;

  const wallet = new ethers.Wallet(pk, provider);

  console.log(`\n========================================`);
  console.log(`🚀 Wallet: ${wallet.address}`);

  const balance = await provider.getBalance(wallet.address);
  console.log(`💰 Saldo: ${ethers.formatEther(balance)} ${GAS_TOKEN}`);

  if (balance === 0n) {
    console.log("❌ Saldo kosong!");
    return;
  }

  // ===== LOAD CONTRACT =====
  const contractRaw = fs.readFileSync(
    new URL('./artifacts/contracts/TokenSaya.sol/TokenSaya.json', import.meta.url)
  );

  const { abi, bytecode } = JSON.parse(contractRaw);

  console.log("🔍 Bytecode preview:", bytecode?.slice(0, 20));

  if (!bytecode || bytecode === "0x") {
    console.log("❌ Bytecode kosong! Compile ulang.");
    return;
  }

  const factory = new ethers.ContractFactory(abi, bytecode, wallet);

  console.log("⏳ Preparing TX...");

  let tx;
  let isFactoryDeploy = false;

  try {
    // ===== NORMAL DEPLOY =====
    tx = await factory.deploy(
      tokenName,
      tokenSymbol,
      totalSupply,
      {
        gasLimit: 2_000_000n
      }
    );

    isFactoryDeploy = true;

  } catch (err) {
    console.log("⚠️ Deploy normal gagal, fallback manual...");

    const txRequest = await factory.getDeployTransaction(
      tokenName,
      tokenSymbol,
      totalSupply
    );

    txRequest.gasLimit = 2_000_000n;
    txRequest.gasPrice = ethers.parseUnits("1", "gwei");

    tx = await wallet.sendTransaction(txRequest);
  }

  // ===== HANDLE TX =====
  if (isFactoryDeploy) {
    console.log("📤 Tx Hash:", tx.deploymentTransaction().hash);

    await tx.waitForDeployment();

    const address = await tx.getAddress();

    console.log(`\n✅ SUCCESS DEPLOY`);
    console.log(`📍 Contract: ${address}`);

  } else {
    console.log("📤 Tx Hash:", tx.hash);

    const receipt = await tx.wait();

    console.log("📄 Receipt:", receipt);

    if (receipt.status !== 1) {
      console.log("\n❌ DEPLOY GAGAL");
      console.log("👉 Kemungkinan:");
      console.log("- RPC tidak support deploy");
      console.log("- Chain restrict contract");
      return;
    }

    console.log(`\n✅ SUCCESS DEPLOY`);
    console.log(`📍 Contract: ${receipt.contractAddress}`);
  }

  console.log(`🏷️ Nama: ${tokenName}`);
  console.log(`🔖 Symbol: ${tokenSymbol}`);
  console.log(`💰 Supply: ${totalSupplyInput}`);
  console.log(`🌐 Chain ID: ${network.chainId}`);
}

main().catch(console.error);