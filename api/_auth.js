const crypto = require('crypto');
const NOME = 'painel_sessao';
const DURACAO = 60 * 60 * 12; // 12 horas

const segredo = () => process.env.SESSION_SECRET || '';
const assinar = txt => crypto.createHmac('sha256', segredo()).update(txt).digest('base64url');

function criarCookie() {
  const corpo = Buffer.from(JSON.stringify({ exp: Date.now() + DURACAO * 1000 })).toString('base64url');
  return `${NOME}=${corpo}.${assinar(corpo)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${DURACAO}`;
}
const limparCookie = () => `${NOME}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;

function logado(req) {
  if (!segredo()) return false;
  const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(NOME + '='));
  if (!m) return false;
  const [corpo, ass] = m.slice(NOME.length + 1).split('.');
  if (!corpo || !ass) return false;
  const esperado = assinar(corpo);
  if (ass.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(ass), Buffer.from(esperado))) return false;
  try { return JSON.parse(Buffer.from(corpo, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}

function igual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}
module.exports = { criarCookie, limparCookie, logado, igual };
