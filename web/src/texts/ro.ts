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
    patients: "Pacienți",
    waitingList: "Lista de așteptare",
    refunds: "Returnări",
    emails: "Emailuri",
    signIn: "Intrare angajați",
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
  saved: "Salvat",
  download: "Descărcați ca tabel",
  close: "Închideți",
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
    anyone: "Oricine",
    anyoneWhy: "Vedeți toate orele libere, iar noi alegem pe cineva care poate atunci.",
    when: "Când?",
    deposit: (amount, hours) =>
      `Pentru confirmare se plătește un avans de ${amount}. Îl primiți înapoi dacă anulați cu cel puțin ${hours} de ore înainte.`,
    forWhom: "Pentru cine?",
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
    searchHint: "Nume, email sau telefon.",
    nobody: "Nu am găsit pe nimeni.",
    add: "Adăugați un pacient nou",
    new: "Pacient nou",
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
    yours: "Programarea dumneavoastră",
    keepLink: "Păstrați adresa acestei pagini: cu ea puteți vedea sau anula programarea.",
    linkEmailed: "V-am trimis-o și pe email.",
    patient: "Pacient",
    notGiven: "nu a lăsat",
    pay: (amount) => `Plătiți avansul de ${amount}`,
    room: "Sala",
    toCalendar: "Adăugați în calendar",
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
    callPatient: "Pacientul nu are email, așa că sunați-l.",
    heldUntil: "Ora este păstrată până la",
    heldWhy: "Programarea se confirmă după plata avansului.",
    expired: "Avansul nu a fost plătit la timp, așa că ora a devenit liberă pentru alții.",
    paid: (amount) => `Avans plătit: ${amount}.`,
    refundDue: (amount) => `Avansul de ${amount} urmează să fie returnat.`,
    refunded: (amount) => `Avansul de ${amount} a fost returnat.`,
  },

  contact: {
    title: "Datele dumneavoastră",
    firstName: "Prenume",
    lastName: "Nume",
    phone: "Telefon",
    phoneHint: "Ca să vă putem suna dacă se schimbă ceva.",
    phoneFormat: "Doar cifre, spații, paranteze și cratime, de exemplu +373 60 000 000",
    emailHint: "Aici trimitem confirmarea și linkul pentru anulare.",
    emailOptional: "Email (opțional)",
    note: "Mesaj",
    noteOptional: "Mesaj pentru clinică (opțional)",
    consent: "Sunt de acord ca clinica să păstreze aceste date pentru programarea mea.",
    demo: "Acesta este un demo public și oricine poate vedea ce se scrie aici. Vă rugăm să nu folosiți date reale.",
  },

  find: {
    noEmails: "Site-ul nu trimite încă emailuri, așa că linkurile nu pot ajunge.",
    why: "Scrieți emailul cu care v-ați programat. Vă trimitem câte un link pentru fiecare programare viitoare, cu care o puteți vedea sau anula.",
    submit: "Trimiteți-mi linkurile",
    sentWhy: "Dacă există programări viitoare cu acest email, linkurile lor sunt pe drum.",
  },

  signIn: {
    forWhom: "Pagina este pentru angajații clinicii. Pacienții nu au nevoie de cont.",
    book: "Faceți o programare",
    forgot: "Ați uitat parola?",
  },

  move: {
    button: "Mutați programarea",
    title: "Alegeți altă oră",
    now: (when) => `Acum: ${when}.`,
    choose: "Alegeți o oră",
    confirm: (when) => `Mutați pe ${when}`,
  },

  repeat: {
    label: "Se repetă",
    never: "O singură dată",
    every: (weeks) => (weeks === 1 ? "În fiecare săptămână" : `La ${weeks} săptămâni`),
    times: "Numărul de vizite",
    done: (count) =>
      count === 1 ? "O vizită programată" : `${count} ${count >= 20 ? "de " : ""}vizite programate`,
    skipped: "În aceste zile ora era deja ocupată, așa că nu s-a programat nimic:",
  },

  waiting: {
    question: "Nu vi se potrivește nicio oră?",
    join: "Înscrieți-vă pe lista de așteptare",
    title: "Lista de așteptare",
    why: "Spuneți-ne când ați putea veni. Vă trimitem un email când se eliberează o oră.",
    from: "De la",
    to: "Până la",
    consent: "Sunt de acord ca clinica să păstreze aceste date, ca să îmi scrie.",
    joined: "Sunteți pe lista de așteptare",
    joinedWhy: "Vă scriem când se eliberează o oră. O primește cine o rezervă primul.",
    empty: "Nimeni nu așteaptă o oră liberă.",
    waits: "Așteaptă",
    told: "A primit email",
  },

  patients: {
    search: "Nume, email sau telefon",
    tag: "Etichetă",
    allTags: "Toate",
    visits: "Vizite",
    noShows: "Nu a venit",
    lastVisit: "Ultima vizită",
    details: "Date",
    appointments: "Programări",
    none: "Nicio programare până acum.",
    tags: "Etichete",
    tagsHint: "Separate prin virgulă, de exemplu: genunchi, fidel",
    notes: "Notițe",
    notesHint: "Notițele și etichetele le vede doar clinica.",
    open: "Deschideți fișa pacientului",
    erase: "Uitați acest pacient",
    eraseQuestion: "Uitați acest pacient?",
    eraseYes: "Da, uitați",
    eraseWhy:
      "Numele, contactele, notițele și mesajele se șterg definitiv. Vizitele rămân în evidență, fără nume.",
  },

  treatment: {
    notes: "Despre pacient",
    recommendations: "Recomandări",
    write: "Ce trebuie să facă pacientul. Le citește cu linkul din email.",
    before: "Vizite anterioare",
  },

  history: {
    title: "Istoric",
    patient: "pacient",
    booked: "Programată",
    paid: "Avans plătit",
    moved: "Mutată",
    cancelled: "Anulată",
    expired: "Expirată, pentru că avansul nu a fost plătit",
    completed: "Pacientul a venit",
    no_show: "Pacientul nu a venit",
    before: (when, who) => `Înainte: ${when}, ${who}`,
  },

  calendar: {
    button: "Vedeți agenda în calendarul propriu",
    title: "Agenda în calendarul dumneavoastră",
    why: "Adăugați această adresă în Google Calendar, Outlook sau pe telefon, ca un calendar de pe internet. Arată orele și serviciile, fără numele pacienților.",
    address: "Adresa",
    secret:
      "Oricine are această adresă vă poate vedea agenda. Dacă a ajuns la altcineva, faceți alta nouă.",
    copy: "Copiați adresa",
    copied: "Copiată",
    reset: "Faceți o adresă nouă",
  },

  rooms: {
    title: "Săli și aparate",
    why: "Când un serviciu are nevoie de o sală, două programări nu primesc niciodată aceeași sală în același timp.",
    add: "Adăugați o sală",
    edit: "Modificați sala",
    name: "Nume",
    active: "Poate fi folosită",
    closed: "Nu se folosește",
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
    breakMinutes: "Pauză după (minute)",
    rooms: "Are nevoie de una dintre săli",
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
