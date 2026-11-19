# Multimedia Journal — Faza 1: audit i arhitektonski plan

Datum: 2026-11-17, Europe/Malta.

**Istorijski izveštaj:** ovaj dokument opisuje stanje pri završetku Faze 1.
Korisnik je potom odobrio Fazu 2 i dodatno zatražio trajno čuvanje sadašnjeg
teksta pri reload-u i trenutno zatvaranje knjige. Time je ranija API-only
granica Faze 2 proširena malim autosave povezivanjem postojećih polja.
Aktuelni rezultat i ručni plan su u [izveštaju Faze 2](JOURNAL_MULTIMEDIA_PHASE_2.md).
Navodi ispod o RAM-only tekstu i čekanju Faze 2 ostaju zapis prethodnog stanja.

## Završena faza i granice rada

Faza 1 — Project Audit and Architecture Plan. Pročitan je ceo dostavljeni
master prompt od 14 faza. Faza 2 nije započeta. Nisu instalirane zavisnosti,
menjana šema baze, otvarani korisnički podaci niti menjani postojeći asset-i.

Izuzetak od analize je dodatna izričita korisnička instrukcija tokom audita:
ukloniti „Prethodni prikaz dnevnika“. Uklonjeni su samo taj stari formular,
demonstracione beleške, pripadajući prevodni pozivi, lokalni stilovi i lookup
njegovog naslova. Knjiga, animacija i prototipski tekstualni editor ostaju.
To nije implementacija neke naredne faze master prompta.

Dogovor o proveri važi za sve naredne faze: Codex izvršava potrebne testove
koda; korisnik izvodi browser/blackbox, fizičke i vizuelne provere. Postojeći
`test:journal:browser` ostaje u repozitorijumu, ali nije pokretan u ovom radu.
Rezultat unit testa ili matematičkog testa koordinata nije dokaz ispravne
geometrije u stvarnom browseru. Posle svake faze sledi izveštaj, mali ručni
plan i zaustavljanje pre sledeće faze.

## Sažetak nalaza

Postojeća vizuelna osnova je upotrebljiva: tri slike knjige, brzo reverzibilno
otvaranje, zamućen međukadar, stvarna HTML polja preko pergamenta i SR/EN.
Postojeći Dnevnik nema trajni dokument, Journal repozitorijum, journalId,
reading/editor režime, bogati tekst, proizvoljan broj stranica ili multimediju.

Najbezbedniji put je očuvati prikaz knjige i animacioni kontroler, a podatke,
režime, editor i paginaciju dodavati kao odvojene odgovornosti. Broj vidljive
strane ne sme određivati identitet sačuvanog sadržaja. IndexedDB i postojeći
backup mehanizam treba proširiti, bez nove baze i bez izmišljene legacy
migracije Dnevnika. Ne praviti biblioteku knjiga u interfejsu.

## Trenutno stanje i dokazi u kodu

| Oblast | Trenutno stanje / izvor |
| --- | --- |
| Ulaz u modul | `index.html`: `journalView` i `journalBookPrototype`; `script.js`: `setView`, `renderActiveViewLanguage` i deactivation poziv. |
| Učitavanje | `lazyLoader.js`: Journal feature učitava prevode, animaciju i prototip; nema posebnog Journal repozitorijuma u `feature-hydration.js`. |
| Prikaz i stanje | `js/journal/prototype/book-prototype.js`: jedan zatvoren/otvoren prototip, dva textarea elementa i lokalne promenljive. Otvorena knjiga odmah dozvoljava pisanje. |
| Animacija | `book-animation.js`: rAF, promena smera, jedan aktivan loop, cancel, reduced motion, loader/decode i fallback. Prototip koristi 240 ms i pragove 0.42/0.58. |
| Slike koje se koriste | `assets/journal/book-prototype/knjigice/closed.png`, `half-open.png`, `open.png`; reference su u `book-prototype.js:4–5`. |
| Sačuvani stari resursi | Dva originalna PNG-a, 24 WebP kadra i README u `assets/journal/book-prototype/`; ne koriste se za aktuelni playback i neće biti obrisani/preimenovani. |
| Pergament | Već je deo otvorene slike; interaktivni sadržaj je zaseban HTML sloj. |
| Pozadina i stil | `style.css`: postojeći `icons/natura.png`, boje i font promenljive; Journal ima lokalni CSS. Nema potrebe uvoditi globalni theme sistem. |
| Pisanje | `book-prototype.js:29–68`: meri levu stranu, prenosi višak na desnu, čuva reči/grapheme i pomera kursor. To je prototipski prikaz, ne kanonski dokument. |
| Istorija | Jedan neposredan undo prenosa plus native textarea ponašanje; nema objedinjene rich-text/object undo/redo istorije. |
| Čuvanje | `textSnapshot`, vrednosti textarea i `beforeunload` su samo memorija otvorene stranice. `.txt` download ne predstavlja backup Journal domena. |
| Baza | `js/data/database/schema-v1.js`: `kreatorm_app_db`, 13 store-ova, structuralVersion 1/dataVersion 1; nema Journal store-a. |
| Mediji | Postoji zajednički `media` store i Blob/binary backup. Upload helper je vezan za Nutrition slike, nije spreman za opšti audio/video Journal upload. |
| Testovi | Node test runner, `fake-indexeddb`, VM/DOM doubles; Journal ima 8 testova animacije i odvojenu browser skriptu. Nema Journal persistence/rich-text/multimedia testova. |

Repozitorijum već sadrži lokalne Nutrition/storage izmene. One nisu deo ove
faze i ne treba ih obuhvatiti Journal refaktorom ili poništavati.

## Šta se ponovo koristi, a šta se menja kasnije

Zadržati postojeće slike, zlatne ornamente, pergament, pozadinu, dozvoljene
lokalne stilove, `JournalBookAnimation`, lazy registraciju i SR/EN provider.
Početni „Počni ovde“, odsustvo pisanog okvira i prirodno pisanje ostaju
polazno UX ponašanje. Uklanjanje starog formulara ne vraćati kroz novi UI.

Postojeće `MentorUIEvents` zaštite preneti i na budući `contenteditable`.
Input/select/textarea/contenteditable i kontrole audio/video plejera ne smeju
pokretati izbor roditeljskog panela, drag, navigaciju ili njegovo ponovno
iscrtavanje. Koristiti semantičke ID/data-action/data-panel selektore.

`book-prototype.js` sada objedinjuje asset loading, crtanje, tekst, prenos,
izvoz i događaje. Naredne faze izdvajaju samo delove potrebne tadašnjoj
funkciji; ne praviti veliki pripremni refaktor u Fazi 2. Dva textarea ostaju
privremeni kompatibilni prikaz dok novi editor ne prođe svoje provere.

## Predložena modularna struktura

Ovo su granice odgovornosti, ne zahtev da odmah nastane po jedan fajl/klasa
za svaku stavku.

| Deo | Odgovornost |
| --- | --- |
| JournalRepository | Učitavanje i transakcioni upis metadata/dokumenta po eksplicitnom journalId, validacija, revizije i izolacija. |
| Library/ActiveJournal service | Idempotentni default journal, aktivni ID/session, učitavanje i bezbedno menjanje dnevnika; nema library UI-ja. |
| CoverConfig | Postojeće asset reference, proporcije i logičke oblasti za pisanje; prezentacija ne upravlja upisima. |
| Session/view-state | Closed/Reading/Editor režimi, aktivni anchor i životni ciklus editora; odvojeno od animacije. |
| EditorAdapter + commands/history | Prirodno pisanje, selekcija, dozvoljeno formatiranje, jedinstvena istorija promena i mapiranje anchor-a. |
| Layout/pagination | Iz dokumenta i layout pravila izvodi strane, spread-ove i anchor mapu; ne prepisuje originalni tekst. |
| Media service | Validacija tipa/veličine, Blob reference, preview URL životni ciklus i atomsko povezivanje sa dokumentom. |
| Object interaction | Pointer drag/resize, ograničenja i logical coordinates; jedna potvrđena istorijska operacija po završenom gestu. |
| Book view/toolbars | Postojeća grafika i HTML/Canvas slojevi; šalju komande, ne upisuju direktno bazu. |

```mermaid
flowchart LR
  Route[Postojeća navigacija] --> Session[Active journal i view state]
  Session --> Book[Postojeća knjiga i animacija]
  Session --> Editor[Editor adapter i komande]
  Editor --> Document[Kanonski dokument i istorija]
  Document --> Layout[Izvedene strane i anchor mapa]
  Layout --> Book
  Document --> Repository[Journal repository i autosave]
  Repository --> DB[Postojeći IndexedDB]
  Media[Media service i reference] --> DB
  Media --> Document
```

### Režimi i geometrija

- Closed: korice i otvaranje; bez editor panela i drag/resize kontrola.
- Otvaranje: postojeći kontroler; po završetku prelazak u Reading.
- Reading: samo čitanje i navigacija; Uredi vodi u Editor.
- Editor: ista otvorena knjiga, dozvoljene editor kontrole i komande.
- Reading ↔ Editor ne poziva open/close animaciju i ne menja veličinu knjige.
- Izlazak iz editovanja rešava pending save; neuspeo upis ne sme obrisati nacrt
  ili prikazati lažno sačuvano stanje.

Zadržati `data-book-state="open"` za postojeći otvoreni prikaz u oba režima;
odvojeni `data-journal-mode` upravlja editor kontrolama. Postojeće uvećanje
pri otvaranju je odobreno ponašanje i može ostati. Bočni paneli ne smeju ga
ponovo smanjivati. Popover-i koriste raspoloživu pozadinu; na malim ekranima
paneli se sklapaju, a navigacija ostaje dostupna.

### Logički model podataka

Za Fazu 2 dovoljna su dva aditivna store-a:

| Store | Predlog indeksa i sadržaja |
| --- | --- |
| `journals` | `id,updatedAt,categoryId`: id, schemaVersion, title, opcioni description/categoryId, coverConfig, createdAt/updatedAt, mala settings/presentation polja. |
| `journalDocuments` | `id,&journalId,updatedAt`: jedan kanonski dokument po dnevniku, schemaVersion, revision, flow, positionedObjects, datumi. |
| Postojeći `media` | Kasnije Blob zapisi sa stabilnim mediaId i proverljivim journalId vlasništvom; ne ugraditi blob/base64/blob URL u dokument. |

`flow` je uređeni dokument sa stabilnim node ID-jevima, paragrafima, tekstom,
dozvoljenim marks/attributes i eksplicitnim page-break čvorovima. Paragraf
nastaje pisanjem i Enter-om; korisnik ne popunjava formular za tekstualni blok.
`positionedObjects` je odvojen od toka teksta, iako u početku može biti u
istom transakcionom dokumentu. Objekat sadrži ID, journalId, tip, mediaId,
anchor, layoutMode, rect, zIndex, locked i aspectRatioLocked.

Anchor koristi stabilni nodeId/offset/affinity, uz mapiranje kroz uređivanje.
Page number nije trajni ID. Ako se anchor čvor obriše, operacija mora vezati
objekat za određenu preživelu granicu ili ga učiniti dostupnim za oporavak;
ne sme ga tiho izgubiti. Oznake/title i poslednja lokacija čitanja vezuju se
za anchor. Broj strane i spread indeks su izvedeni podaci.

Slobodni objekti koriste logičke koordinate stranice i ograničen rect.
Promena veličine knjige menja samo projekciju logical↔screen. Resize/drag
ne čuvaju clientX/clientY niti geometriju dobijenu iz položaja panela.

U Fazi 2 se ne prave prazni objekti ni medijski upload. Validator može
proveriti ugovor i test roundtrip-a bez proizvodnog demo sadržaja. Editor
dobija aktivni journalId; konstanta default ID-a pripada inicijalizaciji,
ne svakom upitu ili fizičkoj slici. Default je stvaran prazan korisnički
dnevnik sa postojećim cover-om, ne primer izmišljenih iskustava.

### Izbor editora

Dva textarea ne mogu pružiti traženi rich text. Ručni `contenteditable`
bi zahtevao sopstveno rešavanje selection/IME/history/paste problema i zato
ga ne preporučujem kao dugoročnu osnovu.

| Kandidat | Procena za ovaj projekat |
| --- | --- |
| Tiptap Core / ProseMirror | Preporučeni kandidat za Fazu 5: vanilla integracija, model/komande/extensions; vizuelni UI i pergament ostaju naši. Potrebna je ograničena integracija modula u sadašnje klasične skripte. |
| Lexical | Moguća alternativa bez React-a; sopstveni model i adapter; nije neophodno uvoditi drugi editor ako prvi prođe proveru. |
| Dva nezavisna rich-text editora, po jedan na strani | Ne preporučuje se: dve istorije i fragmentisan sadržaj bi otežali zajednički dokument i paginaciju. |

Dokumentacija potvrđuje vanilla pristup za [Tiptap](https://tiptap.dev/docs/editor/getting-started/install/vanilla-javascript)
i framework-agnostic jezgro za [Lexical](https://lexical.dev/docs/intro).
Preporuka izbora je arhitektonska procena; integracija sa našom paginacijom
nije dokazana tim dokumentima.

Sada se ništa ne instalira. Pre dodavanja zavisnosti u Fazi 5 treba zaključati
pakete/verzije/licencu, lokalno offline učitavanje i mali Journal-only bundle,
bez migracije ostatka aplikacije ili udaljenog CDN-a u putanji privatnog rada.
Ne uvoditi gotove cloud/AI servise ni bibliotekin generički izgled editora.

Jedan editor state/komandni kanal mora da obuhvati i rich text i promene
pozicioniranih objekata. Adapter pre Faze 7 određuje kako se oba tipa izmena
serijalizuju i uključuju u istu undo/redo istoriju. Samo čuvanje objekata u
zasebnom nizu ne daje automatski zajedničku istoriju.

### Paginacija i dug tekst

Sadašnji levi→desni prenos ostaje prototipska kompatibilnost, ne temelj
novog modela. Nema nastavka sa desne na sledeći spread. CSS `overflow:hidden`
može sakriti deo predugačke desne strane, iako vrednost još postoji u RAM-u.
To je potvrđen rizik iz koda; nije browser nalaz iz ove faze.

Novi layout izvodi page slices iz kanonskog dokumenta pri promeni sadržaja,
fonta, mera pergamenta ili medija. Ne sme prepisivati flow niti formatiranje.
Cache paginacije je obnovljiv, a selection/čitanje se vraćaju preko anchor-a.
Manual break je autorski čvor; običan vizuelni prelom nije novi zapis.

Faza 5 mora već obezbediti dug tekst bez gubitka i ugovor za layout/selection;
Faza 6 završava automatski raspored, spread navigaciju i njihovu postojanost.
Ako bez tog dela nije moguće omogućiti dostupan nastavak pisanja, Faza 5 se
ne proglašava gotovom sakrivanjem overflow-a: prijaviti PARTIAL i predložiti
tačno ograničenu zavisnost pre promene redosleda. Trenutno se ne menja red
14 faza niti unapred implementiraju Faza 5/6.

### Čuvanje, kompatibilnost i mediji

- Reuse `MentorRepositoryContract`, `TransactionHelper`, durable-save obrazac,
  mutation freeze i cross-tab koordinaciju. Journal je novi native domen;
  ne kopirati legacy cutover markere za izvor koji ne postoji.
- Sačuvati neizmenjenu SchemaV1, dodati SchemaV2 i izbor aktuelne šeme.
  Aditivni upgrade mora sačuvati svih 13 postojećih store-ova.
- Backup trenutno zahteva tačan store set i verziju
  (`indexeddb-backup.service.js:582–590`). Stari v1 backup prvo proveriti po
  njegovoj šemi/checksum pravilima, zatim normalizovati u memoriji. Ne
  prihvatati proizvoljno nepotpune nove arhive kao prazne kolekcije.
- Restore je zamena cele baze uz postojeći pre-action backup. Vraćanje stare
  kopije ne predstavlja nevidljivo spajanje novih dnevnika. Reset lista u
  `indexeddb-admin.facade.js` mora eksplicitno obuhvatiti Journal store-ove.
- `save(journalId, document, expectedRevision)` proverava reviziju u istoj
  transakciji. Epoch sprečava stare tabove posle restore-a; sam ne rešava dva
  obična editovanja istog dokumenta. Ne koristiti replaceAll svih dnevnika.
- Autosave od trenutka stvarnog uređivanja: debounced commit, sveži snapshot,
  journalId/documentId/session token i serijski upisi. Starija potvrda ne sme
  prebaciti noviji nesačuvani tekst u status Saved.
- Baza mora potvrditi upis pre Saved. Pri grešci ostaju nacrt i poslednja
  trajna verzija; switching/mode exit rešavaju flush bez gubitka rada.
  `beforeunload` nije garancija završavanja asinhronog upisa.
- U prototipu nije pronađen trajni Journal izvor za automatsku migraciju.
  Ne uvoziti demonstracione beleške kao iskustva. Pri zameni živog editora
  prvo sačuvati tačne postojeće RAM vrednosti kao recovery capture; ne
  uništavati stari prikaz dok novi model ne potvrdi konverziju/upis. `.txt`
  kopije ostaju korisnikova mogućnost oporavka; ne izmišljati njihov import.
- Aktivan ID/history/selection nisu globalni zajednički nacrt za sve knjige.
  Zakašnjeli save ostaje vezan za originalni ID i ne prepisuje novootvorenu.
- `media` store i binary backup su upotrebljivi, ali `saveEntity` u
  `indexeddb-core.repositories.js:1215` poziva Nutrition image preparation.
  Journal audio/video ne slati kroz taj helper. Dodati mali Journal validator
  i preparer nad zajedničkim Blob storage-om u odgovarajućoj fazi.
- Proveravati vlasništvo pri svakom read/write/delete i povezivanju mediaId-a.
  Samo namespace/UUID ne sprečava mešanje dnevnika. Media + document reference
  dobijaju transakciju ili proverenu kompenzaciju pre UI potvrde uspeha.
- MIME/veličina/formati/greške kvote, Blob URL revoke i oporavak orphan fajlova
  deo su medijskih faza. Ne prikazivati nepoverljiv HTML/SVG/attachment kao
  izvršivi sadržaj. Nema slanja Journal teksta ili medija eksternim servisima.

### Tačna granica Faze 2 i prenosa postojećeg nacrta

Faza 2 isporučuje programski proverenu persistenciju metadata/dokumenta,
default i aktivni ID, migracionu/backup kompatibilnost i izolaciju kroz API.
Ne povezuje sadašnji textarea prototip sa autosave-om i ne prikazuje mu
status Saved. To je namerna granica te faze, a ne dokaz da je trenutni UI
nacrt postao trajan. Faze 3/4 mogu dodati režime i shell bez gubitka istih
postojećih polja. Njihov sadržaj do handoff-a ostaje jasno označen kao
prototipski RAM nacrt, bez uvođenja drugog trajnog izvora istine.

U Fazi 5, pre zamene prototipskog editora, handoff mora da uhvati i trajno
potvrdi oba originalna stringa, `leftRaw` i `rightRaw`, kao verzionisani
recovery capture vezan za journalId/session. Model može rezervisati jedno
opciono `recovery` polje uz dokument; ne treba novi store. Sačuvati tačne
fragmente i njihove granice pre konverzije; ne pretpostavljati da su sadašnji
vizuelni prelomi autorski page-break čvorovi. Posle validirane konverzije
kanonski flow je jedini izvor sadržaja, a capture je kopija za oporavak.
Ako već postoji drugi neprazan dokument, ne prepisivati ga automatski ovim
capture-om. Neuspeo capture/upis blokira zamenu aktivnog editora.

Ovo je moguće samo nad nacrtom koji još postoji u istom otvorenom dokumentu.
Novi kod ne može vratiti RAM stare verzije nakon običnog reload-a/zatvaranja.
Zato pre osvežavanja radi preuzimanja izmena korisnik prvo pravi `.txt` kopiju.
Autosave novog editora i ovaj handoff ulaze u proveru Faze 5, ne čekaju Fazu 12.

## Zavisnosti i svih 14 faza

Osnovni sled: identity/model → repository/upgrade/backup → modes → shell →
editor/history → derived pagination → element commands → media → positioning.
Faza 12 učvršćuje već uvedenu persistenciju; nije njena prva implementacija.
U svakoj fazi se proveravaju ugovori koji tada postaju aktivni.

| Faza | Obim i code gate za Codex | Mini blackbox plan za korisnika, kada ta faza bude odobrena/završena |
| --- | --- | --- |
| 1. Audit i plan | Ovaj dokument, postojeći relevantni unit testovi i sintaksa; bez novih funkcija osim posebno odobrenog uklanjanja starog prikaza. | Potvrditi da je ostala knjiga i da stari formular više nije vidljiv. |
| 2. Library foundation | Model, 2 native store-a, default/active ID, ownership, transakcije, revizije, upgrade i kompatibilnost backup-a. Programski dokaz dva izolovana dnevnika. | Otvoriti postojeći default; proveriti da stari drugi moduli rade i da izgled knjige ostaje isti. Samo test podaci za import/restore. |
| 3. View state | Closed/Reading/Editor state machine, Edit/exit, lifecycle i save guard. Testirati da Read↔Edit ne poziva otvaranje ponovo. | Otvoriti→čitati→Uredi→nazad; proveriti odsustvo editor kontrola u čitanju i stabilnu knjigu. |
| 4. Layout/paneli | Levi/top/desni shell, popover state, SR/EN i keyboard kontrole. Nezavršeni alati jasno disabled. | Otvoriti panele na desktopu i malom ekranu; knjiga ne skače, kontrole ne prekrivaju pisanje. |
| 5. Rich text | Editor adapter, paragraphs/marks/lists/selection/history, serialization i save; sanitize paste; anchor mapping. Dokaz očuvanja dugog teksta; ne skrivati problem overflow-a. | Enter/Shift+Enter, selekcija, bold/list/font, undo/redo; sačuvati i ponovo otvoriti; proveriti početak i kraj dugog unosa. |
| 6. Spread sistem | Izvedene strane, 1–2/3–4, anchor mapa, previous/next, manual break, titles i kompaktna pretraga. Code testovi determinističkog layout plana, granica i celovitosti sadržaja. | Napuniti preko dve strane, ići napred/nazad, menjati font i prozor; uporediti sav tekst i lokaciju čitanja. |
| 7. Element architecture | Registry/commands, ID, selection, delete/duplicate i ownership; sve promene kroz zajedničku istoriju. | Umetnuti preko +, izabrati/duplirati/obrisati i undo; bez zahteva da se svaki pasus ručno dodaje. |
| 8. Slike/simboli | Lokalni import, caption, refs/Blob, MIME/size i atomic reference testovi. | Dodati sliku i simbol, caption, ponovo otvoriti; probati nepodržan fajl. |
| 9. Audio/video | Recording/import/playback metadata, adapter greške, permission/unsupported state i cleanup testovi. | Lično dozvoliti/odbiti mikrofon, snimiti, uvesti audio/video, pustiti i ponovo otvoriti. |
| 10. Drag/resize | Normalizacija i clamp, uglovi, aspect ratio, zaključavanje i undo transakcije; kodeks playback controls nisu drag targeti. | Pomeriti i menjati veličinu do granica, promeniti skalu, probati touch; playback ne pomera objekat. |
| 11. Creative tools | Layer/lock/align, drawing model, attachments i history/ref integrity. Napredni wrap samo ako je pouzdan. | Crtati, zaključati, pomeriti sloj, priložiti fajl; undo/redo i reopening. |
| 12. Persistence/recovery | Integrisani autosave, recovery, pun media backup, restore/rollback, quota i multi-journal izolacija. | Na test kopiji zatvoriti/otvoriti browser i vratiti backup; uporediti sadržaj, medije, format i pozicije. |
| 13. Polish | Ograničeni UI/a11y/performance testovi i regresije event guards; bez novog globalnog theme sistema. | Desktop/mobile, keyboard, popover-i, reduced motion i čitljivost; proveriti da tekst ne gubi fokus. |
| 14. Integracija/QA | Ciljana i integraciona code regresija celog Journal ugovora, migracija i backup-a. Ispravke potvrđenih defekata. | Korisnik izvodi kompletan tok u sva tri režima; njegov rezultat ostaje uslov vizuelnog/blackbox prihvatanja. |

### Najmanji bezbedan sledeći korak: Faza 2

Planirani novi fajlovi: `js/data/database/schema-v2.js`, mali Journal model/
validator i native repository, active/default servis, ograničeni backup
schema-compatibility adapter i fokusirani testovi. Ne praviti svih 14 faza
foldera ili prazne implementacije budućih alata unapred.

Ograničene integracione izmene: database constructor/current schema,
`js/data/index.js`, feature hydration, IndexedDB backup/restore/admin i redosled
učitavanja skripti. Nutrition/Research business logika i njihovi izvori za
migraciju ostaju van opsega. Medijski upload, editor biblioteka i novi UI
paneli nisu Faza 2.

Faza 2 ne može biti PASS bez dokaza: v1→v2 bez promene starih zapisa;
idempotentni default; programski load/save dva nezavisna dnevnika;
odbijanje pogrešnog vlasnika i stale revision; neuspešan write ne gubi nacrt;
novi i stari backup roundtrip; odbijanje korupcije/nepoznate verzije pre upisa;
restore rollback/epoch; jasno ponašanje reseta; zakašnjeli save ne prelazi
u drugi dnevnik. Prazan repozitorijum ne sme prikrivati recovery grešku.

## Rizici i šta može da sačeka

| Rizik | Nivo | Odgovor / faza |
| --- | --- | --- |
| Trenutni tekst postoji samo u RAM-u | Visok | Ne nazivati prototip trajnim dnevnikom; zaštititi live draft pri preuzimanju novim editorom. |
| Tačan store set/verzija u backup validatoru | Visok | Faza 2 adapter i downgrade/unknown-version rejection; bez slabljenja checksum pravila. |
| Desna strana nema nastavak; skriven overflow | Visok | Kanonski dokument i proverena derived paginacija; dugi unos je uslov, ne vizuelni trik. |
| Dva tab-a prepišu isti dokument | Visok | Revision compare u transakciji, nacrt sačuvan na konfliktu; ne oslanjati se samo na epoch. |
| Dva nezavisna editora/istorije | Visok | Jedan dokument i zajednički command/history kanal pre multimedije. |
| Anchor nestane pri uređivanju | Visok | Mapiranje kroz transakcije i definisan recovery, pre pozicioniranja. |
| Image helper obradi audio/video | Visok | Journal-specific preparer i Blob putanja, uz postojeći media store. |
| Panela promene geometriju/caret | Srednji | Stabilna otvorena knjiga, lokalni overlay, bez parent rerender-a na fokus. |
| Nepoverljiv paste/attachment ili log privatnog teksta | Visok | Dozvoljena schema, sanitizacija i privatni error codes bez sadržaja. |

Može da sačeka: vidljiva biblioteka, izbor korica, category filtering UI,
cloud/AI/collaboration, posebna baza, CRDT, univerzalni theme sistem, zaseban
object store, permanent layout cache i napredni text wrapping. Ranija ideja
emocija/refleksija nije razlog da se samoinicijativno proširuje ovaj roadmap.

## Izvršene provere i poznate granice

Pokrenut source-based Node baseline, bez browsera i bez korisničke baze:

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/book-animation.test.js tests/storage/indexeddb-infrastructure.test.js tests/storage/phase1-data-layer.test.js
```

Rezultat: **15/15 PASS** — 8 animacija/loader, 2 IndexedDB infrastruktura,
5 data-layer ugovora. IndexedDB testovi koriste `fake-indexeddb`; njihove
blocked/versionchange poruke su deo test scenarija, ne pristup browser bazi.

Provere sintakse: `book-animation.js`, `book-prototype.js`,
`journal-book-prototype.js`, `lazyLoader.js`, `script.js`: **5/5 PASS**.
Lint/build zadaci nisu definisani u `package.json`; nisu izmišljeni ni dodati.
Nije pokrenut puni test suite niti stari browser/end-to-end test.

Posle odobrenog uklanjanja starog prikaza izvršeno je i:

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/mentor/floating-chat.test.js
```

Rezultat: **13/13 PASS** za postojeći shell/navigacione/event ugovore.
Ponovljena sintaksa istih pet skripti: **5/5 PASS**. Provera diff whitespace-a
je prošla. Nisu ostale aktivne reference na uklonjeni naslov, stara Journal
polja ili `journal-book-legacy` u HTML-u, shell skripti i Journal modulu.
Ukupno: 28 ciljanih code testova, bez tvrdnje da je ceo suite pokrenut.

Arhitektonski i završni read-only pregled ukazali su na potrebu za preciznom
granicom API/UI persistencije i bezbednim redosledom ručnog plana; oba su
razjašnjena u ovom dokumentu. Nije pronađena nova null-referenca posle
uklanjanja starog prikaza.

Ovim proverama nisu potvrđeni stvaran raspored, boje, playback, zvuk,
mikrofon, touch ili browser focus ponašanje. To proverava korisnik. Testovi
animacije ne dokazuju ispravan budući rich-text editor ili migraciju koja
još nije implementirana.

### Mini plan za korisnika sada

**Preuslov:** ako u trenutno otvorenoj knjizi imaš tekst, prvo izaberi
„Preuzmi tekst“ i proveri kopiju. Tek zatim osveži aplikaciju. Trenutni
prototipski RAM nacrt nije trajan zapis i ovaj audit to nije promenio.

1. Osveži aplikaciju i otvori Dnevnik: vidi se knjiga, bez starog formulara,
   njegovih demonstracionih beleški i „Prethodni prikaz dnevnika“ kontrole.
2. Otvori/zatvori knjigu i promeni SR/EN: nema greške zbog uklonjenog naslova,
   ostaju tri slike, motion prelaz i postojeći tekstualni editor.
3. Napiši kratku rečenicu sa č/ć/š/ž/đ i pređi na drugi modul pa nazad:
   proveri zadržavanje teksta u istoj otvorenoj aplikaciji.
4. Ako proveravaš reload, prvo preuzmi tekst. Očekivano trenutno ograničenje
   prototipa je gubitak RAM nacrta pri reload-u; ovaj audit to nije promenio.

## Izmenjeni fajlovi i završni status

- `docs/JOURNAL_MULTIMEDIA_PHASE_1.md`: novi audit, model, zavisnosti, faze i mini planovi.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`: ažurirana informacija da je stari prikaz uklonjen.
- `index.html`: uklonjen stari prikaz; nove verzije izmenjenih client resursa.
- `script.js`: uklonjeni prevodni pozivi za obrisana polja/demo beleške.
- `js/journal/prototype/book-prototype.js`: uklonjen lookup obrisanog naslova.
- `js/journal/prototype/book-prototype.css`: uklonjeni lokalni legacy stilovi.
- `js/i18n/journal-book-prototype.js`: uklonjena dva legacy label prevoda.
- `lazyLoader.js`: osvežene verzije Journal resursa.

Status Faze 1: **PASS za audit i plan**. Browser/blackbox prihvatanje male
odobrene UI izmene ostaje korisniku; nije označeno kao izvršeno.
Faza 2 i sve naredne faze čekaju izričito odobrenje prema master promptu.
