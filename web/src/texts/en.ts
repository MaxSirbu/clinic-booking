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
    refunds: "Refunds",
    emails: "Emails",
    signIn: "Sign in",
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
    when: "When?",
    deposit: (amount: string, hours: number) =>
      `A deposit of ${amount} confirms the appointment. You get it back if you cancel at least ${hours} hours before.`,
    signInAndConfirm: "Sign in and confirm",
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
    searchHint: "Name, email or phone. The patient needs an account.",
    nobody: "Nobody was found.",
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
    patient: "Patient",
    phone: "Phone",
    noPhone: "not given",
    pay: (amount: string) => `Pay the deposit of ${amount}`,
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
    heldUntil: "The time is kept until",
    heldWhy: "The appointment is confirmed after the deposit is paid.",
    expired: "The deposit was not paid in time, so the time became free for others.",
    paid: (amount: string) => `Deposit paid: ${amount}.`,
    refundDue: (amount: string) => `The deposit of ${amount} will be returned.`,
    refunded: (amount: string) => `The deposit of ${amount} was returned.`,
  },

  mine: {
    empty: "You have no upcoming appointments.",
    book: "Book an appointment",
    history: "History",
  },

  signIn: {
    forgot: "Forgot your password?",
    firstTime: "Is this your first appointment?",
    register: "Create an account",
  },

  register: {
    title: "Create an account",
    why: "You need an account to see and cancel your appointments.",
    phone: "Phone (optional)",
    phoneHint: "So we can call you if something changes.",
    passwordHint: "At least 10 characters. A few random words are a good choice.",
    submit: "Create the account",
    haveAccount: "Already have an account?",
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
