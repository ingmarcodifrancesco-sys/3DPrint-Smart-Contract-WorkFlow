# 🧾 3D Printing Process Tracker (Smart Contract)

## 📌 Overview

Smart contract Solidity per tracciare l’intero **processo di stampa 3D** garantendo:

* tracciabilità end-to-end
* integrità dei dati (hash)
* auditabilità del processo
* separazione dei ruoli

Il sistema segue un workflow strutturato che replica i diagrammi di processo forniti.

---

## 🚀 Funzionalità principali

### ✅ Workflow completo

Il contratto implementa il seguente ciclo di vita:

```text
Draft → JobCreated → Started → Done → Verified → Certified
```

Supporta **due varianti di diagramma**:

* con `visualTest()`
* con `visualTestFinal()`

Entrambe portano allo stato `Verified`.

---

## 👥 Attori (Ruoli)

| Ruolo                | Descrizione                            |
| -------------------- | -------------------------------------- |
| **Owner**            | Gestisce i ruoli                       |
| **Data Validator**   | Inizializza il sistema e crea il draft |
| **Manufacturer**     | Gestisce la produzione                 |
| **QA Verifier**      | Esegue il test visivo                  |
| **Expert Validator** | Emette la certificazione               |

---

## 🔁 Workflow dettagliato

### 1. Setup sistema

```ts
setUpUsers(manufacturer, qaVerifier, expertValidator)
```

---

### 2. Creazione Draft (Data Validator)

```ts
createDraft(jobId)
```

---

### 3. Creazione Job (Manufacturer)

```ts
createJob(jobId, printerSettingsHash, modelHash, printerIdHash)
```

---

### 4. Avvio produzione

```ts
startProduction(jobId)
```

---

### 5. Aggiornamento progresso

```ts
updateProgress(jobId, progress, evidenceHash)
```

Esempio:

* 10%
* 50%
* 90%

---

### 6. Fine produzione

```ts
endProduction(jobId)
```

---

### 7. Verifica QA (due modalità)

#### Variante 1

```ts
visualTest(jobId, qaReportHash)
```

#### Variante 2 (compatibilità diagramma)

```ts
visualTestFinal(jobId, qaReportHash)
```

---

### 8. Certificazione finale

```ts
issueCertification(jobId, certificateHash)
```

---

## 📊 Stato del Job

```solidity
enum Status {
    None,
    Draft,
    JobCreated,
    Started,
    Done,
    Verified,
    Certified
}
```

---

## 📦 Architettura dati

### On-chain

* stato del job
* progressi
* timestamp
* hash dei dati
* certificazione finale

### Off-chain

* file STL / GCODE
* JSON setting stampante
* immagini / video
* log macchina
* report QA
* certificati PDF

---

## 🔐 Gestione Hash

Tutti i dati sono salvati come `bytes32`.

### Esempio JSON setting

```json
{
  "layer_height": 0.2,
  "nozzle_temp": 210,
  "bed_temp": 60,
  "speed": 50,
  "material": "PLA"
}
```

### Calcolo hash (Node.js)

```ts
import { keccak256, toHex } from "viem";

const json = JSON.stringify(settings);
const hash = keccak256(toHex(json));
```

---

## 🛠️ Setup progetto

### Prerequisiti

* Node.js ≥ 18 (consigliato 22)
* npm

---

### Installazione

```bash
git clone <repo>
cd smart-contract
npm install
```

---

### Compilazione

```bash
npx hardhat compile
```

---

### Avvio nodo locale

```bash
npx hardhat node
```

---

### Deploy

```bash
npx hardhat run scripts/deploy.ts --network localhost
```

---

### Test

```bash
npx hardhat test
```

---

## 🧪 Copertura test

I test coprono:

* gestione ruoli
* creazione draft
* creazione job
* avvio produzione
* aggiornamento progressi
* fine produzione
* QA test (`visualTest` + `visualTestFinal`)
* certificazione finale
* errori e revert
* workflow completo (happy path)

---

## 📡 Eventi

Il contratto emette eventi per ogni fase:

* `DraftCreated`
* `JobCreated`
* `ProductionStarted`
* `ProgressUpdated`
* `ProductionEnded`
* `ProductVerified`
* `ProductCertified`

---

## 🧠 Best practices adottate

* ❌ niente dati pesanti on-chain
* ✅ uso hash per integrità
* ✅ controllo ruoli rigoroso
* ✅ progress tracking incrementale
* ✅ eventi per audit e monitoring

---

## ⚠️ Note importanti

* Il contract NON salva file o JSON completi
* Tutti i contenuti devono stare off-chain
* Gli hash devono essere calcolati lato backend

---

## 🔮 Estensioni future

Possibili evoluzioni:

* ❌ gestione errori (`rejectJob`)
* 🔁 retry produzione
* 📦 batch production
* 🌐 integrazione IPFS
* 📡 integrazione IoT stampante
* 🧠 AI per controllo qualità
* 🔗 integrazione ERP / MES

---

## 📄 Licenza

MIT

---
