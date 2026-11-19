# Multimedia Journal — Faza 5: rich-text writing

Početak: 2026-11-17. Nastavak: 2026-11-18, Europe/Malta.
Korisnik je potvrdio provere Faze 4 i odobrio Fazu 5, zatim zatražio nastavak
posle prekida. Prilikom nastavka instalirani paketi i stanje fajlova su provereni.

## Plan i izbor zavisnosti pre implementacije

Jedan ProseMirror EditorState/EditorView upravlja celim dokumentom. Direktno
jezgro model/state/view/transform/commands/history/keymap/schema-list radi u
postojećem vanilla JavaScript modulu, uz lokalni bundle. Time se selection,
IME, transakcije i undo/redo ne implementiraju ponovo kao ad-hoc contenteditable
komande. Ne uvode se React, backend ili CDN. Tiptap bi dodao sloj koji sada nije
potreban. [Zvanični vodič](https://prosemirror.net/docs/guide/) opisuje ovaj
transaction/state tok; [API](https://prosemirror.net/docs/ref/) definiše schema,
EditorView i dispatchTransaction ugovor.

Esbuild je build-only zavisnost za ponovljiv lokalni browser bundle. DOM testovi
koriste Node/jsdom, uz postojeći fake-indexeddb; to nije pokretanje browsera ili
korisničkog profila. Verzije se pin-uju u package/lock fajlovima, licence ostaju
uz bundle. Ostatak aplikacije ne dobija novi build sistem.

Redosled:

1. Strict rich document model/codec sa stabilnim ID-jevima i v1 kompatibilnošću.
2. Tačan legacy capture kao read-only provenance; bez tihe konverzije upisom pri
   običnom otvaranju. Novi rich sadržaj čuva se pri stvarnoj promeni.
3. Mali rich-content put kroz postojeći revision-safe session/save; isti error,
   conflict, epoch, backup/restore i unsaved mehanizmi.
4. Jedan schema-constrained editor, prirodni paragrafi/line break, mark/block
   komande i jedna history, povezani sa postojećim shell kontrolama.
5. Node model/command/storage i DOM wiring testovi; fizička/blackbox provera
   ostaje korisniku.

## Granica prema Fazi 6 i dugačak tekst

Fiksne CSS kolone same ne čine treću i naredne kolone dostupnim. Početna ideja
continuous fallback-a ispod knjige nije dobila posebno korisničko odobrenje i
neće biti korišćena kao podrazumevani desktop prikaz. Zadržava se direktno
pisanje u knjizi iz izvornog zahteva.

Neophodna zavisnost iz naredne faze uvodi se ranije: jedan EditorView ostaje
u prikazu kolona, a viewport otkriva odgovarajući par kolona za tekući kursor
i osnovni prethodni/sledeći prelaz. Nema internog scrollbar-a ili trajnih
left/right particija. Dokument ostaje jedan uređeni sadržaj; parovi strana se
izvode iz njegove geometrije. Ovaj minimalni pristup dugom tekstu je prijavljen
pre implementacije UI-ja. Faza 6 i dalje obuhvata potpuni spread navigation UI,
manual page breaks, nazive, sidra i očvršćavanje paginacije.

## Zaštita podataka

Stara šema IndexedDB store-ova ostaje. Journal model eksplicitno razlikuje stari
i rich dokument. Dozvoljeni node/mark atributi se strogo validiraju; nema upisa
proizvoljnog HTML-a. Izvorni whitespace, prelomi, emoji i raw legacy stringovi
ostaju proverljivi. Save ne remount-uje editor niti resetuje selection/history.
Nepodržani objekti ne smeju tiho nestati ili biti pretvoreni u tekst.

## Mini plan korisničke provere posle implementacije

1. Otvori postojeći zapis u Reading režimu. Proveri sva slova, razmake, prazne
   redove i tekst koji je ranije bio na desnoj strani. Samo otvaranje ne upisuje
   novi model dokumenta.
2. Uredi tekst: Enter pravi paragraf, Shift+Enter prelom reda. Izaberi deo teksta
   i primeni bold/italic/underline, font, veličinu i boju.
3. Proveri naslov, običan paragraf, poravnanja, liste i citat. Undo/redo treba da
   vrate i tekst i formatiranje bez dupliranja sadržaja.
4. Sačekaj Sačuvano, reload i ponovo otvori: tekst i formatiranje treba da ostanu.
   Izlazak iz uređivanja i zatvaranje ne pokreću novo otvaranje knjige.
5. Napiši/paste-uj dug probni tekst. Proveri prelazak sa leve na desnu stranu i
   sledeći par, povratak na prethodni, velike naslove, dugačke reči i liste.
   Pisanje ostaje dostupno bez internog book scrollbar-a.
6. Promeni SR/EN i veličinu prozora. Proveri fokus, selekciju, istoriju i čitanje
   ručno izabranih strana bez vraćanja na stari kursor pri save statusu.
7. Proveri IME ako ga koristiš i copy/paste. Nepodržani HTML mediji ili stilovi
   ne smeju postati skripte ili proizvoljni elementi u dokumentu.
8. Backup/restore testiraj samo u odvojenom test profilu sa probnim podacima.

## Završena faza — implementacija

Editor radi direktno u postojećoj knjizi kroz jedan ProseMirror view i jednu
history. Enter pravi paragraf, Shift+Enter hard break. Funkcionalne su komande
za naslove 1–6, običan paragraf, bold/italic/underline, četiri poravnanja, obe
vrste liste, quote, pet fontova, veličine 12–36 i boju. Toolbar komande imaju
odvojene history granice, pa Undo može da poništi poslednju promenu formata.
Naslov/quote konteksti sada imaju Primeni; mediji i ostale kasnije alatke ostaju
jasno nedostupne.

Reading/Editor menjaju editable stanje postojećeg view-a. Save i promena jezika
ne setuju sadržaj ili novi EditorState i ne resetuju istoriju ili selekciju.
Pointerdown na format dugmetu čuva tekstualni izbor; select/color promene se
primenjuju na zapamćenu PM selekciju. Text-editing događaji ne prosleđuju se
kao parent navigacija, zatvaranje menija ili izlazak iz uređivanja.

## Model, konverzija i čuvanje

Journal dokument sada eksplicitno podržava schemaVersion 1 i 2. Ovo nije
promena IndexedDB structuralVersion-a ili novi store. V2 `flow` je canonical
niz typed PM block JSON čvorova; proizvoljan HTML se ne čuva. Pure validator
se učitava pre lazy editor paketa, pa backup/restore ne zavisi od DOM-a ili PM-a.

Svaki netekstualni čvor ima stabilan ID. Split zadržava identitet izvornog
prvog dela i daje novi drugom; history vraća identitete. Paste dobija nove
ID-jeve, uključujući sadržaj iz drugog dnevnika. Mark, font, size, color i block
atributi imaju allowlist; nepoznata polja/verzije se odbijaju.

V1 left/right su bili vizuelni fragmenti. Pri konverziji se spajaju u stvaran
kontinuirani paragraf: `Hel` + `lo` postaje `Hello`, bez lažnog pasusa ili
umetnutog razmaka. Originalni raw stringovi, ID-jevi i sourceRevision čuvaju se
nepromenjeni u `legacyCapture`. Prvi aktivni ID ostaje; ID drugog starog fragmenta
ostaje u provenance. Njegovi eventualni object anchor-i mapiraju se u isti
tekst sa odgovarajućim offset-om. LF/CRLF/CR čuvaju se kao hard-break atributi.
Nepoznata legacy polja ili nepodržani obogaćeni V1 podaci odbijaju konverziju,
umesto tihog gubitka. Legacy plaintext API ne može da prepiše V2.

Normalno otvaranje pravi samo rich radnu kopiju u memoriji. Prva stvarna izmena,
uključujući format-only izmenu selekcije, ulazi u postojeći debounced save.
Typed queue klonira ceo rich snapshot. Stari plaintext item se ne prihvata u
rich session-u. Flush koristi poslednju potvrđenu revision; zakašnjela potvrda
ne označava noviji nacrt sačuvanim. Save failure, retry, conflict, exit i switch
zadržavaju postojeće zaštite. Repository u istoj transakciji štiti immutable
capture i odbija downgrade bogatog dokumenta.

Mešani backup sa V1 i V2 dokumentima prolazi strogu proveru i restore bez gubitka
formata ili originalne kopije. Stariji app build koji ne poznaje V2 treba da
ga odbije, a ne da ga pretvori u plain text. Puni restore i dalje zamenjuje
celu bazu uz pre-action kopiju; nije merge.

## Knjiga i minimalna projekcija dugog teksta

Desktop viewport zauzima istu logičku writing oblast preko postojeće slike.
CSS multicol koristi dva stupca sa gap-om izmerenim od stage širine. PM DOM
ostaje jedan; translate prikazuje postojeći par kolona. Izbor prethodnog/
sledećeg para menja samo prikaz/selection, ne dokument ili storage revision.

Računanje kursora uključuje translation tačno jednom. Broj kolona ima toleranciju
za zaokruživanje i podržava neparan poslednji list. Overflow clip i kontrolisani
fallback sprečavaju native unutrašnje skrolovanje. Dugačke reči se prelamaju;
nema blanket break-inside:avoid koji bi odsekao veliki blok.

Resize čuva anchor ručno izabranog prikaza, a save status ga ne vraća na stari
caret. Izlazak iz Editor-a i ručna navigacija poništavaju prethodno zakazano
follow-caret. IME odlaže projekciju do završetka PM composition commit-a, zatim
obrađuje pending zahtev. Na mobilnom se zadržava raniji prikaz ispod artwork-a,
sa istim editorom i jednim vidljivim stupcem.

Postojeće `closed.png`, `half-open.png`, `open.png`, 240 ms opening, blur,
uvećanje i trenutno zatvaranje ostaju. Nisu generisane nove slike ili tema.

## Izmenjeni fajlovi i razlozi

| Fajlovi | Razlog |
| --- | --- |
| `js/journal/data/journal.model.js` | Strogi V1/V2 model, nested block/mark/ID i provenance validacija. |
| `js/journal/richtext/schema.js`, `codec.js`, `stable-ids.js`, `commands.js`, `anchors.js`, `index.js` | Mala custom PM schema, bezgubitna legacy konverzija, komande/history, stabilni identiteti, anchor mapiranje i paket API. |
| `js/journal/services/journal-session.service.js`, `js/data/repositories/journal.repository.js` | Typed rich queue, immutable snapshots i transaction guard za originalni capture/downgrade. |
| `js/journal/services/journal-rich-editor.js`, `journal-book-layout.js` | Jedan EditorView, selekcija/komande/IME i derived-column prikaz. |
| `js/journal/services/journal-editor-shell.js` | Funkcionalna format traka, Heading/Quote apply i postojeća derived-page navigacija. |
| `js/journal/prototype/book-prototype.js`, `rich-editor.css` | Povezivanje editora sa postojećim mode/animation/lifecycle i lokalni stilovi. |
| `js/i18n/journal-book-prototype.js` | SR/EN komande, font nazivi, status i dinamički brojevi prikazanih strana. |
| `index.html`, `lazyLoader.js` | Redosled lokalnog bundle-a i novih modula, scoped CSS i verzije resursa. |
| `package.json`, `package-lock.json`, `scripts/build-journal.cjs` | Pinovane editor/build/test zavisnosti i ponovljiv feature build. |
| `js/vendor/journal-richtext.bundle.js`, `journal-richtext.LICENSE.txt` | Lokalni browser bundle i MIT licence 11 uključenih paketa. |
| `tests/journal/book-persistence-ui.test.js`, `rich-ui-helpers.js` | Stari textarea UI scenariji zamenjeni stvarnim PM/jsdom integracionim proverama. |
| `tests/journal/rich-foundation.test.js`, `book-layout.test.js` | Novi model/komande/history/storage/backup i numerički projection regression testovi. |
| `tests/journal/browser-check.js` | Očekivanja prilagođena rich editoru; skripta nije pokrenuta. |
| `docs/JOURNAL_MULTIMEDIA_PHASE_5.md`, `JOURNAL_MULTIMEDIA_PHASE_4.md`, `JOURNAL_BOOK_PROTOTYPE.md` | Plan, rezultat, ručni mini plan i potvrda prethodne faze. |

Ostale lokalne Nutrition/storage izmene su sačuvane. Nema commit-a/push-a.

## Izvršene provere

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' scripts/build-journal.cjs
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

Build uspešan: lokalni bundle 612709 bytes i licence 11 MIT paketa. Build
zahteva dozvoljen lokalni esbuild subprocess; sandbox EPERM rešen je odobrenim
build pozivom, bez drugog načina pristupa korisničkim podacima.

Testovi: **148/148 PASS** — 54 Journal, 81 storage i 13 shell/event testova.
Journal: 8 animation, 4 layout, 16 actual rich UI/DOM, 11 rich foundation,
8 prethodnih session ugovora i 7 mode ugovora. Sintaksa svih 22 novih/izmenjenih
JS/CJS fajlova ove faze: **22/22 PASS**. Whitespace diff provera prolazi.

Provereni su tačan legacy capture i spoj fragmenta bez lažnog pasusa, bezupisno
otvaranje, funkcionalne mark/block/font komande, Enter/Shift+Enter, ID/paste/
undo stabilnost, anchor mapping, strogo odbijanje nebezbednog JSON/HTML-a,
slow save sa novijim nacrtom, retry, konflikt, switch ownership i mešani backup/
restore. UI testovi koriste stvarni PM view u jsdom-u, sa izolovanim fake IDB.
Kontrolisane geometrijske vrednosti testiraju koordinatne računice i late-follow
regresiju; ne predstavljaju merenje stvarnog browser layout-a.

Browser/headless/blackbox nije pokrenut, korisnička baza nije otvarana. Ažuriran
browser-check nije označen kao izvršen. Puni aplikacioni suite nije pokrenut.
Postojeći package.json nema globalni lint/build zadatak; dodat je samo lokalni
`build:journal` za ovaj editor.

## Ograničenja, rizici i naredna faza

Stvarne CSS kolone, caret na granici, native copy/paste, IME, touch, zoom i
različiti font metrics zahtevaju korisničku proveru. Numerički i jsdom testovi
to ne dokazuju. Posebno proveriti veoma duge reči, naslove/liste i prekid pisanja
na prelazu desne strane. Naslov se ne primenjuje unutar obaveznog prvog paragrafa
stavke liste; prvo se izlazi iz liste. Media alatke, drag/resize i drugi kasniji
editor elementi nisu deo ove faze.

Osnovni derived prelaz je uveden kao neophodna zavisnost Faze 5. **Faza 6**
ostaje potpuni Page Spread System: navigaciona lista parova, nazivi, manual
page breaks, pouzdanija sidra i dodatno očvršćavanje reflow-a. Nije započeta.
Završni status: **PASS za code provere; korisnički browser/blackbox na čekanju**.
Nastavak na Fazu 6 čeka korisničku proveru i odobrenje.

Naknadno: korisnik je potvrdio uspešne testove, zatražio i proverio uklanjanje
gornjih naslova/zbijeni prikaz bez desktop skrola, pa odobrio sledeću fazu.
Te vizuelne korekcije ostaju pri implementaciji Faze 6.
