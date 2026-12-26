// robots.txt theo RFC 9309: nhóm khớp dài nhất, luật khớp dài nhất, hỗ trợ * và $.
export function parseRobots(txt, agent) {
  const groups = []; let cur = null, inAgents = false;
  for (const line of txt.split(/\r?\n/)) {
    const m = line.replace(/#.*$/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2];
    if (k === 'user-agent') { if (!inAgents) { cur = { agents: [], rules: [], delay: null }; groups.push(cur); } cur.agents.push(v.toLowerCase()); inAgents = true; continue; }
    if (!cur) continue; inAgents = false;
    if (k === 'allow' || k === 'disallow') { if (v) cur.rules.push({ allow: k === 'allow', path: v }); }
    else if (k === 'crawl-delay') cur.delay = Number(v) > 0 ? Number(v) : null;
  }
  const a = agent.toLowerCase();
  const named = groups.filter((g) => g.agents.some((x) => x !== '*' && a.includes(x)));
  const use = named.length ? named : groups.filter((g) => g.agents.includes('*'));
  const rules = use.flatMap((g) => g.rules);
  const rx = (p) => new RegExp('^' + p.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$'));
  return {
    delaySec: Math.max(0, ...use.map((g) => g.delay || 0)),
    allowed(url) {
      const u = new URL(url), p = u.pathname + u.search;
      const hit = rules.filter((r) => rx(r.path).test(p)).sort((x, y) => y.path.length - x.path.length || (y.allow - x.allow))[0];
      return hit ? hit.allow : true;
    }
  };
}
