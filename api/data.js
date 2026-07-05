const { send, error, verifyToken, readBin, filterForUser } = require('./_shared');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { ok: false, error: 'Metodo non consentito' });
  try {
    const user = verifyToken(req);
    const data = await readBin();
    return send(res, 200, { ok: true, user, data: filterForUser(data, user) });
  } catch (err) { return error(res, err); }
};
