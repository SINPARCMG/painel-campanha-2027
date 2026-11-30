const { criarCookie, igual } = require('./_auth');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erro: 'metodo' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  const okU = igual(b.usuario || '', process.env.PAINEL_USUARIO || '');
  const okS = igual(b.senha || '', process.env.PAINEL_SENHA || '');
  if (!process.env.PAINEL_USUARIO || !process.env.PAINEL_SENHA || !process.env.SESSION_SECRET || !(okU && okS)) {
    await new Promise(r => setTimeout(r, 900)); // freia tentativas de adivinhar a senha
    return res.status(401).json({ erro: 'Usuário ou senha incorretos.' });
  }
  res.setHeader('Set-Cookie', criarCookie());
  res.status(200).json({ ok: true });
};
