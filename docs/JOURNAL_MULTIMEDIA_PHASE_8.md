# Multimedia Journal — Faza 8: fotografije i simboli

Datum: 2026-11-18, Europe/Malta. Korisnik je potvrdio provere Faze 7 i izričito
odobrio Fazu 8. Browser/headless/blackbox ostaje korisniku; radimo code provere.

## Plan pre source izmena

1. Sačuvati vanilla JS, jedan ProseMirror dokument/view, postojeći IndexedDB i
   prihvaćeni layout/pomeraje. Nema novih paketa, store-ova ili DB migracije.
2. Dodati flowing block atoms `journal_image` i `journal_symbol`. Slika sadrži
   stable ID, mediaId, plain caption i intrinsic dimenzije; simbol ključ iz malog
   zajedničkog Unicode kataloga. Nema raw Blob/base64/URL u dokument JSON-u.
3. Proširiti Faza 7 registry/insert/select/duplicate/delete/history i sadržajna
   sidra. Kopija slike deli immutable mediaId, ali dobija novi node ID. Caption
   se menja PM transakcijom kroz terminalni input u kontekstualnom panelu.
4. Mali zajednički policy/catalog: PNG/JPEG/WebP, provera MIME/signature/dimenzija,
   do 10 MiB po fajlu, do 8 fajlova i 40 MiB po izboru, do 24M piksela / 12000 px
   po dimenziji; caption do 200 znakova. SVG/GIF/remote URL nisu ovaj upload tok.
   Browser decode pre umetanja potvrđuje da fajl može da se prikaže.
5. Multi-select umeće fotografije redom, jednom transakcijom: osnovna galerija bez
   novog gallery modela. Dekodiranje i validacija su van IDB transakcije; owner,
   document i insertion context se proveravaju posle asynchronous koraka.
6. Blob staging je zaseban session Map — nikada JSON clone. Autosave prosleđuje
   samo staged zapise referencirane njegovim captured dokumentom. Repo save
   atomically dodaje immutable media i dokument u postojeću koordinisanu
   transakciju. Media ID collision/foreign refs/conflict/commit greška odbija
   celu izmenu. Postojeći positionedObjects ostaju pod prethodnim ugovorom.
7. Scoped getMedia(journalId,mediaId) i NodeView sa staged/repo čitanjem, loading/
   error stanjem i sopstvenim opozivim object URL-om. Async rezultat ne sme da
   zameni noviji node/dokument ili koristi media drugog dnevnika.
8. Staged Blob se čuva pri failure/retry i undo pre save-a, za redo. Blob se ne
   briše na delete/undo jer ga druge kopije/istorija mogu koristiti. GC nije deo
   faze. Posle commit-a trajni Blob ostaje dostupan redo-u i backup-u.
9. Slika/caption su jedan ograničen, nedeljiv frame sa izmerenom page-height
   granicom i object-fit:contain. Caption ostaje dostupan u celini (prikaz ili
   lokalno otvaranje) kada je raspoloživa visina premala. Reading nema editing
   outline/controls. Nova slika ne menja veličinu knjige tokom učitavanja.
10. Proveriti PM/UI/model/session/repo i ZIP backup/restore u izolovanim bazama;
    build lokalnog bundle-a, mini plan korisniku, STOP pre Faze 9.

## Granice i rizici

Nema audio/video, recording-a, drag/resize, free-positioned CRUD-a, library UI,
AI-ja ili remote upload-a. Blobs mogu ostati retained posle brisanja elementa;
namerno se ne radi neprovereni GC. Najvažniji rizici su dangling refs, JSON clone
Blob-a, zakašnjelo dekodiranje posle close/switch, in-flight save posle undo-a,
object URL curenje i CSS column overflow. Plan je prvo proverio mentor-architect;
nezavisni read-only pregled plana završen je pre implementacije. Source je uređivao
samo jedan agent u datom trenutku.

## Status

Arhitektonska analiza i nezavisni read-only pregled plana su završeni. Potvrđene
su pre implementacije provere: Blob signature/hash/decode van IDB transakcije,
all-or-nothing batch sa owner/document/generation proverama, snapshot staged
zapisa za konkretan save, generacijsko odbacivanje kasnog NodeView odgovora,
opoziv URL-a i očuvanje ranijih media zapisa. Prvo je završen core/policy paket,
potom storage/session i UI. Završni read-only pregled nije našao high/medium
probleme; low primedba za aria-label otvorenog caption dijaloga pri promeni
jezika je ispravljena.

**Faza 8 implementirana; code provere prolaze. Browser/blackbox čeka korisnika.
Faza 9 nije započeta.**

## Šta je implementirano

- **+ → Fotografija → Izaberi fotografije** prima lokalni PNG/JPEG/WebP. Proverava
  bytes/MIME/signature/dimenzije/SHA-256, zatim stvarni browser decode. SVG/GIF i
  remote URL nisu ovaj import tok. Granice su 10 MiB/file, do 8 fajlova / 40 MiB
  po izboru, 24M piksela / 12000 px po dimenziji, caption do 200 znakova.
- Multi-select umeće fotografije redom u jednoj PM transakciji. To je osnovna
  galerija u toku dokumenta, bez posebnog grid/carousel/store modela. Neuspeh bilo
  kog fajla odbija ceo izbor pre staging-a i document promene.
- Import proverava owner/document/session token i insertion context posle svakog
  inspect/decode koraka. Close, Done, module exit ili nov context trajno poništava
  prethodni izbor, čak i kada se isti dnevnik ponovo otvori. Pisanje u toku decode-a
  mapira zapamćenu poziciju kroz PM korake, bez brisanja selektovanog teksta.
- Flow `journal_image` atom sadrži node ID, immutable mediaId, intrinsic dimenzije
  i plain caption. NodeView čita staged/scoped durable Blob, pravi sopstveni local
  object URL, ima loading/error/retry i odbacuje stare async rezultate. URL se
  opoziva pri replace/destroy. Nema Blob/base64/URL-a u document JSON-u.
- Fotografija i caption su jedan nedeljiv frame sa konkretnom visinom izvedenom
  iz viewport-a stranice. Image koristi object-fit:contain; loading ne menja
  rezervisanu visinu. Caption je vidljiv ispod slike, a klik otvara ceo tekst u
  lokalnom dijalogu, dostupnom i u Reading-u.
- Editor klik bira sliku i pokazuje **Dupliraj / Obriši** i **Opis fotografije**.
  Caption Save je PM history transakcija. Input čuva DOM identitet, nacrt i fokus
  tokom save/locale promena. Current nodeId/reference guard štiti od stale upisa.
  Kopija dobija novi node ID, ali deli isti mediaId, bez novog Blob-a.
- **+ → Simboli** nudi šest Unicode ukrasa: zvezdu, srce, list, sunce, mesec i cvet.
  Shared katalog služi modelu, schema-i, picker-u i export-u, uz SR/EN labele.
  Simboli koriste isti selection/CRUD/history tok. Nema demo zapisa ili generisanih
  ilustracija u aplikaciji.
- Repo `saveDocument(...,{expectedRevision,stagedMedia})` završava sve Blob await-e
  pre koordinisane IDB transakcije. Unutra proverava fresh revision/epoch/owner,
  odbija ID collision i atomically dodaje medije i dokument. `getMedia(journalId,
  mediaId)` čita tačan record vlasnika. Nutrition media servis nije korišćen.
- Session ima poseban Blob Map i known media IDs. Save item dobija snapshot samo
  svojih staged referenci. Undo pre save-a zadržava RAM Blob za redo; undo tokom
  save-a šalje noviji dokument posle prvog commit-a. Posle potvrde redo čita IDB.
  Failure čuva nacrt/Blob za retry. Novi foreign/unstaged mediaId se odbija.
- Delete/undo ne brišu Blob: potreban je istoriji i drugim kopijama. Backup može
  zadržati medije bez tekuće reference; GC nije uveden. ZIP validator proverava
  bytes/metadata novih flow slika van TX, bez retroaktivnog ograničavanja starih
  positioned media zapisa. TXT export prikazuje caption i stvarni Unicode glyph;
  ZIP sadrži same fotografije.

DB verzija i store set ostaju isti. Nema migracije, paketa, promene book assets,
prihvaćenog layout-a ili slanja podataka na mrežu. Postojeći positionedObjects
ostaju pod istim guard-om i ne pretvaraju se automatski u novi image format.

## Izmenjeni fajlovi i razlog

- **Novi `js/journal/data/journal-media-policy.js`**: shared katalog/limits,
  signature/dimenzije/hash i sinhrona media-record validacija.
- `js/journal/data/journal.model.js`: strict image/symbol atoms, rekurzivni image
  refs i owner/dimensions/Blob validacija u `validateStores`.
- `js/journal/richtext/{schema,elements,index,anchors,codec}.js`: image/symbol
  reprezentacija, batch insert/caption/CRUD/history, refs, sidra i TXT export.
  Image DOM serializer ne sadrži src i ne prihvata proizvoljne image HTML refs.
- `js/data/repositories/journal.repository.js`: media preflight, scoped read i
  atomic media/document commit uz postojeći revision/freeze/epoch ugovor.
- `js/data/backup/indexeddb-backup.service.js`: checksum/signature kontrola novih
  flow image bytes pre restore-a, uz istorijsku kompatibilnost.
- `js/journal/services/journal-session.service.js`: zasebni staging/known IDs,
  owner/token zaštite i save acknowledgement, bez JSON kloniranja Blob-a.
- **Novi `js/journal/services/journal-image-preparer.js`**: batch validacija,
  browser decode i owner/context provere pre insert-a.
- **Novi `js/journal/services/journal-media-views.js`**: image/symbol NodeViews,
  URL lifecycle, status/retry i čitljiv ceo caption.
- `js/journal/services/journal-rich-editor.js`: insertion/staging povezivanje,
  media views, caption komanda i reflow sidra/frame visina.
- `js/journal/services/journal-editor-shell.js`: file input, symbol picker,
  caption draft i async cancel/status bez promene geometrije.
- `js/journal/prototype/book-prototype.js`: repo/session/editor callbacks i
  zatvaranje caption dijaloga pri close/deactivate.
- `js/i18n/journal-book-prototype.js`: SR/EN upload/caption/symbol/status kopija.
- `js/journal/prototype/{editor-shell,rich-editor}.css`: media context kontrole,
  bounded image/caption frame, simbol i caption dijalog.
- `index.html`, `lazyLoader.js`: policy dependency redosled, novi servisi i cache
  `journal-phase8-01`. Book layout CSS ostaje `journal-layout-07`.
- `js/vendor/journal-richtext.bundle.js`: rebuild; MIT notice regenerisan sa istih
  11 paketa, bez dependency/licence promene.
- **Novi `tests/journal/images-core.test.js`, `images-storage.test.js`,
  `images-ui.test.js`**: 7 core/policy, 8 storage/session i 15 UI/NodeView provera.
- **Novi `tests/journal/image-test-helpers.js`**: stvarni mali PNG/JPEG test bytes
  i async fixture helpers, bez probnih podataka u aplikaciji.
- `tests/journal/{journal-test-helpers,rich-ui-helpers}.js`: policy load, crypto,
  decoder i URL lifecycle u izolovanom test runtime-u.
- `tests/journal/{elements-core.test,book-persistence-ui.test,browser-check}.js`:
  image/symbol su aktivni, audio još nije. Browser-check nije pokrenut.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`, ovaj izveštaj: status i mini plan.

## Kodne provere

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' scripts/build-journal.cjs
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

**238/238 PASS** — 144 Journal, 81 storage, 13 shared shell/event testova.
Dodato je 30 provera ove faze: 7 policy/core, 8 storage/session i 15 UI/NodeView.
**32/32 sintaksne provere prolaze**, scoped whitespace diff provera prolazi.
Lokalni build: **639793 bytes**, **11 MIT paketa**, izvršen odobrenim lokalnim
esbuild subprocess pozivom. Nema novog paketa niti lint zadatka.

Provereni su PNG/JPEG/WebP bytes/signature/MIME/limits i FileReader fallback;
PM batch/caption/history/shared ID; owner/collision guard; hash van TX; atomic
rollback; undo pre/tokom save-a, redo i retry; URL cleanup/stale rezultat; caption
fokus/jezici/ceo prikaz; photo/symbol reload; all-or-nothing decode; close/Done/
module async cancel; ZIP backup/restore bytes i caption parity.

Testovi koriste stvarne PM state/view, Node/jsdom i izolovan fake IndexedDB.
Browser decode, file picker i fizički CSS columns/frame simulirani su u Node
testovima; stvarno ponašanje nije ovim dokazano. Browser/headless/blackbox nije
pokrenut i korisnička baza nije otvarana. Ostali puni aplikacioni suite nije
pokrenut; broj se odnosi samo na gornji izbor testova.

## Mini plan za korisničku proveru

1. Osveži, otvori knjigu i **Uredi**. Proveri isti položaj knjige, +/font grupu
   i Stranice dropdown. Napiši tekst i postavi kursor.
2. **+ → Fotografija → Izaberi fotografije**: probaj PNG/JPEG/WebP, pa 2–3 odjednom.
   Redosled i tekst moraju ostati. Proveri landscape/portrait i skoro pun par.
3. Klikni fotografiju, unesi **Opis fotografije**, sačuvaj. Probaj undo/redo,
   dupliranje i brisanje. U Reading-u nema editing okvira; klik na opis otvara
   ceo tekst, a Escape/Zatvori vraća čitanje.
4. **+ → Simboli**: umetni ukrase, dupliraj/obriši i probaj undo/redo. Slobodno
   pisanje treba da ostane normalno.
5. Sačekaj **Sačuvano**, reload i ponovo otvori knjigu. Fotografije, opisi,
   simboli i tekst moraju ostati. Probaj širinu/zoom i navigaciju kroz parove.
6. Probaj nepodržan/oštećen ili prevelik fajl. Ne sme obrisati tekst ili umetnuti
   deo izbora. Tokom učitavanja zatvori knjigu/izađi iz Editor-a: zakašnjeli
   rezultat ne sme sam umetnuti fotografiju posle ponovnog otvaranja.
7. U odvojenoj test bazi proveri Database Backup/restore sa slikama i simbolima.
   TXT sadrži caption/glyph; ZIP čuva same fajlove. Za kopiju fotografije koristi
   **Dupliraj**: native image copy/paste još nije import tok.

## Ograničenja i naredna faza

Korisniku ostaju file picker, pravi decoder/EXIF orijentacija, click/touch/keyboard
selection i pagination na različitim veličinama/zoom-u. Velika lokalna zbirka može
zauzeti više prostora jer nema kompresije, thumbnail-a ili media GC-a. Quota greška
čuva session nacrt i Blob za retry; forsirano gašenje pre commit-a može izgubiti
nesačuvani nacrt. Native photo paste, remote import i posebna gallery scena nisu
deo ovog MVP-a.

**Faza 9 — audio/video — čeka korisničku proveru i odobrenje.**
