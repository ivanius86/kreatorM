# Multimedia Journal — Faza 11: kreativni alati

Datum: 2026-11-19, Europe/Malta. Korisnik je odobrio nastavak posle Faze 10.

## Plan pre source izmena

Arhitektonska analiza i nezavisni read-only pregled plana prethodili su izmenama.
U svakom trenutku samo jedan agent uređuje source. Browser/headless/blackbox i
fizičke mouse/touch/codec provere ostaju korisniku.

1. Placement dobija opciona `zIndex` (0–1000) i `locked` polja, default 0/false,
   kompatibilna sa zapisima Faze 10. Zaključan je položaj, ne sadržaj: promena
   rect/aspect/layer/flow nije dozvoljena do otključavanja; caption/delete/history
   ostaju dostupni. Unlock mora sačuvati ostale atribute.
2. PM komande ostaju jedini canonical/history upis. Overlay koristi stabilne
   media face-ove; izvedeni CSS paint redosled prati zIndex pa canonical doc order,
   bez reparentovanja player-a. Controls/guides imaju zaseban viši stacking nivo.
3. Numeric X/Y/W/H procenti imaju lokalni draft i eksplicitan Apply, strogu
   finite/bounds/minimum/ratio validaciju. Šest page alignment akcija i privremeni
   edge/center vodiči, bez automatskog snap-a ili cross-page pomeranja.
   Lista free elemenata omogućava izbor prekrivenog ili zaključanog objekta.
4. Drawing composer: fiksni canvas 1000×700, pen/color/width, bounded RAM stroke
   history, lokalni Undo/Clear/Cancel/Insert. Izvoz PNG ide kroz postojeći image
   preparer/staging/bookmark/history; posle async export/decode proveriti owner i
   insertion context. Cancel/close/mode/module invalidiraju nacrt i kasni callback.
   Nema naknadnog vector re-edit-a: umetnut crtež je obična slika.
5. Attachment MVP: jedan lokalni PDF ili UTF-8 TXT do 10 MiB, novi flowing PM atom
   i immutable `kind:attachment` Blob u postojećem media store-u. Strict filename,
   MIME/extension/byte checks, hash, owner i document metadata matching. Samo
   eksplicitno preuzimanje; bez inline HTML/iframe/SVG ili proizvoljnih URL-ova.
   Proširiti zajedno model/ref/repo/backup, bez IDB migracije ili Blob GC-a.
6. Kodne provere za stare podatke, lock bypass/unlock, layer tie/order, terminalne
   input događaje, cancel/undo, drawing late callback, attachments/policy/quota,
   cross-owner i ZIP roundtrip. Lokalni build i mini test-plan, STOP pre Faze 12.

Opcioni slobodni text containers i napredno wrapping ponašanje ostaju odloženi.
Prihvaćeni raspored knjige, toolbar-a i Stranice panela ostaje isti. Nema novih
paketa, AI-ja, backend-a ili preuređivanja drugih modula.

## Implementacija i arhitektura

**Faza 11 — napredni raspored i kreativni alati:** kodna implementacija završena.

Slobodno postavljen element dobija opcije **Sloj +/−**, **Zaključaj položaj**,
X/Y/širinu/visinu u procentima i nivo sloja 0–1000. Polja menjaju lokalni draft;
**Primeni** proverava prazne/nonfinite vrednosti, bounds, minimum i proporcije,
pa upisuje jednu PM/history transakciju. Nema tihog pomeranja nevalidnog unosa:
prikazuje se poruka i postojeći dokument ostaje isti. Sa uključenim proporcijama
širina određuje visinu. Šest dugmadi poravnava prema ivicama/sredini anchor strane.

Veći nivo sloja iscrtava se iznad manjeg; jednak nivo prati canonical redosled
čvorova. CSS rank se ponovo izvodi nakon history/promena dokumenta, bez pomeranja
postojećeg player DOM-a. Media plane i controls plane su odvojeni stacking
contexts; ni najviši sloj ne prekriva ručke. Vodiči ivica i sredine strane vide
se samo tokom pointer preview-a; nisu canonical sadržaj niti snap sistem.

Lista **Elementi na vidljivim stranama** i dugme **Izaberi element** omogućavaju
izbor prekrivenog ili zaključanog elementa preko njegovog stabilnog ID-ja.
Promena/fokusiranje select-a ne bira parent element: izbor se potvrđuje dugmetom.
Numeric draft/fokus opstaju kroz autosave i promenu jezika.

Lock je precizno ograničen na položaj: PM komanda odbija move/resize/ratio/layer,
poravnanje, numeric Apply i povrat u flow dok je zaključan. Otključavanje mora
zadržati isti rect, aspect i sloj. Opis, izbor, dupliranje/brisanje i undo ostaju
dostupni. Lock nije zaštita sadržaja od uređivanja niti pristupna kontrola.

**+ → Crtež** otvara platno sa olovkom, bojom, debljinom 1/3/6/12, lokalnim Undo,
Clear, Cancel i Insert. Canvas je fiksnih 1000×700 piksela, bez DPR uvećavanja.
RAM nacrt ima najviše 200 poteza/20000 tačaka. Pointer capture i cancel čuvaju
započet potez od nenamernog upisa. Cancel i zatvaranje odbacuju nacrt bez PM
transakcije ili staging-a. Insert pravi PNG kroz postojeći provereni image
preparer, mapped insertion bookmark, immutable Blob staging i undo/autosave.
Async `toBlob` ima vremensko ograničenje i generation/captured owner+context
guard; posle export-a i decode-a rezultat mora pripadati istom kontekstu.

**+ → Prilog** prihvata jedan lokalni PDF ili UTF-8 TXT do 10 MiB. Novi flowing
`journal_attachment` atom sadrži samo mediaId, filename, byteSize i mimeType.
Blob je immutable `kind:attachment` zapis u postojećem media store-u. Naziv se
sanitizuje i ograničava na 120 znakova; PDF/TXT extension/MIME moraju odgovarati.
PDF prolazi header/EOF sanity check; TXT fatal UTF-8 decode i proveru kontrolnih
znakova. SHA-256 se proverava u repo/backup putanji pre IDB transakcije.

Kartica prikazuje naziv preko textContent i nudi eksplicitno lokalno preuzimanje.
Nema iframe/object/HTML preview-a, automatskog otvaranja ni remote URL-a u JSON-u.
Download proverava owner/media ID/metapodatke i odbacuje zastareo async rezultat;
object URL se oslobađa posle pokretanja preuzimanja ili destroy-a. Duplicate deli
isti Blob uz nov node ID. Undo/delete ne uklanjaju Blob potreban za redo/kopiju.

## Ponovo upotrebljeni delovi

Postojeće tri slike knjige, otvaranje i instant close, parchment stilovi,
reading/editor stanja, +/font toolbar, Stranice panel, media NodeView lifecycle,
ProseMirror istorija, image policy/preparer, session autosave, IndexedDB media
store, owner/revision/epoch zaštite i ZIP backup/restore ostaju osnova.
Nema nove zavisnosti, IDB migracije, promene legacy positionedObjects ugovora
ili brisanja korisničkog sadržaja. Korisnička browser baza nije korišćena testovima.

## Izmenjeni i novi fajlovi u ovoj fazi

```text
index.html
lazyLoader.js
js/i18n/journal-book-prototype.js
js/journal/data/journal-placement.js
js/journal/data/journal-attachment-policy.js (nov)
js/journal/data/journal.model.js
js/journal/richtext/schema.js
js/journal/richtext/elements.js
js/journal/richtext/index.js
js/journal/richtext/anchors.js
js/journal/richtext/codec.js
js/journal/services/journal-rich-editor.js
js/journal/services/journal-editor-shell.js
js/journal/services/journal-drawing-composer.js (nov)
js/journal/services/journal-attachment-view.js (nov)
js/journal/prototype/book-prototype.js
js/journal/prototype/rich-editor.css
js/data/repositories/journal.repository.js
js/data/backup/indexeddb-backup.service.js
js/vendor/journal-richtext.bundle.js (lokalni rebuild)
tests/journal/creative-core.test.js (nov)
tests/journal/creative-ui.test.js (nov)
tests/journal/elements-core.test.js
tests/journal/book-persistence-ui.test.js
docs/JOURNAL_MULTIMEDIA_PHASE_11.md (nov)
docs/JOURNAL_BOOK_PROTOTYPE.md
```

## Testovi i verifikacija

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' scripts/build-journal.cjs
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

**298/298 PASS** — 204 Journal, 81 storage, 13 shared shell testova, bez preskočenih
ili neuspešnih. Dodato 15 provera ove faze: 6 core/policy/storage i 9 UI/session
integracija. Dve ranije provere su prilagođene dostupnosti attachment-a i drawing
composer-a; njihov raniji event/history ugovor ostaje pokriven.

Provereni su default kompatibilnost placement-a, layer/lock/alignment, odbijanje
lock bypass-a, canonical rank kroz undo, terminalni select/input, numeric draft
kroz autosave/locale, nevalidan Apply, ratio/history, privremeni vodiči, local
drawing undo/clear/cancel/PNG insertion i image undo/redo. Kasni PNG callback posle
close/Done/module ne umeće sadržaj. Attachment provere pokrivaju MIME/extension,
kontrole/UTF-8/PDF truncation, naziv/hash, shared Blob/CRUD, ownership, ZIP
roundtrip, reload/download-only, invalid import i quota retry.

**36/36 JS/CJS sintaksnih provera prolazi**. Lokalni bundle: **667154 bytes**,
11 MIT paketa. Scoped whitespace provera prolazi. Nezavisni read-only pregled
nije našao nove high/medium probleme.

Provere koriste realni PM state/view u Node/jsdom-u, fake IndexedDB i kontrolisane
canvas/geometry stubove. Testirani PNG export je stub, a PDF fixture minimalni
sanity primer; nije testiran stvarni browser encoder ili PDF viewer. Browser,
headless, blackbox, fizičko crtanje/dodir i native download nisu pokretani prema
korisnikovom dogovoru. Drugi aplikacioni suite-ovi nisu pokretani; broj važi samo
za navedeni izbor.

## Poznata ograničenja i rizici

- Crtež posle umetanja jeste PNG: pojedinačni potezi se kasnije ne uređuju.
  Nacrt u composer-u je privremen i odbacuje se pri zatvaranju.
- Attachment MVP podržava samo PDF/TXT i preuzimanje. PDF sanity provera nije
  antivirus ni kompletan PDF parser; sadržaj se ne izvršava u aplikaciji.
- Sloj je ograničen 0–1000. Dugmad menjaju nivo za jedan; na granici nivoa
  promena prestaje. Jednaki nivoi slede canonical redosled, bez proizvoljnih
  fractional slojeva ili renumerisanja zaključanih objekata.
- Nema cross-page drag-a, automatskog snap-a, wrapping-a, vector re-edit-a,
  attachment preview-a, slobodnih tekstualnih kontejnera ili Blob GC-a.
- Slobodan objekat može prekriti tekst. Lista elemenata i povrat u flow pružaju
  pristup/povrat. Native player, touch i fizičko prelamanje zahtevaju tvoju proveru.
- Nove binary reference koriste postojeći atomic save/restore ugovor; storage
  quota/conflict zadržava nacrt za retry. Faza 12 će dalje integrisati recovery
  i backup ponašanje, bez uvođenja paralelnog sistema podataka.

## Mini plan za tvoje testiranje

1. Refresh → otvori knjigu → **Uredi**. Proveri raniji tekst i položaje knjige,
   +/font alatki i Stranice panela. Umetni dve slike/simbola i prebaci ih na
   **Slobodan položaj** tako da se preklapaju.
2. Probaj **Sloj +/−** i numerički nivo. Prekriveni element izaberi kroz listu
   **Elementi na vidljivim stranama → Izaberi element**. Undo/Redo treba da
   vrati redosled bez gubitka slike/video reprodukcije.
3. **Zaključaj položaj**: ručke nestaju, move/resize/proporcije/sloj/flow su
   blokirani. Opis i izbor rade. **Otključaj položaj**, pa probaj šest poravnanja,
   procente i **Primeni**. Prazne/van-granica vrednosti treba da daju poruku,
   a ne promene dokument. Sa uključenim proporcijama širina određuje visinu.
4. Prevuci ručku i proveri vodiče ivica/sredine samo tokom poteza. Probaj Escape,
   touch i uži prozor. Proveri da polja ostaju stabilna dok kucaš i pri SR/EN.
5. **+ → Crtež**: olovka, boja, debljina, Undo, Očisti, Cancel. Cancel ne umeće
   sliku. Ponovo crtaj → **Umetni** → Undo/Redo. Crtež treba da bude obična slika
   sa svim postojećim opis/placement/čuvanje opcijama.
6. **+ → Prilog**: uvezi stvarni PDF i UTF-8 TXT. Kartica ne otvara preview.
   **Preuzmi prilog** treba da preuzme isti fajl pod prikazanim nazivom. Probaj
   duplicate/delete/undo i nepodržan, nevalidan ili prevelik fajl.
7. Sačekaj **Sačuvano**, reload i otvori u Reading. Proveri slojeve/lock položaj,
   PNG crtež i preuzimanje priloga; ručke za uređivanje treba da budu skrivene.
   Proveri i prethodne audio/video kontrole.
8. U odvojenoj test bazi napravi ZIP backup/restore i reload: tekst, slojevi,
   lock, crteži, prilozi i postojeći media moraju se vratiti.

## Sledeća faza i status

Sledeća je **Faza 12 — persistence, recovery i backup hardening**, nakon tvoje
provere i nastavka. Faza 12 nije započeta.

**Status: PARTIAL samo za fizički prihvat koji je prepušten korisniku.** Obavezni
MVP alati Faze 11 su implementirani, kodne provere/build/review su PASS; browser
prihvat nije potvrđen ovim kodnim proverama. Opcioni tekst/wrapping su odloženi
prema planu. Nema git commit/push-a u ovoj fazi.
