# Dnevnik — okvir i zajednicke foto-kontrole

Implementirano 2026-11-19.

Fotografija ostaje iza providnog otvora originalnog PNG okvira sa lepljivom
trakom. Okvir je dekorativni sloj, a ne nova korisnicka fotografija. Izvorni
Blob, media ID, opis i postojeci tekst ostaju sacuvani.

U rezimu uredjivanja mouse-over fotografije prikazuje samo simbole tik uz ram,
a mouse-out ih skriva: rotacija ulevo/udesno po 5 stepeni, smanjivanje/povecavanje po 10%,
zakljucavanje/otkljucavanje, zamena i brisanje. Nema spoljnog pravougaonika,
pozadine trake, dugmeta "Izaberi element" niti formulara za fotografije.
Oba move simbola su uklonjena. Fotografija se pomera prevlacenjem same slike,
ukljucujuci tek umetnutu sliku. Obican klik/dvoklik i pokret manji od 4 px ne
upisuju polozaj. Preview ne menja dokument; pointerup je jedan undo korak.
Escape, pointercancel, gubitak pointer capture-a i promena rezima vracaju preview
bez upisa. Za vreme preview-a flow slike ostaje privremeno zauzet njen prostor;
isti DOM i Blob URL se vracaju pri otkazivanju. Touch zadrzava kontrole na izbor.
Dodavanje fotografije odmah otvara sistemski izbor fajlova. Dvoklik na sliku
ili olovka otvaraju izbor zamenske fotografije. Zamena cuva ID elementa,
opis, ram, ugao i polozaj; undo vraca prethodni medija zapis.
Prva izmena fotografije u toku teksta koristi postojeci slobodan polozaj;
slika i okvir dele polozaj, ugao, velicinu i ugaone resize rucke.
Direktne kontrole zatvaraju kontekstualni formular uz ocuvanu selekciju i rucke.
Zakljucavanje blokira ove izmene. Citanje skriva kontrole.

Rotacija je opciono polje `placement.rotation`; odsustvo znaci nula stepeni.
Fotografije koriste opciono `placement.allowOverflow` radi dozvoljenog prelaska
dekoracije; stvarna unutrasnja fotografija ostaje u granicama svoje strane.
Opcioni `placement.reserveFlow` cuva originalno mesto flow fotografije nakon
prelaska na pomeranje, kao i pri resize-u/rotaciji i ponovnom ucitavanju.
Nema promene IndexedDB seme niti automatskog prepisivanja starih dokumenata.
Rotacija se cuva zajedno sa dokumentom, recovery nacrtima i kompletnim ZIP-om.
Fotografija ne moze preko ivice prostora za pisanje/sliku svoje strane, niti
prevlacenjem moze na susednu stranu. Samo vidljivi papir/traka rama moze preci
ivicu najvise 20 CSS px, i kada je grupa rotirana. Transparentna margina PNG-a
ne odredjuje granicu. Ista geometrija vazi za preview, potvrdu i prikaz.
Stari overflow zapisi se pri ucitavanju uklapaju samo za prikaz, bez automatskog
prepisivanja sacuvanih koordinata. Novi korisnicki gest cuva korigovani polozaj.
Medija sloj je sibling tekstualnog viewport-a u istom book surface-u, pa tekst
ostaje clipped, a dozvoljeni prelazak rama ostaje vidljiv. Ostali mediji ostaju bounded.
Asinhrona zamena koristi monoton generacijski token; otkazivanje, novi picker,
zatvaranje ili izlazak iz uredjivanja ponistavaju prethodnu operaciju i pri
ponovnom izboru iste fotografije. Originalni zapis se tada ne prepisuje.
Originalne proporcije/izvor fotografije ostaju u medija zapisu; prikaz popunjava
otvor okvira i moze vizuelno kadrirati fotografiju.

## Kod provere

- Zavrsna provera Dnevnika i storage-a: **338/338 PASS**.
- JavaScript sintaksa poslednje izmene: **4/4 PASS**.
- Lokalni runtime paket obnovljen: 676939 bajtova, 11 MIT paketa.
- SHA-256 kopiranog okvira odgovara originalnom fajlu iz Downloads.
- Pregled koda: ispravljeni nalazi vezani za selekciju, idempotentno uklapanje
  i otkazivanje asinhrone zamene;
  bez preostalih konkretnih medium/high nalaza.
- Browser/blackbox provere nisu izvrsene.

## Mini test plan za korisnika

1. Osvezi aplikaciju, izaberi fotografiju u + meniju i proveri da se odmah
   otvara izbor fajla, bez formulara. Umetni uspravnu i polozenu fotografiju.
2. Predji misem preko slike pa izadji: simboli treba da se pojave i nestanu,
   bez move simbola i bez pravougaonika. Prevuci sliku ka sve cetiri ivice:
   fotografija mora ostati unutra, a ram sme preci najvise 20 px. Probaj rotaciju,
   minus/plus, ugaone rucke i Escape tokom draga, uz ista ogranicenja.
3. Dvoklikom ili olovkom zameni sliku, pa probaj undo/redo. Otkazi drugi izbor
   fajla i proveri da je slika ostala ista. Probaj brisanje simbolom x i undo.
4. Zakljucaj/otkljucaj katanac; zatvori i ponovo ucitaj aplikaciju.
   Proveri granicu fotografije/rama, ugao, velicinu i opis;
   u rezimu citanja kontrole treba da budu skrivene.
5. Ubaci fotografiju blizu kraja leve i desne strane. Pomeranje ka pregibu,
   kao i prvi drag tek umetnute slike, ne smeju je prebaciti na drugu stranu.
   Proveri isto nakon reload-a.

## Izmenjeni fajlovi i razlog

- `assets/journal/frames/vintage-torn-tape.png` — neizmenjena kopija korisnickog okvira.
- `js/journal/services/journal-media-views.js` — slojevi fotografije/okvira i direktne kontrole.
- `js/journal/services/journal-rich-editor.js` — zajednicke transformacije i PM cuvanje/istorija.
- `js/journal/services/journal-positioned-view.js` — projekcija ugla i uklapanje prikaza.
- `js/journal/services/journal-placement-controller.js` — resize u lokalnim osama rotirane slike.
- `js/journal/services/journal-editor-shell.js` — zatvaranje formulara uz ocuvanu selekciju.
- `js/journal/data/journal-placement.js` — validacija opcionog ugla i ogranicenje rotiranih granica.
- `js/journal/data/journal.model.js` — sacuvani izlazak preko ivice dozvoljen samo fotografijama.
- `js/journal/richtext/elements.js` — zastita zakljucane rotacije i pri otkljucavanju.
- `js/journal/prototype/book-prototype.js` — povezivanje direktnih kontrola sa shell-om.
- `js/journal/prototype/rich-editor.css` — slojevi okvira i izgled male trake sa simbolima.
- `js/i18n/journal-book-prototype.js` — SR/EN pristupacni nazivi kontrola.
- `js/vendor/journal-richtext.bundle.js` — obnovljen lokalni runtime paket.
- `index.html`, `lazyLoader.js` — osvezene verzije resursa zbog browser kesiranja.
- `tests/journal/placement-core.test.js` — uglovi, granice, idempotentnost, resize i lock.
- `tests/journal/placement-ui.test.js` — zajednicke kontrole, stabilan DOM/Blob, istorija i reload.
- `tests/journal/placement-storage.test.js` — rotacija kroz cuvanje i ZIP restore.
- `tests/journal/images-ui.test.js` — direktni picker, zamena/brisanje i otkazana zamena bez kasnih upisa.
- `tests/journal/ui-polish.test.js` — azurirana provera menija koji ostaju formulari za druge tipove sadrzaja.
- `tests/journal/final-integration.test.js` — validacija novog lokalnog PNG resursa.
- `docs/JOURNAL_BOOK_PROTOTYPE.md` — azurirano ponasanje trenutnog Dnevnika.
- `docs/JOURNAL_PHOTO_FRAME.md` — ovaj izvestaj i mini test plan.

### Fajlovi poslednje izmene: direktni drag i hover

- `js/journal/services/journal-placement-controller.js` — pointer sesija, prag i stabilni capture target.
- `js/journal/services/journal-positioned-view.js` — privremeni flow preview bez zamene foto DOM-a.
- `js/journal/services/journal-media-views.js` — drag na fotografiji i uklanjanje move alatke.
- `js/journal/services/journal-rich-editor.js` — inicijalna geometrija, hover i jedan commit na kraju draga.
- `js/journal/prototype/rich-editor.css` — mouse-over/mouse-out kontrole i grab kursor.
- `index.html`, `lazyLoader.js` — osvezene verzije resursa.
- `tests/journal/placement-ui.test.js` — click/drag/hover/cancel regresije.
- `tests/journal/final-integration.test.js` — upotreba novog draga umesto uklonjenog dugmeta.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`, `docs/JOURNAL_PHOTO_FRAME.md` — ponasanje i mini plan.

### Najnovija izmena: granice fotografije i iste strane

Unutrasnja fotografija ostaje unutar svoje izvedene strane. Vidljivi okvir
papira/trake sme preci ivicu najvise 20 CSS px. Pri racunanju rotacije koriste
se stvarni pomeraji centara fotografije i rama unutar cele PNG grupe.
Granice cvrstog rama su izmerene iz dostavljenog PNG-a i prosirene za 2 izvorna
piksela; providna margina slike ne zaustavlja pomeranje ranije nego sto treba.
Pravilo se koristi pri drag preview-u, resize-u, rotaciji, cuvanju i prikazu.

Rezervacija originalnog flow prostora ima iste CSS dimenzije/margine kao
fotografija pre prvog pomeranja. Ne menja se sa njenim kasnijim resize-om.
To cuva stranu tokom prevlacenja i posle reload-a bez cuvanja fizickog page ID-ja.
Promena teksta, fonta ili viewport-a i dalje prirodno menja izvedenu paginaciju.

Stari overflow zapisi se bez upisa prikazuju uklopljeno u stranu. Tek novi
korisnicki gest moze potvrditi ispravljeni polozaj. Izvorni mediji ostaju isti.

Fajlovi ove izmene:

- `js/journal/data/journal-placement.js` — aperture/frame geometrija i zajednicki fit.
- `js/journal/data/journal.model.js` — validacija photo-only rezervacije.
- `js/journal/richtext/elements.js` — reserveFlow validacija komande i lock zastita.
- `js/journal/services/journal-placement-controller.js` — iste granice za drag i resize.
- `js/journal/services/journal-positioned-view.js` — bezbedan prikaz i rezervisano flow mesto.
- `js/journal/services/journal-rich-editor.js` — fit na potvrdi/transformaciji i rezervacija na prvom gestu.
- `js/journal/services/journal-media-views.js` — CSS aperture koordinate iz zajednicke geometrije.
- `js/journal/prototype/rich-editor.css` — identicni flow/spacer stilovi i fallback fotografije.
- `js/vendor/journal-richtext.bundle.js` — obnovljen runtime paket.
- `index.html`, `lazyLoader.js` — osvezene verzije resursa.
- `tests/journal/placement-core.test.js` — svi uglovi fotografije/rama i lock rezervacije.
- `tests/journal/placement-ui.test.js` — desna strana, reload, stari zapisi i computed spacer stil.
- `tests/journal/placement-storage.test.js` — rezervacija kroz atomicki save i ZIP restore.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`, `docs/JOURNAL_PHOTO_FRAME.md` — trenutno ponasanje i provere.

### Ispravka pocetnog povecavanja

Prerani limit je bio vezan za ceo PNG canvas (ukljucujuci providnu marginu),
pa uploadovana slika sirine jedne strane nije mogla odmah da raste. Granica
velicine sada uzima u obzir stvarni otvor fotografije. Canvas sme biti veci od
strane, ali konacni fit i dalje cuva fotografiju unutar njene strane i vidljivi
ram najvise 20 CSS px preko ivice. Pravilo je isto za znak + i ugaone rucke.
Izvorni fajlovi i postojeci zapisi se ne migriraju/prepisuju pri ucitavanju.

Mini provera: uploaduj novu sliku i odmah izaberi + ili povuci ugaonu rucku,
bez prethodnog smanjivanja. Zatim nastavi do granice stranice, probaj undo/redo
i reload. Fotografija mora ostati unutra, ram u dozvoljenih 20 px, a velicina
mora ostati sacuvana.

Fajlovi ove ispravke:

- `js/journal/data/journal-placement.js` — granice canvas-a bez providne margine.
- `js/journal/services/journal-rich-editor.js` — isti limit za dugmad +/-.
- `js/vendor/journal-richtext.bundle.js` — obnovljen runtime paket.
- `index.html`, `lazyLoader.js` — osvezene verzije resursa.
- `tests/journal/placement-core.test.js` — veci canvas uz iste granice stvarne slike.
- `tests/journal/placement-ui.test.js` — prvo povecavanje dugmetom i ugaonom ruckom.
- `tests/journal/placement-storage.test.js` — cuvanje/ZIP sa canvas sirinom vecom od strane.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`, `docs/JOURNAL_PHOTO_FRAME.md` — ponasanje i mini plan.
