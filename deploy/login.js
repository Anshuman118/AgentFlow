const el = id => document.getElementById(id);
async function call(path,data) {
  const res = await fetch('/api/'+path,data ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  } : {});
  const result = await res.json();
  if (!res.ok) throw new Error(result.detail || 'Please try again.');
  return result;
}

function openDashboard(user) {
  el('entry').remove();
  el('workspace').replaceWith(el('workspace').content);
  const box = el('accountBox');
  el('signedAs').textContent = user.email;
  el('endpoint').textContent = location.origin+'/mcp';
  el('accountBtn').onclick = () => box.showModal();
  el('logoutBtn').onclick = async () => {
    try { await call('logout',{}); location.replace('/'); }
    catch { el('clientNotice').textContent = 'Sign out failed. Please retry.'; }
  };
  const key = el('clientKey');
  box.onclose = () => {
    key.value = '';
    key.hidden = true;
    el('clientNotice').textContent = '';
  };
  for (const action of ['rotate','revoke']) {
    el(action+'Btn').onclick = async () => {
      if (!confirm('Invalidate any previous agent token?')) return;
      try {
        const result = await call('client',{action});
        key.hidden = !result.token;
        key.value = result.token || '';
        el('clientNotice').textContent = result.token ? 'Copy now. This token is shown once.' : 'Token revoked.';
      } catch(error) { el('clientNotice').textContent = error.message; }
    };
  }
  const script = document.createElement('script');
  script.src = '/console.js';
  document.body.append(script);
}
const form = el('signIn'), button = form.querySelector('button');
form.onsubmit = async event => {
  event.preventDefault();
  button.disabled = true;
  try {
    await call('login', Object.fromEntries(new FormData(form)));
    form.reset();
    openDashboard(await call('session'));
  } catch(error) {
    el('notice').textContent = error.message;
    button.disabled = false;
  }
};
try { openDashboard(await call('session')); }
catch(error) {
  el('notice').textContent = error.message;
  button.disabled = false;
}
