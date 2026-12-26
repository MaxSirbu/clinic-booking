# Clinic booking

[![CI](https://github.com/MaxSirbu/clinic-booking/actions/workflows/ci.yml/badge.svg)](https://github.com/MaxSirbu/clinic-booking/actions/workflows/ci.yml)

Online appointments for a clinic. Patients choose a service, a specialist and a free time;
specialists see their agenda; the reception manages everything else. The website, the emails and the error
messages are in English and Romanian.

**[Try the live demo](https://clinic-booking-r4w3.onrender.com)** with the [accounts below](#run-it). The first page can
take a minute, because the free server sleeps when nobody uses it.

![Choosing a time: the appointment card on the right fills in as the patient chooses](docs/booking.jpg)

## What it does

- **Patients** book, pay a deposit, see their appointments and cancel them.
- **Specialists** see their day and note who came.
- **The reception** books for patients and manages services, specialists, working hours, time off, refunds and emails.
- **By itself**, the system sends confirmations and reminders, and frees the times nobody paid for.

![The agenda of a day, one column per specialist](docs/agenda.jpg)

## Run it

You need [Node.js 24](https://nodejs.org). PostgreSQL is downloaded with the other packages.

```sh
npm install
npm run db      # starts PostgreSQL; leave it running and open a second terminal
npm run seed    # adds a made-up clinic
npm run dev     # http://localhost:5173
```

With Docker, one command starts everything on http://localhost:3000, with a mailbox on http://localhost:8025:

```sh
docker compose --profile app up --build
```

Demo accounts, all with the password `clinica-demo-2027`:

| Role       | Email                   |
| ---------- | ----------------------- |
| Patient    | `ana@example.com`       |
| Specialist | `andrei@clinic.example` |
| Reception  | `admin@clinic.example`  |

The API documentation is at `/api/docs`. Settings are explained in [.env.example](.env.example).

## How it works

```
Browser ── React website
   │  /api
Fastify server ── PostgreSQL
   │
   └─ every 10 seconds: reminders, waiting emails, unpaid appointments
```

| Part     | Built with                                        |
| -------- | ------------------------------------------------- |
| Server   | TypeScript, Fastify, SQL written by hand, no ORM  |
| Database | PostgreSQL 18, numbered migrations                |
| Website  | React, TanStack Query, Vite                       |
| Tests    | Node's test runner, against a real PostgreSQL     |
| Delivery | Docker, GitHub Actions, GitHub Container Registry |

### Two people cannot get the same time

Checking whether a time is free and then saving it is not enough: two requests can both see it
as free. Here PostgreSQL itself refuses overlapping appointments:

```sql
CONSTRAINT specialist_is_free EXCLUDE USING gist (
  specialist_id WITH =,
  tstzrange(starts_at, ends_at) WITH &&
) WHERE (status NOT IN ('cancelled', 'expired'))
```

A [test](server/test/booking.test.ts) sends 10 requests for the same time at once and expects exactly one to succeed.

### Other decisions

- **Emails go through a queue in the database.** They are saved together with the appointment, so a mail server that is down never loses a booking. Failed emails are tried again, later each time.
- **Payments can arrive twice, or too late.** A repeated message changes nothing. If the time was taken in the meantime, the deposit is marked for refund.
- **Appointments keep their own price and duration.** Changing a service does not rewrite history.
- **Working hours are local time, appointments are exact moments.** PostgreSQL converts between them, so nothing moves when the clocks change.
- **Sessions live on the server**, in an `HttpOnly` cookie. The database has only hashes of tokens, and Argon2id hashes of passwords.
- **Someone else's appointment "does not exist".** The answer is 404 and not 403, because even the fact that a person has an appointment is private. For the same reason, emails never name the service.
- **The website uses the server's types**, so a change in the API that breaks a page is found before it runs.
- **A missing translation does not compile.** Both languages share one type, with no library. The account remembers the language, because reminders are written when nobody is on the website.

## Tests

```sh
npm test
npm run lint
npm run typecheck
```

## Use it for a real clinic

Describe the clinic in a file like [clinic.example.json](clinic.example.json) and run this on an empty database:

```sh
npm run setup clinic.json
```

It prints the link where the reception chooses its password. The clinic's own website can link straight to a
service: `/?service=Consultation`. Set `CLINIC_LANGUAGE` to `en` or `ro` to choose what visitors see first.

## Put it online

`render.yaml` describes the demo for [Render](https://render.com): choose New > Blueprint and pick the repository.
Every version that passes the tests on `main` is also published as `ghcr.io/maxsirbu/clinic-booking`.

For Stripe, set `PAYMENTS=stripe`, `STRIPE_SECRET_KEY` (a test key) and `STRIPE_WEBHOOK_SECRET`, and send
the events `checkout.session.completed` and `checkout.session.async_payment_succeeded` to `/api/webhooks/stripe`.

## Known limits

- This is a learning project. Before real patients use it, the clinic needs a legal check of how health data is handled.
- The handling of Stripe's messages is tested, but the payment page has not been tried with a Stripe account yet.
- Email addresses are not verified at registration, and the form reveals when an email already has an account.
- Refunds are made by hand in Stripe, then noted in the application.
