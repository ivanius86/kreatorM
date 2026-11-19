# Multimedia Journal — Faza 13: završno UI/UX doterivanje

Datum: 2026-11-19, Europe/Malta. Korisnik je potvrdio testove Faze 12 i kasniju
ispravku tihog recovery prikaza, pa odobrio sledeću fazu.

## Plan pre izmena

Read-only UI/UX pregled je identifikovao pet ograničenih popravki:

1. Escape zatvara otvoreni Stranice panel i u širokom rasporedu, vraća fokus na
   njegovo dugme i ne prosleđuje događaj zatvaranju knjige/izlasku iz uređivanja.
   Escape iz tekstualnih/native media kontrola ostaje terminalan.
2. Vidljivo + dugme prijavljuje otvoren context panel i kada je izabran alat,
   ne samo kada je otvoren početni chooser. Inner tool ARIA ostaje specifičan.
3. Ponovljen `setEditable` sa istim stanjem ne prevodi ponovo sve medije i ne
   šalje novi toolbar render. Vidljivi live status/pagination tekst menja se
   samo kada je drugačiji. Locale promena i stvarni mode prelazi ostaju eksplicitni.
4. Lokalne focus-visible oznake za input/select/textarea/canvas i recovery
   kontrole; bez novog okvira na oblasti pisanja ili povećanja placement ručki.
5. Mobile tekst obrazaca 16px i veći coarse-pointer target-i context/recovery
   dugmadi, uz iste dimenzije/razmake gornjeg toolbar-a i desktop offset-e.

Nema teme, novog focus-mode dugmeta, nove animacije, storage/model promene ili
redizajna. Knjiga, centrirane +/font alatke i Stranice button/panel zadržavaju
prihvaćenu geometriju. Rutinski checkpoint/ZIP prikaz ostaje skriven.

Kodne provere obuhvataju wide/compact Escape, ARIA tok, terminalne događaje,
autosave DOM/media identitet i fokus, locale, postojeće layout regresije i
lokalne responsive/focus CSS ugovore. Fizičko/browser/headless/blackbox testiranje
ostaje korisniku. STOP pre Faze 14.

## Šta je promenjeno i zašto

**Paneli i tastatura.** Escape iz otvorenog Stranice panela zatvara navigaciju u
Reading i Editor režimu, u wide i compact rasporedu. Fokus se vraća na Stranice
dugme. Događaj se ne prosleđuje glavnom book handler-u, pa isti Escape ne zatvara
knjigu ili editor. Ako su context i navigacija otvoreni istovremeno, context se
zatvara prvi. Tekstualni input/select/contenteditable i native player kontrole
zadržavaju terminalno ponašanje; Escape iz njih ne pokreće roditeljsku akciju.

**Pristupačne oznake.** Vidljivo + dugme sada ima `aria-expanded:true` dok je
otvoren bilo koji njegov context, uključujući Fotografiju, Audio, Video, Simbol,
Crtež i Prilog. Posle zatvaranja/izlaska u Reading vraća se na false. Individualni
tool button-i i dalje prijavljuju samo svoj alat.

**Manje nepotrebnog DOM rada.** `setEditable` se vraća odmah kada se stanje nije
promenilo. Obični autosave/checkpoint zato više ne ponavlja renderLanguage svih
media face-ova i dodatni toolbar notify. `hydrate`, stvarni mode prelazi i
eksplicitna promena jezika i dalje ažuriraju oznake. Vidljivi save/page/action
tekst menja textContent samo kada se prevod/stanje stvarno promeni; ponovljene
metadata save notifikacije zadržavaju postojeće tekstualne čvorove. Nema delay
maskiranja, zamene editora ili nove pagination logike.

**Fokus i hover.** Journal shell input/select/textarea/canvas i recovery kontrole
imaju lokalni focus-visible outline. Toolbar koristi unutrašnji offset da outline
ne bude odsečen njegovim overflow-om. Fine-pointer hover dobija diskretan border/
inset tretman, uz iste boje/pergament. Rich-text oblast ne dobija novi okvir.

**Uži ekran i dodir.** Mobile tekst obrazaca je 16px. Na coarse pointer-u samo
context/navigation/recovery dugmad dobijaju najmanje 44px visine. Gornji toolbar
zadržava dimenzije, širine i razmake, a placement ručke ostaju 24px da se ne
preklapaju u postojećem minimalnom okviru. Native media kontrole ostaju native.

## Arhitektura i ponovo korišćeni delovi

Promene su lokalne u postojećem vanilla JS shell-u, rich editor adapter-u i
Journal CSS-u. Canonical model, PM komande, IndexedDB, media lifecycle, recovery,
backup i migration nisu menjani. Ne uvodi se novi state sistem ili theme layer.

Ponovo su korišćene tri slike knjige, kratko postojeće otvaranje/instant close,
isti parchment i fontovi, SVG ikonice od 20px, centrirane +/font kontrole,
postojeći Reading/Editor tok i reduced-motion tretman. Nema novih panela,
naslova, animacija ili focus-mode prekidača. Rutinski recovery/ZIP ostaje tih
posle prihvaćene prethodne ispravke.

## Promenjeni i novi fajlovi

```text
index.html
lazyLoader.js
js/journal/services/journal-editor-shell.js
js/journal/services/journal-rich-editor.js
js/journal/prototype/book-prototype.js
js/journal/prototype/editor-shell.css
js/journal/prototype/rich-editor.css
tests/journal/ui-polish.test.js (nov)
docs/JOURNAL_MULTIMEDIA_PHASE_13.md (nov)
docs/JOURNAL_BOOK_PROTOTYPE.md
```

Cache ključevi su osveženi za lokalne Journal stilove i lazy script listu.
`book-prototype.css` i prihvaćeni desktop pomaci nisu menjani.

## Kodne provere i rezultat

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/ui-polish.test.js tests/journal/recovery-ui.test.js
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/journal/*.test.js tests/storage/*.test.js tests/mentor/floating-chat.test.js
```

Fokusirano: **11/11 PASS**. Završna regresija: **325/325 PASS** — 231 Journal,
81 storage, 13 shared shell testova; nema neuspešnih ili preskočenih.

Dodato je šest smislenih event/DOM regresija: wide i compact Escape kroz oba
režima, terminalni title/font input, + ARIA za sve alate, tihi media relabel tokom
autosave-a uz stvaran locale/mode update, i očuvanje text node identiteta pri
ponovljenim metadata notifikacijama. Postojeći test desktop offset-a,
toolbar/dropdown geometrije, media/history, reduced motion, recovery i tihog
checkpoint panela takođe ostaje u regresiji.

**32/32 JS sintaksne provere prolaze**, kao i scoped whitespace provera.
Novi test koristi realni PM/session sa jsdom-om i kontrolisanim dimenzijama, bez
browser-a ili layout engine-a. CSS izmene su pregledane i učitane kroz postojeći
fixture; stvarni mobile prikaz/focus outline nije fizički potvrđen. PM bundle
source i zavisnosti nisu menjani, pa rebuild nije bio potreban niti je pokretan.

Read-only UI/UX analiza i završni delta pregled nisu našli high/medium blocker.
Korisnička baza nije otvarana; drugi aplikacioni suite-ovi nisu pokretani. Broj
325 važi za navedeni izbor provera, ne za celu aplikaciju.

## Ograničenja i rizici

- Ovo je ograničeno doterivanje stabilnog MVP-a, bez potpune a11y sertifikacije
  ili novog vizuelnog dizajna. Screen reader, fizički fokus, touch, native select
  i stvarno prelamanje proverava korisnik.
- Context ostaje nemodalan; nije dodat focus trap koji bi ometao pisanje.
  Input i native player Escape se namerno ne pretvara u globalno zatvaranje.
- Veći touch target-i mogu povećati unutrašnji scroll postojećeg panela, ali ne
  menjaju book/toolbar geometriju. Proveriti veoma uzak i nizak ekran.
- Novi focus-mode feature, dodatne animacije, teme, wrapping i proširivanje
  funkcionalnosti ostaju van ove faze.

## Mini plan za tvoje testiranje

1. Refresh → otvori knjigu → **Uredi**. Proveri da su knjiga, +/font i Stranice
   na istom mestu i da se recovery/ZIP panel ne pojavljuje tokom normalnog pisanja.
2. Otvori **Stranice**, fokusiraj dugme strane i pritisni Escape: zatvara se samo
   panel, fokus se vraća na Stranice. Ponovi u Reading/Editor i užem prozoru.
   Escape iz polja naziva/fonta ili native player-a ne sme zatvoriti knjigu.
3. Otvori **+**, izaberi svaki alat, zatvori panel i ponovi. Proveri tastaturom
   da input/select/textarea/canvas imaju jasan fokus; gornji toolbar ostaje kompaktan.
4. Piši uz postojeću sliku/audio/video/simbol i sačekaj autosave. Ne sme biti
   treperenja, gubitka kursora ili ponovnog učitavanja medija. Promeni SR/EN,
   pa Reading/Editor: oznake i kontrole treba da se ažuriraju.
5. Na telefonu/touch prikazu proveri 16px tekst obrazaca, veća context/navigation
   dugmad, scroll unutar panela, olovku i native media kontrole. Proveri otvaranje
   knjige i reduced motion ako je uključen u sistemskim podešavanjima.

## Sledeća faza i status

Sledeća je **Faza 14 — završna integracija i QA**, posle tvoje provere i novog
nastavka. Faza 14 nije započeta.

**Status: PARTIAL samo za fizički prihvat koji obavlja korisnik.** Ograničene
UI/UX izmene, 325 kodnih testova, sintaksa i read-only pregled su PASS.
Browser/headless/blackbox nisu pokretani. Nema git commit/push-a.
