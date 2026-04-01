import { expect } from "chai";
import { network } from "hardhat";
import type { PrintingProcessTracker } from "../types/ethers-contracts/PrintingProcessTracker.ts";
const { ethers } = await network.connect();

describe("PrintingProcessTracker", function () {
  let tracker: PrintingProcessTracker;

  let manufacturer: any;
  let otherManufacturer: any;
  let dataValidator: any;
  let qaVerifier: any;
  let expertValidator: any;
  let unauthorized: any;

  const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
  const ZERO_BYTES32 =
      "0x0000000000000000000000000000000000000000000000000000000000000000";

  const DATASET_HASH =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  const DATASET_HASH_2 =
      "0x2222222222222222222222222222222222222222222222222222222222222222";
  const CERT_HASH =
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

  beforeEach(async function () {
    [
      manufacturer,
      otherManufacturer,
      dataValidator,
      qaVerifier,
      expertValidator,
      unauthorized,
    ] = await ethers.getSigners();

    const Factory = await ethers.getContractFactory("PrintingProcessTracker");
    tracker = await Factory.deploy();
    await tracker.waitForDeployment();
  });

  async function createDraftJob() {
    const tx = await tracker.connect(manufacturer).createDraftJob();
    await tx.wait();
    return 1n;
  }

  async function setupUsers(jobId: bigint, withExpert = true) {
    return tracker
        .connect(manufacturer)
        .setUpUsers(
            jobId,
            await dataValidator.getAddress(),
            await qaVerifier.getAddress(),
            withExpert ? await expertValidator.getAddress() : ZERO_ADDRESS
        );
  }

  async function uploadDataset(jobId: bigint, hash = DATASET_HASH) {
    return tracker
        .connect(manufacturer)
        .uploadManufacturingDataset(jobId, hash, "ipfs://dataset-1");
  }

  describe("deployment", function () {
    it("sets deployer as manufacturer", async function () {
      expect(await tracker.contractDeployer()).to.equal(
          await manufacturer.getAddress()
      );
      expect(
          await tracker.isManufacturer(await manufacturer.getAddress())
      ).to.equal(true);
    });

    it("emits ManufacturerSet on deploy", async function () {
      const Factory = await ethers.getContractFactory("PrintingProcessTracker");
      const contract = await Factory.deploy();

      await expect(contract.deploymentTransaction())
          .to.emit(contract, "ManufacturerSet")
          .withArgs(await manufacturer.getAddress(), true);
    });
  });

  describe("createDraftJob", function () {
    it("creates a job in Draft state", async function () {
      await expect(tracker.connect(manufacturer).createDraftJob())
          .to.emit(tracker, "JobDraftCreated")
          .withArgs(1, await manufacturer.getAddress());

      expect(await tracker.nextJobId()).to.equal(2);

      const [id, owner, state] = await tracker.getJobCore(1);
      expect(id).to.equal(1);
      expect(owner).to.equal(await manufacturer.getAddress());
      expect(state).to.equal(1); // Draft
    });

    it("reverts if caller is not manufacturer", async function () {
      await expect(
          tracker.connect(unauthorized).createDraftJob()
      ).to.be.revertedWithCustomError(tracker, "Unauthorized");
    });
  });

  describe("setUpUsers", function () {
    it("allows setup only in Draft", async function () {
      const jobId = await createDraftJob();

      await expect(setupUsers(jobId))
          .to.emit(tracker, "JobUsersConfigured")
          .withArgs(
              jobId,
              await dataValidator.getAddress(),
              await qaVerifier.getAddress(),
              await expertValidator.getAddress()
          );

      const [dv, qa, ex] = await tracker.getJobUsers(jobId);
      expect(dv).to.equal(await dataValidator.getAddress());
      expect(qa).to.equal(await qaVerifier.getAddress());
      expect(ex).to.equal(await expertValidator.getAddress());
    });

    it("allows expert validator to be optional", async function () {
      const jobId = await createDraftJob();

      await setupUsers(jobId, false);

      const [dv, qa, ex] = await tracker.getJobUsers(jobId);
      expect(dv).to.equal(await dataValidator.getAddress());
      expect(qa).to.equal(await qaVerifier.getAddress());
      expect(ex).to.equal(ZERO_ADDRESS);
    });

    it("reverts for zero dataValidator", async function () {
      const jobId = await createDraftJob();

      await expect(
          tracker
              .connect(manufacturer)
              .setUpUsers(
                  jobId,
                  ZERO_ADDRESS,
                  await qaVerifier.getAddress(),
                  await expertValidator.getAddress()
              )
      ).to.be.revertedWithCustomError(tracker, "InvalidAddress");
    });

    it("reverts for zero qaVerifier", async function () {
      const jobId = await createDraftJob();

      await expect(
          tracker
              .connect(manufacturer)
              .setUpUsers(
                  jobId,
                  await dataValidator.getAddress(),
                  ZERO_ADDRESS,
                  await expertValidator.getAddress()
              )
      ).to.be.revertedWithCustomError(tracker, "InvalidAddress");
    });

    it("reverts if not job owner", async function () {
      const jobId = await createDraftJob();

      await expect(
          tracker
              .connect(otherManufacturer)
              .setUpUsers(
                  jobId,
                  await dataValidator.getAddress(),
                  await qaVerifier.getAddress(),
                  await expertValidator.getAddress()
              )
      ).to.be.revertedWithCustomError(tracker, "Unauthorized");
    });

    it("reverts if state is not Draft", async function () {
      const jobId = await createDraftJob();
      await setupUsers(jobId);
      await uploadDataset(jobId);

      await expect(
          tracker
              .connect(manufacturer)
              .setUpUsers(
                  jobId,
                  await dataValidator.getAddress(),
                  await qaVerifier.getAddress(),
                  await expertValidator.getAddress()
              )
      )
          .to.be.revertedWithCustomError(tracker, "InvalidState")
          .withArgs(jobId, 1, 2); // expected Draft, actual JobCreated
    });
  });

  describe("uploadManufacturingDataset", function () {
    it("uploads dataset and moves Draft -> JobCreated", async function () {
      const jobId = await createDraftJob();
      await setupUsers(jobId);

      await expect(uploadDataset(jobId))
          .to.emit(tracker, "ManufacturingDatasetUploaded")
          .withArgs(jobId, DATASET_HASH, "ipfs://dataset-1", await manufacturer.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(2); // JobCreated

      const [hash, uri, , uploadedBy] = await tracker.getManufacturingDataset(jobId);
      expect(hash).to.equal(DATASET_HASH);
      expect(uri).to.equal("ipfs://dataset-1");
      expect(uploadedBy).to.equal(await manufacturer.getAddress());
    });

    it("reverts if users are not configured", async function () {
      const jobId = await createDraftJob();

      await expect(uploadDataset(jobId))
          .to.be.revertedWithCustomError(tracker, "UsersNotConfigured")
          .withArgs(jobId);
    });

    it("reverts on empty hash", async function () {
      const jobId = await createDraftJob();
      await setupUsers(jobId);

      await expect(
          tracker
              .connect(manufacturer)
              .uploadManufacturingDataset(jobId, ZERO_BYTES32, "ipfs://dataset-1")
      ).to.be.revertedWithCustomError(tracker, "EmptyHash");
    });

    it("reverts on empty uri", async function () {
      const jobId = await createDraftJob();
      await setupUsers(jobId);

      await expect(
          tracker
              .connect(manufacturer)
              .uploadManufacturingDataset(jobId, DATASET_HASH, "")
      ).to.be.revertedWithCustomError(tracker, "EmptyString");
    });
  });

  describe("verifyDataset", function () {
    it("approves dataset and moves JobCreated -> JobValidated", async function () {
      const jobId = await createDraftJob();
      await setupUsers(jobId);
      await uploadDataset(jobId);

      await expect(
          tracker.connect(dataValidator).verifyDataset(jobId, true, "")
      )
          .to.emit(tracker, "DatasetVerificationResult")
          .withArgs(jobId, true, "", await dataValidator.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(3); // JobValidated
    });

    it("rejects dataset and moves JobCreated -> Draft", async function () {
      const jobId = await createDraftJob();
      await setupUsers(jobId);
      await uploadDataset(jobId);

      await expect(
          tracker
              .connect(dataValidator)
              .verifyDataset(jobId, false, "dataset incompleto")
      )
          .to.emit(tracker, "DatasetVerificationResult")
          .withArgs(jobId, false, "dataset incompleto", await dataValidator.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(1); // Draft
    });

    it("reverts on rejection without reason", async function () {
      const jobId = await createDraftJob();
      await setupUsers(jobId);
      await uploadDataset(jobId);

      await expect(
          tracker.connect(dataValidator).verifyDataset(jobId, false, "")
      ).to.be.revertedWithCustomError(tracker, "EmptyString");
    });

    it("reverts if caller is not assigned dataValidator", async function () {
      const jobId = await createDraftJob();
      await setupUsers(jobId);
      await uploadDataset(jobId);

      await expect(
          tracker.connect(unauthorized).verifyDataset(jobId, true, "")
      ).to.be.revertedWithCustomError(tracker, "Unauthorized");
    });
  });

  describe("production flow", function () {
    async function moveToValidated(jobId: bigint) {
      await setupUsers(jobId);
      await uploadDataset(jobId);
      await tracker.connect(dataValidator).verifyDataset(jobId, true, "");
    }

    it("moves JobValidated -> Started -> Done", async function () {
      const jobId = await createDraftJob();
      await moveToValidated(jobId);

      await expect(tracker.connect(manufacturer).startProduction(jobId))
          .to.emit(tracker, "ProductionStarted")
          .withArgs(jobId, await manufacturer.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(4); // Started

      await expect(tracker.connect(manufacturer).endProduction(jobId))
          .to.emit(tracker, "ProductionEnded")
          .withArgs(jobId, await manufacturer.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(5); // Done
    });

    it("reverts startProduction if state is not JobValidated", async function () {
      const jobId = await createDraftJob();

      await expect(
          tracker.connect(manufacturer).startProduction(jobId)
      )
          .to.be.revertedWithCustomError(tracker, "InvalidState")
          .withArgs(jobId, 3, 1); // expected JobValidated, actual Draft
    });
  });

  describe("qaTest", function () {
    async function moveToDone(jobId: bigint, withExpert = true) {
      await setupUsers(jobId, withExpert);
      await uploadDataset(jobId);
      await tracker.connect(dataValidator).verifyDataset(jobId, true, "");
      await tracker.connect(manufacturer).startProduction(jobId);
      await tracker.connect(manufacturer).endProduction(jobId);
    }

    it("passes QA and moves Done -> Verified", async function () {
      const jobId = await createDraftJob();
      await moveToDone(jobId);

      await expect(tracker.connect(qaVerifier).qaTest(jobId, true, ""))
          .to.emit(tracker, "QaTestResult")
          .withArgs(jobId, true, "", await qaVerifier.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(6); // Verified
    });

    it("fails QA and remains in Done", async function () {
      const jobId = await createDraftJob();
      await moveToDone(jobId);

      await expect(
          tracker.connect(qaVerifier).qaTest(jobId, false, "porosita fuori tolleranza")
      )
          .to.emit(tracker, "QaTestResult")
          .withArgs(jobId, false, "porosita fuori tolleranza", await qaVerifier.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(5); // Done
    });

    it("reverts on QA fail without reason", async function () {
      const jobId = await createDraftJob();
      await moveToDone(jobId);

      await expect(
          tracker.connect(qaVerifier).qaTest(jobId, false, "")
      ).to.be.revertedWithCustomError(tracker, "EmptyString");
    });
  });

  describe("issueCertification", function () {
    async function moveToVerified(jobId: bigint, withExpert = true) {
      await setupUsers(jobId, withExpert);
      await uploadDataset(jobId);
      await tracker.connect(dataValidator).verifyDataset(jobId, true, "");
      await tracker.connect(manufacturer).startProduction(jobId);
      await tracker.connect(manufacturer).endProduction(jobId);
      await tracker.connect(qaVerifier).qaTest(jobId, true, "");
    }

    it("approves certification and moves Verified -> Certified", async function () {
      const jobId = await createDraftJob();
      await moveToVerified(jobId);

      await expect(
          tracker
              .connect(expertValidator)
              .issueCertification(jobId, true, CERT_HASH, "ipfs://cert-1", "")
      )
          .to.emit(tracker, "CertificationDecision")
          .withArgs(jobId, true, CERT_HASH, "ipfs://cert-1", "", await expertValidator.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(7); // Certified

      const [hash, uri, , uploadedBy] = await tracker.getCertificationDocument(jobId);
      expect(hash).to.equal(CERT_HASH);
      expect(uri).to.equal("ipfs://cert-1");
      expect(uploadedBy).to.equal(await expertValidator.getAddress());
    });

    it("rejects certification and remains in Verified", async function () {
      const jobId = await createDraftJob();
      await moveToVerified(jobId);

      await expect(
          tracker
              .connect(expertValidator)
              .issueCertification(jobId, false, ZERO_BYTES32, "", "evidenze insufficienti")
      )
          .to.emit(tracker, "CertificationDecision")
          .withArgs(jobId, false, ZERO_BYTES32, "", "evidenze insufficienti", await expertValidator.getAddress());

      expect(await tracker.getJobState(jobId)).to.equal(6); // Verified
    });

    it("reverts if certification approved with empty hash", async function () {
      const jobId = await createDraftJob();
      await moveToVerified(jobId);

      await expect(
          tracker
              .connect(expertValidator)
              .issueCertification(jobId, true, ZERO_BYTES32, "ipfs://cert-1", "")
      ).to.be.revertedWithCustomError(tracker, "EmptyHash");
    });

    it("reverts if certification approved with empty uri", async function () {
      const jobId = await createDraftJob();
      await moveToVerified(jobId);

      await expect(
          tracker
              .connect(expertValidator)
              .issueCertification(jobId, true, CERT_HASH, "", "")
      ).to.be.revertedWithCustomError(tracker, "EmptyString");
    });

    it("reverts if no expert is configured and someone tries to certify", async function () {
      const jobId = await createDraftJob();
      await moveToVerified(jobId, false);

      await expect(
          tracker
              .connect(expertValidator)
              .issueCertification(jobId, true, CERT_HASH, "ipfs://cert-1", "")
      ).to.be.revertedWithCustomError(tracker, "Unauthorized");
    });
  });

  describe("full happy path", function () {
    it("executes the complete workflow", async function () {
      const jobId = await createDraftJob();

      await tracker
          .connect(manufacturer)
          .setUpUsers(
              jobId,
              await dataValidator.getAddress(),
              await qaVerifier.getAddress(),
              await expertValidator.getAddress()
          );

      await tracker
          .connect(manufacturer)
          .uploadManufacturingDataset(jobId, DATASET_HASH, "ipfs://dataset-happy");

      await tracker.connect(dataValidator).verifyDataset(jobId, true, "");
      await tracker.connect(manufacturer).startProduction(jobId);
      await tracker.connect(manufacturer).endProduction(jobId);
      await tracker.connect(qaVerifier).qaTest(jobId, true, "");
      await tracker
          .connect(expertValidator)
          .issueCertification(jobId, true, CERT_HASH, "ipfs://cert-happy", "");

      expect(await tracker.getJobState(jobId)).to.equal(7); // Certified

      const timestamps = await tracker.getJobTimestamps(jobId);
      expect(timestamps.createdAt).to.be.gt(0);
      expect(timestamps.validatedAt).to.be.gt(0);
      expect(timestamps.startedAt).to.be.gt(0);
      expect(timestamps.doneAt).to.be.gt(0);
      expect(timestamps.verifiedAt).to.be.gt(0);
      expect(timestamps.certifiedAt).to.be.gt(0);
    });
  });
});