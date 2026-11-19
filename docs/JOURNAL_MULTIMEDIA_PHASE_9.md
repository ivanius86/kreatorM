# Multimedia Journal — Faza 9: audio i video

Datum: 2026-11-18, Europe/Malta. Korisnik je prihvatio Fazu 8 i izričito odobrio
Fazu 9. Browser/headless/blackbox, mikrofon i pravi codec playback ostaju njemu.

## Plan pre source izmena

1. Proširiti postojeće flow elemente, staging i atomic media/document save, bez
   novih paketa, store-ova, DB migracije ili promene prihvaćenog rasporeda.
2. Dodati `journal_audio` i `journal_video` atoms sa stable ID/mediaId/caption/
   duration; video ima intrinsic dimenzije. Kopija deli Blob, ali ne node ID.
   Caption i CRUD koriste postojeći PM history; playback state nije document.
3. Zaseban shared AV policy: audio WAV/MP3/WebM/MP4 i video MP4/WebM, provera MIME,
   container signature/bytes/hash pre TX, browser metadata/playability pre staging-a.
   Limiti: audio 25 MiB / 10 minuta, video 100 MiB / 5 minuta; jedan fajl po izboru.
   Recording najviše 5 minuta / 25 MiB. Image policy i istorijski mediji ostaju.
4. Generalizovati rekurzivne media refs uz zadržan `imageReferences` compatibility
   API. Repo/session/backup i dalje štite owner/revision/epoch i upisuju Blob+
   dokument atomically; svi Blob await-i su van TX. Nema Blob delete-a na undo.
5. Native audio/video controls, lokalni URL, preload metadata, bez autoplay,
   duration/playback indikator i loading/error/retry. Player kontrole su terminalne
   za PM selection/drag; poseban izbor elementa omogućava CRUD/caption. Video
   frame ostaje ograničen logičkom stranom, uz isti DOM tokom save/locale update-a.
6. Recording controller sa eksplicitnim Start i browser permission-om. Stop daje
   lokalni preview; tek **Umetni snimak** menja dnevnik. Cancel/close/Done/module/
   owner switch invalidira token, zaustavlja recorder i sve track-ove, uključujući
   kasni getUserMedia rezultat. Byte/time limit zaustavlja capture bez auto-insert-a.
7. Metadata probe je ograničen timeout-om i oslobađa element/URL. WebM Infinity
   duration dobija bounded seek/reset resolution; Infinity se ne upisuje. Za svoj
   recording može se koristiti stvarno izmereno vreme snimanja kao označena
   aproksimacija ako playable metadata nema konačno container trajanje.
8. Cleanup obuhvata probe/player URL, listenere, pause/src/load i microphone tracks.
   Trajni Blob GC se ne uvodi jer undo/redo i kopije dele reference.
9. Kodni testovi obuhvataju policy/core, permission/recording state machine, async
   cancel, native player event granice/cleanup, atomic retry/history i ZIP restore.
   Sačuvati provere slika/simbola. Build, mini plan i STOP pre Faze 10.

## Granice i status

Nema drag/resize/free-positioned CRUD-a (Faza 10), remote upload-a, AI-ja ili drugih
modula. Arhitektonska analiza i nezavisni read-only pregled plana završeni su pre
implementacije. Potvrđeni guardovi: token pre stop-a i kasni track cleanup, sva
repo/session/backup mesta prelaze na generalizovane refs zajedno, native player
kontrole ne smeju pokretati PM CRUD, a aproksimacija trajanja važi samo za sopstveni
snimak uz sačuvanu boolean oznaku. U datom trenutku source uređuje jedan agent.

Planirane kodne provere: WAV/container MIME/hash/limits, AV PM insert/caption/
shared-reference history, atomic failure/retry i undo tokom save-a, owner-bound
media read i ZIP parity; fake getUserMedia/MediaRecorder denied/late/cancel/final
chunk/byte-time limit; bounded Infinity probe i URL cleanup; native player event
granice, pause/destroy, stale odgovor, playback bez autosave-a i reload. Pravi
mikrofon, encoder/decoder i native player UI neće se pokretati radi ovih provera.

## Implementirano

**Faza 9 implementirana; code provere prolaze. Browser/blackbox čeka korisnika.
Faza 10 nije započeta.**

- **+ → Audio** omogućava lokalni WAV/MP3/WebM/MP4 import, kao i eksplicitno audio
  snimanje. **+ → Video** prima lokalni MP4/WebM. MIME, container bounds/signature,
  veličina i SHA-256 proveravaju se pre IDB; browser metadata proverava playable
  format, konačno trajanje i video dimenzije. Audio import odbija video sliku.
- Limiti su 25 MiB / 10 min za audio import, 100 MiB / 5 min za video, 5 min /
  25 MiB za sopstveno snimanje. Poslednji chunk i finalno izmereno/metadata vreme
  ponovo se proveravaju. Recording ima eksplicitnu toleranciju do 1 sekunde za
  browser timer/encoder raspoređivanje, bez korišćenja dužeg audio import limita.
- **Snimi audio** tek tada poziva getUserMedia. **Zaustavi snimanje** zaustavlja
  track-ove i daje lokalni preview; **Umetni snimak** je zasebna akcija koja menja
  dnevnik. Limit stop nikada ne radi auto-insert. Odbijena dozvola/nepodržan browser/
  error/prazan snimak prikazuju lokalizovan status i ostavljaju file import.
- Cancel prvo invalidira generation, pa poziva recorder.stop i track.stop. Isto
  važi za close, Done, module exit, owner promenu i hidden/unload. Kasni permission
  stream odmah se zaustavlja; stari onstop/rejection ne može ugasiti noviji stream.
- WebM Infinity metadata dobija ograničen seek/reset probe; Infinity se nikad ne
  snima u JSON. Samo za sopstveni, playable recording posle neuspelog konačnog
  duration probe-a može se koristiti stvarno izmereno vreme capture-a. Boolean
  `durationEstimated` ostaje uz record/node i prikazuje se znakom **≈**.
- Audio/video atoms imaju node ID/mediaId/caption/duration i video dimenzije.
  Caption, duplicate/delete i undo/redo koriste isti PM sistem kao fotografije.
  Kopija ima novi node ID uz isti immutable Blob. Existing imageReferences API
  ostaje filter za slike; zajednički mediaReferences pokriva sve flow medije.
- Native audio/video controls rade u Reading i Editor režimu, bez autoplay-a.
  Playback/currentTime/paused/volume ostaju prolazni player podaci i ne pokreću
  autosave. Caption/locale/save ne zamenjuju player DOM, src ili currentTime.
  Player kontrole ne menjaju PM selection i Delete/Backspace ne brišu element
  dok se koriste kontrole. **Izaberi element** je poseban Editor-only button.
- Video ima bounded page frame, audio kompaktan player; oba imaju loading/error/
  retry, duration i paused/playing indikator. Source je isključivo scoped local
  Blob URL. Close/Done/module/hidden i promena prikazanog para pauziraju playback.
  Destroy/retry oslobađa decoder/src/listenere/URL i odbacuje kasne async odgovore.
- Repo/session/backup su prošireni na sve flow media reference zajedno. Atomic
  staged Blob+document save, owner/revision/epoch/collision guard, failure/retry
  i undo tokom save-a ostaju. Blob se ne briše na delete/undo, zbog istorije i
  deljenih kopija. Cleanup ove faze je runtime resource cleanup; GC je odložen.

Prihvaćeni book/toolbar/dropdown položaji ostaju isti. Nema novog framework-a,
paketa, store-a, DB migracije, AI-ja, remote upload-a ili izmene drugih modula.

## Izmenjeni fajlovi i razlog

- **Novi `js/journal/data/journal-av-policy.js`**: kind/MIME/byte/duration limits,
  praktična provera WAV/MP3/WebM/MP4 kontejnera, checksum i record/attrs ugovor.
- `js/journal/data/journal.model.js`: audio/video leaf nodes, generalizovane media
  reference i strict owner/kind/duration/dimensions/estimated paritet sa record-om.
- `js/journal/richtext/{schema,elements,index,anchors,codec}.js`: registry, PM
  insert/caption/CRUD/history, shared media refs, reading anchors i TXT prikaz.
  Serializer nema src, a proizvoljan media HTML se ne uvozi kao ref.
- `js/data/repositories/journal.repository.js`: generic preflight/record validation
  i refs, uz postojeću atomic transakciju i exact-owner getMedia.
- `js/data/backup/indexeddb-backup.service.js`: image/AV inspect dispatch van TX.
- `js/journal/services/journal-session.service.js`: sve known/staged/save ref tačke
  koriste mediaReferences; Blob ostaje van JSON clone-a i dostupan za redo/retry.
- **Novi `js/journal/services/journal-av-preparer.js`**: bounded metadata probe,
  canPlayType, Infinity resolution, generation check i probe URL/player cleanup.
- **Novi `js/journal/services/journal-audio-recorder.js`**: permission/capture/
  preview/cancel state machine, limits i cleanup kasnih track-ova.
- **Novi `js/journal/services/journal-av-views.js`**: native players, terminalni
  eventi, playback/status/URL lifecycle, caption prikaz i Editor-only selection.
- `js/journal/services/journal-rich-editor.js`: AV views/import/staging/recording,
  native control guards, caption i lifecycle pause/cancel povezivanje.
- `js/journal/services/journal-editor-shell.js`: Audio/Video file input, recording
  Start/Stop/Preview/Insert/Cancel, state statusi i zajednički caption input.
- `js/journal/prototype/book-prototype.js`: callbacks, pause/cancel na lifecycle
  izlazima i native player Escape granica; bez promene layout koordinata.
- `js/i18n/journal-book-prototype.js`, `js/journal/prototype/rich-editor.css`:
  SR/EN audio/video/recording kopija i ograničeni player/preview frame-ovi.
- `index.html`, `lazyLoader.js`: AV policy redosled, novi servisi i cache
  `journal-phase9-01`. Prihvaćeni book layout CSS ostaje `journal-layout-07`.
- `js/vendor/journal-richtext.bundle.js`: lokalni rebuild; MIT notice regenerisan
  sa istih 11 paketa, bez nove licence/dependency promene.
- **Novi `tests/journal/av-core.test.js`, `av-storage.test.js`, `av-ui.test.js`**:
  6 core, 2 persistence i 11 Node DOM/recording/probe provera.
- **Novi `tests/journal/av-test-helpers.js`**: PCM WAV fixture, structural container
  fixtures i fake native media/permission/recorder granice samo u testovima.
- `tests/journal/{rich-ui-helpers,elements-core.test,book-persistence-ui.test,
  browser-check}.js`: media setup i očekivanja aktivnih AV alata; browser-check
  je samo prilagođen, nije pokrenut.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`, ovaj izveštaj: stvarni status i mini plan.

## Rezultati kodnih provera

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' scripts/build-journal.cjs
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

**257/257 PASS** — 163 Journal, 81 storage, 13 shared shell/event testova.
Dodato je 19 provera ove faze: 6 core, 2 storage, 11 UI/recording/probe.
**35/35 JS/CJS sintaksnih provera prolazi**, uz ponovnu proveru poslednje duration
korekcije i scoped whitespace diff. Bundle: **652110 bytes**, **11 MIT paketa**,
build odobrenim lokalnim esbuild subprocess pozivom. Nema novog lint/dependency-ja.

Završni read-only pregled je našao recording duration guard problem: zakašnjeli
timer mogao je primeniti audio import limit umesto recording limita. Ispravljeno
u stop/onstop i preparer-u; dodate su final-duration i time-limit regresije.

Provere koriste real PM state/view, Node/jsdom, fake IndexedDB i fake native
media/getUserMedia/MediaRecorder API-je. WAV fixture je stvarni PCM; MP4/WebM
fixture-i proveravaju strukturne kontejnere, ne kompletnu codec reprodukciju.
Browser/headless/blackbox i pravi mikrofon/encoder/decoder nisu pokretani.
Korisnička baza nije otvarana. Puni drugi aplikacioni suite nije pokrenut; broj
važi samo za navedeni izbor testova.

## Mini plan za korisničku proveru

1. Osveži, otvori knjigu i Uredi. Proveri da su knjiga, +/font i Stranice panel
   ostali na istom mestu. **+ → Audio**: uvezi WAV/MP3 ili podržani WebM/MP4.
2. Pokreni/pauziraj/prevuci player vremensku kontrolu u Reading i Editor režimu.
   Reprodukcija ne sme menjati tekst ili otvarati/brisati element. **Izaberi element**
   otvara caption/duplicate/delete; proveri undo/redo i čuvanje opisa.
3. **+ → Video**: uvezi lokalni MP4/WebM. Proveri sliku, zvuk, controls, trajanje
   i da frame staje na stranicu. Probaj horizontalan i uspravan snimak.
4. **+ → Audio → Snimi audio**: odobri mikrofon, govori kratko, Zaustavi, preslušaj,
   pa **Umetni snimak**. Ponovi sa Otkaži i odbijenom dozvolom. Mikrofon indikator
   mora prestati posle Stop/Cancel/close/module exit-a. Sam Stop ne umeće snimak.
5. Dok se čeka dozvola ili priprema fajl, zatvori knjigu/izađi iz uređivanja ili
   modula. Zakašnjeli rezultat ne sme pokrenuti mikrofon ili ubaciti sadržaj.
6. Sačekaj Sačuvano, reload, ponovo otvori: caption, trajanje i playback treba da
   rade. Proveri i ranije fotografije/simbole. U odvojenoj test bazi proveri ZIP
   backup/restore sa audio/video zapisima.
7. Probaj nepodržan/oštećen/prevelik/predug fajl. Dnevnik mora zadržati tekst i
   prikazati grešku. Proveri close/Done/module da pauziraju aktivni playback.

## Ograničenja i sledeća faza

Pravi codec, mic permission, encoder izlaz, Safari/Firefox/Chrome razlike,
native controls i fizičko prelamanje ostaju za korisničku proveru. Podržan
kontejner ne garantuje svaki codec; browser metadata/probe može odbiti fajl.
Sopstveni WebM bez finite duration može prikazati približno vreme sa ≈ oznakom.
Nema transkodiranja, video snimanja kamerom, remote import-a ili media Blob GC-a.
Zbirka lokalnih snimaka može zauzeti više prostora; quota error zadržava session
nacrt za retry, a forced shutdown pre commit-a može izgubiti nesačuvani nacrt.

**Faza 10 — drag, resize i pozicioniranje — čeka korisničku proveru i odobrenje.**
