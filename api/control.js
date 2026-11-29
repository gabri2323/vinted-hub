// 🎮 Control remoto del PC desde el móvil (2026-11-29). Pestaña «Control» de reto.html.
//
// El usuario: «hazme una versión móvil para órdenes y chequeo de procesos, de qué está en cola, pausar, quitar, un
// centro de control pero con el móvil […] que esto sea como un control remoto». El PC está tras CGNAT y no puede
// recibir nada: PREGUNTA él. Cada 30 s (cada 4 s mientras la pestaña está abierta en el móvil) sube su foto y se
// lleva las órdenes que haya.
//
//   Cara del PC (cabecera x-hub-token):
//     POST /api/control {token, estado?}        -> guarda la foto (si viene) y DEVUELVE las órdenes pendientes
//   Cara del móvil (con la clave del enlace en `c`):
//     GET  /api/control?c=CLAVE                 -> la última foto del PC
//     POST /api/control {c, orden: {id, accion, args}}  -> deja la orden en la cola
//
// Aquí NO se decide nada: el hub solo guarda y reparte. El PC solo hace las acciones de SU lista (app/control_movil.py),
// tira las órdenes viejas (más de 10 min) y apunta qué pasó con cada una en la foto siguiente.
import { controlPc, controlFoto, controlMeter } from '../lib/almacen.js';
import { checkToken, fail } from '../lib/auth.js';

const ACCION = /^[a-z][a-z_]{1,39}$/;
const ID = /^[A-Za-z0-9_-]{4,40}$/;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  try {
    const b = (req.method === 'POST' && req.body && typeof req.body === 'object') ? req.body : {};

    if (req.method === 'POST' && req.headers['x-hub-token']) {         // el PC
      if (!checkToken(req, res)) return;
      const token = String(b.token || '').trim();
      if (token.length < 16) return res.status(400).json({ ok: false, error: 'falta el token (16+)' });
      const estado = b.estado && typeof b.estado === 'object' ? b.estado : null;
      const ordenes = await controlPc(token, estado);
      return res.status(200).json({ ok: true, ordenes });
    }

    // El móvil: solo con la clave del enlace (la misma que puso el PC en su foto).
    const c = String((req.method === 'GET' ? (req.query && req.query.c) : b.c) || '').trim();
    if (c.length < 16) return res.status(404).json({ ok: false, error: 'no encontrado' });
    const f = await controlFoto();
    if (!f || f.token !== c) return res.status(404).json({ ok: false, error: 'no encontrado' });

    if (req.method === 'GET') {
      return res.status(200).json({ ok: true, estado: f.estado, updated_at: f.updated_at, ahora: new Date().toISOString() });
    }
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'método no permitido' });

    const o = b.orden && typeof b.orden === 'object' ? b.orden : {};
    const accion = String(o.accion || '');
    const id = String(o.id || '');
    const args = o.args && typeof o.args === 'object' && !Array.isArray(o.args) ? o.args : {};
    if (!ACCION.test(accion) || !ID.test(id)) return res.status(400).json({ ok: false, error: 'orden no válida' });
    if (JSON.stringify(args).length > 2000) return res.status(400).json({ ok: false, error: 'orden demasiado grande' });
    const esperan = await controlMeter({ id, accion, args, en: Date.now() });
    return res.status(200).json({ ok: true, esperan });
  } catch (e) {
    fail(res, e);
  }
}
