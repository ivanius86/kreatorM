# Multimedia Journal — Faza 2: trajna osnova i čuvanje prototipa

Datum: 2026-11-17, Europe/Malta.

## Šta je promenjeno i zašto

Faza 2 uvodi trajni Journal domen u postojeći IndexedDB. Dodatna korisnička
instrukcija proširila je prethodno planiranu API-only fazu: postojeća dva polja
sada koriste autosave, jer je tekst nestajao pri reload-u. Zatvaranje knjige je
trenutno, bez close animacije. Brzo otvaranje, tri postojeće slike, zamućen
međukadar i uvećanje otvorene knjige ostaju.

Ovo je i dalje prototip. Nisu započeti Reading/Editor režimi iz Faze 3, library
UI, rich text, dodatni spread-ovi, upload ili multimedijalne alatke. Nisu
instalirane nove zavisnosti, uvedeni AI pozivi niti vraćen stari prikaz dnevnika.
Postojeće lokalne Nutrition izmene nisu poništene ili uključene u novi Journal
model. Nije izvršen Git commit ili push u ovoj fazi.

## Model i odgovornosti

`SchemaV1` ostaje nepromenjena. `SchemaV2` dodaje samo dve kolekcije u istoj
`kreatorm_app_db` bazi; structuralVersion je 2, dataVersion ostaje 1:

| Kolekcija | Sadržaj / indeksi |
| --- | --- |
| `journals` | Metadata: ID, schemaVersion, naslov, opciona kategorija/opis, coverConfig, settings/presentation, datumi. Indeksi `id,updatedAt,categoryId`. |
| `journalDocuments` | Jedan dokument po dnevniku: ID, journalId, schemaVersion, revision, flow, positionedObjects, datumi. Indeksi `id,&journalId,updatedAt`. |

`flow` je uređeni dokument sa stabilnim node ID-jevima. Pozicionirani objekti
su odvojeni od teksta, sa logičkim koordinatama i anchor referencama. Model
validira JSON, pripadnost dnevniku i interne reference. Blob/base64/runtime
objekti ne pripadaju ovom JSON dokumentu. Ovo su temelji modela, ne aktivne
multimedijalne funkcije.

Strane i njihovi brojevi nisu identitet sačuvanog sadržaja. Privremeni
`prototypeText` adapter čuva dve tačne vrednosti (`leftRaw`, `rightRaw`) i njihove
stabilne paragraph čvorove. Čuva Unicode, prelom reda, razmake i prazne vrednosti.
Odbija konverziju bogatijeg dokumenta koji ova dva polja ne mogu potpuno prikazati.
Kasnija paginacija izvodi strane iz kanonskog sadržaja; ova faza je ne implementira.

`JournalRepository` izlaže `ensureDefault`, `createJournal`, `loadJournal` i
`saveDocument(journalId, document, { expectedRevision })`. Default se kreira
idempotentno, bez demo teksta i lažne legacy migracije. API podržava više
izolovanih dnevnika; interfejs za sada otvara samo default.

`JournalSession` upravlja učitavanjem, aktivnim dokumentom, serijskim upisima,
debounce-om i retry-em. Pri promeni dnevnika prvo čuva nacrt prethodnog vlasnika.
Zakašnjelo učitavanje ne zamenjuje noviji izbor. Prototipski prikaz ostaje zaseban
i ne pristupa direktno store-ovima.

## Čuvanje, greške i životni ciklus

- Posle 300 ms pauze u pisanju sledi autosave. „Sačuvano“ se prikazuje tek kada
  je atomski upis dokumenta i metadata završen. Potvrda starijeg upisa ne označava
  noviji nacrt kao sačuvan. Brisanje celog teksta je legitimna sačuvana izmena.
- Učitavanje završava pre omogućavanja pisanja. Greška ne hidrira prazan sadržaj
  preko postojećih podataka; prikazuju se read-only stanje i retry.
- Neuspeo upis čuva poslednju trajnu verziju i najnoviji nacrt u memoriji. Retry
  ponavlja upis; modul se ne napušta dok save ne uspe.
- Svaki save proverava revision u istoj transakciji. Zastareli upis iz drugog
  taba i stari epoch posle restore/reset-a odbijaju se bez tihog prepisivanja.
  Kod konflikta korisnik može preuzeti svoj nacrt; nema automatskog merge-a.
- Close odmah postavlja zatvorenu koricu i pokreće flush. Nema reverse rAF,
  skupljanja ili zatvarajućeg blur prelaza. Otvaranje i reduced motion ostaju.
- Navigacija čeka flush; token zahteva sprečava da zakašnjeli save izvrši stariju
  navigaciju posle novijeg korisničkog izbora. Nema ponovnog kreiranja polja pri
  save-u, promeni jezika ili kliku u polje.
- `visibilitychange` traži flush, a `beforeunload` pokušava čuvanje i signalizira
  nesačuvane izmene. To nije garancija pri nasilnom zatvaranju browsera/procesa.
  Za proveru reload-a sačekati potvrđeno „Sačuvano“.
- `.txt` download je sačuvan. Tekst izgubljen reload-om pre ove implementacije
  nije moguće automatski povratiti iz nekadašnjeg RAM-a; preuzeta kopija može se
  ručno vratiti u knjigu.

## Zaštita postojećih podataka i backup

Aditivni upgrade je testiran nad svih 13 istorijskih store-ova. Native Journal
ne dobija izmišljene legacy cutover markere. Upisi koriste postojeće koordinacione
lock-ove, mutation lease, transakcije, freeze i epoch zaštitu.

Novi backup obuhvata obe Journal kolekcije. Validator prvo proverava deklarisanu
podržanu verziju arhive, kompletan store skup, dataVersion, checksum, broj i
identitete zapisa, binary reference i Journal semantiku. Tek potpuno validan v1
backup u memoriji dobija prazne Journal kolekcije. Nepotpuna v2, buduća verzija
ili neispravna arhiva odbijaju se pre pisanja.

Restore zadržava postojeću zamenu cele baze, atomsku transakciju, pre-action
backup i epoch promenu. **Restore starog v1 backup-a daje prazan Journal**, jer
taj backup nema Journal podatke; trenutni Journal ostaje u obaveznoj pre-action
kopiji. Ovo nije merge. Potpuni reset sada eksplicitno prazni i Journal kolekcije,
uz postojeću zaštitnu kopiju.

## Izvršene provere koda

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/storage/*.test.js tests/journal/*.test.js tests/mentor/floating-chat.test.js
```

Rezultat: **114/114 PASS** — 81 storage, 20 Journal i 13 shell/event testova.
Journal obuhvata 8 animacionih, 8 session i 4 UI/lifecycle ugovora. Među storage
proverama je 12 novih Journal foundation testova.

Provera sintakse svih 19 novih/izmenjenih JavaScript fajlova ove faze:
**19/19 PASS**. `git diff --check` takođe prolazi.

Pokriveni su stvarni redosled produkcijskih storage skripti, v1→v2 očuvanje
podataka, ponovljeni startup, default konkurentnost, izolacija dnevnika, tačan
tekst nakon ponovnog otvaranja test baze, debounce, namerno pražnjenje, stale
save potvrde, quota/write/load greške, retry, revision konflikt, pogrešan vlasnik,
kasni load, promena dnevnika/navigacije, stabilni DOM čvorovi, instant close,
v1/v2 backup, Blob roundtrip, pokvarene arhive, rollback, freeze, epoch i reset.

Testovi koriste Node, izolovani VM/DOM doubles i `fake-indexeddb`. Nisu otvarali
korisničku browser bazu. Read-only pregled nije našao preostali blokirajući nalaz;
uočena navigaciona trka ispravljena je i ima regression test.

Browser/blackbox test nije pokrenut. Postojeća browser skripta samo je ažurirana
za novu persistenciju i trenutno zatvaranje. Puni aplikacioni suite nije pokrenut.
Rezultati ovih testova nisu dokaz stvarne geometrije, fokusa ili browser playback-a.

## Mini test plan za korisnika

Ako u staroj otvorenoj verziji još imaš važan tekst, prvo ga preuzmi pre reload-a
kojim učitavaš nove skripte. Koristi isti browser/profil i isti origin aplikacije.

1. Otvori Dnevnik i knjigu. Napiši različit tekst na obe strane, sa č/ć/š/ž/đ,
   razmacima i prelomima. Sačekaj „Sačuvano“, osveži stranicu, ponovo otvori
   knjigu i uporedi tekst obe strane.
2. Zatvori knjigu: korice treba da se pojave odmah, bez close animacije i
   skupljanja. Ponovo otvori: brzo otvaranje, blur i uvećanje treba da ostanu.
3. Izmeni tekst, pređi na drugi modul i vrati se; zatim promeni SR/EN. Proveri
   tekst, status prevoda i da pisanje ne izaziva skok fokusa ili ponovno crtanje.
4. Proveri prelazak sa leve na desnu stranu, odsustvo skrola/okvira i tekst
   „Počni ovde“ kada je prazno. Proveri i „Preuzmi tekst“.
5. Na probnom tekstu obriši obe strane, sačekaj „Sačuvano“, reload i proveri
   prazna polja. Time se potvrđuje da se star sadržaj ne vraća posle brisanja.
6. Opciono, sa probnim tekstom u dva taba: učitaj isti dnevnik, sačuvaj promenu
   u prvom, zatim pokušaj promenu u drugom. Drugi treba da prijavi konflikt i
   zadrži svoj nacrt za preuzimanje, bez prepisivanja prvog.
7. Backup/restore/reset proveravaj samo u odvojenom test profilu sa test podacima.
   Očekivanje je puna zamena baze, ne spajanje; stari v1 nema Journal sadržaj.

## Izmenjeni fajlovi ove faze

| Fajlovi | Razlog |
| --- | --- |
| `js/data/database/schema-v2.js`, `js/data/database/kreatorm.database.js` | Aditivna verzija šeme i istorija nadogradnje. |
| `js/journal/data/journal.model.js` | Metadata/dokument model, validacija, tačan prototype adapter. |
| `js/data/repositories/journal.repository.js` | Native, atomski i revision-safe Journal upisi. |
| `js/data/index.js`, `js/data/bootstrap/feature-hydration.js` | Registracija i lazy hidratacija novog domena. |
| `js/data/backup/indexeddb-backup.service.js`, `js/data/recovery/indexeddb-restore.service.js`, `js/data/admin/indexeddb-admin.facade.js` | Stroga kompatibilnost arhiva, potpuni restore/reset sa Journal domenom. |
| `js/journal/services/journal-session.service.js` | Session, debounce, queue, flush, retry i izolacija aktivnog dnevnika. |
| `js/journal/prototype/book-prototype.js`, `js/journal/prototype/book-prototype.css` | Autosave veza, status, retry, lifecycle i trenutno zatvaranje. |
| `js/i18n/journal-book-prototype.js` | Novi SR/EN statusi i poruke bez hardcoded UI teksta. |
| `index.html`, `lazyLoader.js`, `script.js` | Script redosled, verzije resursa, save-aware navigacija i zaštita od zastarelog zahteva. |
| `tests/storage/journal-foundation.test.js`, `tests/journal/journal-test-helpers.js`, `tests/journal/session.test.js`, `tests/journal/book-persistence-ui.test.js` | Izolovane storage/session/UI regression provere. |
| `tests/journal/browser-check.js` | Ažurirana očekivanja; nije izvršen. |
| `docs/JOURNAL_MULTIMEDIA_PHASE_2.md`, `docs/JOURNAL_BOOK_PROTOTYPE.md`, `docs/JOURNAL_MULTIMEDIA_PHASE_1.md` | Aktuelni izveštaj, mini plan i jasno označen istorijski audit. |

## Status i sledeći korak

Faza 2: **PASS za automatizovane provere koda; korisnički blackbox je na čekanju**.
Naknadna potvrda korisnika, 2026-11-17: „testovi su prosli uspesno, nastavi dalje“.
Korisnik je time potvrdio svoje provere i odobrio Fazu 3. Codex nije izvršavao
browser/blackbox test; navedeni status iznad je originalni status predaje Faze 2.
Najvažnije preostale granice su dve prototipske strane i odsustvo automatskog
rešavanja konflikata. Sledeća je Faza 3, Reading/Editor režimi prema master
promptu; nije započeta. Nastavak sledi posle korisničke provere i odobrenja.
