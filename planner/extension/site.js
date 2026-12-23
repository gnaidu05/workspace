// Runs only on the Planmint website: when plans sync there, asks the extension to fetch them for its reminders.
let was = null;
const look = () => {
  const is = localStorage.getItem('shapeday.sync');
  if (is === was) return; was = is;
  if (is) try { chrome.runtime.sendMessage('sync').catch(() => {}); } catch { clearInterval(timer); } // the extension was removed or updated
};
const timer = setInterval(look, 2000); look();
