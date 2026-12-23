// Opens the live planner, so sign-in, plans and updates are the same as on the website.
const open = () => location.replace('https://planmint.vercel.app/?newtab');
if (navigator.onLine) open();
else {
  document.querySelector('#offline').hidden = false;
  document.querySelector('#retry').onclick = open;
  addEventListener('online', open);
}
