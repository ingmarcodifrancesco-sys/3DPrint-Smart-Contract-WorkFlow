import {configVariable, defineConfig } from "hardhat/config";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";

process.loadEnvFile();

const PRIVATE_KEY = process.env.PRIVATE_KEY || "";
const BESU_RPC = process.env.BESU_RPC || "http://localhost:8545";

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers],
  solidity: {
    profiles: {
      default: {
        version: "0.8.24",
      },
    },
  },
  networks: {
    localhost: {
      type: "http",
      url: "http://127.0.0.1:8545"
    },
    besu: {
      type: "http",
      chainType: "generic",
      url: BESU_RPC,
      accounts: PRIVATE_KEY ? [PRIVATE_KEY] : "remote",      // chainId: 1337, // se vuoi forzarlo (coerente con genesis)

    },
  },

});