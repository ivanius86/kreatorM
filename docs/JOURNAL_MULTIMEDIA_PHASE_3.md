# Multimedia Journal — Faza 3: Closed / Reading / Editor

Datum: 2026-11-17, Europe/Malta.

## Odobrenje i plan

Korisnik je potvrdio uspešne ručne provere Faze 2 i odobrio nastavak.
Ova faza obuhvata samo tri režima, njihove prelaze i postojeću animaciju.
Faza 4 i njeni paneli/toolbar-i nisu deo ovog koraka.

Plan pre izmene koda:

1. Izdvojiti mali view-state kontroler bez zavisnosti od DOM-a i skladišta.
2. Zadržati postojeće slike i animacioni kontroler: otvaranje se završava u
   Reading režimu, a zatvaranje ostaje trenutno.
3. Dodati Uredi / Edit i izlaz iz uređivanja. Reading ostavlja tekst čitljivim
   i dostupnim za selekciju, ali zaključava izmene. Editor koristi ista polja.
4. Sačekati potvrđen flush pre izlaska iz uređivanja. Pri grešci sačuvati nacrt
   i Editor režim. Zakašnjeli rezultat ne sme promeniti noviji korisnički izbor.
5. Zadržati DOM identitet, save status, SR/EN, mobile page izbor i sve podatke.
6. Dodati fokusirane code testove. Browser i blackbox proverava korisnik.

## Granice

Nema promene šeme, novog načina čuvanja, biblioteke, rich texta, novih stranica,
multimedije ili redizajna. Dva textarea polja ostaju privremeni adapter. Reading
ne uvodi search ili media plejere pre faza koje implementiraju njihov sadržaj.

## Ugovor režima i bezbednost

| Režim | Ponašanje |
| --- | --- |
| Closed | Postojeća korica; nema dostupnih polja za pisanje ili Edit/Done kontrola. Otvaranje koristi postojeću animaciju. |
| Reading | Otvorena knjiga, isti tekst i izbor mobilne strane. Polja su read-only, tekst može da se selektuje i kopira. Uredi uključuje Editor. |
| Editor | Ista knjiga i isti DOM čvorovi postaju editabilni. Postojeći autosave i prenos teksta na desnu stranu ostaju aktivni. Izlaz čeka flush. |

View mode se ne čuva u dokumentu: promena režima ne predstavlja izmenu
sadržaja, a reload započinje zatvorenom knjigom. Prelaz Reading ↔ Editor ne
poziva animaciju, ne menja dimenzije knjige i ne pravi nove tekstualne čvorove.
Update save statusa ili jezika ne sme resetovati aktivni režim.

Greška pri izlasku ne briše tekst i ne potvrđuje uspeh: Editor ostaje otvoren
uz postojeću poruku čuvanja/retry. Close je izuzetak od čekanja interfejsa:
korica se prikazuje odmah, dok postojeći session obrađuje upis. Nesačuvan nacrt
ostaje u session-u i štiti se postojećim beforeunload ponašanjem.

Promene šeme i migracije nisu potrebne, jer režimi koriste postojeći Faza 2
repository/session ugovor. Postojeći podaci se ne konvertuju ponovo.

`js/journal/services/journal-view-state.js` sadrži DOM-independent
`JournalViewState`. Kontroler prima `flush`, proveru spremnosti i `onChange`.
Razlikuje režim od animacionog stanja, ponovljeni animation update je idempotentan,
a intent token odbacuje rezultat zastarelog izlaska. Model sadržaja, editor
prikaz i animacija time ostaju odvojene odgovornosti.

Koriste se postojeći `closed.png`, `half-open.png` i `open.png`, lokalni CSS,
`JournalBookAnimation`, SR/EN sistem i `JournalSession`. Nema novih asset-a,
globalne teme ili zavisnosti.

## Mini plan za korisnika

1. Otvori knjigu: tekst je čitljiv, ali pisanje nije moguće dok ne izabereš
   **Uredi**. Proveri da selekcija i kopiranje teksta rade u Reading režimu.
2. Izaberi **Uredi**, promeni tekst na obe strane i izađi iz uređivanja.
   Knjiga ostaje otvorena, na istom mestu i bez ponovnog otvaranja.
3. Posle oznake **Sačuvano**, osveži i ponovo otvori knjigu. Tekst ostaje,
   a knjiga ponovo počinje u Reading režimu.
4. Zatvori iz oba otvorena režima: close ostaje trenutan. Sledeće otvaranje
   vraća Reading. Otvaranje zadržava prethodni blur i uvećanje.
5. Proveri SR/EN, tastaturu, prelaz levog teksta na desnu stranu u Editor-u,
   mobile page kontrole i odlazak na drugi modul pa povratak.

## Izmenjeni fajlovi i razlozi

| Fajl | Razlog |
| --- | --- |
| `js/journal/services/journal-view-state.js` | Novi mali kontroler režima, spremnosti i bezbednog async izlaska. |
| `js/journal/prototype/book-prototype.js` | Reading/Editor integracija, dve kontrole, read-only guards, fokus i postojeći save/animation lifecycle. |
| `js/i18n/journal-book-prototype.js` | SR/EN prevodi Edit/Done i pristupačnih naziva režima. |
| `lazyLoader.js` | Učitavanje view-state kontrolera pre prikaza i nova Journal verzija resursa. |
| `index.html` | Nova verzija lazy loader-a, da browser dobije aktuelan script redosled. |
| `tests/journal/view-state.test.js` | Novi deterministički testovi prelaza, flush grešaka i zastarelih async rezultata. |
| `tests/journal/book-persistence-ui.test.js` | Prilagođeni raniji UI ugovori i novi regression scenariji nad stvarnim repository-em u test bazi. |
| `tests/journal/browser-check.js` | Očekivanja za Reading/Edit i instant close; skripta nije izvršena. |
| `docs/JOURNAL_MULTIMEDIA_PHASE_3.md` | Plan, arhitektura, rezultat i mini plan provere. |
| `docs/JOURNAL_BOOK_PROTOTYPE.md` | Aktuelni opis režima i njihovog odnosa sa persistencijom. |
| `docs/JOURNAL_MULTIMEDIA_PHASE_2.md` | Zabeležena naknadna korisnička potvrda uspešnih provera Faze 2. |

Postojeće lokalne izmene drugih modula su sačuvane. Nema commit-a/push-a,
promene storage šeme ili dodatih paketa u ovoj fazi.

## Testovi i stvarna verifikacija

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/mentor/floating-chat.test.js
```

Rezultat: **130/130 PASS** — 36 Journal, 81 storage i 13 shell/event testova.
Journal skup sada ima 8 animacionih, 8 session, 13 UI/lifecycle i 7 view-state
testova. Provera sintakse sedam novih/izmenjenih JavaScript fajlova: **7/7 PASS**.
`git diff --check` prolazi. Lint/build zadaci nisu definisani u package.json.

Pokriveni su:

- Closed/Opening ne dozvoljavaju editovanje, endpoint Open podrazumeva Reading.
- Reading koristi readonly, ne disabled polja; sintetički input/composition i
  transfer undo ne mogu izmeniti sačuvani tekst.
- Edit/Done zadržavaju DOM čvorove, selekciju i otvoren endpoint bez novih rAF
  poziva. Save/language update ne resetuju Editor.
- Done čeka potvrđen commit; ponovljena aktivacija deli isti pokušaj. Greška
  zadržava Editor i nacrt; retry čuva, a novi Done završava izlazak.
- Close/reopen i noviji Edit poništavaju zastareli rezultat izlaska. Promena
  fokusa ili modula sprečava naknadno preuzimanje fokusa.
- Pending Done ostaje fokusabilan uz aria-disabled/aria-busy, čime se izbegava
  native disabled blur pre bezbednog povratka fokusa na Edit.
- Eksplicitni izbor mobilne strane ima prednost nad ranije fokusiranim poljem.
- Reduced motion, nedostajući kadar i prekid otvaranja daju ista krajnja stanja.
- Ranije storage i session provere i dalje prolaze, uključujući reload test baze,
  revizije, backup/restore i neuspešne upise.

Korišćeni su Node, VM/DOM doubles i izolovani fake-indexeddb. Korisnička baza
nije otvarana. Browser/headless/blackbox testovi nisu pokrenuti, prema dogovoru.
Automatske provere geometrije i stvarnog fokusa u browseru nisu tvrđene; to
ostaje korisnički deo mini plana. Puni aplikacioni suite nije pokrenut.

## Poznata ograničenja i rizici

Ostaju dve prototipske tekstualne strane. Nema toolbara, formatiranja, novih
spread-ova, pretrage, drag/resize ili multimedijalnih funkcija. Reading samo
zaključava postojeći prikaz; ne uvodi novi renderer sadržaja.

Nema automatskog rešavanja konflikata između tabova: pri konfliktu preuzeti
nacrt i rešiti ga kao u Fazi 2. Nasilno zatvaranje browsera pre završenog upisa
i dalje može izgubiti poslednje nesačuvane izmene. Režim se ne persistira; reload
uvek kreće od korice. Navigacija unutar aplikacije zadržava postojeću session
i otvoreni režim kada je save uspešan.

Najvažnije moguće regresije za ručnu proveru su stvarni keyboard fokus pri
Edit/Done, selekcija read-only teksta i mobilni izbor strane. Postojeći vizuelni
CSS nije preuređen; stabilnost geometrije treba potvrditi u stvarnom prikazu.

## Sledeća faza i završni status

Sledeća je **Faza 4 — Editor Layout and Panel Foundation**: leva traka za
kreiranje, gornja traka za formatiranje, desna navigacija i osnovni popover/
responsive shell, uz jasno označene još neaktivne funkcije. Nije započeta.

Faza 3: **PASS za code provere; korisničko browser/blackbox prihvatanje na čekanju**.
Nastavak sledi tek po korisničkoj potvrdi i odobrenju naredne faze.

Naknadna korisnička potvrda, 2026-11-17: „Svi testovi prosli uspesno. nastavi
sledecu fazu.“ Korisnik je potvrdio svoje provere Faze 3 i odobrio Fazu 4.
Codex nije naknadno pokretao browser/blackbox testove; prethodni status je
originalni status predaje ove faze.
