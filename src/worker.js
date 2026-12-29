const PROJECT_ID = 'windy-zepplin-f6t0w';
const DATABASE_ID = 'kultdept-db';
const FIREBASE_WEB_API_KEY = 'AIzaSyARBHVZh982Zi8jiScx8yEx68WpL1eYtz8';
const ADMIN_EMAILS = ['maulanarizhp01@gmail.com', 'arilarrizqi1@gmail.com'];
const DEFAULT_FROM = 'KULTDEPT® Archive <order@kultdept.store>';
const REPLY_TO_EMAIL = 'maulanarizhp01@gmail.com';
const SITE_ORIGIN = 'https://kultdept.store';
const LOGO_WORDMARK_URL = `${SITE_ORIGIN}/assets/kultdept-wordmark.png`;
const FALLBACK_PRODUCT_IMG = `${SITE_ORIGIN}/assets/article-01-duo-dark.jpg`;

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
  return 'Rp\u00A0' + Math.round(num).toLocaleString('id-ID');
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

function getEmailProductImageUrl(productId, rawImage = '') {
  const pid = String(productId || '').trim();
  if (/^[a-zA-Z0-9_-]{1,100}$/.test(pid)) {
    return `${SITE_ORIGIN}/api/product-image/${encodeURIComponent(pid)}`;
  }
  const img = String(rawImage || '').trim();
  if (img.startsWith('/assets/') && !img.includes('..')) {
    return `${SITE_ORIGIN}${img}`;
  }
  if (img.startsWith('https://')) {
    return img;
  }
  return FALLBACK_PRODUCT_IMG;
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

async function handleProductImage(productId) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(productId)) {
    return Response.redirect(FALLBACK_PRODUCT_IMG, 302);
  }
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/products/${encodeURIComponent(productId)}`;
  try {
    const resp = await fetch(url);
    if (!resp.ok) {
      return Response.redirect(FALLBACK_PRODUCT_IMG, 302);
    }
    const raw = await resp.json();
    const doc = decodeFsDocument(raw);
    const img = String(doc.image || '').trim();

    if (img.startsWith('/assets/') && !img.includes('..')) {
      return Response.redirect(`${SITE_ORIGIN}${img}`, 302);
    }
    if (img.startsWith('https://')) {
      return Response.redirect(img, 302);
    }
    const match = img.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (match) {
      const ext = match[1].toLowerCase();
      const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
      const bin = atob(match[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': mime,
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
  } catch {
    // Fall through to default editorial asset
  }
  return Response.redirect(FALLBACK_PRODUCT_IMG, 302);
}

/**
 * Wraps text-only HTML so Gmail iOS/Android Dark Mode keeps crisp white text
 * on pitch-black linear-gradient backgrounds. Never wrap <img> inside this helper!
 */
function darkText(innerHtml) {
  return `<div class="gmail-blend-screen"><div class="gmail-blend-difference">${innerHtml}</div></div>`;
}

function formatInvoiceDate(ts) {
  const d = ts ? new Date(ts) : new Date();
  if (Number.isNaN(d.getTime())) return '2026';
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mon = months[d.getUTCMonth()];
  const yyyy = d.getUTCFullYear();
  return `${dd} ${mon} ${yyyy}`;
}

function wrapEmailLayout(badgeText, title, bodyHtml, opts = {}) {
  const rawCta = String(opts.ctaUrl || 'https://kultdept.store/admin');
  const ctaUrl = rawCta.startsWith('https://') ? rawCta : 'https://kultdept.store/admin';
  const ctaLabel = opts.ctaLabel || 'Buka Panel Admin KULTDEPT® →';
  const footerText =
    opts.footerText ||
    'Dokumen invoice digital resmi dari kultdept.store · KULTDEPT® Archive Division.';
  const docCode = opts.docCode ? String(opts.docCode) : '';
  const docDate = opts.docDate ? String(opts.docDate) : formatInvoiceDate();
  const docStatus = opts.docStatus ? String(opts.docStatus) : '';
  const docPay = opts.docPay ? String(opts.docPay) : '';

  const metaGridHtml = docCode
    ? `
          <!-- INTERNATIONAL STREETWEAR ARCHIVE METADATA BAR -->
          <tr>
            <td style="padding:0 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #26262a;border-bottom:1px solid #26262a;">
                <tr>
                  <td width="50%" valign="top" style="padding:12px 12px 12px 0;border-right:1px solid #222226;border-bottom:1px solid #222226;">
                    ${darkText(`
                      <div style="font-family:monospace;font-size:9.5px;letter-spacing:1.6px;color:#71717a;text-transform:uppercase;margin-bottom:3px;">INVOICE / REF NO.</div>
                      <div style="font-family:monospace;font-size:13px;font-weight:700;color:#ffffff;letter-spacing:0.6px;">${escapeHtml(docCode)}</div>
                    `)}
                  </td>
                  <td width="50%" valign="top" style="padding:12px 0 12px 14px;border-bottom:1px solid #222226;">
                    ${darkText(`
                      <div style="font-family:monospace;font-size:9.5px;letter-spacing:1.6px;color:#71717a;text-transform:uppercase;margin-bottom:3px;">ISSUE DATE</div>
                      <div style="font-family:monospace;font-size:13px;font-weight:700;color:#ffffff;letter-spacing:0.6px;">${escapeHtml(docDate)}</div>
                    `)}
                  </td>
                </tr>
                <tr>
                  <td width="50%" valign="top" style="padding:12px 12px 12px 0;border-right:1px solid #222226;">
                    ${darkText(`
                      <div style="font-family:monospace;font-size:9.5px;letter-spacing:1.6px;color:#71717a;text-transform:uppercase;margin-bottom:3px;">ORDER STATUS</div>
                      <div style="font-family:monospace;font-size:11.5px;font-weight:700;color:#93c5fd;text-transform:uppercase;">${escapeHtml(docStatus || 'RECORDED')}</div>
                    `)}
                  </td>
                  <td width="50%" valign="top" style="padding:12px 0 12px 14px;">
                    ${darkText(`
                      <div style="font-family:monospace;font-size:9.5px;letter-spacing:1.6px;color:#71717a;text-transform:uppercase;margin-bottom:3px;">PAYMENT TERMS</div>
                      <div style="font-family:monospace;font-size:11.5px;font-weight:700;color:#ffffff;text-transform:uppercase;">${escapeHtml(docPay || 'STANDARD')}</div>
                    `)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="id" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="dark only" />
  <meta name="supported-color-schemes" content="dark only" />
  <style>
    :root { color-scheme: dark only; supported-color-schemes: dark only; }
    body, .body { margin: 0 !important; padding: 0 !important; background-color: #000000 !important; }
    u + .body .gmail-blend-screen { background: #000000; mix-blend-mode: screen; }
    u + .body .gmail-blend-difference { background: #000000; mix-blend-mode: difference; }
  </style>
</head>
<body class="body" style="margin:0;padding:0;background-color:#000000;background-image:linear-gradient(#000000,#000000);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#ffffff;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#000000;background-image:linear-gradient(#000000,#000000);padding:20px 10px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#09090b;background-image:linear-gradient(#09090b,#09090b);border:1px solid #26262a;">
          <!-- TOP CRIMSON ACCENT BAR -->
          <tr>
            <td style="height:3px;line-height:3px;font-size:0;background-color:#c81e1e;background-image:linear-gradient(#c81e1e,#c81e1e);">&nbsp;</td>
          </tr>

          <!-- HEADER: KULTDEPT LOGO TOP-LEFT + OFFICIAL RECEIPT STAMP -->
          <tr>
            <td style="padding:22px 24px 18px;border-bottom:1px solid #222226;background-color:#050507;background-image:linear-gradient(#050507,#050507);">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle" style="padding:0;">
                    <a href="https://kultdept.store" style="text-decoration:none;display:inline-block;">
                      <img src="${LOGO_WORDMARK_URL}" alt="KULTDEPT®" width="142" style="display:block;width:142px;max-width:142px;height:auto;border:0;" />
                    </a>
                  </td>
                  <td align="right" valign="middle" style="padding:0;">
                    ${darkText(`
                      <div style="font-family:monospace;font-size:9.5px;letter-spacing:2px;color:#ffffff;font-weight:700;text-transform:uppercase;white-space:nowrap;">OFFICIAL INVOICE</div>
                      <div style="font-family:monospace;font-size:9px;letter-spacing:1.4px;color:#71717a;text-transform:uppercase;white-space:nowrap;margin-top:2px;">EST. 2026 // ID-ARCHIVE</div>
                    `)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- TITLE BLOCK -->
          <tr>
            <td style="padding:22px 24px 16px;">
              ${darkText(`
                <div style="font-family:monospace;font-size:10px;letter-spacing:2.2px;text-transform:uppercase;color:#ef4444;margin-bottom:8px;">
                  ■ ${escapeHtml(badgeText)}
                </div>
                <h1 style="margin:0;font-size:21px;line-height:1.22;letter-spacing:0.8px;color:#ffffff;text-transform:uppercase;font-weight:700;">
                  ${escapeHtml(title)}
                </h1>
              `)}
            </td>
          </tr>

          ${metaGridHtml}

          <!-- MAIN CONTENT -->
          <tr>
            <td style="padding:18px 24px 24px;">
              ${bodyHtml}

              <!-- CTA BUTTON -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;">
                <tr>
                  <td align="left" style="padding:0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="center" style="background-color:#c81e1e;background-image:linear-gradient(#c81e1e,#c81e1e);border:1px solid #ef4444;">
                          <a href="${escapeHtml(ctaUrl)}" style="display:block;padding:14px 20px;text-decoration:none;text-align:center;">
                            ${darkText(`<span style="font-family:monospace;font-weight:700;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:#ffffff;">${escapeHtml(ctaLabel)}</span>`)}
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- ARCHIVE SERIAL FOOTER -->
              <div style="margin-top:24px;padding-top:16px;border-top:1px dashed #2e2e34;">
                ${darkText(`
                  <p style="margin:0 0 8px;font-family:monospace;font-size:10.5px;line-height:1.6;color:#9ca3af;">
                    ${escapeHtml(footerText)}
                  </p>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td align="left" style="font-family:monospace;font-size:9.5px;letter-spacing:1.3px;color:#71717a;text-transform:uppercase;">
                        KULTDEPT® ARCHIVE DIVISION · LAMONGAN, ID
                      </td>
                      <td align="right" style="font-family:monospace;font-size:9.5px;letter-spacing:1.3px;color:#71717a;text-transform:uppercase;white-space:nowrap;">
                        LIMITED BATCH · NO RESTOCK
                      </td>
                    </tr>
                  </table>
                `)}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

function renderOrderItemsVisualTable(order) {
  const items = Array.isArray(order.items) ? order.items : [];
  const itemsRowsHtml = items
    .map((i, idx) => {
      const specs = [`Size ${i.size || '-'}`];
      if (i.fitModel) specs.push(i.fitModel);
      if (i.color) specs.push(i.color);
      const imgUrl = getEmailProductImageUrl(i.productId, i.image);
      const lineTotal = formatIDR((Number(i.price) || 0) * (Number(i.qty) || 1));
      const borderTop = idx === 0 ? '' : 'border-top:1px solid #222226;';
      return `
        <tr>
          <td width="76" valign="top" style="padding:12px 12px 12px 0;${borderTop}">
            <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(i.name)}" width="68" height="88" style="display:block;width:68px;height:88px;object-fit:cover;border:1px solid #2e2e34;background-color:#050507;" />
          </td>
          <td valign="top" style="padding:12px 8px 12px 0;${borderTop}">
            ${darkText(`
              <div style="font-size:13.5px;line-height:1.35;color:#ffffff;font-weight:700;text-transform:uppercase;margin-bottom:4px;">${escapeHtml(i.name)}</div>
              <div style="font-family:monospace;font-size:11px;line-height:1.5;color:#b4b4bc;">${escapeHtml(specs.join(' · '))}</div>
              <div style="font-family:monospace;font-size:11px;color:#9ca3af;margin-top:3px;">Qty: ${Number(i.qty) || 1} pcs</div>
            `)}
          </td>
          <td valign="top" align="right" style="padding:12px 0;white-space:nowrap;${borderTop}">
            ${darkText(`<span style="font-family:monospace;font-size:13px;font-weight:700;color:#ffffff;white-space:nowrap;">${lineTotal}</span>`)}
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
  const { itemsRowsHtml, itemsPlain } = renderOrderItemsVisualTable(order);

  const proofHtml = isProof
    ? `<div style="background-color:#111827;background-image:linear-gradient(#111827,#111827);border:1px solid #3b82f6;padding:12px 14px;margin-bottom:16px;">
         ${darkText(`
           <div style="font-family:monospace;font-size:11px;letter-spacing:1.2px;color:#93c5fd;font-weight:700;margin-bottom:4px;">BUKTI PEMBAYARAN SUDAH DIUPLOAD</div>
           <div style="font-size:13px;line-height:1.5;color:#ffffff;">
             Pengirim: <strong>${escapeHtml(order.paymentSenderName || '-')}</strong>${order.paymentNote ? `<br/>Catatan: ${escapeHtml(order.paymentNote)}` : ''}<br/>
             Buka Panel Admin untuk cek foto bukti transfer &amp; verifikasi pesanan.
           </div>
         `)}
       </div>`
    : '';

  const subject = isProof
    ? `[KULTDEPT® BUKTI BAYAR] ${code} — ${totalStr} (Perlu Verifikasi)`
    : `[KULTDEPT® ORDER BARU] ${code} — ${totalStr}`;

  const bodyHtml = `
    ${proofHtml}

    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;margin-bottom:14px;">
      ${darkText(`<div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#9ca3af;margin-bottom:4px;">ARTIKEL DIPESAN</div>`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${itemsRowsHtml}</table>
    </div>

    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;margin-bottom:14px;">
      ${darkText(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;color:#d4d4d8;">
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Kode Order</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;"><strong>${escapeHtml(code)}</strong></td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Metode Bayar</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${escapeHtml(String(order.paymentMethod || '').toUpperCase())} (${escapeHtml(order.paymentChannel || '-')})</td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Kurir (${escapeHtml(order.courierName || '-')})</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${Number(order.shippingCost) === 0 ? 'GRATIS' : formatIDR(order.shippingCost)}</td></tr>
          ${Number(order.discount) > 0 ? `<tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Promo (${escapeHtml(order.promoCode || '')})</td><td align="right" style="padding:4px 0;font-family:monospace;color:#86efac;white-space:nowrap;">-${formatIDR(order.discount)}</td></tr>` : ''}
          <tr><td style="padding:10px 8px 2px 0;border-top:1px solid #26262a;color:#ffffff;font-weight:700;">TOTAL TAGIHAN</td><td align="right" style="padding:10px 0 2px;border-top:1px solid #26262a;font-family:monospace;font-size:17px;color:#ffffff;font-weight:700;white-space:nowrap;">${totalStr}</td></tr>
        </table>
      `)}
    </div>

    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;">
      ${darkText(`
        <div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#9ca3af;margin-bottom:6px;">DATA PEMBELI &amp; ALAMAT</div>
        <div style="font-size:13px;line-height:1.55;color:#e4e4e7;">
          <strong style="color:#ffffff;">${escapeHtml(order.shippingName)}</strong><br/>
          WA/HP: ${waNum ? `<a href="https://wa.me/${waNum}" style="color:#93c5fd;text-decoration:underline;">${escapeHtml(order.shippingPhone)}</a>` : escapeHtml(order.shippingPhone)} · ${escapeHtml(order.shippingEmail)}<br/>
          ${escapeHtml(order.shippingAddress)}, ${escapeHtml(order.shippingCity)}, ${escapeHtml(order.shippingProvince)} ${escapeHtml(order.shippingPostal)}
          ${order.shippingNote ? `<br/>Catatan: ${escapeHtml(order.shippingNote)}` : ''}
        </div>
      `)}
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
  const { itemsRowsHtml, itemsPlain } = renderOrderItemsVisualTable(order);
  const hasResi = Boolean(String(order.trackingNumber || '').trim());

  let subject = `[KULTDEPT® INVOICE] ${code} — ${totalStr}`;
  let badge = 'Official Invoice';
  let heading = `Invoice Pesanan — ${code}`;
  if (isUpdate && hasResi) {
    subject = `[KULTDEPT® RESI DIKIRIM] ${code} — ${order.courierName || 'Kurir'}`;
    badge = 'Pengiriman Pesanan';
    heading = `Paket Dikirim — ${code}`;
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
    ? `<div style="background-color:#052e16;background-image:linear-gradient(#052e16,#052e16);border:1px solid #22c55e;padding:14px 16px;margin-bottom:14px;">
         ${darkText(`
           <div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#86efac;margin-bottom:4px;">NOMOR RESI PENGIRIMAN (${escapeHtml(order.courierName || 'Kurir')})</div>
           <div style="font-family:monospace;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:1px;">${escapeHtml(order.trackingNumber)}</div>
         `)}
       </div>`
    : '';

  const bodyHtml = `
    ${darkText(`
      <p style="font-size:13.5px;color:#d4d4d8;line-height:1.6;margin:0 0 16px;">
        Halo <strong style="color:#ffffff;">${escapeHtml(order.shippingName || 'Customer')}</strong>,<br/>
        Terima kasih telah memesan di <strong style="color:#ffffff;">KULTDEPT®</strong>. Berikut adalah ringkasan invoice resmi pesanan Anda:
      </p>
    `)}

    ${resiHtml}

    <!-- ORDERED ARTICLES WITH PHOTOS -->
    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;margin-bottom:14px;">
      ${darkText(`<div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#9ca3af;margin-bottom:4px;">ARTIKEL YANG DIPESAN</div>`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${itemsRowsHtml}</table>
    </div>

    <!-- INVOICE SUMMARY -->
    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;margin-bottom:14px;">
      ${darkText(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;color:#d4d4d8;">
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Nomor Invoice</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;"><strong>${escapeHtml(code)}</strong></td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Status</td><td align="right" style="padding:4px 0;color:#93c5fd;font-weight:700;">${escapeHtml(statusText)}</td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Metode Bayar</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${escapeHtml(String(order.paymentMethod || '').toUpperCase())} (${escapeHtml(order.paymentChannel || '-')})</td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Subtotal</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${formatIDR(order.subtotal)}</td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Ongkir (${escapeHtml(order.courierName || '-')})</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${Number(order.shippingCost) === 0 ? 'GRATIS' : formatIDR(order.shippingCost)}</td></tr>
          ${Number(order.discount) > 0 ? `<tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Diskon Promo (${escapeHtml(order.promoCode || '')})</td><td align="right" style="padding:4px 0;font-family:monospace;color:#86efac;white-space:nowrap;">-${formatIDR(order.discount)}</td></tr>` : ''}
          ${Number(order.uniqueCode) > 0 ? `<tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Kode Unik</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">+${formatIDR(order.uniqueCode)}</td></tr>` : ''}
          <tr><td style="padding:12px 8px 2px 0;border-top:1px solid #2e2e34;color:#ffffff;font-weight:700;letter-spacing:0.5px;">TOTAL PEMBAYARAN</td><td align="right" style="padding:12px 0 2px;border-top:1px solid #2e2e34;font-family:monospace;font-size:18px;color:#ffffff;font-weight:700;white-space:nowrap;">${totalStr}</td></tr>
        </table>
      `)}
    </div>

    <!-- SHIPPING ADDRESS -->
    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;">
      ${darkText(`
        <div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#9ca3af;margin-bottom:6px;">ALAMAT PENGIRIMAN (ASAL: LAMONGAN)</div>
        <div style="font-size:13px;line-height:1.55;color:#e4e4e7;">
          <strong style="color:#ffffff;">${escapeHtml(order.shippingName)}</strong> · ${escapeHtml(order.shippingPhone)}<br/>
          ${escapeHtml(order.shippingAddress)}, ${escapeHtml(order.shippingCity)}, ${escapeHtml(order.shippingProvince)} ${escapeHtml(order.shippingPostal)}
        </div>
      `)}
    </div>`;

  const ctaUrl =
    order.status === 'pending_payment' && order.paymentMethod !== 'cod'
      ? `https://kultdept.store/checkout?order=${encodeURIComponent(orderId)}`
      : 'https://kultdept.store/orders';
  const ctaLabel =
    order.status === 'pending_payment' && order.paymentMethod !== 'cod'
      ? 'Bayar & Upload Bukti Transfer →'
      : 'Lacak Pesanan Saya →';

  const htmlBody = wrapEmailLayout(badge, heading, bodyHtml, {
    ctaUrl,
    ctaLabel,
    docCode: code,
    docDate: formatInvoiceDate(order.createdAt),
    docStatus: statusText,
    docPay: `${String(order.paymentMethod || '').toUpperCase()} (${order.paymentChannel || '-'})`,
    footerText: 'Simpan email ini sebagai bukti invoice resmi KULTDEPT®. Balas email ini jika membutuhkan bantuan.',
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

function buildPreorderProductShowcase(po, planText) {
  const qty = Number(po.qty) || 1;
  const imgUrl = getEmailProductImageUrl(po.productId, po.productImage);
  return `
    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;margin-bottom:14px;">
      ${darkText(`<div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#9ca3af;margin-bottom:10px;">ARTIKEL PRE-ORDER YANG DIPESAN</div>`)}
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="96" valign="top" style="padding:0 14px 0 0;">
            <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(po.productName)}" width="88" height="114" style="display:block;width:88px;height:114px;object-fit:cover;border:1px solid #2e2e34;background-color:#050507;" />
          </td>
          <td valign="top" style="padding:0;">
            ${darkText(`
              <div style="display:inline-block;font-family:monospace;font-size:10px;letter-spacing:1.2px;color:#ef4444;text-transform:uppercase;margin-bottom:6px;">
                PRE-ORDER · ${escapeHtml(planText)}
              </div>
              <div style="font-size:15px;line-height:1.3;color:#ffffff;font-weight:700;text-transform:uppercase;margin-bottom:6px;">
                ${escapeHtml(po.productName)}
              </div>
              <div style="font-family:monospace;font-size:11.5px;line-height:1.6;color:#d4d4d8;">
                Warna: <strong style="color:#ffffff;">${escapeHtml(po.color)}</strong><br/>
                Model: <strong style="color:#ffffff;">${escapeHtml(po.fitModel)}</strong> · Size: <strong style="color:#ffffff;">${escapeHtml(po.size)}</strong><br/>
                Qty: <strong style="color:#ffffff;">${qty} pcs</strong>${po.sku ? ` · SKU: ${escapeHtml(po.sku)}` : ''}
              </div>
              ${po.preOrderEta ? `<div style="font-family:monospace;font-size:10.5px;color:#9ca3af;margin-top:6px;">Estimasi: ${escapeHtml(po.preOrderEta)}</div>` : ''}
            `)}
          </td>
        </tr>
      </table>
    </div>`;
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
    ? `<div style="background-color:#111827;background-image:linear-gradient(#111827,#111827);border:1px solid #3b82f6;padding:12px 14px;margin-bottom:14px;">
         ${darkText(`
           <div style="font-family:monospace;font-size:11px;letter-spacing:1.2px;color:#93c5fd;font-weight:700;margin-bottom:4px;">BUKTI PEMBAYARAN PRE-ORDER SUDAH DIUPLOAD</div>
           <div style="font-size:13px;line-height:1.5;color:#ffffff;">
             Metode: <strong>${escapeHtml(String(po.paymentMethod || '').toUpperCase())} (${escapeHtml(po.paymentChannel || '-')})</strong><br/>
             Pengirim: <strong>${escapeHtml(po.paymentSenderName || '-')}</strong>${po.paymentNote ? `<br/>Catatan: ${escapeHtml(po.paymentNote)}` : ''}<br/>
             Buka Panel Admin → Tab 06 · Pre-Order untuk memverifikasi pembayaran.
           </div>
         `)}
       </div>`
    : '';

  const bodyHtml = `
    ${proofHtml}
    ${buildPreorderProductShowcase(po, planText)}

    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;margin-bottom:14px;">
      ${darkText(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;color:#d4d4d8;">
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Kode Pre-Order</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;"><strong>${escapeHtml(code)}</strong></td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Kurir (${escapeHtml(po.courierName || '-')})</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${shipStr}</td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Skema Bayar</td><td align="right" style="padding:4px 0;color:#93c5fd;font-weight:700;white-space:nowrap;">${escapeHtml(planText)}</td></tr>
          ${grandTotal > 0 ? `<tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Grand Total</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${formatIDR(grandTotal)}</td></tr>` : ''}
          <tr><td style="padding:10px 8px 2px 0;border-top:1px solid #2e2e34;color:#ffffff;font-weight:700;">TAGIHAN AKTIF</td><td align="right" style="padding:10px 0 2px;border-top:1px solid #2e2e34;font-family:monospace;font-size:17px;color:#ffffff;font-weight:700;white-space:nowrap;">${estStr}</td></tr>
          ${isDp && rem > 0 ? `<tr><td style="padding:4px 8px 0 0;color:#9ca3af;">Sisa Pelunasan</td><td align="right" style="padding:4px 0 0;font-family:monospace;color:#d4d4d8;white-space:nowrap;">${formatIDR(rem)}</td></tr>` : ''}
        </table>
      `)}
    </div>

    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;">
      ${darkText(`
        <div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#9ca3af;margin-bottom:6px;">DATA PEMESAN &amp; ALAMAT</div>
        <div style="font-size:13px;line-height:1.55;color:#e4e4e7;">
          <strong style="color:#ffffff;">${escapeHtml(po.customerName)}</strong><br/>
          WA/HP: ${waNum ? `<a href="https://wa.me/${waNum}" style="color:#93c5fd;text-decoration:underline;">${escapeHtml(po.customerPhone)}</a>` : escapeHtml(po.customerPhone)} · ${escapeHtml(po.customerEmail)}<br/>
          ${escapeHtml(po.address)}, ${escapeHtml(po.city)}, ${escapeHtml(po.province)} ${escapeHtml(po.postalCode)}
          ${po.note ? `<br/>Catatan Pembeli: ${escapeHtml(po.note)}` : ''}
        </div>
      `)}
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
    ? `<div style="background-color:#052e16;background-image:linear-gradient(#052e16,#052e16);border:1px solid #22c55e;padding:14px 16px;margin-bottom:14px;">
         ${darkText(`
           <div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#86efac;margin-bottom:4px;">NOMOR RESI PENGIRIMAN (${escapeHtml(po.courierName || 'Kurir')})</div>
           <div style="font-family:monospace;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:1px;">${escapeHtml(po.trackingNumber)}</div>
         `)}
       </div>`
    : '';

  const noteHtml = po.adminNote
    ? `<div style="background-color:#111827;background-image:linear-gradient(#111827,#111827);border-left:3px solid #3b82f6;padding:12px 14px;margin-bottom:14px;">
         ${darkText(`
           <div style="font-family:monospace;font-size:10px;letter-spacing:1.5px;color:#93c5fd;margin-bottom:4px;">PESAN DARI ADMIN KULTDEPT®</div>
           <div style="font-size:13px;line-height:1.5;color:#ffffff;">${escapeHtml(po.adminNote)}</div>
         `)}
       </div>`
    : '';

  const bodyHtml = `
    ${darkText(`
      <p style="font-size:13.5px;color:#d4d4d8;line-height:1.6;margin:0 0 16px;">
        Halo <strong style="color:#ffffff;">${escapeHtml(po.customerName || 'Customer')}</strong>,<br/>
        Berikut adalah invoice &amp; status terbaru untuk Pre-Order Anda di <strong style="color:#ffffff;">KULTDEPT®</strong>:
      </p>
    `)}

    ${resiHtml}
    ${noteHtml}
    ${buildPreorderProductShowcase(po, planText)}

    <!-- PRICE BREAKDOWN -->
    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;margin-bottom:14px;">
      ${darkText(`
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:13px;color:#d4d4d8;">
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Kode Pre-Order</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;"><strong>${escapeHtml(code)}</strong></td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Status</td><td align="right" style="padding:4px 0;color:#93c5fd;font-weight:700;">${escapeHtml(statusText)}</td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Subtotal Artikel</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${Number(po.estimatedTotal) > 0 ? formatIDR(po.estimatedTotal) : 'Coming Soon'}</td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Ongkir (${escapeHtml(po.courierName || '-')})</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${shipStr}</td></tr>
          <tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Skema Pembayaran</td><td align="right" style="padding:4px 0;color:#93c5fd;font-weight:700;white-space:nowrap;">${escapeHtml(planText)}</td></tr>
          ${grandTotal > 0 ? `<tr><td style="padding:4px 8px 4px 0;color:#9ca3af;">Total Keseluruhan</td><td align="right" style="padding:4px 0;font-family:monospace;color:#ffffff;white-space:nowrap;">${formatIDR(grandTotal)}</td></tr>` : ''}
          <tr><td style="padding:12px 8px 2px 0;border-top:1px solid #2e2e34;color:#ffffff;font-weight:700;letter-spacing:0.5px;">TAGIHAN AKTIF SAAT INI</td><td align="right" style="padding:12px 0 2px;border-top:1px solid #2e2e34;font-family:monospace;font-size:18px;color:#ffffff;font-weight:700;white-space:nowrap;">${billStr}</td></tr>
          ${isDp && rem > 0 ? `<tr><td style="padding:6px 8px 0 0;color:#9ca3af;">Sisa Pelunasan (saat siap kirim)</td><td align="right" style="padding:6px 0 0;font-family:monospace;color:#d4d4d8;white-space:nowrap;">${formatIDR(rem)}</td></tr>` : ''}
        </table>
      `)}
    </div>

    <!-- SHIPPING ADDRESS -->
    <div style="background-color:#111115;background-image:linear-gradient(#111115,#111115);border:1px solid #26262a;padding:14px 16px;">
      ${darkText(`
        <div style="font-family:monospace;font-size:10px;letter-spacing:1.6px;color:#9ca3af;margin-bottom:6px;">ALAMAT PENGIRIMAN (ASAL: LAMONGAN)</div>
        <div style="font-size:13px;line-height:1.55;color:#e4e4e7;">
          <strong style="color:#ffffff;">${escapeHtml(po.customerName)}</strong> · ${escapeHtml(po.customerPhone)}<br/>
          ${escapeHtml(po.address)}, ${escapeHtml(po.city)}, ${escapeHtml(po.province)} ${escapeHtml(po.postalCode)}
        </div>
      `)}
    </div>`;

  const ctaUrl = `https://kultdept.store/orders?po=${encodeURIComponent(poId)}`;
  const ctaLabel =
    po.status === 'pending' || po.status === 'confirmed'
      ? 'Bayar & Upload Bukti PO Sekarang →'
      : 'Lacak Status Pre-Order Saya →';

  const htmlBody = wrapEmailLayout(badge, heading, bodyHtml, {
    ctaUrl,
    ctaLabel,
    docCode: code,
    docDate: formatInvoiceDate(po.createdAt),
    docStatus: statusText,
    docPay: planText,
    footerText: 'Simpan email ini sebagai bukti invoice resmi KULTDEPT®. Balas email ini jika membutuhkan bantuan.',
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
        darkText(`<p style="font-size:13.5px;color:#d4d4d8;line-height:1.65;margin:0;">
          Halo Admin <strong style="color:#ffffff;">KULTDEPT®</strong>,<br/><br/>
          Tes email ini dikirim oleh <strong style="color:#ffffff;">${escapeHtml(adminUser.email)}</strong> melalui <strong style="color:#ffffff;">${escapeHtml(activeFrom)}</strong>.<br/><br/>
          Desain invoice resmi serba hitam dengan logo KULTDEPT® dan foto artikel pesanan sudah aktif untuk seluruh transaksi di <strong style="color:#ffffff;">kultdept.store</strong>.
        </p>`)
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
    if (url.pathname.startsWith('/api/product-image/') && request.method === 'GET') {
      const productId = decodeURIComponent(url.pathname.slice('/api/product-image/'.length));
      return handleProductImage(productId);
    }
    return env.ASSETS.fetch(request);
  },
};
