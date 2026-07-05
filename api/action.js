const { send, error, readBody, verifyToken, readBin, writeBin, requireAdmin, newId, hashPassword, addLog, filterForUser } = require('./_shared');

function n(v) { return Number.isFinite(Number(v)) ? Number(v) : 0; }
function s(v) { return String(v ?? '').trim(); }
function sanitizeProject(input, existing, data) {
  const now = new Date().toISOString();
  const participants = Array.isArray(input.participants) ? input.participants : [];
  const cleanedParticipants = participants
    .map((p) => ({ investorId: s(p.investorId), amount: Math.max(0, n(p.amount)) }))
    .filter((p) => p.investorId && p.amount > 0 && data.investors.some((i) => i.id === p.investorId));

  return {
    id: existing?.id || newId('prj'),
    name: s(input.name) || 'Nuovo progetto',
    type: ['standard', 'long', 'extra'].includes(input.type) ? input.type : 'standard',
    status: ['active', 'closed', 'paused'].includes(input.status) ? input.status : 'active',
    startDate: s(input.startDate),
    endDate: s(input.endDate),
    minPercent: Math.max(0, n(input.minPercent)),
    effectivePercent: Math.max(0, n(input.effectivePercent)),
    months: Math.max(1, Math.round(n(input.months) || 4)),
    notes: s(input.notes),
    participants: cleanedParticipants,
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Metodo non consentito' });
  try {
    const user = verifyToken(req);
    requireAdmin(user);
    const body = await readBody(req);
    const action = body.action;
    const data = await readBin();
    const now = new Date().toISOString();

    if (action === 'createInvestor' || action === 'updateInvestor') {
      const input = body.investor || {};
      const id = s(input.id);
      const existing = id ? data.investors.find((i) => i.id === id) : null;
      if (action === 'updateInvestor' && !existing) throw new Error('Investitore non trovato');
      const username = s(input.username);
      if (!username) throw new Error('Username obbligatorio');
      const duplicate = data.investors.find((i) => i.username.toLowerCase() === username.toLowerCase() && i.id !== id);
      if (duplicate) throw new Error('Username già esistente');
      const record = existing || { id: newId('inv'), createdAt: now };
      record.name = s(input.name) || username;
      record.username = username;
      record.active = input.active !== false;
      record.notes = s(input.notes);
      record.updatedAt = now;
      if (s(input.password)) {
        const hp = hashPassword(input.password);
        record.salt = hp.salt;
        record.passwordHash = hp.hash;
      } else if (!existing) {
        throw new Error('Password obbligatoria per nuovo investitore');
      }
      if (!existing) data.investors.unshift(record);
      addLog(data, user, `${existing ? 'Modificato' : 'Creato'} investitore ${record.name}`);
    }

    else if (action === 'deleteInvestor') {
      const id = s(body.id);
      const inv = data.investors.find((i) => i.id === id);
      if (!inv) throw new Error('Investitore non trovato');
      data.investors = data.investors.filter((i) => i.id !== id);
      data.projects.forEach((p) => { p.participants = (p.participants || []).filter((x) => x.investorId !== id); });
      data.movements = data.movements.filter((m) => m.investorId !== id);
      addLog(data, user, `Eliminato investitore ${inv.name}`);
    }

    else if (action === 'saveProject') {
      const input = body.project || {};
      const id = s(input.id);
      const index = id ? data.projects.findIndex((p) => p.id === id) : -1;
      const existing = index >= 0 ? data.projects[index] : null;
      const project = sanitizeProject(input, existing, data);
      if (index >= 0) data.projects[index] = project; else data.projects.unshift(project);
      addLog(data, user, `${existing ? 'Modificato' : 'Creato'} progetto ${project.name}`);
    }

    else if (action === 'deleteProject') {
      const id = s(body.id);
      const prj = data.projects.find((p) => p.id === id);
      if (!prj) throw new Error('Progetto non trovato');
      data.projects = data.projects.filter((p) => p.id !== id);
      data.movements = data.movements.filter((m) => m.projectId !== id);
      addLog(data, user, `Eliminato progetto ${prj.name}`);
    }

    else if (action === 'addMovement') {
      const input = body.movement || {};
      const project = data.projects.find((p) => p.id === s(input.projectId));
      if (!project) throw new Error('Progetto non trovato');
      const investor = data.investors.find((i) => i.id === s(input.investorId));
      if (!investor) throw new Error('Investitore non trovato');
      if (!project.participants.some((p) => p.investorId === investor.id)) throw new Error('Investitore non associato al progetto');
      const movement = {
        id: newId('mov'),
        projectId: project.id,
        investorId: investor.id,
        amount: Math.max(0, n(input.amount)),
        date: s(input.date) || new Date().toISOString().slice(0, 10),
        note: s(input.note),
        type: 'return',
        createdAt: now
      };
      if (movement.amount <= 0) throw new Error('Importo non valido');
      data.movements.unshift(movement);
      addLog(data, user, `Registrato rientro ${movement.amount}€ per ${investor.name} su ${project.name}`);
    }

    else if (action === 'deleteMovement') {
      const id = s(body.id);
      const mov = data.movements.find((m) => m.id === id);
      if (!mov) throw new Error('Movimento non trovato');
      data.movements = data.movements.filter((m) => m.id !== id);
      addLog(data, user, `Eliminato movimento ${mov.amount}€`);
    }

    else {
      throw new Error('Azione non riconosciuta');
    }

    const saved = await writeBin(data);
    return send(res, 200, { ok: true, data: filterForUser(saved, user) });
  } catch (err) { return error(res, err); }
};
