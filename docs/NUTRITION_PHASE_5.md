# Nutrition — faza 5: statistika i dnevni ciljevi

Datum: 11. novembar 2026.

Statistika zadržava odvojene prikaze **Plan** i **Zabeleženo**, kao i postojeće periode. U prvobitnoj implementaciji faze 5 pripremljeno je poređenje kalorija, proteina, ugljenih hidrata, masti i vlakana sa dnevnim ciljevima. Nedeljni cilj je zbir ciljeva koji su važili svakog od sedam dana, pa promena usred nedelje ne prepravlja prethodne dane.

Servis čuva pet dnevnih ciljeva sa datumom početka važenja. Datum može biti danas ili u budućnosti. Prvo podešavanje čuva prethodne neutralne referentne vrednosti kao početnu istoriju; kasnije promene ih ne prepisuju. Ponovno čuvanje za isti današnji ili budući datum menja samo taj datum. Pregled plana koristi cilj važeći za izabrani dan. Evidencija pojedenog i dalje koristi svoj sačuvani nutritivni snapshot.

Pripremljeni obračun ciljeva ne daje izmišljeni procenat za dan bez unosa ili nepotpun nutritivni podatak. Nedeljni procenat je predviđen tek kada svaki dan ima unos i svi potrebni nutritivni podaci su potpuni. Plan ostaje jasno označen kao plan; ne predstavlja pojedenu hranu.

Istorija je opciona kolekcija `nutritionGoalHistory` u postojećem Nutrition zapisu verzije 1. Stari zapisi bez nje ostaju čitljivi. Ne menja se verzija baze, ne brišu se postojeći planovi, recepti ili unosi. Neispravna prisutna istorija se odbija tokom učitavanja/uvoza umesto tihog pražnjenja.

## Privremeno odloženo

Korisnički ciljevi će dugoročno biti centralizovani kroz **Kreator ciljeva**. Zato su obrazac za podešavanje nutritivnih ciljeva i poređenje sa njima privremeno uklonjeni iz prikaza Nutrition statistike. Servis, istorija, sačuvani ciljevi, validacija i testovi ostaju u kodu. Prikazi **Plan** i **Zabeleženo** nastavljaju da koriste stvarne nutritivne podatke. Integracija sa Kreatorom ciljeva i poseban UI za njih nisu deo trenutne izmene.

## Kratka ručna provera po završetku faze

1. U Statistici otvori **Plan** i **Zabeleženo** za isti dan i proveri da se prikazuju odgovarajuće stvarne nutritivne vrednosti.
2. Proveri da u oba prikaza nema obrasca za nutritivne ciljeve ni panela poređenja sa ciljevima; isto važi posle osvežavanja aplikacije.
3. Proveri nedeljni prikaz i dan bez unosa: postojeći spisak obroka i oznake nedostajućih nutritivnih podataka treba da ostanu funkcionalni.

Browser i black box provere ostaju korisniku. Automatski testovi su pokrenuti tek nakon završetka implementacije cele faze.

## Automatska provera

Nutrition **74/74**, Storage **69/69**, Mentor **194/194**. Provereni su datumi važenja, istorijske reference, oba trajna adaptera, backup/restore, nepotpuni podaci i razdvajanje Plana od Zabeleženog.

Posle privremenog skrivanja UI: Nutrition **74/74** i ciljani Storage/backup testovi **36/36**. Provere potvrđuju da su paneli za ciljeve odsutni iz oba prikaza Statistike, dok Plan i Zabeleženo i dalje prikazuju stvarne vrednosti.

## Izmenjeni fajlovi

- `js/nutrition/services/goals.service.js` — čitanje i upis datiranih ciljeva u postojeću transakciju.
- `js/nutrition/inventory-storage.js`, `js/data/validation/legacy-payload.validators.js`, `js/data/migration/legacy-to-indexeddb.service.js`, `js/data/normalization/legacy-domain-normalizer.service.js`, `js/data/admin/indexeddb-admin.facade.js` — opciona istorija ciljeva, validacija i prenos kroz postojeći storage/backup tok.
- `js/nutrition/tabs/statistika.js`, `js/nutrition/services/intake-selectors.js` — obrazac, dnevno/nedeljno poređenje i jasno označena nepotpunost unosa.
- `js/nutrition/tabs/pregled.js` — cilj koji važi na izabrani dan.
- `js/nutrition/nutrition.js`, `js/nutrition/nutrition-storage.js` — čuvanje obrasca bez ponovnog renderovanja tokom kucanja.
- `js/nutrition/nutrition-data.js`, `js/nutrition/nutrition.css` — SR/EN tekstovi i prilagodljiv prikaz.
- `lazyLoader.js`, `index.html` — učitavanje servisa i osvežena verzija resursa.
- `tests/nutrition/goals-service.test.js`, `tests/nutrition/statistics-planned.test.js`, `tests/nutrition/overview-micronutrients.test.js`, `tests/storage/nutrition-phase1-safety.test.js`, `tests/storage/backup-roundtrip.test.js` — ciljane regresione provere.
