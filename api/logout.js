const { limparCookie } = require('./_auth');
module.exports = (req, res) => { res.setHeader('Set-Cookie', limparCookie()); res.setHeader('Cache-Control', 'no-store'); res.status(200).json({ ok: true }); };
