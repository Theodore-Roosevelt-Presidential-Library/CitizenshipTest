/*
 * Citizenship Test settings.
 *
 * The Firebase web settings are public by design: the Firestore rules (firebase/firestore.rules)
 * decide what a browser may do. Leave projectId empty to run in demo mode: nothing is saved and
 * the state tracker shows sample numbers with a "Sample data" label.
 */
window.CIVICS_CONFIG = {
  firebase: {
    projectId: "trpl-citizenship-test",
    apiKey: "AIzaSyCSc7BAVKEtbg6X4QuiHcQbVKdzLtZ6uao"
  },
  siteUrl: "https://citizenshiptest.labs.trlibrary.com/",

  // The real 2025 test: up to 20 questions, 12 right to pass. The Firestore rules expect 20 and 12.
  questionsPerTest: 20,
  passMark: 12,

  // A state shows its average once this many people from it have finished.
  minTakers: 5,

  // After the one official try, let people practice. Practice rounds are never saved or counted.
  allowPractice: true,

  // How long the "already taken" cookie lasts, in days.
  lockDays: 365,

  // Shown at the end. Leave url empty to hide it.
  cta: {
    heading: "Citizenship is a job, not a title",
    text: "Find nonpartisan voting tools, registration deadlines and what T.R. did on Election Day.",
    label: "Get ready to vote",
    url: "https://www.trlibrary.com/vote?utm_source=citizenshiptest&utm_medium=embed&utm_campaign=citizenship_test"
  },

  // Optional T.R. quotation on the results screen. Empty by default: a quotation must be checked
  // word for word against the Library's verified list before it goes here (see README).
  quote: { text: "", source: "" }
};
