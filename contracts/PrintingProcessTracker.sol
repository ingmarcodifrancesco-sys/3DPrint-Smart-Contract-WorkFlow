// SPDX-License-Identifier: MIT

pragma solidity ^0.8.24;

contract PrintingProcessTracker {
    enum State {
        None,
        Draft,
        JobUpdated,
        JobValidated,
        Started,
        Done,
        Verified,
        Certified
    }

    struct DocumentRef {
        bytes32 hash;
        string uri;
        uint256 timestamp;
        address uploadedBy;
    }

    struct Job {
        uint256 id;
        address owner;
        State state;
        bool exists;
        // utenti assegnati al singolo job
        address dataValidator;
        address qaVerifier;
        address expertValidator;

        DocumentRef manufacturingDataset;
        DocumentRef certificationDocument;

        string datasetRejectReason;
        string qaRejectReason;
        string certificationRejectReason;

        uint256 createdAt;
        uint256 validatedAt;
        uint256 startedAt;
        uint256 doneAt;
        uint256 verifiedAt;
        uint256 certifiedAt;
    }

    address public immutable contractDeployer;

    // manufacturer globali abilitati
    mapping(address => bool) public manufacturers;

    mapping(uint256 => Job) private jobs;

    uint256 private _nextJobId = 1;

    event ManufacturerSet(address indexed account, bool enabled);

    event JobDraftCreated(
        uint256 indexed jobId,
        address indexed owner
    );

    event JobUsersConfigured(
        uint256 indexed jobId,
        address indexed dataValidator,
        address indexed qaVerifier,
        address expertValidator
    );

    event StateChanged(
        uint256 indexed jobId,
        State previousState,
        State newState
    );

    event ManufacturingDatasetUploaded(
        uint256 indexed jobId,
        bytes32 datasetHash,
        string datasetURI,
        address indexed uploadedBy
    );

    event DatasetVerificationResult(
        uint256 indexed jobId,
        bool approved,
        string reason,
        address indexed validator
    );

    event ProductionStarted(
        uint256 indexed jobId,
        address indexed manufacturer
    );

    event ProductionEnded(
        uint256 indexed jobId,
        address indexed manufacturer
    );

    event QaTestResult(
        uint256 indexed jobId,
        bool passed,
        string reason,
        address indexed qaVerifier
    );

    event CertificationDecision(
        uint256 indexed jobId,
        bool approved,
        bytes32 certificationHash,
        string certificationURI,
        string reason,
        address indexed expertValidator
    );

    error Unauthorized();
    error InvalidAddress();
    error JobNotFound(uint256 jobId);
    error InvalidState(uint256 jobId, State expected, State actual);
    error EmptyHash();
    error EmptyString();
    error NotJobOwner(uint256 jobId, address caller, address owner);
    error UsersNotConfigured(uint256 jobId);

    modifier onlyManufacturer() {
        if (!manufacturers[msg.sender]) revert Unauthorized();
        _;
    }

    modifier onlyExistingJob(uint256 jobId) {
        if (!jobs[jobId].exists) revert JobNotFound(jobId);
        _;
    }

    modifier inState(uint256 jobId, State expected) {
        State actual = jobs[jobId].state;
        if (actual != expected) {
            revert InvalidState(jobId, expected, actual);
        }
        _;
    }

    modifier onlyJobOwner(uint256 jobId) {
        if (jobs[jobId].owner != msg.sender) {
            revert NotJobOwner(jobId, msg.sender, jobs[jobId].owner);
        }
        _;
    }

    modifier onlyJobDataValidator(uint256 jobId) {
        if (jobs[jobId].dataValidator != msg.sender) revert Unauthorized();
        _;
    }

    modifier onlyJobQaVerifier(uint256 jobId) {
        if (jobs[jobId].qaVerifier != msg.sender) revert Unauthorized();
        _;
    }

    modifier onlyJobExpertValidator(uint256 jobId) {
        if (jobs[jobId].expertValidator != msg.sender) revert Unauthorized();
        _;
    }

    modifier usersConfigured(uint256 jobId) {
        Job storage job = jobs[jobId];
        if (
            job.dataValidator == address(0) ||
            job.qaVerifier == address(0)
        ) {
            revert UsersNotConfigured(jobId);
        }
        _;
    }

    constructor() {
        contractDeployer = msg.sender;
        manufacturers[msg.sender] = true;
        emit ManufacturerSet(msg.sender, true);
    }


    // =========================================================
    // JOB CREATION
    // =========================================================

    function createDraftJob()
    external
    onlyManufacturer
    returns (uint256 jobId)
    {

        jobId = _nextJobId;
        _nextJobId++;

        Job storage job = jobs[jobId];
        job.id = jobId;
        job.owner = msg.sender;
        job.state = State.Draft;
        job.exists = true;
        job.createdAt = block.timestamp;

        emit JobDraftCreated(jobId, msg.sender);
        emit StateChanged(jobId, State.None, State.Draft);
    }

    // =========================================================
    // SETUP USERS - SOLO IN DRAFT
    // =========================================================

    function setUpUsers(
        uint256 jobId,
        address dataValidator,
        address qaVerifier,
        address expertValidator
    )
    external
    onlyManufacturer
    onlyExistingJob(jobId)
    onlyJobOwner(jobId)
    inState(jobId, State.Draft)
    {
        if (
            dataValidator == address(0) ||
            qaVerifier == address(0)
        ) {
            revert InvalidAddress();
        }

        Job storage job = jobs[jobId];
        job.dataValidator = dataValidator;
        job.qaVerifier = qaVerifier;
        job.expertValidator = expertValidator;

        emit JobUsersConfigured(jobId, dataValidator, qaVerifier, expertValidator);
    }

    // =========================================================
    // DRAFT -> JOB CREATED
    // =========================================================

    function uploadManufacturingDataset(
        uint256 jobId,
        bytes32 datasetHash,
        string calldata datasetURI
    )
    external
    onlyManufacturer
    onlyExistingJob(jobId)
    onlyJobOwner(jobId)
    inState(jobId, State.Draft)
    usersConfigured(jobId)
    {
        if (datasetHash == bytes32(0)) revert EmptyHash();
        if (bytes(datasetURI).length == 0) revert EmptyString();

        Job storage job = jobs[jobId];

        job.manufacturingDataset = DocumentRef({
            hash: datasetHash,
            uri: datasetURI,
            timestamp: block.timestamp,
            uploadedBy: msg.sender
        });

        job.datasetRejectReason = "";
        job.qaRejectReason = "";
        job.certificationRejectReason = "";

        emit ManufacturingDatasetUploaded(jobId, datasetHash, datasetURI, msg.sender);

        _changeState(jobId, State.JobUpdated);

    }

    // =========================================================
    // JOB CREATED -> JOB VALIDATED oppure DRAFT
    // =========================================================

    function verifyDataset(
        uint256 jobId,
        bool approved,
        string calldata reason
    )
    external
    onlyExistingJob(jobId)
    onlyJobDataValidator(jobId)
    inState(jobId, State.JobUpdated)
    {
        Job storage job = jobs[jobId];

        if (approved) {
            job.datasetRejectReason = "";
            job.validatedAt = block.timestamp;

            emit DatasetVerificationResult(jobId, true, "", msg.sender);
            _changeState(jobId, State.JobValidated);

        } else {
            if (bytes(reason).length == 0) revert EmptyString();

            job.datasetRejectReason = reason;

            emit DatasetVerificationResult(jobId, false, reason, msg.sender);
            _changeState(jobId, State.Draft);

        }
    }

    // =========================================================
    // JOB VALIDATED -> STARTED
    // =========================================================

    function startProduction(uint256 jobId)
    external
    onlyManufacturer
    onlyExistingJob(jobId)
    onlyJobOwner(jobId)
    inState(jobId, State.JobValidated)
    {
        jobs[jobId].startedAt = block.timestamp;

        emit ProductionStarted(jobId, msg.sender);
        _changeState(jobId, State.Started);

    }

    // =========================================================
    // STARTED -> DONE
    // =========================================================

    function endProduction(uint256 jobId)
    external
    onlyManufacturer
    onlyExistingJob(jobId)
    onlyJobOwner(jobId)
    inState(jobId, State.Started)
    {
        jobs[jobId].doneAt = block.timestamp;

        emit ProductionEnded(jobId, msg.sender);
        _changeState(jobId, State.Done);

    }

    // =========================================================
    // DONE -> VERIFIED oppure resta DONE
    // =========================================================

    function qaTest(
        uint256 jobId,
        bool passed,
        string calldata reason
    )
    external
    onlyExistingJob(jobId)
    onlyJobQaVerifier(jobId)
    inState(jobId, State.Done)
    {
        Job storage job = jobs[jobId];

        if (passed) {
            job.qaRejectReason = "";
            job.verifiedAt = block.timestamp;

            emit QaTestResult(jobId, true, "", msg.sender);
            _changeState(jobId, State.Verified);

        } else {
            if (bytes(reason).length == 0) revert EmptyString();

            job.qaRejectReason = reason;
            emit QaTestResult(jobId, false, reason, msg.sender);
            // resta in Done
        }
    }

    // =========================================================
    // VERIFIED -> CERTIFIED oppure resta VERIFIED
    // =========================================================

    function issueCertification(
        uint256 jobId,
        bool approved,
        bytes32 certificationHash,
        string calldata certificationURI,
        string calldata reason
    )
    external
    onlyExistingJob(jobId)
    onlyJobExpertValidator(jobId)
    inState(jobId, State.Verified)
    {
        Job storage job = jobs[jobId];

        if (approved) {
            if (certificationHash == bytes32(0)) revert EmptyHash();
            if (bytes(certificationURI).length == 0) revert EmptyString();

            job.certificationDocument = DocumentRef({
                hash: certificationHash,
                uri: certificationURI,
                timestamp: block.timestamp,
                uploadedBy: msg.sender
            });

            job.certificationRejectReason = "";
            job.certifiedAt = block.timestamp;

            emit CertificationDecision(
                jobId,
                true,
                certificationHash,
                certificationURI,
                "",
                msg.sender
            );

            _changeState(jobId, State.Certified);

        } else {
            if (bytes(reason).length == 0) revert EmptyString();

            job.certificationRejectReason = reason;

            emit CertificationDecision(
                jobId,
                false,
                bytes32(0),
                "",
                reason,
                msg.sender
            );
            // resta in Verified
        }
    }

    // =========================================================
    // GETTERS
    // =========================================================

    function getJobCore(uint256 jobId)
    external
    view
    onlyExistingJob(jobId)
    returns (
        uint256 id,
        address owner,
        State state
    )
    {
        Job storage job = jobs[jobId];
        return (
            job.id,
            job.owner,
            job.state
        );
    }

    function getJobState(uint256 jobId)
    external
    view
    onlyExistingJob(jobId)
    returns (State)
    {
        return jobs[jobId].state;
    }

    function getManufacturingDataset(uint256 jobId)
    external
    view
    onlyExistingJob(jobId)
    returns (bytes32 hash, string memory uri, uint256 timestamp, address uploadedBy)
    {
        DocumentRef storage docRef = jobs[jobId].manufacturingDataset;
        return (docRef.hash, docRef.uri, docRef.timestamp, docRef.uploadedBy);
    }

    function getCertificationDocument(uint256 jobId)
    external
    view
    onlyExistingJob(jobId)
    returns (bytes32 hash, string memory uri, uint256 timestamp, address uploadedBy)
    {
        DocumentRef storage docRef = jobs[jobId].certificationDocument;
        return (docRef.hash, docRef.uri, docRef.timestamp, docRef.uploadedBy);
    }

    function nextJobId() external view returns (uint256) {
        return _nextJobId;
    }

    function isManufacturer(address account) external view returns (bool) {
        return manufacturers[account];
    }

    function getJobUsers(uint256 jobId)
    external
    view
    onlyExistingJob(jobId)
    returns (
        address dataValidator,
        address qaVerifier,
        address expertValidator
    )
    {
        Job storage job = jobs[jobId];
        return (job.dataValidator, job.qaVerifier, job.expertValidator);
    }


    function getJobTimestamps(uint256 jobId)
    external
    view
    onlyExistingJob(jobId)
    returns (
        uint256 createdAt,
        uint256 validatedAt,
        uint256 startedAt,
        uint256 doneAt,
        uint256 verifiedAt,
        uint256 certifiedAt
    )
    {
        Job storage job = jobs[jobId];
        return (
            job.createdAt,
            job.validatedAt,
            job.startedAt,
            job.doneAt,
            job.verifiedAt,
            job.certifiedAt
        );
    }

    // =========================================================
    // INTERNAL
    // =========================================================

    function _changeState(uint256 jobId, State newState) internal {
        State previous = jobs[jobId].state;
        jobs[jobId].state = newState;
        emit StateChanged(jobId, previous, newState);
    }
}