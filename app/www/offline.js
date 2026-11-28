// The app's offline screen (offline.html, shipped inside the app): goes back
// to Osiris as soon as the internet returns, either on its own or when
// "Try again" is pressed. If the site still can't be reached, the app shows
// this screen again.

const SITE = "https://osiris-ai.se/";

const goBack = () => {
  document.body.classList.add("is-back");
  // A short pause so the sprout can wake up before the page changes.
  setTimeout(() => window.location.replace(SITE), 450);
};

document.querySelector("#offline-retry").addEventListener("click", goBack);
window.addEventListener("online", goBack);
