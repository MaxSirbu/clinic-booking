/** Everything the website says, in English. ro.ts has the same sentences in Romanian. */
export const en = {
  description:
    "Online appointments at the clinic: choose the service, the specialist and the time.",
  loading: "Loading…",
  minutes: (count: number) => `${count} minutes`,

  menu: {
    label: "Main",
    skip: "Skip to the content",
    newAppointment: "New appointment",
    myAppointments: "My appointments",
    myAgenda: "My agenda",
    agenda: "Agenda",
    specialists: "Specialists",
    services: "Services",
    waitingList: "Waiting list",
    refunds: "Refunds",
    emails: "Emails",
    signIn: "Staff sign-in",
    signOut: "Sign out",
  },

  // Words that several pages use.
  service: "Service",
  specialist: "Specialist",
  address: "Address",
  price: "Price",
  email: "Email",
  password: "Password",
  fullName: "Full name",
  save: "Save",
  cancel: "Cancel",
  add: "Add",
  remove: "Remove",
  close: "Close",
  back: "Back",
  next: "Next",

  status: {
    awaiting_payment: "Awaiting payment",
    confirmed: "Confirmed",
    completed: "Completed",
    no_show: "Did not come",
    cancelled: "Cancelled",
    expired: "Expired",
  },

  errors: {
    offline: "We cannot connect. Check your internet connection and try again.",
    noAnswer: "The server is not answering. Try again in a minute.",
    unexpected: "An unexpected error occurred.",
    pageFailed: "The page could not be loaded",
    tryAgain: "Try again",
    notFound: "This page does not exist",
    notFoundWhy: "The address is wrong, or the page is not for your account.",
    goToStart: "Go to the start",
  },

  booking: {
    title: "Choose when to visit the clinic",
    what: "What do you need?",
    nothingOffered: "The clinic has no services that can be booked online yet.",
    who: "With whom?",
    anyone: "Anyone",
    anyoneWhy: "We show every free time, and pick someone who is free then.",
    when: "When?",
    deposit: (amount: string, hours: number) =>
      `A deposit of ${amount} confirms the appointment. You get it back if you cancel at least ${hours} hours before.`,
    forWhom: "For whom?",
    continueToPayment: "Continue to payment",
    confirm: "Confirm the appointment",
  },

  card: { label: "Appointment card", day: "Day", hour: "Time" },

  week: {
    morning: "Morning",
    afternoon: "Afternoon",
    evening: "Evening",
    noTimes: "no free times",
    freeTimes: (count: number) => (count === 1 ? "1 free time" : `${count} free times`),
    searching: "Looking for free times…",
    empty: "There are no free times on these days. Try the next week.",
  },

  patient: {
    change: "Change",
    search: "Find the patient",
    searchHint: "Name, email or phone.",
    nobody: "Nobody was found.",
    add: "Add a new patient",
    new: "New patient",
  },

  agenda: {
    previousDay: "Previous day",
    nextDay: "Next day",
    today: "Today",
    chooseDay: "Choose the day",
    empty: "No appointments on this day.",
  },

  appointment: {
    title: "Appointment",
    yours: "Your appointment",
    keepLink: "Keep this page's address: with it you can see or cancel the appointment.",
    linkEmailed: "We sent it to your email too.",
    patient: "Patient",
    notGiven: "not given",
    pay: (amount: string) => `Pay the deposit of ${amount}`,
    room: "Room",
    toCalendar: "Add to calendar",
    came: "The patient came",
    didNotCome: "Did not come",
    cancel: "Cancel the appointment",
    cancelQuestion: "Cancel the appointment?",
    cancelYes: "Yes, cancel it",
    cancelNo: "No, keep it",
    depositBack: "The deposit will be returned.",
    depositLost: (hours: number) =>
      `The deposit is not returned, because there are less than ${hours} hours left.`,
    patientIsTold: "The patient will receive an email.",
    callPatient: "The patient has no email, so please call them.",
    heldUntil: "The time is kept until",
    heldWhy: "The appointment is confirmed after the deposit is paid.",
    expired: "The deposit was not paid in time, so the time became free for others.",
    paid: (amount: string) => `Deposit paid: ${amount}.`,
    refundDue: (amount: string) => `The deposit of ${amount} will be returned.`,
    refunded: (amount: string) => `The deposit of ${amount} was returned.`,
  },

  contact: {
    title: "Your details",
    firstName: "First name",
    lastName: "Last name",
    phone: "Phone",
    phoneHint: "So we can call you if something changes.",
    phoneFormat: "Only digits, spaces, brackets and dashes, for example +373 60 000 000",
    emailHint: "The confirmation and the link for cancelling are sent here.",
    emailOptional: "Email (optional)",
    note: "Message",
    noteOptional: "Message for the clinic (optional)",
    consent: "I agree that the clinic keeps these details for my appointment.",
    demo: "This is a public demo, and anyone can see what is written here. Please do not use your real details.",
  },

  find: {
    noEmails: "This website does not send emails yet, so the links cannot arrive.",
    why: "Write the email you booked with. We will send you a link for each upcoming appointment, with which you can see or cancel it.",
    submit: "Send me the links",
    sentWhy: "If there are upcoming appointments with this email, their links are on the way.",
  },

  signIn: {
    forWhom: "This page is for the people who work at the clinic. Patients need no account.",
    book: "Book an appointment",
    forgot: "Forgot your password?",
  },

  move: {
    button: "Move the appointment",
    title: "Choose another time",
    now: (when: string) => `Now: ${when}.`,
    choose: "Choose a time",
    confirm: (when: string) => `Move to ${when}`,
  },

  repeat: {
    label: "Repeats",
    never: "Only once",
    every: (weeks: number) => (weeks === 1 ? "Every week" : `Every ${weeks} weeks`),
    times: "Number of visits",
    done: (count: number) => (count === 1 ? "Booked one visit" : `Booked ${count} visits`),
    skipped: "These days were already taken, so nothing was booked on:",
  },

  waiting: {
    question: "No time suits you?",
    join: "Join the waiting list",
    title: "Waiting list",
    why: "Tell us when you could come. We will send you an email when a time becomes free.",
    from: "From",
    to: "To",
    consent: "I agree that the clinic keeps these details, to write to me.",
    joined: "You are on the waiting list",
    joinedWhy:
      "We will write to you when a time becomes free. The first person who books it gets it.",
    empty: "Nobody is waiting for a free time.",
    waits: "Waiting",
    told: "Got an email",
  },

  history: {
    title: "History",
    patient: "patient",
    booked: "Booked",
    paid: "Deposit paid",
    moved: "Moved",
    cancelled: "Cancelled",
    expired: "Expired, because the deposit was not paid",
    completed: "The patient came",
    no_show: "The patient did not come",
    before: (when: string, who: string) => `Before: ${when}, ${who}`,
  },

  calendar: {
    button: "See the agenda in my own calendar",
    title: "The agenda in your calendar",
    why: "Add this address in Google Calendar, Outlook or on your phone, as a calendar from the internet. It shows the times and the services, without the names of the patients.",
    address: "Address",
    secret:
      "Anyone with this address can see your agenda. If somebody else got it, make a new one.",
    copy: "Copy the address",
    copied: "Copied",
    reset: "Make a new address",
  },

  rooms: {
    title: "Rooms and equipment",
    why: "When a service needs a room, two appointments never get the same one at the same time.",
    add: "Add a room",
    edit: "Change the room",
    name: "Name",
    active: "Can be used",
    closed: "Not in use",
  },

  forgot: {
    why: "Write the email of your account and we will send you a link for a new password.",
    submit: "Send the link",
    sent: "Check your email",
    sentWhy:
      "If there is an account with this email, you will receive a link for choosing a new password. The link works for one hour.",
  },

  choosePassword: {
    title: "Choose your password",
    label: "New password",
    hint: "At least 10 characters.",
    submit: "Save the password",
    saved: "Your password is saved",
    savedWhy: "You can sign in with the new password.",
  },

  demoPayment: {
    title: "Demo payment",
    why: "This is a demonstration. Nothing is paid and no card is needed. On a real website, the payment page would open here.",
    pay: "Simulate the payment",
    later: "Pay later",
  },

  emails: {
    status: { pending: "Waiting", sent: "Sent", failed: "Failed" },
    noServer: "No email server is configured. Messages wait here and leave as soon as one is set.",
    empty: "No email has been sent yet.",
    error: (text: string) => `Error: ${text}`,
    retry: "Failed. Send again",
  },

  refunds: {
    title: "Deposits to return",
    how: "Return the money from the Stripe account, then note here that you did.",
    empty: "There is nothing to return.",
    appointmentOn: (day: string) => `appointment on ${day}`,
    done: "I returned the money",
  },

  services: {
    empty: "There are no services. Add the first one, so patients can book.",
    deposit: (amount: string) => `deposit ${amount}`,
    retired: "Retired",
    add: "Add a service",
    edit: "Change the service",
    new: "New service",
    name: "Name",
    nameEn: "Name in English (optional)",
    description: "Description",
    descriptionEn: "Description in English (optional)",
    minutes: "Duration (minutes)",
    breakMinutes: "Break after (minutes)",
    rooms: "Needs one of these rooms",
    price: "Price (lei)",
    depositLei: "Deposit (lei)",
    active: "Can be booked online",
    oldOnes: "Appointments that are already booked keep their old duration and price.",
  },

  specialists: {
    empty: "There are no specialists. Add the first one.",
    noHours: "no working hours",
    inactive: "Inactive",
    add: "Add a specialist",
    new: "New specialist",
    emailHint: "The link for choosing a password is sent here.",
    title: "Profession",
    titleEn: "Profession in English (optional)",
    bio: "About",
    bioEn: "About, in English (optional)",
    addressHint: "Patients see it when they book and in their emails.",
    offers: "Services offered",
    active: "Accepts online appointments",
    notFound: "This specialist does not exist.",
    profile: "Profile",
    account: (email: string) => `Account: ${email}`,
    saveProfile: "Save the profile",
    saved: "Saved.",
  },

  hours: {
    title: "Working hours",
    weekdays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    free: "Free",
    from: (day: string) => `${day}, from`,
    to: (day: string) => `${day}, to`,
    remove: (shift: string, day: string) => `Remove the shift ${shift}, ${day}`,
    add: (day: string) => `Add a shift on ${day}`,
    hint: "For a lunch break, add two shifts on the same day.",
    save: "Save the hours",
  },

  timeOff: {
    title: "Time off",
    empty: "No time off is planned.",
    first: "First day",
    last: "Last day",
    reason: "Reason (optional)",
    add: "Add the time off",
  },
};

export type Texts = typeof en;
