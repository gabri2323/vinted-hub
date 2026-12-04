// 💳 Capturas de finanzas desde el móvil (2026-12-04). Pestaña «💳 Finanzas» de reto.html.
//
// El usuario: «quiero poderle enviar capturas de pantalla con transferencias, el motivo por qué lo hice y que en base
// a eso pueda llevar un registro de mis finanzas». La captura es grande para una orden del Control (máx. 2000
// caracteres), así que va aparte: aquí se guarda y se deja en la cola del Control una orden `fin_captura` {id, motivo}.
//
//   Cara del móvil (con la clave del enlace en `c`, la misma del Control):
//     POST   /api/finanzas {c, imagen: "data:image/jpeg;base64,…", motivo[, tipo, banco, gasto]}   -> {ok, id}
//            tipo «saldo» (🏁 Primer saldo, 2026-12-04): la captura es la app del banco y Gemini lee el SALDO de cada
//            cuenta; con `banco` (la clave de un banco de la lista) es el saldo de ESE banco.
//            tipo «factura» (12-04, «si es comida del mes que me deje subir la factura para que la IA lo guarde y anote
//            los precios y los alimentos»): el ticket de la compra; con `gasto` (la clave del pago en Mis finanzas) se
//            une a ese pago. Gemini lee cada producto y lo apunta en 🥗 Comida.
//   Cara del PC (cabecera x-hub-token):
//     GET    /api/finanzas?id=ID     -> {ok, imagen, motivo}   (la baja para que Gemini la lea)
//     DELETE /api/finanzas?id=ID     -> la borra (ya apuntada). Si no, se borra sola a los 7 días.
//
// Aquí NO se lee ni se apunta nada: lo hace el PC (app/finanzas_movil.py), que es quien tiene Gemini y la base del Reto.
import { controlFoto, finCapturaGuardar, finCapturaLeer, finCapturaBorrar } from '../lib/almacen.js';
import { checkToken, fail } from '../lib/auth.js';

const ID = /^[A-Za-z0-9_-]{4,40}$/;
const IMAGEN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const BANCO = /^[A-Za-z0-9_-]{1,60}$/;
const MAX_IMAGEN = 3500000;      // ~2,6 MB de imagen; la web la reduce antes (suele quedar en 300-700 KB)

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  try {
    const q = req.query || {};

    if (req.method === 'GET' || req.method === 'DELETE') {          // el PC
      if (!checkToken(req, res)) return;
      const id = String(q.id || '');
      if (!ID.test(id)) return res.status(400).json({ ok: false, error: 'id no válido' });
      if (req.method === 'DELETE') {
        await finCapturaBorrar(id);
        return res.status(200).json({ ok: true });
      }
      const d = await finCapturaLeer(id);
      if (!d) return res.status(404).json({ ok: false, error: 'esa captura ya no está' });
      return res.status(200).json({ ok: true, imagen: d.imagen, motivo: d.motivo || '', en: d.en,
                                    tipo: d.tipo || '', banco: d.banco || '', gasto: d.gasto || '' });
    }

    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'método no permitido' });
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    // El móvil: solo con la clave del enlace (la que puso el PC en su foto del Control).
    const c = String(b.c || '').trim();
    if (c.length < 16) return res.status(404).json({ ok: false, error: 'no encontrado' });
    const f = await controlFoto();
    if (!f || f.token !== c) return res.status(404).json({ ok: false, error: 'no encontrado' });

    const imagen = String(b.imagen || '');
    if (imagen.length > MAX_IMAGEN) return res.status(413).json({ ok: false, error: 'la captura es demasiado grande' });
    if (!IMAGEN.test(imagen)) return res.status(400).json({ ok: false, error: 'falta la captura (jpg, png o webp)' });
    const motivo = String(b.motivo || '').trim().slice(0, 300);
    const tipo = b.tipo === 'saldo' || b.tipo === 'factura' ? b.tipo : '';
    const banco = tipo === 'saldo' && BANCO.test(String(b.banco || '')) ? String(b.banco) : '';
    const gasto = tipo === 'factura' && BANCO.test(String(b.gasto || '')) ? String(b.gasto) : '';
    const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    await finCapturaGuardar(id, imagen, motivo, { tipo, banco, gasto });
    return res.status(200).json({ ok: true, id });
  } catch (e) {
    fail(res, e);
  }
}
