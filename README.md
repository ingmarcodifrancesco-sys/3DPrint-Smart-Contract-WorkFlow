
# PrintingProcessTracker

Smart contract Solidity per tracciare e certificare il processo di stampa 3D tramite una macchina a stati on-chain.

Il contratto consente di gestire più job di stampa, assegnare i ruoli operativi per ciascun job e registrare i riferimenti ai documenti principali del processo, come dataset di manufacturing e certificazione finale.

## Obiettivo

Il contratto modella il workflow di certificazione del processo di stampa 3D, permettendo di:

- creare un job in stato iniziale `Draft`
- assegnare i soggetti coinvolti nel processo
- caricare il dataset del manufacturing
- validare il dataset
- avviare e concludere la produzione
- eseguire il QA test
- emettere la certificazione finale del processo

## Caratteristiche principali

- gestione **multi-job**
- workflow basato su **macchina a stati**
- ruoli assegnati **per singolo job**
- supporto a **expert validator opzionale**
- memorizzazione di:
  - hash del dataset
  - URI del dataset
  - hash della certificazione
  - URI della certificazione
- tracciamento motivazioni di rifiuto
- eventi on-chain per audit trail

## Stati del workflow

Il contratto usa il seguente enum:

```solidity
enum State {
    None,
    Draft,
    JobCreated,
    JobValidated,
    Started,
    Done,
    Verified,
    Certified
}
````

### Significato degli stati

* `None`: job inesistente
* `Draft`: job creato ma non ancora avviato
* `JobCreated`: dataset di manufacturing caricato
* `JobValidated`: dataset validato
* `Started`: produzione avviata
* `Done`: produzione conclusa
* `Verified`: QA completato con esito positivo
* `Certified`: certificazione finale emessa

## Ruoli coinvolti

### Manufacturer

È il soggetto che deploya il contratto ed è il primo manufacturer abilitato.

Può:

* creare i job
* configurare gli utenti del job
* caricare il dataset di manufacturing
* avviare la produzione
* concludere la produzione

### Data Validator

Valida il dataset del processo di manufacturing.

Può:

* approvare il dataset
* rifiutare il dataset con una motivazione

### QA Verifier

Esegue il controllo qualità sul processo concluso.

Può:

* approvare il QA
* rifiutare il QA con una motivazione

### Expert Validator

Ruolo opzionale. Se configurato, può emettere la certificazione finale.

Può:

* approvare la certificazione
* rifiutare la certificazione con una motivazione

## Struttura del job

Ogni job contiene:

* identificativo del job
* owner del job
* stato corrente
* utenti assegnati
* riferimento al dataset di manufacturing
* riferimento al documento di certificazione
* motivazioni di rifiuto
* timestamp delle fasi principali

## Documenti gestiti

Il contratto non salva i documenti completi on-chain, ma ne salva un riferimento.

Ogni documento è descritto tramite:

* `hash`: impronta crittografica del documento
* `uri`: riferimento esterno, per esempio IPFS
* `timestamp`
* `uploadedBy`

### Esempio

```solidity
struct DocumentRef {
    bytes32 hash;
    string uri;
    uint256 timestamp;
    address uploadedBy;
}
```

## Sequenza tipica delle chiamate

### Flusso completo con expert validator

1. `createDraftJob()`
2. `setUpUsers(jobId, dataValidator, qaVerifier, expertValidator)`
3. `uploadManufacturingDataset(jobId, datasetHash, datasetURI)`
4. `verifyDataset(jobId, true, "")`
5. `startProduction(jobId)`
6. `endProduction(jobId)`
7. `qaTest(jobId, true, "")`
8. `issueCertification(jobId, true, certificationHash, certificationURI, "")`

### Flusso senza expert validator

1. `createDraftJob()`
2. `setUpUsers(jobId, dataValidator, qaVerifier, address(0))`
3. `uploadManufacturingDataset(jobId, datasetHash, datasetURI)`
4. `verifyDataset(jobId, true, "")`
5. `startProduction(jobId)`
6. `endProduction(jobId)`
7. `qaTest(jobId, true, "")`

In questo caso il job termina nello stato `Verified`.

## Setup del progetto

## Requisiti

* Node.js
* npm
* Hardhat

## Installazione

```bash
npm install
```

Se il progetto non è ancora configurato con Hardhat:

```bash
npm install --save-dev hardhat @nomicfoundation/hardhat-toolbox
```

## Configurazione Solidity

Nel file `hardhat.config.ts` usare una versione compatibile con il contratto:

```ts
import "@nomicfoundation/hardhat-toolbox";
import { HardhatUserConfig } from "hardhat/config";

const config: HardhatUserConfig = {
  solidity: "0.8.24",
};

export default config;
```

## Compilazione

```bash
npx hardhat compile
```

## Esecuzione test

```bash
npx hardhat test
```

## Deploy

Esempio base di script di deploy:

```ts
import { ethers } from "hardhat";

async function main() {
  const Factory = await ethers.getContractFactory("PrintingProcessTracker");
  const contract = await Factory.deploy();
  await contract.waitForDeployment();

  console.log("PrintingProcessTracker deployed at:", await contract.getAddress());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
```

Esecuzione:

```bash
npx hardhat run scripts/deploy.ts

```
Oppure su Etherna:
```bash
npx hardhat run scripts/deploy.ts --network besu

```

## Funzioni principali

### `createDraftJob()`

Crea un nuovo job nello stato `Draft`.

### `setUpUsers(uint256 jobId, address dataValidator, address qaVerifier, address expertValidator)`

Configura gli utenti del job.

Vincoli:

* solo il manufacturer proprietario del job
* solo se il job è in stato `Draft`
* `dataValidator` obbligatorio
* `qaVerifier` obbligatorio
* `expertValidator` opzionale

Per non impostare l'expert validator usare:

```text
0x0000000000000000000000000000000000000000
```

### `uploadManufacturingDataset(uint256 jobId, bytes32 datasetHash, string datasetURI)`

Carica il dataset del processo di stampa.

Vincoli:

* solo il manufacturer proprietario del job
* solo in stato `Draft`
* utenti già configurati

### `verifyDataset(uint256 jobId, bool approved, string reason)`

Valida o rifiuta il dataset.

Vincoli:

* solo il `dataValidator` assegnato al job
* solo in stato `JobCreated`

Se `approved == false`, `reason` deve essere valorizzato.

### `startProduction(uint256 jobId)`

Porta il job da `JobValidated` a `Started`.

### `endProduction(uint256 jobId)`

Porta il job da `Started` a `Done`.

### `qaTest(uint256 jobId, bool passed, string reason)`

Esegue il QA test.

Vincoli:

* solo il `qaVerifier` assegnato al job
* solo in stato `Done`

Se `passed == false`, il job resta in `Done`.

### `issueCertification(uint256 jobId, bool approved, bytes32 certificationHash, string certificationURI, string reason)`

Emette o rifiuta la certificazione finale.

Vincoli:

* solo il `expertValidator` assegnato al job
* solo in stato `Verified`

Se `approved == false`, il job resta in `Verified`.

## Getter utili

### `getJobCore(jobId)`

Restituisce:

* id
* owner
* stato

### `getJobState(jobId)`

Restituisce lo stato corrente del job.

### `getJobUsers(jobId)`

Restituisce gli utenti assegnati al job.

### `getManufacturingDataset(jobId)`

Restituisce i dati del dataset di manufacturing.

### `getCertificationDocument(jobId)`

Restituisce i dati del documento di certificazione.

### `getJobTimestamps(jobId)`

Restituisce i timestamp principali del workflow.

### `nextJobId()`

Restituisce il prossimo job id disponibile.

### `isManufacturer(address account)`

Verifica se un indirizzo è manufacturer.

## Errori custom

Il contratto utilizza custom errors per ridurre il gas e migliorare la leggibilità.

Principali errori:

* `Unauthorized()`
* `InvalidAddress()`
* `JobNotFound(uint256 jobId)`
* `InvalidState(uint256 jobId, State expected, State actual)`
* `EmptyHash()`
* `EmptyString()`
* `NotJobOwner(uint256 jobId, address caller, address owner)`
* `UsersNotConfigured(uint256 jobId)`

## Eventi principali

* `ManufacturerSet`
* `JobDraftCreated`
* `JobUsersConfigured`
* `StateChanged`
* `ManufacturingDatasetUploaded`
* `DatasetVerificationResult`
* `ProductionStarted`
* `ProductionEnded`
* `QaTestResult`
* `CertificationDecision`

Questi eventi consentono di ricostruire l’intero audit trail on-chain del processo.

## Esempio d’uso

### Creazione job

```ts
await tracker.connect(manufacturer).createDraftJob();
```

### Setup utenti

```ts
await tracker.connect(manufacturer).setUpUsers(
  1,
  dataValidator.address,
  qaVerifier.address,
  expertValidator.address
);
```

### Upload dataset

```ts
await tracker.connect(manufacturer).uploadManufacturingDataset(
  1,
  "0x1111111111111111111111111111111111111111111111111111111111111111",
  "ipfs://dataset-1"
);
```

### Validazione dataset

```ts
await tracker.connect(dataValidator).verifyDataset(1, true, "");
```

### Produzione

```ts
await tracker.connect(manufacturer).startProduction(1);
await tracker.connect(manufacturer).endProduction(1);
```

### QA

```ts
await tracker.connect(qaVerifier).qaTest(1, true, "");
```

### Certificazione

```ts
await tracker.connect(expertValidator).issueCertification(
  1,
  true,
  "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "ipfs://cert-1",
  ""
);
```

## Note progettuali

* `expertValidator` è opzionale
* se l’expert non è configurato, nessuno può invocare `issueCertification`
* in assenza di expert il flusso si ferma a `Verified`
* il contratto salva riferimenti ai documenti, non i documenti completi
* il modello è adatto a sistemi off-chain che conservano dataset e certificati su IPFS, database o document management system

## Possibili estensioni future

* storico completo dei documenti caricati
* gestione di più manufacturer con privilegi differenziati
* assegnazione per-job anche del manufacturer operativo
* reason codes più strutturati
* certificazione automatica in assenza di expert
* integrazione con NFT o attestati digitali
* firme digitali dei documenti off-chain

## Licenza

MIT



