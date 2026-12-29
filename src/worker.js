const PROJECT_ID = 'windy-zepplin-f6t0w';
const DATABASE_ID = 'kultdept-db';
const FIREBASE_WEB_API_KEY = 'AIzaSyARBHVZh982Zi8jiScx8yEx68WpL1eYtz8';
const ADMIN_EMAILS = ['maulanarizhp01@gmail.com', 'arilarrizqi1@gmail.com'];
const DEFAULT_FROM = 'KULTDEPT® Archive <order@kultdept.store>';
const REPLY_TO_EMAIL = 'maulanarizhp01@gmail.com';

const ORDER_STATUS_LABEL = {
  pending_payment: 'Menunggu Pembayaran',
  awaiting_verification: 'Verifikasi Pembayaran',
  processing: 'Pembayaran Lunas · Sedang Diproses',
  shipped: 'Paket Dikirim',
  completed: 'Pesanan Selesai',
  cancelled: 'Dibatalkan',
};

const PO_STATUS_LABEL = {
  pending: 'Menunggu Pembayaran PO',
  confirmed: 'Siap Dibayar / Pelunasan PO',
  awaiting_verification: 'Verifikasi Pembayaran PO',
  production: 'Pembayaran Terverifikasi · Sedang Diproduksi',
  ready: 'Barang Siap Dikirim',
  shipped: 'Paket Pre-Order Dikirim',
  completed: 'Pre-Order Selesai',
  cancelled: 'Dibatalkan',
};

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

function isValidEmailAddress(email) {
  const s = String(email || '').trim();
  return s.length >= 5 && s.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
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

function wrapEmailLayout(badgeText, title, bodyHtml, opts = {}) {
  const rawCta = String(opts.ctaUrl || 'https://kultdept.store/admin');
  const ctaUrl = rawCta.startsWith('https://') ? rawCta : 'https://kultdept.store/admin';
  const ctaLabel = opts.ctaLabel || 'Buka Panel Admin KULTDEPT® →';
  const footerText =
    opts.footerText ||
    'Notifikasi otomatis dari kultdept.store · Dikirim ke admin resmi KULTDEPT®.';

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
      <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#f4f3ef;color:#08080a;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;letter-spacing:1px;text-transform:uppercase;">
        ${escapeHtml(ctaLabel)}
      </a>
    </div>
    <p style="margin:18px 0 0;font-family:monospace;font-size:11px;color:#71717a;">
      ${escapeHtml(footerText)}
    </p>
  </div>
</body>
</html>`.trim();
}

function renderOrderItemsTable(order) {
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
    .map(
      (i) =>
        `- ${i.name} (Size ${i.size}${i.fitModel ? ' · ' + i.fitModel : ''}${i.color ? ' · ' + i.color : ''}) x ${i.qty} = ${formatIDR((Number(i.price) || 0) * (Number(i.qty) || 1))}`
    )
    .join('\n');

  return { itemsRowsHtml, itemsPlain };
}

function buildOrderEmail(order, isProof) {
  const code = order.orderCode || '-';
  const totalStr = formatIDR(order.total);
  const waNum = cleanWaNumber(order.shippingPhone);
  const { itemsRowsHtml, itemsPlain } = renderOrderItemsTable(order);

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

function buildBuyerOrderInvoiceEmail(order, orderId, isUpdate = false) {
  const code = order.orderCode || '-';
  const totalStr = formatIDR(order.total);
  const statusText = ORDER_STATUS_LABEL[order.status] || 'Diproses';
  const { itemsRowsHtml, itemsPlain } = renderOrderItemsTable(order);
  const hasResi = Boolean(String(order.trackingNumber || '').trim());

  let subject = `[KULTDEPT® INVOICE] ${code} — ${totalStr}`;
  let badge = 'Official Invoice · KULTDEPT®';
  let heading = `Invoice Pesanan — ${code}`;
  if (isUpdate && hasResi) {
    subject = `[KULTDEPT® RESI DIKIRIM] ${code} — ${order.courierName || 'Kurir'}`;
    badge = 'Pengiriman Pesanan';
    heading = `Paket Anda Sedang Dikirim — ${code}`;
  } else if (isUpdate && order.status === 'processing') {
    subject = `[KULTDEPT® LUNAS] Pembayaran ${code} Terverifikasi`;
    badge = 'Pembayaran Lunas';
    heading = `Pembayaran Diterima — ${code}`;
  } else if (isUpdate) {
    subject = `[KULTDEPT® UPDATE] ${code} — ${statusText}`;
    badge = 'Update Pesanan';
    heading = `Update Pesanan — ${code}`;
  }

  const resiHtml = hasResi
    ? `<div style="background:#052e16;border:1px solid #22c55e;padding:14px;margin-bottom:16px;font-size:13px;color:#dcfce7;">
         <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#86efac;margin-bottom:4px;">NOMOR RESI PENGIRIMAN (${escapeHtml(order.courierName || 'Kurir')})</div>
         <strong style="font-family:monospace;font-size:18px;color:#ffffff;letter-spacing:1px;">${escapeHtml(order.trackingNumber)}</strong>
       </div>`
    : '';

  const bodyHtml = `
    <p style="font-size:14px;color:#d4d4d8;line-height:1.6;margin:0 0 16px;">
      Halo <strong style="color:#f4f3ef;">${escapeHtml(order.shippingName || 'Customer')}</strong>,<br/>
      Terima kasih telah memesan di <strong>KULTDEPT®</strong>. Berikut adalah ringkasan invoice resmi pesanan Anda:
    </p>

    ${resiHtml}

    <table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:13px;color:#d4d4d8;">
      <tr><td style="padding:5px 0;color:#a1a1aa;">Nomor Invoice</td><td style="padding:5px 0;text-align:right;font-family:monospace;color:#f4f3ef;"><strong>${escapeHtml(code)}</strong></td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">Status Pesanan</td><td style="padding:5px 0;text-align:right;color:#93c5fd;font-weight:600;">${escapeHtml(statusText)}</td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">Metode Bayar</td><td style="padding:5px 0;text-align:right;font-family:monospace;color:#f4f3ef;">${escapeHtml(String(order.paymentMethod || '').toUpperCase())} (${escapeHtml(order.paymentChannel || '-')})</td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">Kurir (Asal: Lamongan)</td><td style="padding:5px 0;text-align:right;color:#f4f3ef;">${escapeHtml(order.courierName || '-')}</td></tr>
    </table>

    <div style="background:#09090b;border:1px solid #27272a;padding:14px;margin-bottom:16px;">
      <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#a1a1aa;margin-bottom:6px;">RINCIAN ARTIKEL</div>
      <table style="width:100%;border-collapse:collapse;">${itemsRowsHtml}</table>
      <table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:13px;color:#d4d4d8;">
        <tr><td style="padding:4px 0;color:#a1a1aa;">Subtotal</td><td style="padding:4px 0;text-align:right;font-family:monospace;">${formatIDR(order.subtotal)}</td></tr>
        <tr><td style="padding:4px 0;color:#a1a1aa;">Ongkos Kirim</td><td style="padding:4px 0;text-align:right;font-family:monospace;">${Number(order.shippingCost) === 0 ? 'GRATIS' : formatIDR(order.shippingCost)}</td></tr>
        ${Number(order.discount) > 0 ? `<tr><td style="padding:4px 0;color:#a1a1aa;">Diskon Promo (${escapeHtml(order.promoCode || '')})</td><td style="padding:4px 0;text-align:right;font-family:monospace;color:#86efac;">-${formatIDR(order.discount)}</td></tr>` : ''}
        ${Number(order.uniqueCode) > 0 ? `<tr><td style="padding:4px 0;color:#a1a1aa;">Kode Unik Verifikasi</td><td style="padding:4px 0;text-align:right;font-family:monospace;">+${formatIDR(order.uniqueCode)}</td></tr>` : ''}
        <tr><td style="padding:8px 0 2px;border-top:1px solid #27272a;color:#f4f3ef;font-weight:700;">TOTAL PEMBAYARAN</td><td style="padding:8px 0 2px;border-top:1px solid #27272a;text-align:right;font-family:monospace;font-size:16px;color:#fde047;font-weight:700;">${totalStr}</td></tr>
      </table>
    </div>

    <div style="background:#09090b;border:1px solid #27272a;padding:14px;font-size:13px;color:#d4d4d8;line-height:1.5;">
      <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#a1a1aa;margin-bottom:6px;">ALAMAT PENGIRIMAN</div>
      <strong style="color:#f4f3ef;">${escapeHtml(order.shippingName)}</strong> · ${escapeHtml(order.shippingPhone)}<br/>
      ${escapeHtml(order.shippingAddress)}, ${escapeHtml(order.shippingCity)}, ${escapeHtml(order.shippingProvince)} ${escapeHtml(order.shippingPostal)}
    </div>`;

  const ctaUrl =
    order.status === 'pending_payment' && order.paymentMethod !== 'cod'
      ? `https://kultdept.store/checkout?order=${encodeURIComponent(orderId)}`
      : 'https://kultdept.store/orders';
  const ctaLabel =
    order.status === 'pending_payment' && order.paymentMethod !== 'cod'
      ? 'Bayar & Upload Bukti Transfer →'
      : 'Lacak Pesanan di kultdept.store →';

  const htmlBody = wrapEmailLayout(badge, heading, bodyHtml, {
    ctaUrl,
    ctaLabel,
    footerText:
      'KULTDEPT® — Est. 2026 · Archive Division (Lamongan, Jawa Timur). Balas email ini jika membutuhkan bantuan.',
  });

  const textBody = [
    `KULTDEPT® INVOICE: ${code}`,
    `Status: ${statusText}`,
    hasResi ? `Resi (${order.courierName || 'Kurir'}): ${order.trackingNumber}` : '',
    '',
    'Rincian Artikel:',
    itemsPlain,
    '',
    `Subtotal: ${formatIDR(order.subtotal)}`,
    `Ongkir (${order.courierName || '-'}): ${Number(order.shippingCost) === 0 ? 'GRATIS' : formatIDR(order.shippingCost)}`,
    Number(order.discount) > 0 ? `Promo (${order.promoCode || ''}): -${formatIDR(order.discount)}` : '',
    `TOTAL: ${totalStr}`,
    '',
    `Lacak / Bayar: ${ctaUrl}`,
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

function buildBuyerPreorderInvoiceEmail(po, poId, isUpdate = false) {
  const code = po.preorderCode || '-';
  const qty = Number(po.qty) || 1;
  const isDp = po.paymentPlan === 'dp';
  const planText = po.paymentPlan ? (isDp ? 'DP 50%' : 'Lunas 100%') : 'Pre-Order';
  const bill = typeof po.billAmount === 'number' ? po.billAmount : Number(po.estimatedTotal) || 0;
  const billStr = bill > 0 ? formatIDR(bill) : 'Menunggu Harga';
  const shipStr = typeof po.shippingCost === 'number' ? (po.shippingCost === 0 ? 'GRATIS' : formatIDR(po.shippingCost)) : '-';
  const grandTotal = typeof po.grandTotal === 'number' ? po.grandTotal : (Number(po.estimatedTotal) || 0) + (Number(po.shippingCost) || 0);
  const rem = typeof po.remainingAmount === 'number' ? po.remainingAmount : 0;
  const statusText = PO_STATUS_LABEL[po.status] || 'Diproses';
  const hasResi = Boolean(String(po.trackingNumber || '').trim());

  let subject = `[KULTDEPT® INVOICE PO] ${code} — ${billStr} (${planText})`;
  let badge = 'Official Pre-Order Invoice';
  let heading = `Invoice Pre-Order — ${code}`;

  if (isUpdate && hasResi) {
    subject = `[KULTDEPT® RESI PO DIKIRIM] ${code} — ${po.courierName || 'Kurir'}`;
    badge = 'Pengiriman Pre-Order';
    heading = `Paket Pre-Order Dikirim — ${code}`;
  } else if (isUpdate && po.status === 'confirmed') {
    subject = `[KULTDEPT® PELUNASAN / TAGIHAN PO] ${code} — ${billStr}`;
    badge = 'Pembayaran / Pelunasan PO';
    heading = `Tagihan PO Dibuka — ${code}`;
  } else if (isUpdate && po.status === 'production') {
    subject = `[KULTDEPT® PO TERVERIFIKASI] ${code} — Masuk Produksi`;
    badge = 'Pembayaran PO Diterima';
    heading = `Pembayaran Diterima — ${code}`;
  } else if (isUpdate) {
    subject = `[KULTDEPT® UPDATE PO] ${code} — ${statusText}`;
    badge = 'Update Pre-Order';
    heading = `Update Pre-Order — ${code}`;
  }

  const resiHtml = hasResi
    ? `<div style="background:#052e16;border:1px solid #22c55e;padding:14px;margin-bottom:16px;font-size:13px;color:#dcfce7;">
         <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#86efac;margin-bottom:4px;">NOMOR RESI PENGIRIMAN (${escapeHtml(po.courierName || 'Kurir')})</div>
         <strong style="font-family:monospace;font-size:18px;color:#ffffff;letter-spacing:1px;">${escapeHtml(po.trackingNumber)}</strong>
       </div>`
    : '';

  const noteHtml = po.adminNote
    ? `<div style="background:#172554;border-left:3px solid #3b82f6;padding:12px 14px;margin-bottom:16px;font-size:13px;color:#dbeafe;">
         <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#93c5fd;margin-bottom:4px;">PESAN DARI ADMIN KULTDEPT®</div>
         ${escapeHtml(po.adminNote)}
       </div>`
    : '';

  const bodyHtml = `
    <p style="font-size:14px;color:#d4d4d8;line-height:1.6;margin:0 0 16px;">
      Halo <strong style="color:#f4f3ef;">${escapeHtml(po.customerName || 'Customer')}</strong>,<br/>
      Berikut adalah invoice &amp; status terbaru untuk Pre-Order Anda di <strong>KULTDEPT®</strong>:
    </p>

    ${resiHtml}
    ${noteHtml}

    <div style="background:#09090b;border:1px solid #27272a;padding:14px;margin-bottom:16px;font-size:13px;color:#d4d4d8;line-height:1.6;">
      <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#a1a1aa;margin-bottom:6px;">DETAIL PRE-ORDER</div>
      <strong style="font-size:15px;color:#f4f3ef;text-transform:uppercase;">${escapeHtml(po.productName)}</strong><br/>
      Kode PO: <strong style="font-family:monospace;color:#f4f3ef;">${escapeHtml(code)}</strong> · Status: <strong style="color:#93c5fd;">${escapeHtml(statusText)}</strong><br/>
      Warna: <strong style="color:#f4f3ef;">${escapeHtml(po.color)}</strong> · Model: <strong style="color:#f4f3ef;">${escapeHtml(po.fitModel)}</strong> · Size: <strong style="color:#f4f3ef;">${escapeHtml(po.size)}</strong> · Qty: <strong style="color:#f4f3ef;">${qty} pcs</strong>
      ${po.preOrderEta ? `<br/>Estimasi PO: ${escapeHtml(po.preOrderEta)}` : ''}

      <table style="width:100%;border-collapse:collapse;margin-top:12px;border-top:1px solid #27272a;font-size:13px;color:#d4d4d8;">
        <tr><td style="padding:6px 0 3px;color:#a1a1aa;">Subtotal Artikel</td><td style="padding:6px 0 3px;text-align:right;font-family:monospace;">${Number(po.estimatedTotal) > 0 ? formatIDR(po.estimatedTotal) : 'Coming Soon'}</td></tr>
        <tr><td style="padding:3px 0;color:#a1a1aa;">Ongkir (${escapeHtml(po.courierName || '-')})</td><td style="padding:3px 0;text-align:right;font-family:monospace;">${shipStr}</td></tr>
        <tr><td style="padding:3px 0;color:#a1a1aa;">Skema Pembayaran</td><td style="padding:3px 0;text-align:right;color:#93c5fd;font-weight:600;">${escapeHtml(planText)}</td></tr>
        ${grandTotal > 0 ? `<tr><td style="padding:3px 0;color:#a1a1aa;">Total Keseluruhan</td><td style="padding:3px 0;text-align:right;font-family:monospace;">${formatIDR(grandTotal)}</td></tr>` : ''}
        <tr><td style="padding:8px 0 2px;border-top:1px solid #27272a;color:#f4f3ef;font-weight:700;">TAGIHAN AKTIF SAAT INI</td><td style="padding:8px 0 2px;border-top:1px solid #27272a;text-align:right;font-family:monospace;font-size:16px;color:#fde047;font-weight:700;">${billStr}</td></tr>
        ${isDp && rem > 0 ? `<tr><td style="padding:3px 0;color:#a1a1aa;">Sisa Pelunasan (saat siap kirim)</td><td style="padding:3px 0;text-align:right;font-family:monospace;">${formatIDR(rem)}</td></tr>` : ''}
      </table>
    </div>

    <div style="background:#09090b;border:1px solid #27272a;padding:14px;font-size:13px;color:#d4d4d8;line-height:1.5;">
      <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#a1a1aa;margin-bottom:6px;">ALAMAT PENGIRIMAN</div>
      <strong style="color:#f4f3ef;">${escapeHtml(po.customerName)}</strong> · ${escapeHtml(po.customerPhone)}<br/>
      ${escapeHtml(po.address)}, ${escapeHtml(po.city)}, ${escapeHtml(po.province)} ${escapeHtml(po.postalCode)}
    </div>`;

  const ctaUrl = `https://kultdept.store/orders?po=${encodeURIComponent(poId)}`;
  const ctaLabel =
    po.status === 'pending' || po.status === 'confirmed'
      ? 'Bayar & Upload Bukti PO Sekarang →'
      : 'Lacak Status Pre-Order Anda →';

  const htmlBody = wrapEmailLayout(badge, heading, bodyHtml, {
    ctaUrl,
    ctaLabel,
    footerText:
      'KULTDEPT® — Est. 2026 · Archive Division (Lamongan, Jawa Timur). Balas email ini jika membutuhkan bantuan.',
  });

  const textBody = [
    `KULTDEPT® INVOICE PRE-ORDER: ${code}`,
    `Status: ${statusText}`,
    hasResi ? `Resi (${po.courierName || 'Kurir'}): ${po.trackingNumber}` : '',
    `Artikel: ${po.productName} (${po.color} · ${po.fitModel} · Size ${po.size} × ${qty})`,
    `Kurir: ${po.courierName || '-'} (Ongkir ${shipStr}) | Skema: ${planText}`,
    `Tagihan Aktif: ${billStr}${isDp && rem > 0 ? ` | Sisa Pelunasan: ${formatIDR(rem)}` : ''}`,
    po.adminNote ? `Pesan Admin: ${po.adminNote}` : '',
    '',
    `Bayar / Lacak: ${ctaUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { subject, htmlBody, textBody };
}

async function sendViaResend(env, recipients, emailPayload, idempotencyKey = '') {
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return { sent: false, configured: false, provider: 'resend', reason: 'RESEND_API_KEY belum diset di Cloudflare Workers' };
  }
  const from = String(env.RESEND_FROM || DEFAULT_FROM).trim() || DEFAULT_FROM;
  const toList = (Array.isArray(recipients) ? recipients : [recipients]).filter(isValidEmailAddress);
  if (toList.length === 0) {
    return { sent: false, configured: true, provider: 'resend', reason: 'Alamat email penerima tidak valid' };
  }

  const cleanSubject = String(emailPayload.subject || '').replace(/[\r\n]+/g, ' ').trim();
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey.slice(0, 200);
  }

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      from,
      to: toList,
      reply_to: REPLY_TO_EMAIL,
      subject: cleanSubject,
      html: emailPayload.htmlBody,
      text: emailPayload.textBody,
    }),
  });

  const data = await resp.json().catch(() => null);
  if (!resp.ok) {
    return {
      sent: false,
      configured: true,
      provider: 'resend',
      from,
      reason: data?.message || data?.error || `Resend HTTP ${resp.status}`,
    };
  }
  return { sent: true, configured: true, provider: 'resend', from, id: data?.id || null };
}

async function sendViaAppsScript(env, recipients, emailPayload) {
  const webhookUrl = String(env.APPS_SCRIPT_WEBHOOK_URL || '').trim();
  if (!webhookUrl) {
    return { sent: false, configured: false, provider: 'apps_script', reason: 'Email provider belum dikonfigurasi' };
  }
  const toList = (Array.isArray(recipients) ? recipients : [recipients]).filter(isValidEmailAddress);
  const cleanSubject = String(emailPayload.subject || '').replace(/[\r\n]+/g, ' ').trim();
  const resp = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({
      secret: String(env.NOTIFY_SECRET || ''),
      to: toList,
      subject: cleanSubject,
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
      provider: 'apps_script',
      reason: parsed?.error || `Apps Script HTTP ${resp.status}`,
    };
  }
  return { sent: true, configured: true, provider: 'apps_script' };
}

async function sendEmail(env, recipients, emailPayload, allowAppsScriptFallback = true, idempotencyKey = '') {
  if (String(env.RESEND_API_KEY || '').trim()) {
    return sendViaResend(env, recipients, emailPayload, idempotencyKey);
  }
  if (allowAppsScriptFallback && String(env.APPS_SCRIPT_WEBHOOK_URL || '').trim()) {
    return sendViaAppsScript(env, recipients, emailPayload);
  }
  return {
    sent: false,
    configured: false,
    provider: 'none',
    reason: 'RESEND_API_KEY belum diset di Cloudflare Workers',
  };
}

function isFreshTimestamp(ts, maxAgeMs = 10 * 60 * 1000) {
  if (!ts) return true;
  const parsed = Date.parse(String(ts));
  if (!Number.isFinite(parsed)) return true;
  return Date.now() - parsed <= maxAgeMs;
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
    const usingResend = Boolean(String(env.RESEND_API_KEY || '').trim());
    const activeFrom = usingResend ? String(env.RESEND_FROM || DEFAULT_FROM).trim() : 'Google Apps Script (Gmail)';
    const emailPayload = {
      subject: '[KULTDEPT® TES EMAIL] Sistem Notifikasi & Invoice Aktif ✓',
      htmlBody: wrapEmailLayout(
        'Test Notification',
        'Sistem Email KULTDEPT® Aktif!',
        `<p style="font-size:14px;color:#d4d4d8;line-height:1.6;">
          Halo Admin KULTDEPT®,<br/><br/>
          Tes email ini dikirim oleh <strong>${escapeHtml(adminUser.email)}</strong> melalui <strong>${escapeHtml(activeFrom)}</strong>.<br/><br/>
          Fitur aktif:<br/>
          • Notifikasi Order baru, Bukti Transfer, Pre-Order &amp; Bukti Bayar PO ke 2 admin<br/>
          • <strong>Invoice Email Otomatis ke Pembeli</strong> saat checkout / submit PO, verifikasi bayar, tagih pelunasan DP, dan input resi.
        </p>`
      ),
      textBody: `Tes email KULTDEPT® berhasil via ${activeFrom}! Dikirim oleh ${adminUser.email}.`,
    };
    const res = await sendEmail(env, ADMIN_EMAILS, emailPayload, true);
    if (!res.configured) {
      return jsonResponse({ ok: false, configured: false, error: res.reason }, 503);
    }
    if (!res.sent) {
      return jsonResponse({ ok: false, configured: true, provider: res.provider, error: res.reason }, 502);
    }
    return jsonResponse({ ok: true, provider: res.provider, from: res.from || activeFrom, sentTo: ADMIN_EMAILS });
  }

  if (type === 'order' || type === 'payment_proof') {
    if (!/^kd-[0-9]{6}-[0-9]{4}-[a-z0-9]{1,32}$/.test(docId)) {
      return jsonResponse({ ok: false, error: 'Invalid order ID' }, 400);
    }
    const order = await fetchAuthorizedDoc('orders', docId, idToken);
    if (!order) {
      return jsonResponse({ ok: false, error: 'Order not found or forbidden' }, 403);
    }
    if (type === 'order' && (order.status !== 'pending_payment' || !isFreshTimestamp(order.createdAt))) {
      return jsonResponse({ ok: false, error: 'Order notification window expired or already processed' }, 409);
    }
    if (type === 'payment_proof' && (order.status !== 'awaiting_verification' || !order.paymentProof || !isFreshTimestamp(order.updatedAt))) {
      return jsonResponse({ ok: false, error: 'Payment proof not submitted yet' }, 409);
    }

    const adminEmailPayload = buildOrderEmail(order, type === 'payment_proof');
    const adminRes = await sendEmail(env, ADMIN_EMAILS, adminEmailPayload, true, `admin-${type}-${docId}`);

    let buyerRes = null;
    if (type === 'order' && isValidEmailAddress(order.shippingEmail) && String(env.RESEND_API_KEY || '').trim()) {
      const buyerInvoice = buildBuyerOrderInvoiceEmail(order, docId, false);
      buyerRes = await sendViaResend(env, [order.shippingEmail], buyerInvoice, `buyer-order-${docId}`);
    }

    return jsonResponse({
      ok: adminRes.sent,
      configured: adminRes.configured,
      buyerInvoiceSent: Boolean(buyerRes?.sent),
      error: adminRes.sent ? null : 'Email delivery deferred',
    });
  }

  if (type === 'preorder' || type === 'preorder_proof') {
    if (!/^po-[0-9]{6}-[0-9]{4}-[a-z0-9]{1,32}$/.test(docId)) {
      return jsonResponse({ ok: false, error: 'Invalid preorder ID' }, 400);
    }
    const po = await fetchAuthorizedDoc('preorders', docId, idToken);
    if (!po) {
      return jsonResponse({ ok: false, error: 'Preorder not found or forbidden' }, 403);
    }
    if (type === 'preorder' && (po.status !== 'pending' || !isFreshTimestamp(po.createdAt))) {
      return jsonResponse({ ok: false, error: 'Preorder notification window expired or already processed' }, 409);
    }
    if (type === 'preorder_proof' && (po.status !== 'awaiting_verification' || !po.paymentProof || !isFreshTimestamp(po.updatedAt))) {
      return jsonResponse({ ok: false, error: 'Preorder payment proof not submitted yet' }, 409);
    }

    const proofKeySuffix = type === 'preorder_proof' ? `-${String(po.updatedAt || '').slice(0, 19)}` : '';
    const adminEmailPayload = buildPreorderEmail(po, type === 'preorder_proof');
    const adminRes = await sendEmail(env, ADMIN_EMAILS, adminEmailPayload, true, `admin-${type}-${docId}${proofKeySuffix}`);

    let buyerRes = null;
    if (type === 'preorder' && isValidEmailAddress(po.customerEmail) && String(env.RESEND_API_KEY || '').trim()) {
      const buyerInvoice = buildBuyerPreorderInvoiceEmail(po, docId, false);
      buyerRes = await sendViaResend(env, [po.customerEmail], buyerInvoice, `buyer-po-${docId}`);
    }

    return jsonResponse({
      ok: adminRes.sent,
      configured: adminRes.configured,
      buyerInvoiceSent: Boolean(buyerRes?.sent),
      error: adminRes.sent ? null : 'Email delivery deferred',
    });
  }

  if (type === 'order_customer_update') {
    const adminUser = await verifyAdminToken(idToken);
    if (!adminUser) {
      return jsonResponse({ ok: false, error: 'Forbidden (Admin only)' }, 403);
    }
    if (!/^kd-[0-9]{6}-[0-9]{4}-[a-z0-9]{1,32}$/.test(docId)) {
      return jsonResponse({ ok: false, error: 'Invalid order ID' }, 400);
    }
    const order = await fetchAuthorizedDoc('orders', docId, idToken);
    if (!order) {
      return jsonResponse({ ok: false, error: 'Order not found' }, 404);
    }
    if (!isValidEmailAddress(order.shippingEmail)) {
      return jsonResponse({ ok: false, error: 'Email pembeli tidak valid' }, 400);
    }
    const invoicePayload = buildBuyerOrderInvoiceEmail(order, docId, true);
    const res = await sendEmail(env, [order.shippingEmail], invoicePayload, false);
    if (!res.configured) {
      return jsonResponse({ ok: false, configured: false, error: res.reason }, 503);
    }
    if (!res.sent) {
      return jsonResponse({ ok: false, configured: true, error: res.reason }, 502);
    }
    return jsonResponse({ ok: true, provider: res.provider, sentTo: order.shippingEmail });
  }

  if (type === 'preorder_customer_update') {
    const adminUser = await verifyAdminToken(idToken);
    if (!adminUser) {
      return jsonResponse({ ok: false, error: 'Forbidden (Admin only)' }, 403);
    }
    if (!/^po-[0-9]{6}-[0-9]{4}-[a-z0-9]{1,32}$/.test(docId)) {
      return jsonResponse({ ok: false, error: 'Invalid preorder ID' }, 400);
    }
    const po = await fetchAuthorizedDoc('preorders', docId, idToken);
    if (!po) {
      return jsonResponse({ ok: false, error: 'Preorder not found' }, 404);
    }
    if (!isValidEmailAddress(po.customerEmail)) {
      return jsonResponse({ ok: false, error: 'Email pembeli tidak valid' }, 400);
    }
    const invoicePayload = buildBuyerPreorderInvoiceEmail(po, docId, true);
    const res = await sendEmail(env, [po.customerEmail], invoicePayload, false);
    if (!res.configured) {
      return jsonResponse({ ok: false, configured: false, error: res.reason }, 503);
    }
    if (!res.sent) {
      return jsonResponse({ ok: false, configured: true, error: res.reason }, 502);
    }
    return jsonResponse({ ok: true, provider: res.provider, sentTo: po.customerEmail });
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
