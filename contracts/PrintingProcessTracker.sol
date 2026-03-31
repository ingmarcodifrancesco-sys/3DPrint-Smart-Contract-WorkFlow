// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract PrintingProcessTracker {
    enum Status {
        None,
        Draft,
        JobCreated,
        Started,
        Done,
        Verified,
        Certified
    }

    struct PrintJob {
        uint256 id;
        bytes32 printerSettingsHash;
        bytes32 modelHash;
        bytes32 printerIdHash;
        bytes32 qaReportHash;
        bytes32 certificateHash;
        Status status;
        uint8 progress;
        uint256 createdAt;
        uint256 startedAt;
        uint256 endedAt;
        uint256 verifiedAt;
        uint256 certifiedAt;
        address createdBy;
        bool exists;
    }

    struct ProgressEntry {
        uint8 progress;
        uint256 timestamp;
        bytes32 evidenceHash;
    }

    address public owner;

    mapping(address => bool) public dataValidators;
    mapping(address => bool) public manufacturers;
    mapping(address => bool) public qaVerifiers;
    mapping(address => bool) public expertValidators;

    mapping(uint256 => PrintJob) private jobs;
    mapping(uint256 => ProgressEntry[]) private jobProgress;

    event RoleUpdated(string role, address indexed account, bool enabled);

    event DraftCreated(
        uint256 indexed jobId,
        address indexed dataValidator,
        uint256 timestamp
    );

    event JobCreated(
        uint256 indexed jobId,
        bytes32 printerSettingsHash,
        bytes32 modelHash,
        bytes32 printerIdHash,
        address indexed manufacturer,
        uint256 timestamp
    );

    event ProductionStarted(
        uint256 indexed jobId,
        address indexed manufacturer,
        uint256 timestamp
    );

    event ProgressUpdated(
        uint256 indexed jobId,
        uint8 progress,
        bytes32 evidenceHash,
        uint256 timestamp
    );

    event ProductionEnded(
        uint256 indexed jobId,
        address indexed manufacturer,
        uint256 timestamp
    );

    event ProductVerified(
        uint256 indexed jobId,
        address indexed qaVerifier,
        bytes32 qaReportHash,
        uint256 timestamp
    );

    event ProductCertified(
        uint256 indexed jobId,
        address indexed expertValidator,
        bytes32 certificateHash,
        uint256 timestamp
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "Not owner");
        _;
    }

    modifier onlyDataValidator() {
        require(dataValidators[msg.sender], "Not data validator");
        _;
    }

    modifier onlyManufacturer() {
        require(manufacturers[msg.sender], "Not manufacturer");
        _;
    }

    modifier onlyQaVerifier() {
        require(qaVerifiers[msg.sender], "Not QA verifier");
        _;
    }

    modifier onlyExpertValidator() {
        require(expertValidators[msg.sender], "Not expert validator");
        _;
    }

    modifier jobExists(uint256 jobId) {
        require(jobs[jobId].exists, "Job does not exist");
        _;
    }

    constructor() {
        owner = msg.sender;
        dataValidators[msg.sender] = true;
        emit RoleUpdated("DATA_VALIDATOR", msg.sender, true);
    }

    // -------------------------
    // Role management
    // -------------------------

    function setDataValidator(address account, bool enabled) external onlyOwner {
        dataValidators[account] = enabled;
        emit RoleUpdated("DATA_VALIDATOR", account, enabled);
    }

    function setManufacturer(address account, bool enabled) external onlyDataValidator {
        manufacturers[account] = enabled;
        emit RoleUpdated("MANUFACTURER", account, enabled);
    }

    function setQaVerifier(address account, bool enabled) external onlyDataValidator {
        qaVerifiers[account] = enabled;
        emit RoleUpdated("QA_VERIFIER", account, enabled);
    }

    function setExpertValidator(address account, bool enabled) external onlyDataValidator {
        expertValidators[account] = enabled;
        emit RoleUpdated("EXPERT_VALIDATOR", account, enabled);
    }

    function setUpUsers(
        address manufacturer,
        address qaVerifier,
        address expertValidator
    ) external onlyDataValidator {
        if (manufacturer != address(0)) {
            manufacturers[manufacturer] = true;
            emit RoleUpdated("MANUFACTURER", manufacturer, true);
        }

        if (qaVerifier != address(0)) {
            qaVerifiers[qaVerifier] = true;
            emit RoleUpdated("QA_VERIFIER", qaVerifier, true);
        }

        if (expertValidator != address(0)) {
            expertValidators[expertValidator] = true;
            emit RoleUpdated("EXPERT_VALIDATOR", expertValidator, true);
        }
    }

    // -------------------------
    // Workflow
    // -------------------------

    function createDraft(uint256 jobId) external onlyDataValidator {
        require(!jobs[jobId].exists, "Job already exists");

        jobs[jobId] = PrintJob({
            id: jobId,
            printerSettingsHash: bytes32(0),
            modelHash: bytes32(0),
            printerIdHash: bytes32(0),
            qaReportHash: bytes32(0),
            certificateHash: bytes32(0),
            status: Status.Draft,
            progress: 0,
            createdAt: block.timestamp,
            startedAt: 0,
            endedAt: 0,
            verifiedAt: 0,
            certifiedAt: 0,
            createdBy: msg.sender,
            exists: true
        });

        emit DraftCreated(jobId, msg.sender, block.timestamp);
    }

    function createJob(
        uint256 jobId,
        bytes32 printerSettingsHash,
        bytes32 modelHash,
        bytes32 printerIdHash
    ) external onlyManufacturer jobExists(jobId) {
        PrintJob storage job = jobs[jobId];

        require(job.status == Status.Draft, "Job not in Draft status");
        require(printerSettingsHash != bytes32(0), "Invalid settings hash");

        job.printerSettingsHash = printerSettingsHash;
        job.modelHash = modelHash;
        job.printerIdHash = printerIdHash;
        job.status = Status.JobCreated;

        emit JobCreated(
            jobId,
            printerSettingsHash,
            modelHash,
            printerIdHash,
            msg.sender,
            block.timestamp
        );
    }

    function startProduction(uint256 jobId)
    external
    onlyManufacturer
    jobExists(jobId)
    {
        PrintJob storage job = jobs[jobId];
        require(job.status == Status.JobCreated, "Job not in JobCreated status");

        job.status = Status.Started;
        job.startedAt = block.timestamp;

        emit ProductionStarted(jobId, msg.sender, block.timestamp);
    }

    function updateProgress(
        uint256 jobId,
        uint8 progress,
        bytes32 evidenceHash
    ) external onlyManufacturer jobExists(jobId) {
        PrintJob storage job = jobs[jobId];

        require(job.status == Status.Started, "Job not in Started status");
        require(progress <= 100, "Progress must be <= 100");
        require(progress >= job.progress, "Progress cannot go backwards");

        job.progress = progress;

        jobProgress[jobId].push(
            ProgressEntry({
                progress: progress,
                timestamp: block.timestamp,
                evidenceHash: evidenceHash
            })
        );

        emit ProgressUpdated(jobId, progress, evidenceHash, block.timestamp);
    }

    function endProduction(uint256 jobId)
    external
    onlyManufacturer
    jobExists(jobId)
    {
        PrintJob storage job = jobs[jobId];
        require(job.status == Status.Started, "Job not in Started status");

        job.status = Status.Done;
        job.progress = 100;
        job.endedAt = block.timestamp;

        jobProgress[jobId].push(
            ProgressEntry({
                progress: 100,
                timestamp: block.timestamp,
                evidenceHash: bytes32(0)
            })
        );

        emit ProductionEnded(jobId, msg.sender, block.timestamp);
    }

    function visualTest(uint256 jobId, bytes32 qaReportHash)
    public
    onlyQaVerifier
    jobExists(jobId)
    {
        PrintJob storage job = jobs[jobId];
        require(job.status == Status.Done, "Job not in Done status");

        job.status = Status.Verified;
        job.qaReportHash = qaReportHash;
        job.verifiedAt = block.timestamp;

        emit ProductVerified(jobId, msg.sender, qaReportHash, block.timestamp);
    }

    function visualTestFinal(uint256 jobId, bytes32 qaReportHash)
    external
    {
        visualTest(jobId, qaReportHash);
    }

    function issueCertification(uint256 jobId, bytes32 _certificateHash)
    external
    onlyExpertValidator
    jobExists(jobId)
    {
        PrintJob storage job = jobs[jobId];
        require(job.status == Status.Verified, "Job not in Verified status");
        require(_certificateHash != bytes32(0), "Invalid certificate hash");

        job.status = Status.Certified;
        job.certificateHash = _certificateHash;
        job.certifiedAt = block.timestamp;

        emit ProductCertified(
            jobId,
            msg.sender,
            _certificateHash,
            block.timestamp
        );
    }

    // -------------------------
    // Read functions
    // -------------------------

    function getJob(uint256 jobId)
    external
    view
    jobExists(jobId)
    returns (PrintJob memory)
    {
        return jobs[jobId];
    }

    function getProgressCount(uint256 jobId)
    external
    view
    jobExists(jobId)
    returns (uint256)
    {
        return jobProgress[jobId].length;
    }

    function getProgressEntry(uint256 jobId, uint256 index)
    external
    view
    jobExists(jobId)
    returns (ProgressEntry memory)
    {
        require(index < jobProgress[jobId].length, "Invalid index");
        return jobProgress[jobId][index];
    }
}