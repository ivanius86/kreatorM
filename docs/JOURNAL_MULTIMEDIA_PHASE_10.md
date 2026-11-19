# Multimedia Journal — Faza 10: pomeranje i promena veličine

Datum: 2026-11-18, Europe/Malta. Korisnik je odobrio sledeću fazu posle Faze 9.
Browser/headless/blackbox i fizičke mouse/touch provere ostaju korisniku.

## Plan pre source izmena

1. Opcioni PM media attr `placement`: null ostaje postojeći flow, ili
   `{mode:"free",rect:{x,y,width,height},aspectRatioLocked:true|false}`. Koordinate
   su normalizovane 0–1 unutar logičke strane izvedene iz stabilnog flow anchor-a.
   Slike, simboli, video i audio uz minimalne upotrebljive kontrole; bez novih
   store-ova, migracije ili izmene legacy positionedObjects kolekcije.
2. Placement komande menjaju attrs jednim PM potezom, sa owner/reference guard-om;
   undo/redo i postojeći autosave/backup zato ostaju zajednički. Caption, mediaId,
   trajanje i intrinsic dimenzije ne menjaju se tokom resize-a.
3. Flow NodeView dobija stabilan anchor wrapper. Free media face se premešta samo
   pri promeni režima u overlay sibling PM mount-a unutar clipped viewport-a.
   Ne klonirati player/sliku ili menjati src tokom drag-a. Overlay ne učestvuje u
   PM scrollWidth merenju, da objekti ne stvaraju lažne strane ili reflow petlje.
4. Projector izvodi anchor column, page width/height, stride i shift; normalizovani
   rect prikazuje unutar te strane. Face van vidljivog para je skriven/pauziran.
   Reflow pomera anchor sa tekstom, bez trajnog fizičkog page ID-ja u dokumentu.
5. Editor-only ručka za pomeranje i četiri corner resize ručke. Native player,
   caption input i ostali text controls ostaju terminalni. Pointer/touch gesture
   ne počinje iz sadržaja ili native kontrola, samo iz konkretne ručke.
6. Pointerdown pamti owner/document/node/reference/layout generation/početni rect.
   Pointermove daje CSS preview preko rAF bez upisa; pointerup jednom potvrđuje
   placement. Escape, pointercancel/lostcapture, owner/mode promena, delete ili
   reflow poništavaju preview. Drugi pointer ne preuzima gesture.
7. Clamp ostaje unutar iste strane, sa minimalnim veličinama i aspect lock računan
   u stvarnim page dimenzijama. „Vrati u tok“ je recovery put. Nema cross-page
   reanchor-a, slojeva, lock/unlock ili alignment vodiča (kasnije faze).
8. Node/policy/geometry, pointer/DOM, history, media preservation i ZIP testovi,
   lokalni build, mini plan i STOP pre Faze 11. Prihvaćeni page/toolbar/dropdown
   raspored ostaje isti. Bez Moveable ili drugog novog paketa.

## Status

Arhitektonska analiza i nezavisni read-only pregled plana su završeni pre source
izmena. Potvrđeni guardovi: eksplicitna owner/node selekcija portala, koordinata
anchor wrapper-a umesto face-a, bez dvostrukog shift-a, prekid gesture-a pre
release/dispatch, ponovna owner/doc/layout provera pre commita i terminalne native
kontrole. Source je u datom trenutku uređivao samo jedan agent.

## Šta je implementirano

- Slike, simboli, audio i video ostaju u toku dok korisnik ne izabere
  **Slobodan položaj**. Ručka pomera, četiri ugla menjaju veličinu; **Sačuvaj
  proporcije** uključuje/isključuje odnos stranica. **Vrati u tok teksta** uklanja
  samo placement, uz očuvan node ID, mediaId, opis i binarni sadržaj.
- Koordinate i veličina su relativne prema celoj anchor strani, ne ekranu.
  Pomeranje ostaje na istoj strani. Normalizovan položaj čuva se u canonical PM
  atributima kroz postojeći autosave, undo/redo i ZIP backup/restore.
- Free face živi u zasebnom sibling overlay-u, dok stabilni PM wrapper daje
  anchor. Zato free geometrija ne širi PM scrollWidth. Pomeranje menja CSS,
  bez pravljenja novog player-a/slike, promene src-a ili ponovnog object URL-a.
- Pointermove radi samo preview. Pointerup potvrđuje jedan history korak.
  Escape, cancel/lost capture, promena dokumenta, owner-a ili režima, zatvaranje,
  izlazak iz modula i reflow prekidaju nezavršen potez bez upisa. Resize observer
  prekida odmah, uključujući prelaz na nultu veličinu viewport-a.
- Ručke podržavaju Pointer Events/touch capture. Fokusirana ručka prihvata
  strelice (1% strane, Shift 5%). Kontrole imaju SR/EN dostupne oznake. Tekst,
  caption i native audio/video kontrole ne pokreću pomeranje niti parent selekciju.
- Reading prikazuje sačuvan položaj bez ručki. Objekti van vidljivog para su
  skriveni, a njihova reprodukcija se pauzira. Book/toolbar/Stranice offset-i
  nisu menjani.

## Podaci i ograničenja

Nema nove IndexedDB verzije, store-a, migracije, backend-a ili paketa. Postojeći
zapisi bez placement-a ostaju validni; optional null znači raniji flow prikaz.
Validator odbija nepoznata polja, nonfinite koordinate i pravougaonike van strane.
Izračunati resize rezultat je dodatno ograničen zbog mogućeg jednog ULP
prekoračenja ivice; stroga validacija sačuvanih ulaza nije olabavljena.

Legacy raw capture, postojeći positionedObjects i njihovi Blob-ovi ostaju
sačuvani. Staroj kolekciji se ne dodaje paralelni CRUD. Brisanje elementa i dalje
ne briše Blob potreban za undo ili drugu kopiju. Quota/revision/epoch zaštite
postojećeg repozitorijuma ostaju aktivne; korisnička baza nije otvarana testovima.

Slobodni objekti mogu prekriti tekst: nema text wrapping-a, cross-page drag-a,
snap vodiča, layering/lock UI-ja ili promene zIndex-a. Anchor prati tok teksta
pri reflow-u. Posle promene dimenzija ekrana relativni oblik prati novu stranu;
aspect lock pri resize-u čuva odnos trenutnog prikazanog okvira. Native player
kontrole i fizička geometrija na malim ekranima zahtevaju korisničku proveru.

## Fajlovi izmenjeni u ovoj fazi

```text
index.html
lazyLoader.js
js/i18n/journal-book-prototype.js
js/journal/data/journal-placement.js (nov)
js/journal/data/journal.model.js
js/journal/data/journal-media-policy.js
js/journal/data/journal-av-policy.js
js/journal/richtext/schema.js
js/journal/richtext/elements.js
js/journal/richtext/index.js
js/journal/services/journal-positioned-view.js (nov)
js/journal/services/journal-placement-controller.js (nov)
js/journal/services/journal-rich-editor.js
js/journal/services/journal-editor-shell.js
js/journal/prototype/book-prototype.js
js/journal/prototype/rich-editor.css
js/vendor/journal-richtext.bundle.js (lokalni rebuild)
tests/journal/placement-core.test.js (nov)
tests/journal/placement-ui.test.js (nov)
tests/journal/placement-storage.test.js (nov)
tests/journal/rich-ui-helpers.js
docs/JOURNAL_MULTIMEDIA_PHASE_10.md (nov)
docs/JOURNAL_BOOK_PROTOTYPE.md
```

## Kodne provere

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' scripts/build-journal.cjs
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

Nova faza dodaje **26 provera**: 12 core/geometry/history, 13 PM/session/DOM
interakcija i 1 atomarni save/ZIP roundtrip. Obuhvaćeni su svi resize uglovi,
bounds/minimum/aspect ratio i 3996 determinističkih edge resize slučajeva,
preview bez upisa, jedan undo, drugi pointer, Escape/cancel/lostcapture,
stale owner, document/mode/module/reflow i nulti viewport. Provereni su identitet
media DOM-a/src-a/URL-a, Reading/off-page pause, reload sva tri Blob tipa,
legacy positionedObjects/raw capture, stvarni binarni ZIP roundtrip, quota
rollback i odbijanje nevalidnog placement-a.

Sintaksa: **33/33 JS/CJS fajla prolaze**. Lokalni bundle: **659180 bytes**, 11 MIT
paketa. Scoped whitespace diff prolazi. Završni nezavisni read-only pregled nije
našao nove high/medium probleme. Provere su Node/jsdom/fake IndexedDB sa realnim
PM state/view; nema browser/headless/blackbox ili fizičkog microphone/touch testa.
Broj regresionih rezultata naveden je ispod posle završetka izvršavanja.

Završna regresija: **283/283 PASS** — 189 Journal, 81 storage i 13 shared shell
testova, bez preskočenih ili neuspešnih. Broj se odnosi samo na navedeni izbor;
ostali aplikacioni suite-ovi nisu pokretani. Ponovni build uključuje završnu
rounding korekciju; nezavisni delta pregled nije našao blocker.

## Mini plan za tvoju proveru

1. Osveži stranicu, otvori knjigu i **Uredi**. Proveri postojeći tekst i ranije
   elemente, kao i položaje knjige, +/font alatki i Stranice panela.
2. Izaberi sliku/simbol, pa **Slobodan položaj**. Za free sliku/simbol koristi
   **Izaberi element**, a za audio/video njihovo postojeće dugme za izbor.
   Prevuci gornju srednju ručku; objekat treba da ostane unutar iste strane.
3. Probaj svaki ugao, minimalnu/maksimalnu veličinu, ivice i **Sačuvaj proporcije**
   uključeno/isključeno. Ponovi za sliku, simbol, audio i video. Native player i
   caption treba da ostanu dostupni i da ne započinju drag.
4. Jedan završen potez → Undo → Redo. Tokom sledećeg poteza pritisni Escape;
   položaj treba da se vrati, a knjiga ostane u uređivanju. Probaj strelice na
   fokusiranoj ručki i Shift+strelice. Promeni SR/EN bez gubitka selekcije/teksta.
5. Izaberi **Vrati u tok teksta**, pa Undo/Redo. Probaj duplicate/delete i undo
   free elementa. Očekuj očuvane opise, tekst i media sadržaj.
6. Sačekaj **Sačuvano**, reload i ponovo otvori. Reading treba da prikaže položaj
   bez ručki. Probaj audio/video kontrole i promeni par strana: odlazeći player
   treba da se pauzira. Zatvaranje knjige/modula takođe treba da pauzira.
7. Probaj uži prozor/telefon i touch, uključujući prekid poteza promenom veličine
   prozora ili izlaskom iz uređivanja. Nezavršen preview ne sme ostati sačuvan.
8. U odvojenoj test bazi proveri ZIP backup/restore: položaji, originalni tekst,
   opisi i lokalni media fajlovi moraju se vratiti. Postojeći restore traži reload.

**STOP pre Faze 11.** Fizičku proveru obavlja korisnik; sledeća faza čeka njegov
rezultat i nastavak.
