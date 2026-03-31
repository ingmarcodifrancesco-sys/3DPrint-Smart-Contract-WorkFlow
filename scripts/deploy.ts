import { network } from "hardhat";

const { ethers, networkName } = await network.connect();

async function main() {
  console.log(`Deploying PrintingProcessTracker to ${networkName}...`);

  const contract = await ethers.deployContract("PrintingProcessTracker");
  await contract.waitForDeployment();

  console.log("PrintingProcessTracker deployato a:", await contract.getAddress());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});