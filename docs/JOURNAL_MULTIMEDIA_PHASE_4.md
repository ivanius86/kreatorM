# Multimedia Journal — Faza 4: editor layout i paneli

Datum: 2026-11-17, Europe/Malta.

## Odobrenje i plan pre implementacije

Korisnik je potvrdio uspešne provere Faze 3 i odobrio sledeću fazu.
Ova faza uvodi editor shell oko postojeće knjige, bez funkcionalnosti kasnijih
faza. Phase 4 master prompta izričito dozvoljava da alatke budu disabled kada
njihova funkcija dolazi kasnije; stanje mora biti jasno u interfejsu.

1. Izdvojiti mali lokalni editor-shell modul. Postojeća knjiga, tekstualni
   čvorovi, režimi, animacija i save session ostaju vlasnici svojih odgovornosti.
2. Dodati levu creation traku, gornju formatting traku i desni navigation panel
   sa semantičkim identitetima i SR/EN kopijom.
3. Napraviti funkcionalni + izbor i kontekstualni popover sa zatvaranjem,
   tastaturom i bezbednim fokusom. Buduće insert/format komande ne smeju menjati
   dokument niti izgledati kao dostupne funkcije.
4. Desno prikazati samo stvarni postojeći spread 1–2. Ne izmišljati nove strane,
   naslove, datume ili oznake. Paginacija pripada Fazi 6.
5. Obezbediti kompaktni raspored na manjim ekranima. Otvaranje panela i promena
   Reading/Editor režima ne smeju suziti, pomeriti ili ponovo kreirati knjigu.
6. Shell mora poštovati terminalne text-input događaje, pending save/exit i
   zatvaranje/deaktivaciju. Save ili promena jezika ne resetuju otvoreni meni.
7. Pokrenuti potrebne testove koda. Browser, geometriju, touch i blackbox
   proverava korisnik prema mini planu nakon predaje.

## Granice i rizici

Nema rich texta, novih spread-ova, upload-a, drag/resize, library UI-ja, AI-ja,
promene baze, novih zavisnosti ili globalnog redizajna. Sačuvani tekst se ne
migrira. Native textarea adapter i postojeći autosave ostaju.

Glavni rizici su panel preko pisanog sadržaja na uskom ekranu, pomeranje knjige
pri promeni režima, Esc propagacija, krađa fokusa i reset aktivnog menija pri
save/lang update-u. Proveravaju se state/event ugovori u kodu, a stvarna
geometrija i ponašanje browser fokusa ostaju korisnička provera.

## Arhitektonski ugovor

Shell je lokalni sloj prikaza i menija, a ne novi editor ili repozitorijum.
Dobija stanje režima i postojeći callback za izbor strane; ne pristupa store-ovima
i ne generiše nove dokumente, paragrafe ili media reference.

Stalno rezervisan prostor za kompaktne kontrole nezavisan je od Reading/Editor
režima. Bočne trake ne uvode grid kolone koje bi suzile knjigu. Na manjim
ekranima kontekst se otvara u dostupnom prostoru izvan pisane oblasti. Eventualno
pomeranje viewporta radi prikaza menija dozvoljeno je samo nakon izričitog
otvaranja; save, jezik i pisanje ne smeju izazvati takav scroll.

Sadržaj i izbor u otvorenom meniju treba da prežive save/language update.
Pending exit, izlazak iz Editor-a, zatvaranje knjige i deactivation zatvaraju
meni bez vraćanja fokusa na tada skrivenu kontrolu. Escape unutar aktivnog
menija završava samo taj kontekst; ne prosleđuje se kao izlazak iz uređivanja
ili zatvaranje knjige. Text-editing događaji ostaju terminalni.

Koriste se postojeća tri PNG-a, `JournalBookAnimation`, scoped Journal CSS,
`JournalViewState`, `JournalSession` i SR/EN sistem. Nema novih raster slika,
spoljašnjeg UI framework-a ili zajedničkog theme sistema.

## Mini test plan za korisnika

Planirana razlika između funkcionalnih i budućih kontrola:

| Oblast | Funkcionalno u ovoj fazi | Još nedostupno |
| --- | --- | --- |
| Kreiranje | + chooser, izbor konteksta alatke, prikaz objašnjenja i zatvaranje | Umetanje naslova, slike, audio/video, simbola, citata, crteža i priloga |
| Formatiranje | Prikaz gornje trake i opisa dostupnosti; kompaktni horizontalni pristup kontrolama | Font, veličina, bold/italic/underline, alignment, liste, boja i zajednički rich-text undo/redo |
| Navigacija | Stvarni spread 1–2 i izbor postojećih strana | Novi spread-ovi, previous/next između njih, search, datumi i oznake |

Disabled toolbar undo/redo ne ukida postojeći native textarea undo niti
postojeće poništavanje prenosa leve strane na desnu u Editor režimu.

1. Otvori knjigu u Reading: creation/format/nav editor kontrole nisu prikazane.
   Izaberi Uredi i proveri tri oblasti, uz isti položaj i veličinu knjige.
2. Otvori + i jednu alatku. Proveri naslov, poruku o nedostupnoj budućoj
   funkciji, zatvaranje dugmetom, Escape i klik izvan menija.
3. Klikni i piši u knjizi dok proveravaš meni: fokus i tekst ostaju stabilni,
   roditeljske akcije se ne aktiviraju. Posle Sačuvano proveri reload.
4. Promeni SR/EN i proveri nazive, tooltip-ove, oznake dostupnosti i otvoreni
   kontekst. Formatiranje i upload u ovoj fazi ne treba da menjaju sadržaj.
5. Proveri desni panel: samo stvarni par 1–2, bez demo naslova ili novih strana.
6. Na manjem prozoru/telefonu proveri pristup alatkama i navigaciji, odsustvo
   horizontalnog overflow-a i preklapanja sa poljem za pisanje. Izlazak iz
   uređivanja i trenutno zatvaranje treba da sakriju editor kontrole/menije.

## Završena implementacija i arhitektura

`JournalEditorShell` je izdvojen u `js/journal/services/journal-editor-shell.js`.
Statički markup se kreira jednom pri mount-u. Shell menja postojeće tekstove,
atribute, dostupnost i stanje menija, bez zamene knjige ili textarea elemenata.
Komunikacija sa prototipom ograničena je na režim, jezik, aktivaciju/deaktivaciju
i izbor postojeće strane. Nema direktnog poziva repository/session upisa iz shell-a.

`editor-shell.css` je lokalno ograničen na `#journalBookPrototype`. Workspace
ima stalan gornji prostor od 64 px u svim režimima. Gornja formatting traka
koristi horizontalni overflow unutar svoje oblasti; ne širi celu stranicu.
Left rail je širok 64 px, a desna navigacija 128 px kada stvarno postoji
dovoljna bočna margina. Uslov je workspace najmanje 1100 px i slobodna margina
sa svake strane najmanje 152 px, uz praćenje dimenzija preko ResizeObserver-a.
Brojevi su layout pragovi, ne identitet ili veličina sačuvanog sadržaja.

Kada prostora nema dovoljno, ostaju kompaktni + i navigation dugme. Njihov
kontekst se prikazuje ispod knjige i postojećeg mobilnog writing regiona, pre
save/exit kontrola. Otvaranje eksplicitno otkriva taj panel scrollIntoView-om;
save i jezik to ne rade. To je nameran kompromis ove osnovne responsive faze,
za proveru u stvarnom prikazu. Bez ResizeObserver-a koristi se kompaktni raspored.

Na širokom ekranu kontekst je u bočnom prostoru, sa položajem vezanim za
izmerenu marginu. Ni novi CSS ni shell ne menjaju dimenzije postojećeg stage-a
ili stranica. Prototipski mobilni raspored sa tekstom ispod slike ostaje.

Left tool triggeri otvaraju kontekst, a Insert ostaje disabled uz objašnjenje.
Gornja traka vidljivo kaže „Još nije dostupno“, ima disabled kontrole i prevedene
pristupačne nazive/tooltip-ove. Font/size su placeholder-i, ne izmišljene aktivne
format vrednosti. Desno nema demo naslova ili drugih nepostojećih spread-ova.

Menu Escape se obrađuje pre parent shortcut-a i prekida propagaciju. Povratni
fokus iz + → tool konteksta vezan je za vidljivi + trigger. Klik izvan menija
zatvara ga bez krađe fokusa; text-editing događaji se izuzimaju. Dokument
pointerdown listener postoji samo dok otvoreni kontekst to zahteva i uklanja
se pri zatvaranju/deaktivaciji. Save/language update čuva aktivni tool kontekst.

Pending exit i izlazak iz Editor-a sakrivaju shell. Ako save blokira navigaciju,
shell se ponovo aktivira u ostavljenom Editor-u, uz postojeći nacrt i poruku
greške. Uspešna deactivation ostaje suspendovana do naredne aktivacije modula.
Instant close, opening blur, enlargement i tri postojeće PNG slike nisu menjani.

## Izmenjeni fajlovi i razlozi

| Fajl | Razlog |
| --- | --- |
| `js/journal/services/journal-editor-shell.js` | Novi lokalni shell, static markup, alati, navigacija, popover, focus i responsive stanje. |
| `js/journal/prototype/editor-shell.css` | Novi scoped layout, stalan header prostor, wide rails i kompaktni paneli. |
| `js/journal/prototype/book-prototype.js` | Minimalna shell integracija u mount, mode/language/page/lifecycle i zaštita neuspelog izlaska. |
| `js/i18n/journal-book-prototype.js` | SR/EN nazivi, tooltip-ovi i objašnjenja još nedostupnih funkcija. |
| `lazyLoader.js` | Redosled novog modula i osvežen Journal asset version. |
| `index.html` | Novi lokalni stylesheet i osvežena verzija lazy loader-a. |
| `tests/journal/editor-shell-test-helpers.js` | Novi Node DOM boundary za stvarni statički shell markup; nije browser niti layout engine. |
| `tests/journal/book-persistence-ui.test.js` | Shell integracija u postojeće provere i sedam novih regression scenarija. |
| `tests/journal/browser-check.js` | Nova očekivanja za editor shell i nepromenjenu geometriju; skripta nije pokrenuta. |
| `docs/JOURNAL_MULTIMEDIA_PHASE_4.md` | Plan, arhitektura, rezultati, ograničenja i ručni mini plan. |
| `docs/JOURNAL_BOOK_PROTOTYPE.md` | Aktuelni opis ponašanja i testova. |
| `docs/JOURNAL_MULTIMEDIA_PHASE_3.md` | Zabeležena korisnička potvrda uspešne provere prethodne faze. |

Ostale lokalne Nutrition/storage izmene nisu poništene ili menjane u ovoj fazi.
Nema Git commit-a ili push-a, novih paketa, promene baze ili migracije podataka.

## Testovi i stvarna verifikacija

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

Rezultat: **137/137 PASS** — 43 Journal, 81 storage i 13 shell/event testova.
Journal ima 8 animacionih, 8 session, 7 view-state i 20 UI/lifecycle testova.
Sintaksa sedam novih/izmenjenih JS fajlova: **7/7 PASS**. Lint/build zadaci nisu
definisani u package.json. Završni diff whitespace check prolazi.

Novih sedam scenarija pokriva:

1. Shell vidljiv samo u Editor-u, disabled format komande, jedan stvarni spread
   i izbor strane bez revision/storage promene.
2. Compact + → tool → Escape/close vraća fokus vidljivom + i zadržava Editor.
3. Pisanje, autosave i SR/EN čuvaju tool kontekst, DOM identitet, fokus i selekciju;
   ne izazivaju dodatni reveal/scroll.
4. Spoljašnji inertni klik zatvara kontekst bez krađe fokusa i storage upisa.
5. Pending exit, deactivation i close čiste kontekst/listener-e; activation
   vraća postojeću session, a background language update je ne reaktivira.
6. Izmerene margine biraju wide rails; compact resize zatvara kontekst bez
   zamene book DOM-a ili rAF animacije.
7. Bez size observer-a kompaktna navigacija ostaje upotrebljiva.

Postojeći failure-navigation test dodatno potvrđuje ponovno prikazivanje
editor kontrola kada neuspešan save blokira odlazak sa Journal-a. Raniji testovi
za čuvanje teksta, reload test baze, revision konflikt, backup/restore i režime
i dalje prolaze. Testovi koriste Node, VM/DOM doubles i izolovani fake-indexeddb;
korisnička baza nije otvarana.

Browser/headless/blackbox provere nisu pokrenute. Ažuriranje browser skripte
ne predstavlja izvršenu proveru. Stvarna geometrija, hover, touch, skrol i
browser fokus ostaju korisniku. Nije pokrenut puni aplikacioni test suite.

## Poznata ograničenja i sledeća faza

Ostaju dve plain-text strane. Alatke za stvarno umetanje, formatiranje, media,
novi spread-ovi, search, datumi i oznake još nisu implementirani. Disabled
toolbar undo/redo nije zajednički command history; postojeći native textarea
undo i transfer undo ostaju. Kompaktni kontekst ispod knjige zahteva korisničku
proveru praktičnosti pre kasnijeg UI poliranja. Sačuvani dokument se ne menja
samim otvaranjem menija ili izborom strane.

Sledeća je **Faza 5 — Rich-Text Writing**: prirodni paragrafi, naslovi,
formatiranje, liste, fontovi i stabilni undo/redo povezani sa dokumentom i
čuvanjem. Nije započeta. Njena integracija mora zadržati postojeći sadržaj i
jasno zameniti privremeni textarea/prototype adapter bez gubitka teksta.

Završni status Faze 4: **PASS za code provere; korisničko browser/blackbox
prihvatanje na čekanju**. Naredna faza čeka korisničku proveru i odobrenje.

Naknadna korisnička potvrda: „ok testovi uspesni nastavi sa sledecom fazom“.
Korisnik je potvrdio svoje provere Faze 4 i odobrio Fazu 5. Codex nije pokretao
browser/blackbox testove umesto korisnika.
