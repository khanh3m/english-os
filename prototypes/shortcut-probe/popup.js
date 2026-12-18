chrome.commands.getAll((cmds) => {
  const rows = document.getElementById('rows');
  for (const c of cmds.filter((x) => x.name.startsWith('probe-')).sort((x, y) => x.description.localeCompare(y.description))) {
    const tr = document.createElement('tr');
    const a = document.createElement('td'); a.textContent = c.description;
    const b = document.createElement('td');
    b.textContent = c.shortcut || 'chưa gán'; b.className = c.shortcut ? 'ok' : 'miss';
    tr.append(a, b); rows.append(tr);
  }
});
