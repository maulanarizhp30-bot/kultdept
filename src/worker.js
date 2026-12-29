const PROJECT_ID = 'windy-zepplin-f6t0w';
const DATABASE_ID = 'kultdept-db';
const FIREBASE_WEB_API_KEY = 'AIzaSyARBHVZh982Zi8jiScx8yEx68WpL1eYtz8';
const ADMIN_EMAILS = ['maulanarizhp01@gmail.com', 'arilarrizqi1@gmail.com'];

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatIDR(amount) {
  const num = Number(amount) || 0;
  return 'Rp ' + Math.round(num).toLocaleString('id-ID');
}

function cleanWaNumber(phone) {
  let digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  return digits;
}

function decodeFsValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(decodeFsValue);
  }
  if ('mapValue' in val) {
    const out = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFsValue(v);
    }
    return out;
  }
  return null;
}

function decodeFsDocument(docJson) {
  const out = {};
  const fields = docJson?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFsValue(v);
  }
  return out;
}

async function verifyAdminToken(idToken) {
  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!resp.ok) return null;
  const data = await resp.json();
  const user = data?.users?.[0];
  if (!user || !user.email || user.emailVerified !== true) return null;
  if (!ADMIN_EMAILS.includes(String(user.email).toLowerCase())) return null;
  return user;
}

async function fetchAuthorizedDoc(collection, docId, idToken) {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${collection}/${encodeURIComponent(docId)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!resp.ok) return null;
  const raw = await resp.json();
  return decodeFsDocument(raw);
}

function wrapEmailLayout(badgeText, title, bodyHtml) {
  return `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#08080a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f4f3ef;">
  <div style="max-width:600px;margin:0 auto;background:#111114;border:1px solid #27272a;padding:28px;">
    <div style="font-family:monospace;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c81e1e;margin-bottom:8px;">
      ● ${escapeHtml(badgeText)}
    </div>
    <h1 style="margin:0 0 18px;font-size:22px;line-height:1.25;letter-spacing:0.5px;color:#f4f3ef;text-transform:uppercase;">
      ${escapeHtml(title)}
    </h1>
    ${bodyHtml}
    <div style="margin-top:24px;padding-top:18px;border-top:1px solid #27272a;">
      <a href="https://kultdept.store/admin" style="display:inline-block;background:#f4f3ef;color:#08080a;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;letter-spacing:1px;text-transform:uppercase;">
        Buka Panel Admin KULTDEPT® →
      </a>
    </div>
    <p style="margin:18px 0 0;font-family:monospace;font-size:11px;color:#71717a;">
      Notifikasi otomatis dari kultdept.store · Dikirim ke admin resmi KULTDEPT®.
    </p>
  </div>
</body>
</html>`.trim();
}

function buildOrderEmail(order, isProof) {
  const code = order.orderCode || '-';
  const totalStr = formatIDR(order.total);
  const waNum = cleanWaNumber(order.shippingPhone);
  const items = Array.isArray(order.items) ? order.items : [];
  const itemsRowsHtml = items
    .map((i) => {
      const specs = [`Size ${i.size || '-'}`];
      if (i.fitModel) specs.push(i.fitModel);
      if (i.color) specs.push(i.color);
      return `
        <tr>
          <td style="padding:8px 0;border-bottom:1px solid #27272a;color:#f4f3ef;font-size:13px;">
            <strong>${escapeHtml(i.name)}</strong><br/>
            <span style="font-family:monospace;font-size:11px;color:#a1a1aa;">${escapeHtml(specs.join(' · '))} × ${Number(i.qty) || 1}</span>
          </td>
          <td style="padding:8px 0;border-bottom:1px solid #27272a;text-align:right;font-family:monospace;font-size:13px;color:#f4f3ef;">
            ${formatIDR((Number(i.price) || 0) * (Number(i.qty) || 1))}
          </td>
        </tr>`;
    })
    .join('');

  const itemsPlain = items
    .map((i) => `- ${i.name} (Size ${i.size}${i.fitModel ? ' · ' + i.fitModel : ''}${i.color ? ' · ' + i.color : ''}) x ${i.qty} = ${formatIDR((Number(i.price) || 0) * (Number(i.qty) || 1))}`)
    .join('\n');

  const proofHtml = isProof
    ? `<div style="background:#172554;border:1px solid #3b82f6;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#dbeafe;">
         <strong>BUKTI PEMBAYARAN SUDAH DIUPLOAD</strong><br/>
         Pengirim: ${escapeHtml(order.paymentSenderName || '-')}${order.paymentNote ? `<br/>Catatan: ${escapeHtml(order.paymentNote)}` : ''}<br/>
         Silakan buka Panel Admin untuk cek foto bukti transfer &amp; verifikasi pesanan.
       </div>`
    : '';

  const subject = isProof
    ? `[KULTDEPT® BUKTI BAYAR] ${code} — ${totalStr} (Perlu Verifikasi)`
    : `[KULTDEPT® ORDER BARU] ${code} — ${totalStr}`;

  const bodyHtml = `
    ${proofHtml}
    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:13px;color:#d4d4d8;">
      <tr><td style="padding:4px 0;color:#a1a1aa;">Kode Order</td><td style="padding:4px 0;text-align:right;font-family:monospace;color:#f4f3ef;"><strong>${escapeHtml(code)}</strong></td></tr>
      <tr><td style="padding:4px 0;color:#a1a1aa;">Pembayaran</td><td style="padding:4px 0;text-align:right;font-family:monospace;color:#f4f3ef;">${escapeHtml(String(order.paymentMethod || '').toUpperCase())} (${escapeHtml(order.paymentChannel || '-')})</td></tr>
      <tr><td style="padding:4px 0;color:#a1a1aa;">Kurir</td><td style="padding:4px 0;text-align:right;color:#f4f3ef;">${escapeHtml(order.courierName || '-')} (${formatIDR(order.shippingCost)})</td></tr>
      ${Number(order.discount) > 0 ? `<tr><td style="padding:4px 0;color:#a1a1aa;">Promo (${escapeHtml(order.promoCode || '')})</td><td style="padding:4px 0;text-align:right;color:#86efac;">-${formatIDR(order.discount)}</td></tr>` : ''}
      <tr><td style="padding:6px 0;color:#f4f3ef;font-weight:700;">TOTAL TAGIHAN</td><td style="padding:6px 0;text-align:right;font-family:monospace;font-size:16px;color:#f4f3ef;font-weight:700;">${totalStr}</td></tr>
    </table>

    <div style="background:#09090b;border:1px solid #27272a;padding:14px;margin-bottom:16px;">
      <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#a1a1aa;margin-bottom:6px;">ITEM PESANAN</div>
      <table style="width:100%;border-collapse:collapse;">${itemsRowsHtml}</table>
    </div>

    <div style="background:#09090b;border:1px solid #27272a;padding:14px;font-size:13px;color:#d4d4d8;line-height:1.5;">
      <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#a1a1aa;margin-bottom:6px;">DATA PEMBELI &amp; ALAMAT</div>
      <strong style="color:#f4f3ef;">${escapeHtml(order.shippingName)}</strong><br/>
      WA/HP: ${waNum ? `<a href="https://wa.me/${waNum}" style="color:#93c5fd;">${escapeHtml(order.shippingPhone)}</a>` : escapeHtml(order.shippingPhone)} · ${escapeHtml(order.shippingEmail)}<br/>
      ${escapeHtml(order.shippingAddress)}, ${escapeHtml(order.shippingCity)}, ${escapeHtml(order.shippingProvince)} ${escapeHtml(order.shippingPostal)}
      ${order.shippingNote ? `<br/>Catatan: ${escapeHtml(order.shippingNote)}` : ''}
    </div>`;

  const htmlBody = wrapEmailLayout(
    isProof ? 'Verifikasi Pembayaran Masuk' : 'Order Baru Masuk',
    isProof ? `Bukti Transfer — ${code}` : `Order Baru — ${code}`,
    bodyHtml
  );

  const textBody = [
    isProof ? `BUKTI PEMBAYARAN MASUK: ${code}` : `ORDER BARU KULTDEPT: ${code}`,
    `Total: ${totalStr} | Metode: ${String(order.paymentMethod || '').toUpperCase()} (${order.paymentChannel || '-'})`,
    isProof ? `Pengirim: ${order.paymentSenderName || '-'} | Catatan: ${order.paymentNote || '-'}` : '',
    '',
    'Item:',
    itemsPlain,
    '',
    `Pembeli: ${order.shippingName} (${order.shippingPhone} / ${order.shippingEmail})`,
    `Alamat: ${order.shippingAddress}, ${order.shippingCity}, ${order.shippingProvince} ${order.shippingPostal}`,
    `Kurir: ${order.courierName} (${formatIDR(order.shippingCost)})`,
    '',
    'Buka Admin: https://kultdept.store/admin',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, htmlBody, textBody };
}

function buildPreorderEmail(po, isProof = false) {
  const code = po.preorderCode || '-';
  const qty = Number(po.qty) || 1;
  const isDp = po.paymentPlan === 'dp';
  const planText = po.paymentPlan ? (isDp ? 'DP 50%' : 'Lunas 100%') : 'Reguler';
  const bill = typeof po.billAmount === 'number' ? po.billAmount : Number(po.estimatedTotal) || 0;
  const estStr = bill > 0 ? formatIDR(bill) : 'Harga Coming Soon';
  const shipStr = typeof po.shippingCost === 'number' ? (po.shippingCost === 0 ? 'GRATIS' : formatIDR(po.shippingCost)) : '-';
  const grandTotal = typeof po.grandTotal === 'number' ? po.grandTotal : (Number(po.estimatedTotal) || 0) + (Number(po.shippingCost) || 0);
  const rem = typeof po.remainingAmount === 'number' ? po.remainingAmount : 0;
  const waNum = cleanWaNumber(po.customerPhone);
  const subject = isProof
    ? `[KULTDEPT® BUKTI BAYAR PO] ${code} — ${estStr} (${planText})`
    : `[KULTDEPT® PRE-ORDER BARU] ${code} — ${po.productName || 'Artikel'} (${qty} pcs · ${planText})`;

  const proofHtml = isProof
    ? `<div style="background:#172554;border:1px solid #3b82f6;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#dbeafe;">
         <strong>BUKTI PEMBAYARAN PRE-ORDER SUDAH DIUPLOAD</strong><br/>
         Metode: ${escapeHtml(String(po.paymentMethod || '').toUpperCase())} (${escapeHtml(po.paymentChannel || '-')})<br/>
         Pengirim: ${escapeHtml(po.paymentSenderName || '-')}${po.paymentNote ? `<br/>Catatan: ${escapeHtml(po.paymentNote)}` : ''}<br/>
         Silakan buka Panel Admin → Tab 06 · Pre-Order untuk memverifikasi pembayaran.
       </div>`
    : '';

  const bodyHtml = `
    ${proofHtml}
    <div style="background:#09090b;border:1px solid #27272a;padding:14px;margin-bottom:16px;font-size:13px;color:#d4d4d8;line-height:1.6;">
      <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#a1a1aa;margin-bottom:6px;">DETAIL FORMULIR PRE-ORDER</div>
      <strong style="font-size:15px;color:#f4f3ef;text-transform:uppercase;">${escapeHtml(po.productName)}</strong><br/>
      Kode PO: <strong style="font-family:monospace;color:#f4f3ef;">${escapeHtml(code)}</strong> · SKU: ${escapeHtml(po.sku || '-')}<br/>
      Warna: <strong style="color:#f4f3ef;">${escapeHtml(po.color)}</strong> · Model Baju: <strong style="color:#f4f3ef;">${escapeHtml(po.fitModel)}</strong> · Size: <strong style="color:#f4f3ef;">${escapeHtml(po.size)}</strong> · Qty: <strong style="color:#f4f3ef;">${qty} pcs</strong><br/>
      Kurir: <strong style="color:#f4f3ef;">${escapeHtml(po.courierName || '-')}</strong> · Ongkir: <strong style="font-family:monospace;color:#f4f3ef;">${shipStr}</strong><br/>
      Skema Bayar: <strong style="color:#93c5fd;">${escapeHtml(planText)}</strong> · Grand Total: <strong style="font-family:monospace;color:#f4f3ef;">${grandTotal > 0 ? formatIDR(grandTotal) : 'Coming Soon'}</strong><br/>
      Tagihan Aktif: <strong style="font-family:monospace;color:#fde047;">${estStr}</strong>${isDp && rem > 0 ? ` · Sisa Pelunasan: <strong style="font-family:monospace;color:#f4f3ef;">${formatIDR(rem)}</strong>` : ''}
      ${po.preOrderEta ? `<br/>Estimasi PO: ${escapeHtml(po.preOrderEta)}` : ''}
    </div>

    <div style="background:#09090b;border:1px solid #27272a;padding:14px;font-size:13px;color:#d4d4d8;line-height:1.5;">
      <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#a1a1aa;margin-bottom:6px;">DATA PEMESAN &amp; ALAMAT</div>
      <strong style="color:#f4f3ef;">${escapeHtml(po.customerName)}</strong><br/>
      WA/HP: ${waNum ? `<a href="https://wa.me/${waNum}" style="color:#93c5fd;">${escapeHtml(po.customerPhone)}</a>` : escapeHtml(po.customerPhone)} · ${escapeHtml(po.customerEmail)}<br/>
      ${escapeHtml(po.address)}, ${escapeHtml(po.city)}, ${escapeHtml(po.province)} ${escapeHtml(po.postalCode)}
      ${po.note ? `<br/>Catatan Pembeli: <span style="color:#fde047;">${escapeHtml(po.note)}</span>` : ''}
    </div>`;

  const htmlBody = wrapEmailLayout(
    isProof ? 'Bukti Bayar PO Masuk' : 'Formulir Pre-Order Baru',
    isProof ? `Bukti Bayar PO — ${code}` : `Pre-Order Masuk — ${code}`,
    bodyHtml
  );

  const textBody = [
    isProof ? `BUKTI PEMBAYARAN PRE-ORDER: ${code}` : `FORMULIR PRE-ORDER BARU KULTDEPT: ${code}`,
    `Artikel: ${po.productName} (${po.sku || '-'})`,
    `Varian: Warna ${po.color} | Model ${po.fitModel} | Size ${po.size} | Qty ${qty} pcs`,
    `Kurir: ${po.courierName || '-'} (Ongkir ${shipStr}) | Skema: ${planText}`,
    `Tagihan Aktif: ${estStr}${isDp && rem > 0 ? ` | Sisa Pelunasan: ${formatIDR(rem)}` : ''}`,
    isProof ? `Pembayaran: ${String(po.paymentMethod || '').toUpperCase()} (${po.paymentChannel || '-'}) | Pengirim: ${po.paymentSenderName || '-'}` : '',
    '',
    `Pemesan: ${po.customerName} (${po.customerPhone} / ${po.customerEmail})`,
    `Alamat: ${po.address}, ${po.city}, ${po.province} ${po.postalCode}`,
    po.note ? `Catatan: ${po.note}` : '',
    '',
    'Kelola di Admin (Tab 06 · Pre-Order): https://kultdept.store/admin',
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, htmlBody, textBody };
}

async function sendViaAppsScript(env, emailPayload) {
  const webhookUrl = String(env.APPS_SCRIPT_WEBHOOK_URL || '').trim();
  if (!webhookUrl) {
    return { sent: false, configured: false, reason: 'APPS_SCRIPT_WEBHOOK_URL belum diset di Cloudflare Workers' };
  }

  const resp = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({
      secret: String(env.NOTIFY_SECRET || ''),
      to: ADMIN_EMAILS,
      subject: emailPayload.subject,
      textBody: emailPayload.textBody,
      htmlBody: emailPayload.htmlBody,
    }),
  });

  const text = await resp.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }

  if (!resp.ok || (parsed && parsed.ok === false)) {
    return {
      sent: false,
      configured: true,
      reason: parsed?.error || `Apps Script HTTP ${resp.status}`,
    };
  }
  return { sent: true, configured: true };
}

async function handleNotify(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    return jsonResponse({ ok: false, error: 'Unauthorized' }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON' }, 400);
  }

  const type = String(body?.type || '');
  const docId = String(body?.docId || '').trim();

  if (type === 'test') {
    const adminUser = await verifyAdminToken(idToken);
    if (!adminUser) {
      return jsonResponse({ ok: false, error: 'Forbidden (Admin only)' }, 403);
    }
    const emailPayload = {
      subject: '[KULTDEPT® TES NOTIFIKASI] Sistem Email Admin Aktif ✓',
      htmlBody: wrapEmailLayout(
        'Test Notification',
        'Notifikasi Email KULTDEPT® Aktif!',
        `<p style="font-size:14px;color:#d4d4d8;line-height:1.6;">
          Halo Admin KULTDEPT®,<br/><br/>
          Tes notifikasi ini dikirim oleh <strong>${escapeHtml(adminUser.email)}</strong>.
          Setiap kali ada <strong>Order baru</strong>, <strong>Upload Bukti Transfer</strong>, atau <strong>Formulir/Bukti Bayar Pre-Order</strong> di <strong>kultdept.store</strong>, email otomatis akan langsung masuk ke kedua admin:<br/>
          • maulanarizhp01@gmail.com<br/>
          • arilarrizqi1@gmail.com
        </p>`
      ),
      textBody: `Tes notifikasi email KULTDEPT® berhasil! Dikirim oleh ${adminUser.email}. Notifikasi order & pre-order aktif untuk maulanarizhp01@gmail.com dan arilarrizqi1@gmail.com.`,
    };
    const res = await sendViaAppsScript(env, emailPayload);
    if (!res.configured) {
      return jsonResponse({ ok: false, configured: false, error: res.reason }, 503);
    }
    if (!res.sent) {
      return jsonResponse({ ok: false, configured: true, error: res.reason }, 502);
    }
    return jsonResponse({ ok: true, sentTo: ADMIN_EMAILS });
  }

  if (type === 'order' || type === 'payment_proof') {
    if (!/^kd-[0-9]{6}-[0-9]{4}-[a-z0-9]{1,32}$/.test(docId)) {
      return jsonResponse({ ok: false, error: 'Invalid order ID' }, 400);
    }
    const order = await fetchAuthorizedDoc('orders', docId, idToken);
    if (!order) {
      return jsonResponse({ ok: false, error: 'Order not found or forbidden' }, 403);
    }
    if (type === 'order' && order.status !== 'pending_payment') {
      return jsonResponse({ ok: false, error: 'Order already processed' }, 409);
    }
    if (type === 'payment_proof' && (order.status !== 'awaiting_verification' || !order.paymentProof)) {
      return jsonResponse({ ok: false, error: 'Payment proof not submitted yet' }, 409);
    }
    const emailPayload = buildOrderEmail(order, type === 'payment_proof');
    const res = await sendViaAppsScript(env, emailPayload);
    return jsonResponse({ ok: res.sent, configured: res.configured, error: res.reason || null });
  }

  if (type === 'preorder' || type === 'preorder_proof') {
    if (!/^po-[0-9]{6}-[0-9]{4}-[a-z0-9]{1,32}$/.test(docId)) {
      return jsonResponse({ ok: false, error: 'Invalid preorder ID' }, 400);
    }
    const po = await fetchAuthorizedDoc('preorders', docId, idToken);
    if (!po) {
      return jsonResponse({ ok: false, error: 'Preorder not found or forbidden' }, 403);
    }
    if (type === 'preorder' && po.status !== 'pending') {
      return jsonResponse({ ok: false, error: 'Preorder already processed' }, 409);
    }
    if (type === 'preorder_proof' && (po.status !== 'awaiting_verification' || !po.paymentProof)) {
      return jsonResponse({ ok: false, error: 'Preorder payment proof not submitted yet' }, 409);
    }
    const emailPayload = buildPreorderEmail(po, type === 'preorder_proof');
    const res = await sendViaAppsScript(env, emailPayload);
    return jsonResponse({ ok: res.sent, configured: res.configured, error: res.reason || null });
  }

  return jsonResponse({ ok: false, error: 'Unknown notification type' }, 400);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/notify') {
      if (request.method === 'POST') {
        return handleNotify(request, env);
      }
      return jsonResponse({ ok: false, error: 'Method Not Allowed' }, 405);
    }
    return env.ASSETS.fetch(request);
  },
};
