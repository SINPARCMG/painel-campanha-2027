const { logado } = require('./_auth');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!logado(req)) return res.status(401).json({ erro: 'login' });
  const base = process.env.SHEET_URL, chave = process.env.SHEET_TOKEN;
  if (!base || !chave) return res.status(500).json({ erro: 'Painel sem a ligação com a planilha (SHEET_URL / SHEET_TOKEN).' });
  try {
    const r = await fetch(`${base}?acao=dados&chave=${encodeURIComponent(chave)}`, { redirect: 'follow' });
    const txt = await r.text();
    let j; try { j = JSON.parse(txt); } catch { return res.status(502).json({ erro: 'A planilha ainda não está com o script novo (versão 2). Veja o passo a passo.' }); }
    res.status(200).json(j);
  } catch (e) {
    res.status(502).json({ erro: 'Não consegui ler a planilha: ' + e.message });
  }
};
