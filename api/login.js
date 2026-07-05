const { send, error, readBody, createToken, readBin, env, verifyPassword, publicInvestor } = require('./_shared');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Metodo non consentito' });
  try {
    const { username, password } = await readBody(req);
    const u = String(username || '').trim();
    const p = String(password || '');

    if (u === env('ADMIN_USERNAME') && p === env('ADMIN_PASSWORD')) {
      const user = { sub: 'admin', role: 'admin', username: u, name: env('ADMIN_NAME') };
      return send(res, 200, { ok: true, token: createToken(user), user });
    }

    const data = await readBin();
    const investor = data.investors.find((i) => String(i.username || '').toLowerCase() === u.toLowerCase());
    if (!investor || investor.active === false || !verifyPassword(p, investor.salt, investor.passwordHash)) {
      return send(res, 401, { ok: false, error: 'Credenziali non valide' });
    }
    const user = { sub: investor.id, role: 'investor', username: investor.username, name: investor.name };
    return send(res, 200, { ok: true, token: createToken(user), user: { ...user, investor: publicInvestor(investor) } });
  } catch (err) { return error(res, err); }
};
