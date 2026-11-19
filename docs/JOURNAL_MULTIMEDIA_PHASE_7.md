# Multimedia Journal — Faza 7: sistem umetanja i upravljanja elementima

Datum: 2026-11-18, Europe/Malta. Korisnik je potvrdio provere Faze 6 i prihvaćeni
raspored, pa odobrio sledeću fazu. Browser/headless/blackbox provere ostaju njemu.

## Plan pre implementacije

1. Sačuvati postojeći PM dokument/view, IndexedDB tokove, ID-jeve, legacy capture
   i poslednji raspored: Journal left -100 px, knjiga do 50 px ulevo, centrirani
   +/font alati, eksplicitna Stranice navigacija sa užim desnim panelom.
2. Dodati mali registry tipova i zajedničke komande za umetanje. Postojeći Naslov
   i Citat ulaze u isti put; Razdelnik je prvi stvarni novi upravljivi element.
   Media tipovi imaju deklarisanu buduću odgovornost, bez upload-a ili lažnih refs.
3. Razdelnik je canonical flowing **block atom**, sa stabilnim ID-jem. Ne uvoditi
   inline objekte u raw text offset računanje niti fizičke brojeve strana u JSON.
4. Umetanje pamti mesto pre otvaranja + popover-a, mapira ga kroz edit korake i
   poništava pri promeni vlasnika/režima. Ne sme prepisati označeni tekst.
5. Izbor elementa preko PM NodeSelection, zatim dupliranje/brisanje u jednoj PM
   istoriji. Sve kontrole menjanja sadržaja rade samo u Editor režimu. Čitanje
   nema editing border/actions. Tekstualni input događaji ostaju terminalni.
6. Element/content reference razrešavati prema stabilnom ID-ju aktivnog dokumenta.
   Duplication generiše nove node ID-jeve, ne deli identitet. Existing positioned
   media refs/ownership i array se čuvaju; ovoj fazi nije dozvoljen poseban array
   CRUD van PM istorije. Media Blob upis i render adapteri dolaze u narednim fazama.
7. Sačuvati autosave/retry/conflict i bookmark/reflow ponašanje. Dodati real-PM,
   Node DOM, izolovane repo/session/backup provere i ažurirati lokalni bundle.
8. Pripremiti kratak ručni mini plan. Završiti samo Fazu 7 i sačekati proveru.

## Granice i rizici

Nema novih framework-a, paketa, store-ova, DB migracije, library UI, upload-a,
simbola/kataloga, audio/video playback-a ili drag/resize sistema. To su naredne
faze. Generic spine se proverava stvarnim razdelnikom, ne lažnim media objektima.
Postojeći positionedObjects ne smeju se menjati mimo njihovog sadašnjeg ugovora:
PM history trenutno ne obuhvata zaseban object array. Atoms-only dokument mora
imati legalan tekstualni nastavak; nested umetanje mora sačuvati schema validnost.
Kopirani/paste ID-jevi i zastarelo insertion sidro ne smeju zameniti sadržaj.

## Status

**Faza 7 implementirana; code provere prolaze. Browser/blackbox čeka korisnika.
Faza 8 nije započeta.**

Arhitektonska analiza i nezavisni read-only pregled plana završeni su pre izmene
source-a. Potvrđeni uslovi: bookmark mapiranje kroz sve append transakcije,
provera aktuelnog ID-ja/vlasnika za CRUD, reading sidro za separator i zajednička
schema/model/export/backup podrška. Prvo je završen core paket i predato source
vlasništvo, zatim UI; nije bilo istovremenog uređivanja source-a od više agenata.
Završni read-only pregled nije našao nove high/medium probleme.

## Šta sada radi

- **+ → Razdelnik → Umetni** dodaje diskretnu horizontalnu liniju u tok dokumenta.
  Ona ima stabilni ID, PM block atom reprezentaciju i ne koristi media Blob.
  Umetanje je na kraju zapamćene selekcije i ne briše označeni tekst. Paragraph,
  heading i legalne nested list/quote strukture se bezbedno podele uz očuvane
  tekst, marks i originalni ID. Ako split nije validan, nema izmene.
- Registry sada opisuje aktivne heading/quote/separator tipove i buduće media
  tipove. Postojeći Naslov/Citat koriste isti insertion put i svoje dosadašnje
  formatting komande; nema novog obaveznog „Add Text“ toka.
- Insertion context sadrži vlasnika, document ID i PM selection bookmark. Mapira
  se kroz agregatni `result.mapping`, uključujući stable-ID append transakcije.
  Autosave i promena jezika ne remount-uju editor ili popover. Close, module exit,
  promena dokumenta i izlazak iz Editor režima odbacuju context. IME composition
  blokira započinjanje nove insertion akcije.
- Klik na razdelnik u Editor-u pravi PM NodeSelection i pokazuje mali kontekst
  **Dupliraj / Obriši**. Kopija dobija novi ID; undo/redo vraća isti sadržaj i ID.
  Komande proveravaju aktivni Journal i trenutno izabrani separator; stale ref
  ne može pogoditi susedni tekst. Escape vraća tekstualni kursor, bez napuštanja
  Editor režima. Delete/Backspace koriste istu izdvojenu undo komandu kao dugme.
- Reading prikazuje razdelnik bez editing outline-a i akcija. Content mutations
  su blokirane. Separator nije lažan tekstualni input i ne uvodi drag/resize.
  Posle insert/remove postoji legalan paragraf/kursor za nastavak pisanja.
- `elements.reference(document,nodeId)` daje owner-bound flow/positioned content
  ref, a `resolve(document,ref)` ponovo proverava aktuelni ID/type/vlasnika i
  vraća kopiju. Postojeći mediaId refs se čuvaju; helper ne čita/piše Blob niti
  menja positionedObjects. Zaseban array i dalje može menjati samo postojeće
  anchor mapping pravilo, ne novi CRUD mimo PM istorije.
- Autosave, retry, konflikt i native history idu kroz postojeći session/repository
  tok. `legacyCapture` ostaje nepromenjen. Nema konverzijskog upisa pri običnom
  otvaranju. Separator sidro vraća Reading na odgovarajući sadržaj posle reflow-a.
- Plaintext izvoz koristi **`---`** za razdelnik; ručni page break ostaje `\f`.
  Kanonski dokument ostaje schemaVersion 2, DB schemaVersion ostaje 2. Nema novih
  store-ova, migracije, paketa, servera ili slanja Journal podataka na mrežu.

## Izmenjeni fajlovi i razlog

- **Novi `js/journal/richtext/elements.js`**: mali frozen registry, generic insert,
  strict current-selection separator CRUD i owner-bound content refs.
- `js/journal/richtext/schema.js`: selectable/draggable:false separator block atom.
- `js/journal/data/journal.model.js`: separator allowlist i strict leaf/attrs ugovor.
- `js/journal/richtext/anchors.js`: separator kao zasebno sadržajno Reading sidro.
- `js/journal/richtext/codec.js`: TXT separator reprezentacija, bez slabljenja
  postojeće zaštite positionedObjects i legacy capture-a.
- `js/journal/richtext/index.js`: javni `pm.elements` API u lokalnom bundle-u.
- `js/journal/services/journal-rich-editor.js`: owner-bound insertion bookmark,
  mapiranje/rollback, selected-element komande, keyboard/reading guardovi i reflow.
- `js/journal/services/journal-editor-shell.js`: + registry availability, separator
  stavka, selected-element context i capture/clear lifecycle, bez promene geometrije.
- `js/journal/prototype/book-prototype.js`: povezivanje core/UI i invalidacija
  starog context-a pri hidraciji, uz postojeći autosave put.
- `js/i18n/journal-book-prototype.js`: SR/EN nazivi i objašnjenja novih kontrola.
- `js/journal/prototype/rich-editor.css`: diskretan separator i Editor-only outline.
- `js/journal/prototype/editor-shell.css`: male contextual Duplicate/Delete kontrole.
- `index.html`, `lazyLoader.js`: cache ključevi promenjenih assets `journal-phase7-01`.
  Prihvaćeni `book-prototype.css?v=journal-layout-07` i svi layout pomeraji ostaju.
- `js/vendor/journal-richtext.bundle.js`: rebuild core API-ja. MIT notice fajl
  regenerisan je sa istih 11 paketa i nema nove licence ili dependency promene.
- **Novi `tests/journal/elements-core.test.js`**: 14 registry/PM/schema/ref/ID testova.
- **Novi `tests/journal/elements-ui.test.js`**: 11 real-PM Node DOM integracija.
- **Novi `tests/journal/elements-persistence.test.js`**: 2 owner/media/history/ZIP i
  atom-selection kontinuitet testa.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`, ovaj izveštaj: stvarni status i plan provere.

## Kodne provere i granice rezultata

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' scripts/build-journal.cjs
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

**208/208 PASS** — 114 Journal, 81 storage, 13 shared shell/event testova.
Od toga su 27 novih provera ove faze: 14 core, 11 UI, 2 persistence.
**21/21 JS/CJS sintaksnih provera prolazi**, scoped whitespace diff provera prolazi.
Lokalni bundle je **624893 bytes**, sa **11 MIT paketa**. Build koristi odobreni
lokalni esbuild subprocess. Package manifest nema lint zadatak; novi paketi ili
drugi aplikacioni build nisu uvedeni. Puni Research/Nutrition/Mentor suite nije
pokrenut; navedeni broj se odnosi samo na navedeni izbor testova.

Provereni su range-preserving insert, legalni nested split/reject, unique IDs,
history/paste, stale/foreign reference rejection, mapped insertion position tokom
pisanja, autosave/SR-EN/fokus bez remount-a, element click/duplicate/remove, Escape,
izdvojen keyboard Delete undo, read-only mutation guard, save failure/retry,
revizijski konflikt, reload, separator Reading anchor/reflow, exact legacy capture,
očuvani postojeći media objekti/Blob bytes, izolacija vlasnika i ZIP restore.

Testovi koriste stvarne PM state/view objekte, Node/jsdom i izolovan fake IndexedDB.
Fixture sadržaj postoji samo u testovima, ne u aplikaciji. Numeričke DOM geometrije
proveravaju algoritamske odluke, ne stvarno prelamanje CSS kolona. Browser/headless/
blackbox nije pokrenut i korisnička baza nije otvarana. Završne kodne provere
otkrile su da se native Delete može spojiti sa prethodnim insertion potezom u
history; prebačen je na istu `closeHistory` remove komandu i regresija prolazi.

## Mini plan za korisničku proveru

1. Osveži stranicu, otvori knjigu, klikni **Uredi**, napiši tekst. Proveri da su
   prihvaćeni položaj knjige, centrirani +/font alati i dropdown ostali isti.
2. Označi deo teksta, izaberi **+ → Razdelnik → Umetni**. Sav raniji tekst mora
   ostati; nastavi da pišeš ispod linije. Probaj početak/sredinu/kraj i listu/citat.
3. Klikni liniju pa **Dupliraj**, **Obriši**, undo i redo. Proveri da se menja
   upravo izabrana linija, a ne tekst. Probaj Delete/Backspace i jedno undo.
4. Sa izabranim razdelnikom pritisni Escape: nastavljaš pisanje u Editor-u.
   Izađi iz uređivanja: linija ostaje, editing outline i radnje nestaju.
5. Sačekaj **Sačuvano**, reload, ponovo otvori knjigu. Proveri tekst, formatiranje
   i linije. Probaj duži tekst preko više parova i promenu širine/zoom-a.
6. Otvori + popover, promeni jezik ili sačekaj autosave, pa umetni. Mesto umetanja
   treba da bude ispravno; klik/fokus font polja ne sme zatvoriti režim/popover.
7. Proveri **Preuzmi tekst** (`---` za liniju). U svojoj odvojenoj test bazi, ako
   proveravaš Database Backup/restore, tekst i linije moraju se vratiti bez gubitka.

## Preostali rizici i sledeća faza

Fizičko prelamanje razdelnika u CSS koloni, prirodni click/touch selection, native
clipboard, IME, zoom i keyboard granice ostaju za korisničku browser proveru.
Nedozvoljen nested split ostavlja tekst netaknut. Konfliktnog teksta nema auto
merge-a; postojeći save status/retry/download tok ostaje. PM istorija se ne prenosi
preko reload-a; trajan je dokument, ne undo stack. Faza 7 nije puna multimedija:
postojeće media reference su očuvane, ali još nema njihove upload/render/CRUD UI.

**Faza 8 — fotografije i simboli — čeka rezultat korisničke provere i odobrenje.**
