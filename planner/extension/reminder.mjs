const q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
$('what').textContent = q.get('title'); $('when').textContent = q.get('message');
document.title = `${q.get('title')}: Planmint`;
const url = q.get('url') || '';
if (/^https?:\/\//i.test(url)) { $('link').href = url; $('link').hidden = false; $('link').onclick = () => setTimeout(() => window.close(), 100); }
$('ok').onclick = () => window.close();
document.onkeydown = (e) => { if (e.key === 'Escape') window.close(); };
