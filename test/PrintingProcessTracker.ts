import { expect } from "chai";
import { network } from "hardhat";

describe("PrintingProcessTracker", function () {
  const ZERO_HASH = "0x" + "0".repeat(64);

  function dummyHash(hexChar: string) {
    return "0x" + hexChar.repeat(64);
  }

  async function deployFixture() {
    const { ethers } = await network.connect();

    const [
      owner,
      dataValidator,
      manufacturer,
      qaVerifier,
      expertValidator,
      otherUser,
    ] = await ethers.getSigners();

    const contract = await ethers.deployContract("PrintingProcessTracker");
    await contract.waitForDeployment();

    return {
      ethers,
      contract,
      owner,
      dataValidator,
      manufacturer,
      qaVerifier,
      expertValidator,
      otherUser,
    };
  }

  async function createDraftJob() {
    const fixture = await deployFixture();
    const { contract, owner } = fixture;

    // il deployer è già Data Validator nel costruttore
    await contract.connect(owner).createDraft(1);

    return fixture;
  }

  async function createJobCreated() {
    const fixture = await createDraftJob();
    const { contract, owner, manufacturer } = fixture;

    await contract.connect(owner).setManufacturer(manufacturer.address, true);

    await contract
        .connect(manufacturer)
        .createJob(1, dummyHash("1"), dummyHash("2"), dummyHash("3"));

    return fixture;
  }

  async function createStartedJob() {
    const fixture = await createJobCreated();
    const { contract, manufacturer } = fixture;

    await contract.connect(manufacturer).startProduction(1);

    return fixture;
  }

  async function createDoneJob() {
    const fixture = await createStartedJob();
    const { contract, manufacturer } = fixture;

    await contract.connect(manufacturer).updateProgress(1, 50, dummyHash("a"));
    await contract.connect(manufacturer).endProduction(1);

    return fixture;
  }

  async function createVerifiedJobWithVisualTest() {
    const fixture = await createDoneJob();
    const { contract, owner, qaVerifier } = fixture;

    await contract.connect(owner).setQaVerifier(qaVerifier.address, true);
    await contract.connect(qaVerifier).visualTest(1, dummyHash("b"));

    return fixture;
  }

  async function createVerifiedJobWithVisualTestFinal() {
    const fixture = await createDoneJob();
    const { contract, owner, qaVerifier } = fixture;

    await contract.connect(owner).setQaVerifier(qaVerifier.address, true);
    await contract.connect(qaVerifier).visualTestFinal(1, dummyHash("c"));

    return fixture;
  }

  describe("Deployment", function () {
    it("should set deployer as owner", async function () {
      const { contract, owner } = await deployFixture();
      expect(await contract.owner()).to.equal(owner.address);
    });

    it("should assign deployer as data validator", async function () {
      const { contract, owner } = await deployFixture();
      expect(await contract.dataValidators(owner.address)).to.equal(true);
    });
  });

  describe("Role management", function () {
    it("should allow owner to set roles", async function () {
      const { contract, owner, dataValidator, manufacturer, qaVerifier, expertValidator } =
          await deployFixture();

      await contract.connect(owner).setDataValidator(dataValidator.address, true);
      await contract.connect(owner).setManufacturer(manufacturer.address, true);
      await contract.connect(owner).setQaVerifier(qaVerifier.address, true);
      await contract.connect(owner).setExpertValidator(expertValidator.address, true);

      expect(await contract.dataValidators(dataValidator.address)).to.equal(true);
      expect(await contract.manufacturers(manufacturer.address)).to.equal(true);
      expect(await contract.qaVerifiers(qaVerifier.address)).to.equal(true);
      expect(await contract.expertValidators(expertValidator.address)).to.equal(true);
    });

    it("should not allow non-owner to set roles", async function () {
      const { contract, manufacturer, otherUser } = await deployFixture();

      await expect(
          contract.connect(otherUser).setManufacturer(manufacturer.address, true)
      ).to.be.revertedWith("Not owner");
    });

    it("should allow data validator to call setUpUsers", async function () {
      const { contract, owner, manufacturer, qaVerifier, expertValidator } =
          await deployFixture();

      await contract
          .connect(owner)
          .setUpUsers(
              manufacturer.address,
              qaVerifier.address,
              expertValidator.address
          );

      expect(await contract.manufacturers(manufacturer.address)).to.equal(true);
      expect(await contract.qaVerifiers(qaVerifier.address)).to.equal(true);
      expect(await contract.expertValidators(expertValidator.address)).to.equal(
          true
      );
    });

    it("should not allow non-data-validator to call setUpUsers", async function () {
      const { contract, manufacturer, qaVerifier, expertValidator, otherUser } =
          await deployFixture();

      await expect(
          contract
              .connect(otherUser)
              .setUpUsers(
                  manufacturer.address,
                  qaVerifier.address,
                  expertValidator.address
              )
      ).to.be.revertedWith("Not data validator");
    });
  });

  describe("Draft", function () {
    it("should allow data validator to create a draft", async function () {
      const { contract, owner } = await deployFixture();

      await contract.connect(owner).createDraft(1);

      const job = await contract.getJob(1);

      expect(job.id).to.equal(1n);
      expect(job.status).to.equal(1n); // Draft
      expect(job.progress).to.equal(0n);
      expect(job.exists).to.equal(true);
      expect(job.createdBy).to.equal(owner.address);
      expect(job.printerSettingsHash).to.equal(ZERO_HASH);
      expect(job.modelHash).to.equal(ZERO_HASH);
      expect(job.printerIdHash).to.equal(ZERO_HASH);
      expect(job.qaReportHash).to.equal(ZERO_HASH);
      expect(job.certificateHash).to.equal(ZERO_HASH);
    });

    it("should not allow non-data-validator to create a draft", async function () {
      const { contract, otherUser } = await deployFixture();

      await expect(
          contract.connect(otherUser).createDraft(1)
      ).to.be.revertedWith("Not data validator");
    });

    it("should not allow duplicate draft ids", async function () {
      const { contract, owner } = await deployFixture();

      await contract.connect(owner).createDraft(1);

      await expect(contract.connect(owner).createDraft(1)).to.be.revertedWith(
          "Job already exists"
      );
    });
  });

  describe("Job creation", function () {
    it("should allow manufacturer to create job from draft", async function () {
      const { contract, owner, manufacturer } = await createDraftJob();

      await contract.connect(owner).setManufacturer(manufacturer.address, true);

      await contract
          .connect(manufacturer)
          .createJob(1, dummyHash("1"), dummyHash("2"), dummyHash("3"));

      const job = await contract.getJob(1);

      expect(job.status).to.equal(2n); // JobCreated
      expect(job.printerSettingsHash).to.equal(dummyHash("1"));
      expect(job.modelHash).to.equal(dummyHash("2"));
      expect(job.printerIdHash).to.equal(dummyHash("3"));
    });

    it("should not allow non-manufacturer to create job", async function () {
      const { contract, otherUser } = await createDraftJob();

      await expect(
          contract
              .connect(otherUser)
              .createJob(1, dummyHash("1"), dummyHash("2"), dummyHash("3"))
      ).to.be.revertedWith("Not manufacturer");
    });

    it("should reject createJob if job is not in Draft status", async function () {
      const { contract, manufacturer } = await createJobCreated();

      await expect(
          contract
              .connect(manufacturer)
              .createJob(1, dummyHash("4"), dummyHash("5"), dummyHash("6"))
      ).to.be.revertedWith("Job not in Draft status");
    });

    it("should reject zero settings hash", async function () {
      const { contract, owner, manufacturer } = await createDraftJob();

      await contract.connect(owner).setManufacturer(manufacturer.address, true);

      await expect(
          contract
              .connect(manufacturer)
              .createJob(1, ZERO_HASH, dummyHash("2"), dummyHash("3"))
      ).to.be.revertedWith("Invalid settings hash");
    });
  });

  describe("Production start", function () {
    it("should allow manufacturer to start production", async function () {
      const {contract, manufacturer} = await createJobCreated();

      await contract.connect(manufacturer).startProduction(1);

      const job = await contract.getJob(1);

      expect(job.status).to.equal(3n); // Started
      expect(job.startedAt).to.not.equal(0n);
    });

    it("should not allow non-manufacturer to start production", async function () {
      const {contract, otherUser} = await createJobCreated();

      await expect(
          contract.connect(otherUser).startProduction(1)
      ).to.be.revertedWith("Not manufacturer");
    });

    it("should reject startProduction if job is not in JobCreated status", async function () {
      const { contract, owner, manufacturer } = await createDraftJob();

      await contract.connect(owner).setManufacturer(manufacturer.address, true);

      await expect(
          contract.connect(manufacturer).startProduction(1)
      ).to.be.revertedWith("Job not in JobCreated status");
    });
  });

  describe("Progress tracking", function () {
    it("should update progress while job is started", async function () {
      const { contract, manufacturer } = await createStartedJob();

      await contract.connect(manufacturer).updateProgress(1, 25, dummyHash("a"));
      await contract.connect(manufacturer).updateProgress(1, 80, dummyHash("b"));

      const job = await contract.getJob(1);
      expect(job.progress).to.equal(80n);

      const count = await contract.getProgressCount(1);
      expect(count).to.equal(2n);

      const first = await contract.getProgressEntry(1, 0);
      const second = await contract.getProgressEntry(1, 1);

      expect(first.progress).to.equal(25n);
      expect(first.evidenceHash).to.equal(dummyHash("a"));

      expect(second.progress).to.equal(80n);
      expect(second.evidenceHash).to.equal(dummyHash("b"));
    });

    it("should reject progress update if job is not started", async function () {
      const { contract, manufacturer } = await createJobCreated();

      await expect(
          contract.connect(manufacturer).updateProgress(1, 10, dummyHash("a"))
      ).to.be.revertedWith("Job not in Started status");
    });

    it("should reject progress above 100", async function () {
      const { contract, manufacturer } = await createStartedJob();

      await expect(
          contract.connect(manufacturer).updateProgress(1, 101, dummyHash("a"))
      ).to.be.revertedWith("Progress must be <= 100");
    });

    it("should reject progress going backwards", async function () {
      const { contract, manufacturer } = await createStartedJob();

      await contract.connect(manufacturer).updateProgress(1, 90, dummyHash("a"));

      await expect(
          contract.connect(manufacturer).updateProgress(1, 80, dummyHash("b"))
      ).to.be.revertedWith("Progress cannot go backwards");
    });
  });

  describe("Production end", function () {
    it("should allow manufacturer to end production", async function () {
      const { contract, manufacturer } = await createStartedJob();

      await contract.connect(manufacturer).updateProgress(1, 60, dummyHash("a"));
      await contract.connect(manufacturer).endProduction(1);

      const job = await contract.getJob(1);

      expect(job.status).to.equal(4n); // Done
      expect(job.progress).to.equal(100n);
      expect(job.endedAt).to.not.equal(0n);

      const count = await contract.getProgressCount(1);
      expect(count).to.equal(2n);

      const lastEntry = await contract.getProgressEntry(1, 1);
      expect(lastEntry.progress).to.equal(100n);
      expect(lastEntry.evidenceHash).to.equal(ZERO_HASH);
    });

    it("should reject endProduction if job is not started", async function () {
      const { contract, manufacturer } = await createJobCreated();

      await expect(
          contract.connect(manufacturer).endProduction(1)
      ).to.be.revertedWith("Job not in Started status");
    });
  });

  describe("QA verification with visualTest", function () {
    it("should allow QA verifier to verify product with visualTest", async function () {
      const { contract, owner, qaVerifier } = await createDoneJob();

      await contract.connect(owner).setQaVerifier(qaVerifier.address, true);
      await contract.connect(qaVerifier).visualTest(1, dummyHash("d"));

      const job = await contract.getJob(1);

      expect(job.status).to.equal(5n); // Verified
      expect(job.qaReportHash).to.equal(dummyHash("d"));
      expect(job.verifiedAt).to.not.equal(0n);
    });

    it("should not allow non-QA verifier to call visualTest", async function () {
      const { contract, otherUser } = await createDoneJob();

      await expect(
          contract.connect(otherUser).visualTest(1, dummyHash("d"))
      ).to.be.revertedWith("Not QA verifier");
    });

    it("should reject visualTest if job is not in Done status", async function () {
      const { contract, owner, qaVerifier } = await createStartedJob();

      await contract.connect(owner).setQaVerifier(qaVerifier.address, true);

      await expect(
          contract.connect(qaVerifier).visualTest(1, dummyHash("d"))
      ).to.be.revertedWith("Job not in Done status");
    });
  });

  describe("QA verification with visualTestFinal", function () {
    it("should allow QA verifier to verify product with visualTestFinal", async function () {
      const { contract, owner, qaVerifier } = await createDoneJob();

      await contract.connect(owner).setQaVerifier(qaVerifier.address, true);
      await contract.connect(qaVerifier).visualTestFinal(1, dummyHash("e"));

      const job = await contract.getJob(1);

      expect(job.status).to.equal(5n); // Verified
      expect(job.qaReportHash).to.equal(dummyHash("e"));
      expect(job.verifiedAt).to.not.equal(0n);
    });

    it("should not allow non-QA verifier to call visualTestFinal", async function () {
      const { contract, otherUser } = await createDoneJob();

      await expect(
          contract.connect(otherUser).visualTestFinal(1, dummyHash("e"))
      ).to.be.revertedWith("Not QA verifier");
    });

    it("should reject visualTestFinal if job is not in Done status", async function () {
      const { contract, owner, qaVerifier } = await createStartedJob();

      await contract.connect(owner).setQaVerifier(qaVerifier.address, true);

      await expect(
          contract.connect(qaVerifier).visualTestFinal(1, dummyHash("e"))
      ).to.be.revertedWith("Job not in Done status");
    });
  });

  describe("Certification", function () {
    it("should allow expert validator to certify after visualTest", async function () {
      const { contract, owner, expertValidator } = await createVerifiedJobWithVisualTest();

      await contract
          .connect(owner)
          .setExpertValidator(expertValidator.address, true);

      await contract
          .connect(expertValidator)
          .issueCertification(1, dummyHash("f"));

      const job = await contract.getJob(1);

      expect(job.status).to.equal(6n); // Certified
      expect(job.certificateHash).to.equal(dummyHash("f"));
      expect(job.certifiedAt).to.not.equal(0n);
    });

    it("should allow expert validator to certify after visualTestFinal", async function () {
      const { contract, owner, expertValidator } =
          await createVerifiedJobWithVisualTestFinal();

      await contract
          .connect(owner)
          .setExpertValidator(expertValidator.address, true);

      await contract
          .connect(expertValidator)
          .issueCertification(1, dummyHash("9"));

      const job = await contract.getJob(1);

      expect(job.status).to.equal(6n); // Certified
      expect(job.certificateHash).to.equal(dummyHash("9"));
      expect(job.certifiedAt).to.not.equal(0n);
    });

    it("should not allow non-expert-validator to certify", async function () {
      const { contract, otherUser } = await createVerifiedJobWithVisualTest();

      await expect(
          contract.connect(otherUser).issueCertification(1, dummyHash("f"))
      ).to.be.revertedWith("Not expert validator");
    });

    it("should reject certification if job is not verified", async function () {
      const { contract, owner, expertValidator } = await createDoneJob();

      await contract
          .connect(owner)
          .setExpertValidator(expertValidator.address, true);

      await expect(
          contract
              .connect(expertValidator)
              .issueCertification(1, dummyHash("f"))
      ).to.be.revertedWith("Job not in Verified status");
    });

    it("should reject zero certificate hash", async function () {
      const { contract, owner, expertValidator } =
          await createVerifiedJobWithVisualTest();

      await contract
          .connect(owner)
          .setExpertValidator(expertValidator.address, true);

      await expect(
          contract.connect(expertValidator).issueCertification(1, ZERO_HASH)
      ).to.be.revertedWith("Invalid certificate hash");
    });
  });

  describe("Read helpers", function () {
    it("should revert when reading a non-existing job", async function () {
      const { contract } = await deployFixture();

      await expect(contract.getJob(999)).to.be.revertedWith(
          "Job does not exist"
      );
    });

    it("should revert when getting progress count for non-existing job", async function () {
      const { contract } = await deployFixture();

      await expect(contract.getProgressCount(999)).to.be.revertedWith(
          "Job does not exist"
      );
    });

    it("should revert when reading invalid progress entry index", async function () {
      const { contract, manufacturer } = await createStartedJob();

      await contract.connect(manufacturer).updateProgress(1, 20, dummyHash("a"));

      await expect(contract.getProgressEntry(1, 99)).to.be.revertedWith(
          "Invalid index"
      );
    });
  });

  describe("Full workflows", function () {
    it("should execute the full workflow using visualTest", async function () {
      const {
        contract,
        owner,
        manufacturer,
        qaVerifier,
        expertValidator,
      } = await deployFixture();

      await contract
          .connect(owner)
          .setUpUsers(
              manufacturer.address,
              qaVerifier.address,
              expertValidator.address
          );

      await contract.connect(owner).createDraft(1);

      await contract
          .connect(manufacturer)
          .createJob(1, dummyHash("1"), dummyHash("2"), dummyHash("3"));

      await contract.connect(manufacturer).startProduction(1);
      await contract.connect(manufacturer).updateProgress(1, 30, dummyHash("a"));
      await contract.connect(manufacturer).updateProgress(1, 90, dummyHash("b"));
      await contract.connect(manufacturer).endProduction(1);

      await contract.connect(qaVerifier).visualTest(1, dummyHash("c"));

      await contract
          .connect(expertValidator)
          .issueCertification(1, dummyHash("d"));

      const job = await contract.getJob(1);

      expect(job.status).to.equal(6n); // Certified
      expect(job.progress).to.equal(100n);
      expect(job.qaReportHash).to.equal(dummyHash("c"));
      expect(job.certificateHash).to.equal(dummyHash("d"));

      const count = await contract.getProgressCount(1);
      expect(count).to.equal(3n);
    });

    it("should execute the full workflow using visualTestFinal", async function () {
      const {
        contract,
        owner,
        manufacturer,
        qaVerifier,
        expertValidator,
      } = await deployFixture();

      await contract
          .connect(owner)
          .setUpUsers(
              manufacturer.address,
              qaVerifier.address,
              expertValidator.address
          );

      await contract.connect(owner).createDraft(2);

      await contract
          .connect(manufacturer)
          .createJob(2, dummyHash("5"), dummyHash("6"), dummyHash("7"));

      await contract.connect(manufacturer).startProduction(2);
      await contract.connect(manufacturer).updateProgress(2, 40, dummyHash("8"));
      await contract.connect(manufacturer).endProduction(2);

      await contract.connect(qaVerifier).visualTestFinal(2, dummyHash("9"));

      await contract
          .connect(expertValidator)
          .issueCertification(2, dummyHash("a"));

      const job = await contract.getJob(2);

      expect(job.status).to.equal(6n); // Certified
      expect(job.progress).to.equal(100n);
      expect(job.qaReportHash).to.equal(dummyHash("9"));
      expect(job.certificateHash).to.equal(dummyHash("a"));
    });
  });
});