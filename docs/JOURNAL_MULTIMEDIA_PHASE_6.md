# Multimedia Journal — Faza 6: parovi strana i navigacija

Datum: 2026-11-18, Europe/Malta. Korisnik je potvrdio prethodne provere i odobrio
Fazu 6. Browser/blackbox ostaje korisniku; Codex izvršava potrebne code provere.

## Plan pre implementacije

1. Zadržati jedan PM dokument/view i postojeću knjigu. Uklonjeni gornji naslovi,
   56 px toolbar prostor i visinski fit pravila ostaju.
2. Odvojiti logički par strana 1–2/3–4 od broja vidljivih kolona na telefonu.
   Desni panel dobija listu stvarno izvedenih parova i aktivni indikator.
3. Dodati canonical `page_break` atom sa stabilnim ID-jem, jednom undo transakcijom,
   validnim split-om i cursor nastavkom; ne skladištiti fizičke brojeve strana.
4. Opcioni `navigationTitle` pripada stabilnom paragraph/heading odeljku. Naziv
   se pomera sa sadržajem i učestvuje u PM undo/redo. Novi split fragment/paste
   ne duplira naziv. Bez naziva može se prikazati naslov iz stvarnog heading-a.
5. Last-read anchor `{nodeId,offset,affinity}` čuvati u `journal.presentation`,
   odvojeno od document revision i content updatedAt. Staro/obrisano sidro vraća
   pogled na početak i ne proglašava dokument neispravnim.
6. Scope bookmark queue eksplicitnim owner/sequence pre svakog await-a. Bookmark
   novog čvora upisati posle text flush-a; metadata greška ne sme izbrisati nacrt
   ili blokirati content save.
7. Očvrsnuti reflow/reading anchor, legalne tekstualne pozicije, font-ready i
   IME odlaganje. UI/keyboard navigacija ne preuzima događaje text editora.
8. Pokrenuti real-PM/model/session/Node DOM testove i pripremiti ručni mini plan.

## Granice

Nema novih IndexedDB store-ova, biblioteke, multimedije, search-a, AI-ja ili
globalnog redizajna. Strane su derived layout; source-of-truth ostaje canonical
tekst. Naziv je naziv sadržajnog odeljka, ne trajni naziv fizičke strane.

## Šta je implementirano i zašto

- Desni panel prikazuje izvedene parove 1–2, 3–4 itd., aktivni par, stvarni broj
  strana i izbor leve/desne strane. Dostupan je u Reading i Editor režimu.
  Telefon zadržava jednu vidljivu stranu, dok lista uvek prikazuje logičke parove.
  Ako poslednjem paru nedostaje desna strana, njen izbor je onemogućen; ne čuva
  se lažna prazna stranica u dokumentu.
- Dugme **Prelom stranice** i Ctrl/Cmd+Enter umeću stabilni `page_break` atom.
  Split čuva preostali tekst, formatiranje i originalni ID, a undo/redo vraća
  ceo potez. Novi fragment nema dupliran naziv odeljka. Shift+Enter ostaje običan
  novi red. TXT izvoz predstavlja eksplicitni prelom znakom `\f`.
- Polje **Naziv odeljka** imenuje tekstualni blok na početku prikazanih strana.
  Prazan naziv uklanja oznaku. Naziv prati sadržaj pri prelamanju, učestvuje u
  undo/redo i nije vezan za promenljiv fizički broj strane. Lista koristi
  korisnički naziv, ili stvarni heading tekst kada naziv nije zadat. Unos ostaje
  isti DOM čvor tokom autosave-a, promene jezika i reflow-a.
- `journal.presentation.readingAnchor` čuva `{nodeId, offset, affinity}`. Offset
  je raw UTF-16, uz korektno mapiranje CRLF/emoji i PM edit koraka. Za praznu
  stranu postoji sidro prelomnika, odvojeno od legalnog tekstualnog kursora.
- Bookmark zapis je zasebna coordinated transakcija nad svežim metapodacima.
  Ne menja document revision niti content/journal updatedAt. Text save zadržava
  novu presentation vrednost. Nepodržana ranija presentation struktura ostaje
  netaknuta umesto da se preoblikuje radi upisa bookmark-a.
- Metadata queue koalescira pozicije, čuva owner/sequence i prvo čeka čuvanje
  novog tekstualnog čvora. Metadata greška ima zasebnu poruku i retry; ne briše
  nacrt, ne označava sačuvan tekst kao neuspešan i ne blokira drugi dnevnik.
  Neuspešni upis prethodnog vlasnika ne sprečava pokušaj novog vlasnika.
- Resize i font-ready/font-load koriste postojeće sadržajno sidro. Sam reflow
  ne zamenjuje sidro početkom novog para: to sprečava klizanje unazad pri
  ponovljenim promenama širine/fonta. IME zadržava postojeće odlaganje projekcije.
- Alt+PageUp/PageDown navigira kada fokus nije u polju/tekst editoru. Input,
  select i contenteditable ostaju terminalni ciljevi događaja. Lista ima stabilne
  dugmiće i ograničen interni skrol; kompaktni panel je pozicioniran preko knjige,
  tako da broj parova ne povećava visinu stranice. Header-free i desktop fit
  prethodne izmene ostaju.

Nema novih store-ova ili promene DB verzije. Otvaranje starog dokumenta ne
upisuje rich konverziju; samo navigacija može sačuvati bookmark. V1 tekst i
immutable `legacyCapture` ostaju podržani. Nijedna korisnička baza nije otvarana.

## Izmenjeni fajlovi ove faze

- `js/journal/data/journal.model.js`: strogi break/title/bookmark ugovori.
- `js/data/repositories/journal.repository.js`: odvojeni, sveži metadata upis.
- `js/journal/richtext/schema.js`, `commands.js`, `codec.js`, `stable-ids.js`,
  `anchors.js`, `index.js`: canonical prelom/naziv, istorija, ID i sadržajna sidra.
- `js/journal/services/journal-book-layout.js`: logički parovi nezavisni od viewport-a.
- `js/journal/services/journal-rich-editor.js`: derived indeks, naslovi, bookmark
  restore/map i reflow bez promene dokumenta.
- `js/journal/services/journal-session.service.js`: owner-scoped metadata queue/retry.
- `js/journal/services/journal-editor-shell.js`: lista parova, Reading navigacija,
  nazivi i terminalni input događaji.
- `js/journal/prototype/book-prototype.js`: povezivanje UI/session i lifecycle flush-a.
- `js/journal/prototype/editor-shell.css`, `rich-editor.css`: ograničeni paneli i
  CSS prelom kolone, uz postojeći raspored knjige.
- `js/i18n/journal-book-prototype.js`: SR/EN kopija novih kontrola i poruka.
- `index.html`, `lazyLoader.js`: cache verzije promenjenih frontend fajlova.
- `js/vendor/journal-richtext.bundle.js`, `journal-richtext.LICENSE.txt`: lokalni
  build i generisane MIT licence (licence sadržajno iste).
- `tests/journal/spread-core.test.js`, `spread-persistence.test.js`,
  `spread-ui.test.js`: fokusirane core/storage/session/DOM regresije.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`, `JOURNAL_MULTIMEDIA_PHASE_5.md`, ovaj izveštaj:
  stvarni status, korisnička potvrda prethodne faze i plan provere.

## Kodne provere

Lokalni bundle: **617771 bytes**, licence **11 MIT paketa**. Esbuild subprocess
je izvršen uz dozvoljeni lokalni build poziv. Nema runtime CDN-a ili novih paketa.

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' scripts/build-journal.cjs
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

Završni rezultat: **179/179 PASS** — 85 Journal, 81 storage, 13 shared shell/event
testova. Dodata je 31 fokusirana provera (14 core, 7 persistence, 10 DOM).
Sintaksa 20 relevantnih JS fajlova: **20/20 PASS**; scoped whitespace diff provera
prolazi. Read-only final review našao je jedan reflow-drift problem; ispravljen je
čuvanjem sadržajnog sidra tokom reflow-a i pokriven repeated-resize regresijom.
Provera praznih početnih strana dodatno je otkrila nelegalan početni tekstualni
kursorski cilj na atomu; sada se legalni tekstualni kursor bira nezavisno od
bookmark-a prazne strane. Prazna strana ne može da preimenuje nevidljivi tekst.

Novi testovi proveravaju
prelom na početku/sredini/kraju i u listi/citatu, odbijanje nelegalnog nested
split-a, native undo/redo, ID/paste/naziv, CRLF/emoji sidra, snapshot rollback,
stale-repository upise, sporu metadata potvrdu sa novijom pozicijom, promenu
vlasnika, nezavisnost text save-a, mešani ZIP backup/restore, readonly listu,
mobilne logičke parove, prazne strane i repeated-resize regresiju.

Testovi koriste stvarni PM state/view, Node/jsdom i izolovani fake IndexedDB.
Kontrolisane geometrijske vrednosti proveravaju računanje i odluke, ne stvarno
CSS prelamanje u browseru. Browser/headless/blackbox nije pokrenut. Puni suite
drugih aplikacionih modula nije deo ove provere.

## Mini plan za korisničku proveru

1. Osveži stranicu, otvori knjigu u Reading i panel **Stranice**. Proveri da
   gornji naslovi nisu vraćeni, da knjiga/kontrole staju na desktop ekran i da
   panel sa mnogo parova ne produžava stranicu.
2. Uredi duži tekst koji prelazi više parova. Prethodno/sledeće, izbor para i
   leve/desne strane moraju voditi na isti sadržaj. Proveri da nema unutrašnjeg
   skrola samog teksta i da običan klik/pisanje ne zatvara panel ili režim.
3. Postavi kursor na početak, sredinu i kraj paragrafa; probaj **Prelom stranice**
   i Ctrl/Cmd+Enter. Nastavi pisanje posle preloma. Undo/redo mora vratiti tačan
   tekst/formatiranje. Probaj dva uzastopna preloma i prazne početne strane.
4. Dodaj/izmeni/obriši **Naziv odeljka**. Proveri listu, undo/redo i reload.
   Promeni jezik dok polje ima nezavršeni unos: sadržaj i fokus treba da ostanu.
5. U Reading izaberi kasniji par, sačekaj da se sačuva mesto čitanja, pa reload
   i otvori knjigu. Ostaješ kod istog sadržaja. Više puta promeni širinu/zoom;
   mesto ne sme kliziti unazad. Proveri i font promene, dugačke reči i IME.
6. Na telefonu proveri jednu vidljivu stranu, stalne parove 1–2/3–4 u listi,
   prelaz levo/desno i nedostupnu poslednju desnu stranu ako je broj neparan.
7. Proveri Preuzmi tekst i Database Backup/restore u svojoj test bazi: sadržaj,
   formatiranje, nazivi i prelomi moraju ostati. Ako simuliraš metadata grešku,
   njen retry je zaseban; tekst i dalje mora normalno da se čuva.

## Rizici i status

Browser provera ostaje korisniku, posebno CSS kolone i uzastopni prazni prelomi,
caret na granici, native paste/IME, zoom i touch. Atom se ne umeće ako postojeća
nested struktura ne može bezbedno da se podeli; sadržaj tada ostaje nepromenjen.
Bookmark je best-effort: naglo zatvaranje procesa pre upisa može ostaviti ranije
mesto čitanja. To nije razlog za menjanje ili odbacivanje teksta. Izgubljeno node
sidro vraća prikaz na početak. Nema automatskog merge-a konfliktnog teksta.

**Faza 6: implementacija i code provere završene. Faza 7 nije započeta.** Ova
faza čeka korisnički browser/blackbox rezultat i odobrenje sledeće faze.

## Naknadna UI korekcija — 2026-11-18

Korisnik je prijavio da panel Stranice bljesne pri otvaranju, tražio užu traku
formatiranja i pomeranje knjige oko 50 px ulevo. Uzrok bljeska je potvrđen u
`refreshLayout()`: širina zatvorene knjige omogućavala je wide raspored i
automatski otvarala navigaciju; rast otvorene knjige vraćao je compact raspored
i zatvarao isti panel. Otvorenost više ne zavisi od geometrije. Panel se otvara
na klik, resize čuva eksplicitni izbor, a novo otvaranje knjige počinje zatvorenim
panelom. Ne dodaju se vizuelna odlaganja niti novi mount/render tokovi.

Traka formatiranja ima širinu sadržaja, 2 px razmake, 32 px ikonice i uža polja
fonta/veličine. Desktop knjiga ide do 50 px ulevo, ograničeno stvarnim slobodnim
prostorom da ne izađe iz workspace-a. Pozicije rail-a prate taj pomeraj; na
užim ekranima nema dodatnog pomeraja.

Izmenjeni fajlovi ove korekcije:

- `js/journal/services/journal-editor-shell.js`: eksplicitna otvorenost navigacije
  i računanje pomeraja/rail margina.
- `js/journal/prototype/book-prototype.css`: relativni pomeraj knjige.
- `js/journal/prototype/editor-shell.css`: širina trake i kompaktne kontrole.
- `js/journal/prototype/rich-editor.css`: odgovarajuća veličina color kontrole.
- `index.html`, `lazyLoader.js`: cache verzija `20261118-journal-layout-02`.
- `tests/journal/spread-ui.test.js`: regresija wide→compact pri otvaranju,
  eksplicitno otvoren/zatvoren panel, stabilan DOM i ograničen desktop pomeraj.
- `docs/JOURNAL_MULTIMEDIA_PHASE_6.md`: ovaj zapis i mini plan.

Provera: **28/28 relevantnih Node DOM testova prolazi** (`spread-ui` i
`book-persistence-ui`). Sintaksa shell/lazy-loader/test fajlova i scoped whitespace
provera prolaze. Browser/blackbox nije pokrenut; korisnička baza nije otvarana.
Faza 7 nije započeta.

Mini ručna provera: osveži stranicu i nekoliko puta otvori/zatvori knjigu — panel
Stranice ne sme bljesnuti. Otvori ga klikom pa promeni širinu prozora: eksplicitni
izbor treba da ostane. U Editor-u proveri kompaktnu traku, sve font/format komande
i položaj knjige ulevo; na uskom ekranu proveri da nema odsecanja sadržaja.

### Centriranje alatki i desni dropdown

Po dodatnom zahtevu korisnika, „+“ i font alatke su jedna flex grupa iznad
knjige. Centar i raspoloživa širina računaju se prema knjizi, uključujući njen
pomeraj ulevo. „+“ više ne prelazi u levi rail u wide rasporedu; sve vrste sadržaja
ostaju dostupne kroz njegov chooser. Dugme Stranice postavljeno je 8 px desno od
book stage-a, na istoj gornjoj koordinati. Panel počinje istom levom koordinatom
kao dugme i širi se udesno, do 220 px ili slobodnog prostora. Na uskom ekranu,
kada sa strane nema 128 px za dugme, ostaje kompaktni meni unutar workspace-a.
Ni otvorenost panela ni tekst ne zavise od ove geometrije.

Fajlovi ove izmene: `js/journal/services/journal-editor-shell.js`,
`js/journal/prototype/editor-shell.css`, `index.html`, `lazyLoader.js`,
`tests/journal/spread-ui.test.js` i ovaj izveštaj. Cache je `journal-layout-03`.
**28/28 relevantnih Node DOM provera prolazi**, uz sintaksne provere. Browser
nije pokrenut. Ručno: osveži stranicu, izaberi Uredi i proveri da je cela grupa
„+“/font alatke centrirana prema knjizi. Otvori Stranice i proveri desni gornji
položaj, otvaranje panela udesno i raspored posle promene širine prozora.

Naknadno, na korisnikov zahtev: desktop dugme/panel Stranice pomereni su **50 px
dole i 50 px ulevo** prema prethodnom položaju. Panel je proširen sa 220 na do
**360 px**, raste udesno od iste leve tačke i može koristiti slobodni viewport
prostor desno od workspace-a. Širina se smanjuje ako nema dovoljno prostora.
Mobilni kompaktni prikaz ostaje unutar ekrana. Cache: `journal-layout-04`.
Izmenjeni: `js/journal/services/journal-editor-shell.js`,
`js/journal/prototype/editor-shell.css`, `tests/journal/spread-ui.test.js`,
`index.html`, `lazyLoader.js` i ovaj izveštaj. **12/12 spread UI Node testova
prolazi**, uz provere koordinata i nove širine; browser nije pokrenut.
Mini provera: osveži, otvori Stranice i proveri niži/levlji položaj dugmeta i
širi panel koji izlazi udesno; suzi prozor i proveri dostupnost kontrola.

Sledeća sitna korekcija (`journal-layout-05`): **dugme ostaje nepomerano**;
samo otvoreni desktop panel pomeren je 20 px udesno i sužen za 20 px (maksimum
340 px). Uži raspoloživi panel takođe gubi tačno 20 px. Izmenjeni fajlovi:
`js/journal/services/journal-editor-shell.js`, `js/journal/prototype/editor-shell.css`,
`tests/journal/spread-ui.test.js`, `index.html`, `lazyLoader.js` i ovaj izveštaj.
**12/12 spread UI Node testova prolazi**, uključujući odvojene koordinate dugmeta
i panela. Ručna provera: osveži i otvori Stranice; dugme mora ostati gde je bilo,
a panel biti 20 px desnije i uži. Browser/blackbox ostaje korisniku.

Zatim je ceo sadržaj Dnevnika na desktopu pomeren **150 px ulevo** jednim
relativnim pomerajem `#journalView`: knjiga, alatke, dropdown, status i donje
kontrole pomeraju se zajedno. Levi navbar je izvan tog elementa i ostaje na
mestu. Mobilni raspored do 760 px nije pomeren. Izmenjeni fajlovi:
`js/journal/prototype/book-prototype.css`, `index.html` (CSS cache
`journal-layout-06`) i ovaj izveštaj. Scoped whitespace provera prolazi; za ovu
CSS korekciju nisu dodavani/pokretani testovi niti browser. Mini provera:
osveži Dnevnik na desktopu, proveri zajednički pomeraj svih kontrola i da navbar
ostaje na svom mestu; otvori Stranice i proveri pristup svim kontrolama.

Korisnik je zatim tražio vraćanje 50 px: `#journalView` sada ima `left: -100px`
umesto `-150px`, odnosno ceo desktop sadržaj vraćen je 50 px udesno. Navbar i
mobilni raspored ostaju isti. Izmenjeni: `js/journal/prototype/book-prototype.css`,
`index.html` (CSS cache `journal-layout-07`) i ovaj izveštaj. Mini provera:
osveži Dnevnik i proveri novi položaj; dodatni testovi za sitan CSS pomeraj nisu
pokretani.
