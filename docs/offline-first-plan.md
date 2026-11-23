# Offline-first inspection — implementation plan

Status: **planned, not started** (2026-11-24).

## Client requirement

Inspectors have internet every day, but the connection can **drop during an inspection**. They must be able to **keep working without interruption**. **Sending may require internet**: a finished inspection waits on the phone and is sent when the connection is back.

(The larger QR / SMS link / `.inspev` file ideas are parked in `docs/offline-transfer-ideas.md`. They are **not** needed for this requirement.)

## Already in place

- Assigned orders and their checklists are stored on the phone at each sync (`syncDown`).
- The fill screen reads from the local store. Photos are taken and saved locally, in `documentDirectory`.
- Progress is auto-saved as a draft, so a half-done fill survives the app closing.
- Submit always saves to the local queue first. Offline, it shows "será enviada automaticamente".
- Uploads can be retried safely: the inspection's id is client-generated and the photo PUTs are keyed per slot.

## Gaps to close

1. **Auto-send when the connection returns.** Today the queue is sent only when the app opens, on a manual pull-to-refresh, or on the next submit. `liveRefresh` only *pulls*.
   - Listen for network changes (`expo-network` `addNetworkStateListener`) and for the app returning to the foreground.
   - While items are pending, retry with back-off (30 s → 1 → 2 → 5 min, then **every 5 min with no end**: it never gives up on network or 5xx errors).
   - Run `syncUp` whenever the phone comes back online.
   - Files: `apps/mobile/src/lib/useSync.ts`, `sync.ts`.
2. **Accurate connection badge.** `online` is refreshed only after a sync, so it goes stale. Drive it from the same network listener.
   - On the queue screen: "Sem conexão — 2 inspeções aguardando envio" or "Enviando…".
   - In the fill screen header: a small "offline" chip. It is informational only and never blocks anything.
3. **Request timeouts.** On a flaky connection a `fetch` can hang and leave the submit progress overlay stuck.
   - Add an `AbortController` timeout: about 20 s for JSON, and an inactivity-based timeout for photo uploads.
   - A timeout becomes a normal "salva no aparelho, será enviada" outcome.
   - File: `apps/mobile/src/lib/api.ts`.
4. **Checklist edits reach every inspection that isn't submitted yet; submitted ones are frozen.**
   - **Stable question ids (API).** Editing a template today *deletes and re-inserts* every question (`checklist.repo.ts`, around line 182), so the ids change. Instead:
     - update questions in place, so unchanged questions keep their id;
     - give new questions new ids;
     - **soft-delete** removed ones with `questions.deleted_at` (new migration);
     - bump `version` on every save.
   - **Phones get the new version (mobile).**
     - The order summary carries `checklistVersion`. `syncDown` and `refreshWorklist` re-download a template whenever the cached version is older; today `refreshWorklist` skips any template that is already cached.
     - The live `checklists` event already triggers a refresh, so an online phone updates within seconds. An offline phone updates as soon as the connection returns.
   - **Draft in progress (mobile).** When a newer version arrives for an order that is being filled:
     - the fill screen reloads it and shows a toast: "Checklist atualizado pelo escritório — 2 itens novos";
     - answers are merged **by question id**:
       - unchanged question → the answer is kept;
       - **new** question → unanswered and highlighted, and its stage shows as incomplete;
       - **removed** question → the answer and its photos are dropped;
       - a question whose **type changed** (e.g. numeric → sim/não) or whose options changed → that answer is reset;
     - required items and required photos follow the new version at submit.
   - **Submitted = frozen.**
     - Once an inspection is submitted, even if it is still queued offline, it keeps the version it was filled on.
     - The server accepts it against that version, because soft-deleted questions still exist.
     - The laudo and PDF show the questions *as answered*.
     - A later edit never alters a submitted inspection.
   - **Web.** Saving a checklist that is used by unsubmitted orders shows "Esta alteração será enviada para 3 OS em andamento (000121, 000123, 000130)" before confirming.
5. **The order must stay with the inspector while it's being inspected.** If the office reassigns an order while the inspector is mid-inspection offline, the submission is rejected ("não está atribuída a você").
   - On opening an order (when online), the phone marks it `em_inspecao`. Queue it if offline; it is sent on reconnect.
   - The office board and editor then show "em inspeção" and require a stronger confirmation to reassign it.
   - If the server still rejects a submission because the order was reassigned, the phone shows a clear "OS transferida para outro inspetor" with a choice to **keep** or **discard** it, instead of a generic error looping forever.
6. **Failures that will never succeed** (any 4xx response other than 401): stop the automatic retries for that item and show it as **"Precisa de atenção"** with the reason. Network errors and 5xx keep retrying.

7. **One inspection per order: no refilling while it's waiting to send, plus an explicit draft.**
   - **The problem today.** After submit, the order simply disappears from the list, and only a counter in the banner shows "N aguardando envio". The inspector can't see *which* inspection is waiting, so they may think it was lost. There are also ways back into the fill screen that skip the list filter: scanning the order's QR again (`ScanOsScreen` → claim → open), or tapping a notification. Either would start a **second** fill with a new id, and the server would then accept one and reject the other.
   - **Order states on the phone** (one state per order, enforced by a single local check, `getLocalState(osId)`):

     | State | Card on the queue screen | Can open to fill? |
     |---|---|---|
     | Nova / Atribuída | normal | yes |
     | **Rascunho** | "Rascunho · 12/30 itens · salvo 14:05", **Continuar** | yes (resumes the draft) |
     | **Aguardando envio** | 🕓 "Aguardando envio · tentando novamente em 2 min", plus **Enviar agora**, **Ver**, **Voltar a editar** | no, it opens read-only |
     | **Enviando** | ⏫ "Enviando · foto 3 de 8" with a progress bar | no; **Voltar a editar** is disabled |
     | **Precisa de atenção** | ⚠️ the reason, plus **Tentar de novo** / **Descartar** | read-only |
     | Enviada | leaves the list (server confirmed) | — |

   - **Every entry point** checks that state before opening the fill screen: the list, a QR re-scan, a notification tap, a deep link. If an inspection for that order is waiting or sending, they open the read-only "Aguardando envio" view instead of a new fill. Scanning again says "Esta OS já foi preenchida e está aguardando envio".
   - **Single upload at a time.** One sync lock (a mutex in `sync.ts`) guarantees the timer, the reconnect listener, pull-to-refresh and "Enviar agora" never upload the same inspection twice in parallel. A trigger that arrives while a sync is running just waits for the result.
   - **"Voltar a editar"** (only while *aguardando envio*, not while sending):
     - takes the lock, moves the queued inspection back to a draft (**same id**, answers, photos and signature kept) and cancels its send;
     - the signature is cleared, because the content may change, so the inspector re-signs at submit;
     - if the server has *already* received it (checked when online), it is refused: "Já enviada — não pode mais ser editada".
   - **Explicit draft.** The draft is already saved automatically, debounced, on every change. On top of that:
     - a **"Salvar rascunho"** button in the fill screen header shows "Rascunho salvo ✓";
     - **leaving** (back button, gesture or header arrow) with unsaved progress shows a dialog: **Salvar rascunho e sair** / **Continuar preenchendo** / **Descartar alterações**;
     - drafts are never sent; only **Enviar** queues an inspection.
   - **Server guard (already exists, to be tested).** An order accepts only one inspection. A second, different inspection id for an order that already has one is rejected with a clear error, while the *same* id is accepted as a no-op.

## Out of scope (by client decision)

Sending without internet (QR / file / SMS link), receiving orders without internet, background sync while the app is closed.

## Order of work

1. API: stable question ids, soft-delete, `checklistVersion` on the order summary, and the "in use by N orders" count (4); `PATCH /ordens-servico/:id/start` for `em_inspecao` (5), a specific `409` error for reassignment.
2. Mobile: re-download templates when the version changes and merge drafts (4); network listener + auto-send + back-off (1, 2), timeouts (3), start event (5), "Precisa de atenção" state (6), order states, entry-point guard, sync lock, "Voltar a editar" and the explicit draft (7).
3. Web: "em inspeção" badge and the stronger reassign warning.
4. Tests, a deploy, and a new APK.

## Tests

- **Unit:**
  - editing a checklist keeps the ids of unchanged questions and soft-deletes removed ones;
  - a response filled on the old version is accepted after the edit;
  - merging a draft with a new version (kept / new / removed / type changed);
  - reassigning an order that is `em_inspecao` warns the office, and a stale submission gets the specific 409;
  - the back-off schedule.
- **On a phone:**
  1. Open an order → airplane mode → fill everything with photos and the signature → submit → "salva no aparelho" → turn airplane mode off → it sends **by itself within a few seconds**, without touching the app, and the web updates live.
  2. Drop the connection in the middle of the photo upload → no stuck screen → it finishes automatically on reconnect, with no duplicate.
  3. Mid-inspection, **online**: the office adds an item and removes another → within seconds the phone shows the toast; the new item is pending, the removed one is gone, and existing answers are kept.
  4. Mid-inspection, **offline**: the office edits → the phone gets the change when the connection returns, before submitting.
  5. Submit offline **before** the edit reaches the phone → it's accepted on the old version, and the laudo shows exactly what was answered.
  6. Kill the app mid-inspection while offline → reopen → the draft resumes.
  7. Submit offline → the card shows "Aguardando envio" → scan the same order's QR again → it opens the read-only view, not a new fill.
  8. "Voltar a editar" → change an answer → re-sign → submit → online → one inspection on the web, with the edited answer.
  9. Reconnect while pulling to refresh and tapping "Enviar agora" at the same moment → one upload, with no duplicate photos or inspections.
  10. Back button mid-fill → "Salvar rascunho e sair" → the card shows Rascunho → Continuar → everything is there.
