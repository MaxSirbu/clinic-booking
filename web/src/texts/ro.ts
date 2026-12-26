import type { Texts } from "./en.ts";

/** Everything the website says, in Romanian. A sentence missing here does not compile. */
export const ro: Texts = {
  description: "Programări online la clinică: alegeți serviciul, specialistul și ora.",
  loading: "Se încarcă…",
  // "19 minute", but "20 de minute": Romanian adds "de" from 20 up.
  minutes: (count) => {
    const rest = count % 100;
    return `${count} ${count >= 20 && (rest === 0 || rest >= 20) ? "de " : ""}minute`;
  },

  menu: {
    label: "Principal",
    skip: "Treceți la conținut",
    newAppointment: "Programare nouă",
    myAppointments: "Programările mele",
    myAgenda: "Agenda mea",
    agenda: "Agenda",
    specialists: "Specialiști",
    services: "Servicii",
    refunds: "Returnări",
    emails: "Emailuri",
    signIn: "Intrați în cont",
    signOut: "Ieșiți",
  },

  service: "Serviciu",
  specialist: "Specialist",
  address: "Adresa",
  price: "Preț",
  email: "Email",
  password: "Parola",
  fullName: "Nume și prenume",
  save: "Salvați",
  cancel: "Renunțați",
  add: "Adăugați",
  remove: "Ștergeți",
  back: "Înapoi",
  next: "Înainte",

  status: {
    awaiting_payment: "Așteaptă plata",
    confirmed: "Confirmată",
    completed: "Încheiată",
    no_show: "Neprezentat",
    cancelled: "Anulată",
    expired: "Expirată",
  },

  errors: {
    offline: "Nu ne putem conecta. Verificați internetul și încercați din nou.",
    noAnswer: "Serverul nu răspunde. Încercați din nou peste un minut.",
    unexpected: "A apărut o eroare neașteptată.",
    pageFailed: "Pagina nu s-a putut încărca",
    tryAgain: "Încercați din nou",
    notFound: "Pagina nu există",
    notFoundWhy: "Adresa este greșită sau pagina nu este pentru contul dumneavoastră.",
    goToStart: "Mergeți la început",
  },

  booking: {
    title: "Alegeți când veniți la clinică",
    what: "Pentru ce veniți?",
    nothingOffered: "Clinica nu are încă servicii care se pot programa online.",
    who: "La cine?",
    when: "Când?",
    deposit: (amount, hours) =>
      `Pentru confirmare se plătește un avans de ${amount}. Îl primiți înapoi dacă anulați cu cel puțin ${hours} de ore înainte.`,
    signInAndConfirm: "Intrați în cont și confirmați",
    continueToPayment: "Continuați la plată",
    confirm: "Confirmați programarea",
  },

  card: { label: "Cartonașul programării", day: "Ziua", hour: "Ora" },

  week: {
    morning: "Dimineața",
    afternoon: "După-amiaza",
    evening: "Seara",
    noTimes: "nicio oră liberă",
    freeTimes: (count) => (count === 1 ? "o oră liberă" : `${count} ore libere`),
    searching: "Căutăm orele libere…",
    empty: "Nu sunt ore libere în aceste zile. Încercați săptămâna următoare.",
  },

  patient: {
    change: "Schimbați",
    search: "Căutați pacientul",
    searchHint: "Nume, email sau telefon. Pacientul are nevoie de un cont.",
    nobody: "Nu am găsit pe nimeni.",
  },

  agenda: {
    previousDay: "Ziua anterioară",
    nextDay: "Ziua următoare",
    today: "Azi",
    chooseDay: "Alegeți ziua",
    empty: "Nicio programare în această zi.",
  },

  appointment: {
    title: "Programare",
    patient: "Pacient",
    phone: "Telefon",
    noPhone: "nu a lăsat",
    pay: (amount) => `Plătiți avansul de ${amount}`,
    came: "Pacientul a venit",
    didNotCome: "Nu a venit",
    cancel: "Anulați programarea",
    cancelQuestion: "Anulați programarea?",
    cancelYes: "Da, anulați",
    cancelNo: "Nu, păstrați",
    depositBack: "Avansul va fi returnat.",
    depositLost: (hours) =>
      `Avansul nu se returnează, pentru că mai sunt mai puțin de ${hours} de ore.`,
    patientIsTold: "Pacientul va primi un email.",
    heldUntil: "Ora este păstrată până la",
    heldWhy: "Programarea se confirmă după plata avansului.",
    expired: "Avansul nu a fost plătit la timp, așa că ora a devenit liberă pentru alții.",
    paid: (amount) => `Avans plătit: ${amount}.`,
    refundDue: (amount) => `Avansul de ${amount} urmează să fie returnat.`,
    refunded: (amount) => `Avansul de ${amount} a fost returnat.`,
  },

  mine: {
    empty: "Nu aveți nicio programare în viitor.",
    book: "Faceți o programare",
    history: "Istoric",
  },

  signIn: {
    forgot: "Ați uitat parola?",
    firstTime: "Sunteți la prima programare?",
    register: "Creați un cont",
  },

  register: {
    title: "Creați un cont",
    why: "Aveți nevoie de cont ca să vedeți și să anulați programările.",
    phone: "Telefon (opțional)",
    phoneHint: "Ca să vă putem suna dacă se schimbă ceva.",
    passwordHint: "Cel puțin 10 caractere. Câteva cuvinte la întâmplare sunt o alegere bună.",
    submit: "Creați contul",
    haveAccount: "Aveți deja cont?",
  },

  forgot: {
    why: "Scrieți emailul contului și vă trimitem un link pentru o parolă nouă.",
    submit: "Trimiteți linkul",
    sent: "Verificați emailul",
    sentWhy:
      "Dacă există un cont cu acest email, veți primi un link pentru alegerea unei parole noi. Linkul este valabil o oră.",
  },

  choosePassword: {
    title: "Alegeți parola",
    label: "Parola nouă",
    hint: "Cel puțin 10 caractere.",
    submit: "Salvați parola",
    saved: "Parola este salvată",
    savedWhy: "Puteți intra în cont cu parola nouă.",
  },

  demoPayment: {
    title: "Plată de probă",
    why: "Aceasta este o demonstrație. Nu se plătește nimic și nu este nevoie de card. Pe un site real, aici s-ar deschide pagina de plată.",
    pay: "Simulați plata",
    later: "Plătiți mai târziu",
  },

  emails: {
    status: { pending: "În așteptare", sent: "Trimis", failed: "Eșuat" },
    noServer:
      "Serverul de email nu este configurat. Mesajele așteaptă aici și pleacă imediat ce acesta este setat.",
    empty: "Nu a fost trimis încă niciun email.",
    error: (text) => `Eroare: ${text}`,
    retry: "Eșuat. Trimiteți din nou",
  },

  refunds: {
    title: "Avansuri de returnat",
    how: "Returnați banii din contul Stripe, apoi notați aici că ați făcut-o.",
    empty: "Nu aveți nimic de returnat.",
    appointmentOn: (day) => `programarea din ${day}`,
    done: "Am returnat banii",
  },

  services: {
    empty: "Nu există servicii. Adăugați primul, ca pacienții să se poată programa.",
    deposit: (amount) => `avans ${amount}`,
    retired: "Retras",
    add: "Adăugați un serviciu",
    edit: "Modificați serviciul",
    new: "Serviciu nou",
    name: "Nume",
    nameEn: "Nume în engleză (opțional)",
    description: "Descriere",
    descriptionEn: "Descriere în engleză (opțional)",
    minutes: "Durata (minute)",
    price: "Preț (lei)",
    depositLei: "Avans (lei)",
    active: "Se poate programa online",
    oldOnes: "Programările deja făcute păstrează durata și prețul vechi.",
  },

  specialists: {
    empty: "Nu există specialiști. Adăugați primul.",
    noHours: "fără program de lucru",
    inactive: "Inactiv",
    add: "Adăugați un specialist",
    new: "Specialist nou",
    emailHint: "Aici primește linkul pentru alegerea parolei.",
    title: "Specialitate",
    titleEn: "Specialitate în engleză (opțional)",
    bio: "Despre",
    bioEn: "Despre, în engleză (opțional)",
    addressHint: "Pacienții o văd la programare și în emailuri.",
    offers: "Ce servicii oferă",
    active: "Primește programări online",
    notFound: "Specialistul nu există.",
    profile: "Profil",
    account: (email) => `Contul: ${email}`,
    saveProfile: "Salvați profilul",
    saved: "Salvat.",
  },

  hours: {
    title: "Program de lucru",
    weekdays: ["Luni", "Marți", "Miercuri", "Joi", "Vineri", "Sâmbătă", "Duminică"],
    free: "Liber",
    from: (day) => `${day}, de la`,
    to: (day) => `${day}, până la`,
    remove: (shift, day) => `Ștergeți intervalul ${shift}, ${day}`,
    add: (day) => `Adăugați un interval ${day}`,
    hint: "Pentru o pauză de prânz, puneți două intervale în aceeași zi.",
    save: "Salvați programul",
  },

  timeOff: {
    title: "Zile libere",
    empty: "Nicio zi liberă planificată.",
    first: "Prima zi",
    last: "Ultima zi",
    reason: "Motiv (opțional)",
    add: "Adăugați zilele libere",
  },
};
