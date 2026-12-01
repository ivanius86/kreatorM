# Nutrition — faza 4: završetak osnovnog toka

Datum: 11. novembar 2026.

Evidencija pojedenog iz prvobitnog plana urađena je u dokumentovanoj fazi 3. Korisnik je za sledeći korak izabrao završetak osnovnog toka koji je bio preskočen. Ova faza zato uvodi sledeće:

- Arhiviranje i vraćanje recepata, uz izbor aktivne ili arhivirane biblioteke u Receptima.
- Arhiva čuva isti recept i ID. Postojeći planovi, rezervacije, favoriti i nutritivni snapshot ostaju sačuvani. Arhivirani recept ne može se izabrati za novi obrok; postojeći plan može se izmeniti. Izmena samog recepta ne vraća ga automatski iz arhive.
- Akcija „Recept od namirnice“ otvara stvarnu formu sa izabranom namirnicom, bez izmišljene količine ili snimanja pre korisničke potvrde.
- Kupovina iz nedeljnog spiska prihvata jedan zahtev dok upis traje. Ponovni klik tokom tog upisa ne dodaje drugi paket; neuspešan upis dozvoljava ponovni pokušaj.

Arhiva koristi opciono polje `archivedAt` u postojećem receptu. Stariji recepti bez tog polja ostaju aktivni. Nema brisanja ili promene verzije baze. Kupovina i dalje prati izabranu nedelju i već postojeće obračune rezervacija. Zaštita od ponovnog klika važi unutar otvorene aplikacije, ne predstavlja deduplikaciju nezavisnih kupovina iz više tabova.

Personalizovani ciljevi, dalja statistika, generički CSV/JSON import namirnica i napredni Mentor nisu deo ovog koraka.

## Kratka korisnička provera — po završetku faze

1. Napravi privremeni recept, planiraj obrok i zabeleži pojedeno. Arhiviraj recept: treba da nestane iz aktivne biblioteke i izbora za nove obroke; postojeći obrok i zabeleženi unos moraju ostati.
2. U Receptima izaberi „Arhivirani recepti“, izmeni naziv i osveži aplikaciju. Recept treba da ostane u arhivi. Izaberi „Vrati recept“: treba ponovo da bude dostupan za novo planiranje.
3. U Namirnicama izaberi namirnicu i „Recept od namirnice“. Forma treba da sadrži tu namirnicu, a količina ostaje prazna dok je sam ne uneseš. Odustajanje ne sme ništa sačuvati.
4. U nedeljnoj kupovini brzo dvaput klikni „Kupljeno“ za privremeni sastojak. U zalihama treba da nastane jedan paket za tu potvrdu, a manjak treba ponovo da se obračuna.

Browser i black box provere ostaju korisniku. Automatske provere pokreću se tek po završetku implementacije cele faze.

## Automatska provera

Nutrition **64/64**, Storage **64/64**, Mentor **194/194**. Storage uključuje arhiviranje, čuvanje i vraćanje za oba adaptera i backup sa arhiviranim receptom. Provere novih UI tokova pokrivaju izbor namirnice, skrivanje arhive iz novih obroka, očuvanje postojećeg kalendara i ponovljeni klik/neuspešan upis kupovine.

## Izmenjeni fajlovi

- `js/nutrition/services/planning.service.js` — transakcijsko arhiviranje/vraćanje i provera pri novom planiranju.
- `js/nutrition/components/planning-forms.js` — početni sastojak iz Namirnica i izbor aktivnih recepata za novi obrok.
- `js/nutrition/tabs/recepti.js` — aktivna/arhivirana biblioteka, akcije arhiviranja i vraćanja, prikaz greške.
- `js/nutrition/tabs/plan-ishrane.js` — arhiva se ne nudi u biblioteci za novo planiranje; stari obroci zadržavaju recept.
- `js/nutrition/nutrition.js` — povezivanje akcija i zaštita potvrde kupovine.
- `js/nutrition/nutrition-inventory-i18n.js` — novi tekstovi na SR/EN.
- `js/nutrition/nutrition.css` — mali razmak dugmeta za pregled arhive.
- `lazyLoader.js`, `index.html` — osvežene verzije Nutrition resursa.
- `tests/nutrition/basic-flow.test.js`, `tests/nutrition/plan-calendar.test.js` — provere UI tokova i kalendara.
- `tests/storage/nutrition-phase1-safety.test.js`, `tests/storage/backup-roundtrip.test.js` — trajnost arhive za oba adaptera i backup.
- `docs/NUTRITION_PHASE_4.md` — obuhvat, rezultati i lista korisničkih provera.
