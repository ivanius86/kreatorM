# Multimedia Journal — Faza 12: čuvanje, oporavak i backup

Datum: 2026-11-19, Europe/Malta. Korisnik je potvrdio fizičke testove Faze 11 i
odobrio Fazu 12. Browser/headless/blackbox testiranje ostaje korisniku.

## Plan pre source izmena

Arhitektonska analiza i nezavisni pregled su potvrdili postojeći atomic save,
revision/epoch zaštite i kompletan ZIP, ali i nedostatak trajnog recovery nacrta.
Source u svakom trenutku uređuje samo jedan agent.

1. U postojećem `meta` store-u jedna namespaced stavka po session owner-u i
   dnevniku: identitet, epoch/base revision, sequence, canonical rich document i
   njegovi nedurable referenced Blob zapisi. Bez nove DB verzije ili migracije.
2. Checkpoint je poseban async red sa coalescing-om, statusom i greškom. „Sačuvano“
   ostaje potvrđen canonical commit. Checkpoint quota error ne blokira canonical
   pokušaj; failure ne briše raniji trajni nacrt niti trenutni RAM sadržaj.
3. Canonical commit čeka tekući checkpoint red, zatim hvata najnoviji pending
   item. Per-commit barrier blokira nove checkpoint upise dok se završi SAMO taj
   commit i ažurira revision. Ne čeka ceo flush, da ne nastane deadlock.
4. Atomic canonical transakcija briše samo acknowledgement za odgovarajući
   owner/key/sequence koji predstavlja potvrđeni item ili njegov raniji checkpoint;
   nikada noviji. Ako postoji noviji pending content, ponovo checkpoint-ovati sa
   novom base revision. Destroy ne briše durable recovery.
5. Po učitavanju ponuditi eksplicitne Restore/Keep saved/Text export/Discard
   akcije. Samo isti owner journal/document, epoch i base revision, validan model,
   immutable legacy capture i kompletni verifikovani mediji mogu u editor.
   Stale/corrupt nacrt se ne primenjuje i ne briše automatski.
6. Kompletan ZIP već serijalizuje nested Blob vrednosti u meta i proverava tačan
   raw parity. Zadržati taj ugovor: recovery zapisi i njihovi Blob-ovi ulaze u
   kompletan backup. Nema filter/projection prepravke ili novog restore sistema.
   Restore označava sve uvezene recovery stavke `quarantined:true`, uz očuvane
   Blob-ove. Sam broj epoch-a nije dovoljan: na drugom računaru može se poklopiti.
7. Pre postojećeg globalnog export/import API-ja sačekati aktivni Journal save i
   reading flush PRE exclusive/freeze. Interni pre-action backup ne poziva taj hook.
   Normalni export prekida se ako canonical save ne uspe. Eksplicitna kopija sa
   nacrtom može nastaviti samo ako je najnoviji checkpoint potvrđen i jasno
   označen kao recovery sadržaj. Import prvo osigurava canonical ili poslednji
   recovery snapshot, pa postojeći pre-action ZIP čuva celu prethodnu bazu.
8. Provere restart+Blob recovery, newer typing vs old ack, checkpoint/save quota,
   dva owner-a/journala, stale epoch/revision, invalid draft, complete media ZIP,
   legacy backup compatibility i globalni pre-freeze hook. Mini plan, STOP pre 13.

Bez merge-a konflikata, automatskog GC-a, novog framework-a, backend-a, AI-ja ili
redizajna. Postojeće nevezane izmene ostaju sačuvane.

## Završena implementacija

Faza 12 dodaje trajne recovery checkpoint-e za rich dnevnik. Nacrt sadrži pun
canonical dokument (tekst/format/placement/layer/lock/refs), samo njegove još
nedurable media Blob zapise, runtime owner, sequence, base revision i epoch.
Podaci su u jednoj namespaced `meta` stavci; nema nove IDB verzije ni store-a.
Blob-ovi prolaze native structured-clone tok, nikada JSON serialization.

Session ima coalesced checkpoint red odvojen od postojećeg canonical autosave-a.
Originalni status **Sačuvano** i dalje znači potvrđen document+media commit.
Sekundarna poruka rezervnog nacrta nije potvrda canonical čuvanja. Checkpoint
quota failure ne sprečava canonical pokušaj; canonical failure zadržava najnoviji
RAM sadržaj i potvrđen checkpoint. Destroy ne briše durable recovery stavke.

Per-commit barrier i exact ACK sprečavaju da odgovor starog save-a obriše noviji
nacrt. Posle commit-a novi checkpoint koristi novu base revision i samo preostale
staged medije. Isti sequence/base ne upisuje se ponovo. Native immutable Blob
metadata/hash provera se cache-uje između checkpoint-a; pri recovery učitavanju
i konačnom canonical upisu bytes se ponovo proveravaju van IDB transakcije.

Checkpoint može sačuvati noviji korisnički tekst i nakon revision konflikta kao
stale kopiju. To ne daje pravo da prepiše canonical dokument. Primenljiv recovery
zahteva tačnu revision/epoch i validan immutable legacy capture. Validan stale
tekst ostaje dostupan za preuzimanje. Ako je drugi owner već sačuvao identičan
Blob, recovery koristi postojeći durable zapis i ne pokušava da ga ponovo ubaci.
Različit sadržaj/metapodaci pod istim media ID-jem ostaju odbijeni.

## Korisnički prikaz i događaji

Recovery panel se prikazuje samo kada postoji nacrt, informacija o njegovom
čuvanju ili rezultat akcije. Nema obaveznog formulara pri pisanju. Dostupni su:

- **Učitaj nacrt** — samo kompatibilan nacrt i čist editor, uz dodatnu owner/
  version/clean proveru posle svih async hash/Blob/read koraka. Nema automatske
  zamene sadržaja. Neuspela hidratacija vraća RAM content/staging i zadržava izvor.
- **Zadrži sačuvani dnevnik** — sakriva izbor; nacrt nije obrisan. Dugme sa brojem
  nacrta ga ponovo prikazuje.
- **Preuzmi tekst nacrta** — validan tekst može se preuzeti i za stale/quarantined
  kopiju. Mediji nisu u TXT fajlu; ostaju u recovery zapisu i kompletnom ZIP-u.
- **Obriši ovaj nacrt** — eksplicitni CAS discard tačnog prikazanog sequence-a.
  Ne briše dnevnik, druge owner-e, druge dnevnike ili noviji checkpoint.
- **ZIP kopija sa nacrtima** — eksplicitni backup može nastaviti posle neuspelog
  canonical save-a samo ako se najnoviji checkpoint uspešno ponovo učita i potvrdi.

Select i tekstualne kontrole ostaju terminalni događaji. Autosave/locale ne
zamenjuju editor ili selektor DOM. Kandidati i poruke koriste SR/EN i semantic
data-action/panel atribute. Postojeći book/toolbar/Stranice raspored nije menjan.

## Backup, import i ponovno korišćenje

Postojeći kompletan ZIP format već podržava nested Blob u `meta`. Recovery
stavke zato ulaze u pun backup bez filtera, custom ZIP formata ili popuštanja
raw parity provera. Canonical mediji i provenance koriste postojeće validatore.

Globalni admin export/import čekaju mounted Journal pre exclusive/freeze lock-a.
Normalni export prekida se na neuspešan canonical save. Eksplicitni recovery
export vraća informaciju `canonicalSaved:false,recoveryIncluded:true`; UI ne
tvrdi da je dnevnik canonical sačuvan. Import prihvata samo prethodno obezbeđen
canonical ili verifikovan recovery snapshot, pa postojeći pre-action ZIP čuva
celu prethodnu bazu. Interni alreadyFrozen backup ne poziva hook ponovo.

Svaki uvezeni namespaced recovery zapis dobija `quarantined:true` u nameravanom
restore target-u, uz originalni sadržaj i Blob-ove. To rešava slučaj u kome bi
destination epoch+1 slučajno bio jednak source draft epoch-u. Restore target
readback/parity ostaju tačni. Uvezeni nacrti se ne primenjuju automatski, ne mogu
se aktivirati običnim Retry i ne brišu se zbog stale/quarantine statusa.

Restore zadržava postojeću semantiku zamene cele baze; lokalni nacrti koji nisu
u uvezenoj kopiji ostaju u obaveznom pre-action ZIP-u. Nema spajanja tuđih knjiga,
novog reset toka ili menjanja postojećeg confirmation ugovora za import.

Ponovo su korišćeni postojeći IndexedDB `meta`/media store, mutation freeze,
cross-tab epoch, revision-safe Journal repository, PM dokument i NodeView,
media policy/preparer, complete ZIP codec/validation/parity, restore pre-action
backup, SR/EN i tri postojeće slike knjige/animacija. Nema novih paketa ili AI-ja.

## Fajlovi promenjeni u ovoj fazi

```text
index.html
lazyLoader.js
js/i18n/journal-book-prototype.js
js/journal/data/journal-drafts.js (nov)
js/journal/services/journal-session.service.js
js/journal/services/journal-recovery-view.js (nov)
js/journal/prototype/book-prototype.js
js/journal/prototype/rich-editor.css
js/data/repositories/journal.repository.js
js/data/admin/indexeddb-admin.facade.js
js/data/recovery/indexeddb-restore.service.js
tests/journal/recovery-core.test.js (nov)
tests/journal/recovery-session.test.js (nov)
tests/journal/recovery-ui.test.js (nov)
tests/journal/recovery-backup.test.js (nov)
tests/journal/rich-ui-helpers.js
docs/JOURNAL_MULTIMEDIA_PHASE_12.md (nov)
docs/JOURNAL_BOOK_PROTOTYPE.md
```

## Testovi i stvarni rezultati

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' scripts/build-journal.cjs
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

**318/318 PASS** — 224 Journal, 81 storage, 13 shared shell testova; nema neuspešnih
ili preskočenih. Dodato **20 provera**: 5 draft policy/repo, 8 session/race/media,
4 DOM/UI i 3 backup/admin/restore integracije.

Nove provere obuhvataju:

- stvarni fake-IDB restart sesije, eksplicitan restore teksta, position/layer/lock
  i sva četiri binary media tipa (slika, audio, video, prilog);
- stariji commit/newer typing/drugi save failure, tačan ACK, rebase revision,
  checkpoint quota bez blokade canonical save-a;
- async recovery naspram novog kucanja i rollback neuspele hidratacije;
- dva owner-a i dva dnevnika, stare revision/epoch, invalid/quarantined row,
  CAS discard, isti već-promovisan Blob i bezbedan stale text export;
- nezamenjen editor/select, terminalni select/locale događaji, Keep/Restore/
  Discard/TXT i razdvojeni statusi čuvanja;
- SHA proveru native immutable Blob-a jednom kroz checkpoint-e i ponovo na
  finalnom upisu, nested Blob ZIP roundtrip i svi postojeći media ZIP testovi;
- globalni pre-freeze flush, regularni export failure, eksplicitni draft backup,
  pre-action ZIP i namerni numeric epoch collision pri importu.

Postojeće v1/v2 migration/backup i legacy provenance provere ostaju u navedenoj
regresiji; nova migracija nije uvedena. Korisnička baza nije otvorena. Provere
koriste Node/jsdom, real PM state/view, fake IndexedDB i kontrollisane async/Blob
fixture-e; ne predstavljaju fizičku browser proveru.

**43/43 JS/CJS sintaksnih provera prolazi**, kao i scoped whitespace provera.
Lokalni build uspešan: bundle **667154 bytes**, 11 MIT paketa, isti editor bundle
kao u Fazi 11 jer PM source nije menjan. Nezavisni read-only pregled i završni
rollback delta pregled nisu našli high/medium blocker. Ostali aplikacioni suite-ovi
nisu pokretani; broj 318 važi samo za navedeni izbor.

## Ograničenja i rizici

- Potvrđen checkpoint štiti završeni recovery upis; ne garantuje poslednji
  karakter ako se proces ugasi pre nego što IDB završi transakciju. Async unload
  flush ostaje best-effort. RAM canvas nacrt pre PNG umetanja nije Journal zapis
  i ostaje privremen, kao u Fazi 11.
- Ako i canonical i recovery upis ne uspeju zbog quota/storage problema,
  nepersistiran sadržaj ostaje samo u otvorenoj sesiji. Prikazana greška ostaje;
  TXT izvoz je dostupan. Ne tvrditi da je rezervni nacrt sačuvan.
- Stale/quarantined nacrti se ne merge-uju i ne prepisuju noviji dnevnik. Dostupni
  su validan tekst, kompletan ZIP i eksplicitni discard; automatsko rebase/fork
  vraćanje binary sadržaja starog imported nacrta nije deo ovog MVP-a.
- Undo istorija i nekorišćeni RAM media draft-ovi nisu recovery snapshot. Snapshot
  sadrži trenutni dokument i njegove reference; undo istorija se pri recovery
  otvara ponovo kao sveža editor sesija.
- Nema automatskog vremenskog GC-a. Više prekinutih owner sesija i veliki Blob-ovi
  mogu zauzeti dodatni prostor dok se nacrti eksplicitno ne obrišu ili potvrde.
- Restore i dalje zamenjuje celu bazu i traži reload; pre-action backup sadrži
  prethodne lokalne nacrte. Test restore radi u odvojenoj test bazi/profilu.

## Mini plan za tvoje testiranje

1. Refresh → knjiga → **Uredi**. Napiši tekst, dodaj sliku/crtež, audio/video i
   prilog. Promeni položaj/sloj/lock. Sačekaj **Sačuvano**, reload i proveri sve.
   Kratka poruka rezervnog nacrta ne sme biti pomešana sa canonical statusom.
2. Ako posle prekinutog/neuspešnog save-a ostane potvrđen rezervni nacrt, ponovo
   otvori Dnevnik. Sadržaj ne sme sam da se zameni. **Zadrži sačuvani dnevnik**
   sakriva izbor, **Prikaži nacrte** ga vraća. **Učitaj nacrt** treba da vrati
   sadržaj i medije, zatim da prođe obično čuvanje. Recovery failure scenariji su
   kodno simulirani; ne prekidaj namerno svoj glavni browser radi ove provere.
3. Proveri **Preuzmi tekst nacrta** i **Obriši ovaj nacrt** na test kopiji.
   Discard ne sme da menja knjigu ili druge nacrte. Klik/select/SR↔EN ne smeju
   izazvati nenamernu zamenu teksta, izlazak iz editora ili gubitak fokusa.
4. Sa promenom još otvorenom u Dnevniku pokreni postojeći **Database Backup →
   Export**. Normalan export treba prvo da sačuva dnevnik; ZIP treba da obuhvati
   poslednji sadržaj i medije. Kod stvarne save greške ne sme da prijavi uspešan
   canonical backup; ponuđena **ZIP kopija sa nacrtima** ima zasebnu poruku.
5. U odvojenom test profilu/bazi uvezi kompletan ZIP i reload. Proveri sav
   canonical sadržaj, media bytes/download/playback, slojeve i lock. Ako kopija
   ima recovery stavke, one su označene kao stare: **Učitaj nacrt** je blokirano,
   validan TXT izvoz ostaje dostupan. Pre-action ZIP treba da se preuzme.
6. U dva prozora probaj izmene istog dnevnika: zastareli prozor ne sme da
   prepiše noviji save. Proveri raniji font, pisanje bez skrola, Stranice panel,
   instant close, Reading/Editor i audio/video kontrole.

## Sledeća faza i status

Sledeća je **Faza 13 — ograničeno UI/UX doterivanje**, tek posle tvoje provere i
novog nastavka. Faza 13 nije započeta, tema i drugi moduli nisu preuređivani.

**Status: PARTIAL samo za fizički prihvat koji obavlja korisnik.** Implementacija,
318 kodnih provera, build, sintaksa i read-only review su PASS. Browser/headless/
blackbox nisu pokretani. Nema git commit/push-a u ovoj fazi.
