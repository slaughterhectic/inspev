# Offline work-order transfer — implementation plan

Status: **planned, not started** (2026-11-24).

## Goal

Field work must never pause for lack of internet. An inspector must be able to
**receive** a work order and **hand back** a finished inspection without a data
connection, using channels that still work: a screen QR, an SMS/WhatsApp link,
or a later sync. The existing online sync stays as it is; this adds a second path.

## Behaviour rule: online first, offline tools only when needed

With a connection, **nothing changes**. Orders arrive by sync and push, and results plus photos upload automatically exactly as today. The inspector never sees the QR, link or package options.

The offline paths **appear only when the phone can't reach the server**. "Can't reach" means the `/health` check fails, or an upload has been pending for longer than about 2 minutes.

- **Receiving orders.** Assignment arrives automatically by sync and push whenever there's internet, with nothing for the inspector to do. There is **no silent fallback**: switching to offline is always the inspector's choice (see "Offline mode" below).
- **Sending results.**
  - Submit always queues the inspection and tries to upload.
  - If it's offline, the progress screen shows "Sem internet — será enviada automaticamente", followed by a secondary **"Enviar de outra forma"** button that opens the result QR and the `.inspev` package options.
- **When the connection returns,** the queue uploads automatically, even if the result was already delivered by QR or package. The server treats the repeat as a no-op, so the office never has to clean up duplicates.
- **On the web,** "Transfer offline" sits in the row menu, and **"Receber inspeção offline"** is a button on the work order itself (see the full flow below). Neither appears in the normal assign flow.

## Offline mode (manual)

- The queue screen has a **"Modo offline"** switch. The app also *suggests* it, with a banner "Sem conexão — usar modo offline?", when the server can't be reached. It never switches on its own.
- While offline mode is on, the queue screen shows **"Receber OS offline"** with two options:
  1. **Escanear QR**: the camera, pointed at the office screen or a printed or another phone's QR.
  2. **Carregar QR / link**: pick an image from the gallery, using `scanFromURLAsync` from expo-camera. This covers a QR screenshot received over WhatsApp, Bluetooth or Quick Share. A pasted or tapped `inspev://` link from SMS also works.
- Submitting in offline mode queues the inspection as usual and offers **"Enviar de outra forma"** (result QR / `.inspev` package).
- Turning offline mode off, or the connection coming back, runs a normal sync immediately.

## No duplicates when the connection returns (hard requirement)

The **order id (`osId`) is the single identity** everywhere. A transfer never creates a new id.

- **Local cache.** The SQLite `ordens` table keeps `id` as its primary key and gains a `source` column (`sync` | `transfer`) plus a `confirmed` flag.
  - Scanning or loading the same QR or link twice is an `INSERT OR REPLACE` on the same row.
  - It always shows as one card.
- **Merging on sync.** When the server's list arrives, `cacheAssignedOrdens` merges by `osId` instead of doing a delete-all and insert:
  - **On the server list and held locally as a transfer:** replace the row with the server copy and set `source = sync`, `confirmed`. It stays one card, and any inspection in progress is kept, since it's keyed by `ordemServicoId`.
  - **Transfer row not on the server list:**
    - if the order is already inspected on this phone, it stays hidden as today, because `getCachedOrdens` excludes orders with a local response;
    - if it isn't started, it is removed with a notice "OS 000123 foi retirada / reatribuída";
    - if it is started but not finished, it is kept and flagged for the office (the conflict rule in Prerequisites).
- **Notifications.**
  - `processWorklist` treats an order already held as a transfer as known, so there's no "Nova OS" notification and no beep for it when sync later delivers it.
  - The same goes for the push from the server: the app checks local ids before showing it.
- **Results.** Inspection ids are client UUIDs, so an inspection delivered by QR or package and then uploaded again by sync is one record. The server returns `created: false` and the phone marks it sent, so it doesn't appear in the queue again.
- **Already submitted.** Once an inspection exists for an order, a re-scan of that order's QR is refused locally with "OS já inspecionada neste aparelho". The server's transfer payload is also rejected if the order's status is already past `em_inspecao`.

## Full flow: finishing an inspection without internet

### A. On the phone (inspector)

1. The inspector finishes the checklist and signs, then taps **Enviar**. The inspection is always saved to the local queue first, so nothing is ever lost.
2. **With internet:** it uploads automatically, as today. The flow ends here.
3. **Without internet:** the completion screen shows "Inspeção salva — sem internet" and three choices:
   - **Aguardar internet** (the default): it uploads by itself when the connection returns.
   - **Gerar arquivo .inspev** (recommended for offline delivery). It contains **everything at original quality**: answers, readings, stage times, signature and all photos exactly as captured. Nothing is recompressed.
   - **Mostrar QR**: a quick hand-over of the data only, for when the inspector is standing at the office. Photos follow later by sync or by file.
4. **Gerar arquivo:**
   - The phone builds `OS-000123_ABC1D23_2026-11-24.inspev`.
   - It saves a copy to **Downloads/INSPEV/** on the phone (Storage Access Framework), so the file survives even if the app is closed or the share is cancelled.
   - It opens the share sheet: WhatsApp, Quick Share, Bluetooth, email, Drive, USB.
   - The screen tells the inspector: *"No WhatsApp, envie como **Documento** (não como foto) para manter a qualidade."* WhatsApp sends the `.inspev` as a document anyway, because it isn't an image, so nothing is compressed.
5. The queue card shows **"Arquivo gerado · aguardando confirmação do escritório"**. The inspector can re-share it at any time from the card using **Compartilhar arquivo novamente**.
6. When the phone later gets internet, sync runs:
   - If the office has **already received** the file, the server answers "already exists", the phone skips re-uploading photos the server already has, marks the inspection **Enviada**, and deletes the local `.inspev` copy.
   - If the office **hasn't** received it, the normal upload completes the submission.

### B. What the `.inspev` file is

A zip archive (the extension is only for recognition):

```
manifest.json      format "inspev-result", formatVersion 1,
                   osId, osNumero, plate, chassis,
                   responseId, inspectorId, deviceId,
                   templateId, templateVersion, completedAt,
                   files: [{ path, sha256, bytes }]
response.json      the exact NewChecklistResponse the phone would POST
photos/<questionId>/<slot>.jpg   originals
signature.json     the inspector's drawn signature
manifest.sig       Ed25519 signature of manifest.json by the device key
```

- The **device key pair** is created when the phone is paired. The private key stays in `expo-secure-store`, and the public key is registered on the server against that device.
- The file therefore proves *which phone* produced it and that **nothing was changed** after signing: every file's sha256 is listed in the signed manifest.

### C. At the office (web)

1. Open the **work order** (OS 000123) and click **"Receber inspeção offline"**. The button appears only while the order is waiting for an inspection: `atribuida` or `em_inspecao`.
2. Pick one of the tabs:
   - **Carregar arquivo**: drag & drop, or browse for the `.inspev` file received on WhatsApp Web, email, USB or Quick Share.
   - **Escanear QR**: use the webcam.
3. **Check in the browser** (instant, before any upload). The file is opened locally and checked in order; the first failure stops with a clear message:

| # | Check | Error shown |
|---|---|---|
| 1 | It's a zip with a valid `manifest.json` of format `inspev-result` | "Este arquivo não é um pacote de inspeção INSPEV." |
| 2 | `formatVersion` is supported | "Pacote gerado por uma versão mais nova do app — atualize a página." |
| 3 | **`osId` equals this work order** | "**Este arquivo não pertence a esta OS.** Ele é da OS 000123 (placa ABC-1D23, inspetor John Carter). [Abrir OS 000123]" |
| 4 | Every file is present and its sha256 matches | "Arquivo incompleto ou corrompido — peça ao inspetor para gerar novamente." |

4. **Preview before committing.** A summary card shows:
   - the OS number, plate and vehicle;
   - the inspector and the date and time of the inspection;
   - items: conforme / não conforme / N/A, and the overall result;
   - the photo count with thumbnails, and the signature;
   - the file size.

   The office user checks it and clicks **"Confirmar recebimento"**.
5. **Upload with a progress bar.** The server **re-checks everything**; it never trusts the browser:
   - the device signature against the registered key of a device belonging to `inspectorId`;
   - the hashes and the `osId` match, again;
   - the order is still assigned to that inspector, or the reassignment rule applies (started before the reassignment);
   - the template version is known;
   - the zip is safe: only the expected paths, a size limit of about 200 MB, and images that are real JPEG/PNG files.
6. **Duplicate or conflict cases:**
   - **The same inspection was already received** (by sync, file or QR): "Esta inspeção já foi recebida em 24/11 14:32." If any photos were missing, they are filled in from the file; nothing is duplicated.
   - **This order already has a *different* inspection:** rejected with "Esta OS já possui uma inspeção enviada."
   - **The order was cancelled or finished:** rejected with the order's status.
7. **Success:**
   - The order moves to *inspected*, the laudo is created or filled in, and it appears live on every screen (SSE).
   - The audit trail records **"Inspeção recebida por arquivo — recebida por Maria (escritório), gerada no aparelho de John Carter"**.
   - The phone, at its next sync, sees the inspection as already received and clears it from its queue.

### D. QR hand-over (data only)

- The same validations and the same work-order button apply. The QR frames carry `osId`, so a QR for another order gets the same "não pertence a esta OS" error.
- The order shows **"Fotos pendentes"**. The laudo can be edited and signed, but **issuing the certificate is blocked until every photo has arrived**, by sync or by a later `.inspev` file for the same inspection. That file is accepted and only fills in the photos.

### E. Optional shortcut

A general **"Receber inspeção offline"** entry in Schedule & assign can accept any `.inspev` file and **open the matching work order** automatically. The same checks run there.

## Scenarios covered

| Where the inspector is | How the order reaches them | How the result gets back |
|---|---|---|
| Passes by the office | Scan the order QR on the office screen, or the morning download | Automatic upload when signal returns, or the result QR at the office |
| Far away, SMS works but no data | Signed link `inspev://os?d=…` sent by SMS/WhatsApp; tapping it opens the app offline | Waits in the queue and uploads on the first data signal |
| Far away, no signal at all | Must be on the phone beforehand (morning download / assigned the evening before) | Same as above |

## Scope (four parts)

### 1. Signed order QR + link

**API**
- `platform/transfer.ts`: sign and verify a compact order payload with Ed25519.
  - Private key in the env var `TRANSFER_SIGNING_KEY`; the app ships with the public key.
  - Payload fields: `v`, `osId`, `numero`, client, plate, chassis, vehicle description, `inspetorId`, `checklistTemplateId`, `templateVersion`, `agendadaPara`, `exp` (24 h).
  - Encoding: CBOR or JSON → deflate → base64url, about 300–400 characters.
- `GET /ordens-servico/:id/transfer` returns `{ payload, link }`. The order must be assigned and have a checklist.
- Audit: a new `OsEventAction` value `transferida_offline` records who generated it and through which channel (QR or link).

**Web**
- A **"Transfer offline"** dialog, reached from the OS row, the board card and the editor, with:
  - the QR (`qrcode.react`, already used for pairing);
  - a **Copy link** button;
  - **SMS** (`sms:?body=`) and **WhatsApp** (`https://wa.me/?text=`) buttons. These open the user's own phone or WhatsApp Web, so there is no gateway.

**Mobile**
- Add the `inspev` scheme and a deep-link handler (`expo-linking`) for `inspev://os?d=…`.
- In `ScanOsScreen`, accept an order QR offline:
  - verify the signature with the bundled public key (`@noble/ed25519`, pure JS);
  - check `exp` and that `inspetorId` matches this session;
  - insert the order into the local `ordens` cache, marked `source: "transfer"`.
- If the referenced checklist or version is not cached, show "Checklist não baixado — sincronize uma vez". This is rare given part 2.
- `cacheAssignedOrdens` must not wipe transferred orders that the server hasn't confirmed yet. Keep them until the server lists them as assigned, or rejects them.

### 2. Morning download (have everything on the phone)

**Mobile**
- `syncDown` also caches **all active checklists**, not only those of assigned orders. The phone already holds every version that any of its local orders needs.
- On the queue screen:
  - a banner "Tudo baixado · atualizado às 07:42", or a warning listing orders whose checklist is missing;
  - "last synced X min ago" plus an offline badge.

**API**
- `GET /checklists?active=1` (or reuse the existing list), readable with a device token.

### 3. Result QR, phone → office webcam

**Mobile**
- A **"Entregar por QR"** action on a finished, not-yet-sent inspection.
- The payload is the same `NewChecklistResponse` that `pushResponse` builds, **without photos**:
  - compressed with deflate;
  - the signature path simplified (fewer points);
  - split into frames of about 800 bytes, each `{responseId, i, n, chunk}`;
  - shown as an animated QR at about 4 fps (`react-native-qrcode-svg`).
- Photos stay in the existing queue and upload on their own later. The local state shows "entregue por QR · fotos pendentes".

**Web**
- On the work order page, **"Receber inspeção offline → Escanear QR"** uses the webcam with `@zxing/browser`. Validation is the same as for files; see the full flow.
- It collects the frames in any order, shows progress (5/8 ✓), reassembles and inflates the payload, then POSTs it.

**API**
- `POST /responses/relay`:
  - authenticated by a web session with the `ordens.edit` permission;
  - body: the response plus `inspectorId`;
  - the same checks as `ingestResponse` (template version, assignment);
  - stores `received_via = 'qr'` and `received_by = <user>`;
  - audit: `inspecao_enviada` with `via: "qr"`.
- The response is idempotent on its id. A later upload of the same inspection over the internet is a no-op that only attaches photos.
- The photo upload path (`PUT /responses/:id/photos/...`) must accept photos for a response that already exists. The existing endpoint is keyed by response id, so check that it doesn't need the response to be absent.
- The laudo shows "fotos pendentes" until every expected photo slot is filled.

### 4. Photos without internet: an inspection package file

A QR can't carry photos in practice. Even a small 15 KB JPEG needs about 20 frames, so 10 photos would take minutes. Photos instead travel as a **single file** sent over whatever channel the phone *does* have. Android shares files offline natively, so no custom radio code is needed.

**Mobile**
- A **"Exportar pacote"** action on a finished inspection builds `OS-000123.inspev`:
  - a zip containing `response.json`, the **original photos exactly as captured** (no recompression) and `manifest.json` with a sha256 for each file;
  - signed with Ed25519 using a per-device key pair created at pairing. The public key is registered on the server alongside the device token.
- Share it with `expo-sharing` (the Android share sheet):
  - **Quick Share / Nearby Share** to a colleague's phone or a Windows PC. This works with no internet, over Bluetooth plus Wi-Fi Direct.
  - **Bluetooth** file send.
  - **USB cable** or "Save to Files" / an SD card.
  - WhatsApp, email or Drive, whenever any data connection exists.
- **Opening a `.inspev` file in the INSPEV app** (an intent filter for the file type) on any phone that has data uploads it. This is the colleague relay, with the record still under the original inspector.

**Web**
- On the work order page, **"Receber inspeção offline → Carregar arquivo .inspev"** offers drag & drop or a file picker, with validation, a preview, confirmation and an upload progress bar. See the full flow.

**API**
- `POST /responses/package`, a multipart upload, authenticated either by a web session with `ordens.edit` or by a device token (for relay):
  - verifies the device signature and each file's sha256;
  - ingests the result through the same path as `ingestResponse`;
  - stores the photos.
- Idempotent on the response id, so sending the package plus a later automatic sync never duplicates anything.
- Migration: `device_tokens.signing_public_key`.

**Weak-signal mode (2G/edge)**
- The phone first uploads compressed photos (about 100 KB each) so the laudo can be completed, then replaces them with full resolution once on Wi-Fi or a good signal.

## Prerequisites and risks (found in the current code)

- **Checklist edits orphan queued answers.** Editing a template replaces every question id, so a response filled against the old version fails with FK 23503 (`response.service.ts`). Offline transfer makes this more likely.
  - Fix: keep old questions per version (`checklist_template_versions`), or do a soft replace.
  - **Do this first.**
- **Reassignment versus offline work.** `ordemAssignedTo` rejects a result if the order was reassigned meanwhile.
  - Rule: accept it if `startedAt` is before the reassignment event in `os_events`, and flag a conflict to the office.
  - Otherwise return a specific `409` error that the phone shows as "OS transferida".
- The QR signing key must never be committed. Set it in Render env vars and add `TRANSFER_PUBLIC_KEY` to the app config.

## Later / optional

- Phone-to-phone relay: a colleague's INSPEV app scans the result QR and uploads it on the original inspector's behalf.
- "Carry spare orders": the office pre-loads a few open orders onto a phone, and the claim is confirmed on the next sync.
- Background sync (`expo-background-task`) so the queue uploads with the app closed.

## Order of work

1. Template versioning fix and the reassignment rule (prerequisites).
2. Part 1: signed QR and link, plus the deep link.
3. Part 2: cache all checklists, plus the download banner.
4. Part 3: result QR, receive page and relay endpoint.
5. Part 4: `.inspev` package (export, share, web upload, open-in-app relay) and weak-signal photos.
6. Tests, then a new APK and a deploy.

## Tests

- **Unit:** signing and verifying a transfer, including expired, tampered and wrong-inspector cases; frame split and reassembly in any order; the relay endpoint being idempotent with a later internet upload; a submission against an old template version.
- **On device:**
  1. Airplane mode → scan the order QR → fill → sign → "Entregar por QR" → the web receives it → it appears live.
  2. Turn airplane mode off → the photos upload → the laudo is complete.
  3. With mobile data off, send the order link by SMS → tap it → the order appears.
  4. Airplane mode → export the package → Quick Share it to a second phone that has data → open it in INSPEV → the response and all photos appear on the web.
  5. Copy the `.inspev` file by USB → drag it onto that work order's "Receber inspeção offline" → the result is complete with photos.
  6. Dedup: receive OS 000123 by QR while offline → turn the internet on → still one card, no 'Nova OS' notification; scan the same QR twice → one card; submit offline, deliver by QR, then go online → one response on the web, and the order is gone from the phone queue.
  7. Load the order QR from a gallery screenshot → the order appears.
  8. Wrong-order guard: upload OS 000123's `.inspev` file on OS 000130 → "não pertence a esta OS" with a link to 000123; upload a random .zip or a .pdf → "não é um pacote INSPEV"; edit one byte inside the zip → "corrompido".
  9. Full quality: compare a photo in the file with the phone original → identical bytes after a WhatsApp document transfer.
  10. Already received: upload the file twice → the second time says "já recebida"; then the phone goes online → no duplicate, and the queue item clears.
