# Ghid: cum funcționează proiectul

Ghidul acesta te ajută să înțelegi codul, nu doar să-l rulezi. Mergi în ordine și deschide fișierele pe rând.

## Drumul unei programări

Ana alege „Masaj”, la Irina, marți la 10:00, și apasă pe buton. Ce se întâmplă:

1. **Pagina** trimite `POST /api/appointments`: [Booking.tsx](../web/src/pages/Booking.tsx).
2. **Paza** verifică dacă cererea vine de pe site-ul nostru și cine este Ana: [protection.ts](../server/src/protection.ts), [guards.ts](../server/src/auth/guards.ts).
3. **Ruta** verifică forma datelor și cheamă funcția potrivită: [routes.ts](../server/src/scheduling/routes.ts).
4. **Funcția `book`** verifică dacă ora e în program și liberă, apoi o salvează: [appointments.ts](../server/src/scheduling/appointments.ts).
5. **Baza de date** refuză dacă ora s-a ocupat între timp: [004_appointments.sql](../server/migrations/004_appointments.sql).
6. **Emailul** de confirmare intră în coadă și pleacă în câteva secunde: [outbox.ts](../server/src/email/outbox.ts).

## În ce ordine citești codul

| Pas | Fișier                                                                                      | Ce înveți                                   |
| --- | ------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1   | [001_catalog.sql](../server/migrations/001_catalog.sql)                                     | tabele, chei, legături, reguli `CHECK`      |
| 2   | [app.ts](../server/src/app.ts) și [main.ts](../server/src/main.ts)                          | cum pornește un server                      |
| 3   | [catalog/routes.ts](../server/src/catalog/routes.ts)                                        | cea mai simplă rută: citește și răspunde    |
| 4   | [slots.ts](../server/src/scheduling/slots.ts) și [testul lui](../server/test/slots.test.ts) | logică pură, fără bază de date              |
| 5   | [appointments.ts](../server/src/scheduling/appointments.ts)                                 | tranzacții, blocări, concurență             |
| 6   | [auth/](../server/src/auth)                                                                 | parole, sesiuni, roluri                     |
| 7   | [outbox.ts](../server/src/email/outbox.ts)                                                  | coadă de lucru cu reîncercare               |
| 8   | [payments.ts](../server/src/payments/payments.ts)                                           | mesaje care vin de două ori sau prea târziu |
| 9   | [ci.yml](../.github/workflows/ci.yml) și [Dockerfile](../Dockerfile)                        | verificare și livrare automată              |

Istoricul Git urmează aceeași ordine: `git log --reverse --oneline`. Cu `git show <commit>` vezi exact ce s-a adăugat la fiecare pas.

## Cuvinte pe care le vei întâlni

- **Migrare:** un fișier SQL numerotat care schimbă structura bazei. Fiecare se aplică o singură dată.
- **Tranzacție:** mai mulți pași care se salvează toți sau deloc.
- **Constrângere:** o regulă pe care baza de date o verifică singură.
- **Hash:** o amprentă a parolei. Din ea nu se poate afla parola.
- **Sesiune:** dovada că ești autentificat. Browserul ține un cod secret, iar serverul știe al cui este.
- **Webhook:** o cerere pe care Stripe o trimite serverului nostru când s-a plătit.
- **Idempotent:** poți repeta operația și rezultatul rămâne același.

## Întrebări de interviu

Încearcă să răspunzi singur, apoi verifică în cod.

1. De ce nu ajunge să verifici cu `SELECT` că ora e liberă, înainte de `INSERT`?
2. Dacă regula din baza de date oprește oricum suprapunerile, de ce `book` mai blochează și rândul specialistului?
3. Ce se întâmplă cu emailul dacă serverul de email e oprit când Ana se programează?
4. Stripe trimite același mesaj de trei ori. De ce primește Ana un singur email?
5. De ce primește Mihai 404, nu 403, când deschide programarea Anei?
6. De ce se păstrează prețul în `appointments`, dacă el există deja în `services`?
7. De ce serverul verifică rolul, dacă site-ul ascunde oricum paginile de administrare?
8. Ce s-ar strica dacă orele de lucru ar fi salvate în UTC?

## Exerciții

De la ușor la greu. Scrie întâi testul, apoi codul.

1. Adaugă la servicii un câmp „cum vă pregătiți” și arată-l pe cartonașul programării.
2. Limitează un pacient la cel mult 5 programări viitoare.
3. Lasă recepția să mute o programare la altă oră. Ce faci dacă ora nouă tocmai s-a ocupat?
4. Verifică adresa de email la înregistrare, printr-un link. Codul din `password-links.ts` e un bun început.
