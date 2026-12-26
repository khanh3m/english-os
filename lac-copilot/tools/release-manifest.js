/*
 * R1 — manifest của GÓI PHÁT HÀNH, suy ra từ extension/manifest.json (bản phát triển).
 * Chỉ làm ba việc: đổi version_name thành đúng số phiên bản, bỏ hai địa chỉ stack thử (cổng 54321) khỏi
 * optional_host_permissions và khỏi CSP connect-src. Bản phát triển giữ nguyên để test với stack cục bộ.
 * Dừng nếu manifest nguồn không có đúng những gì cần bỏ (nguồn đã đổi → phải xem lại, không đoán).
 */
'use strict';
const DEV_HOSTS = ['http://127.0.0.1:54321', 'http://localhost:54321'];

function releaseManifest(src) {
  const m = JSON.parse(JSON.stringify(src));
  m.version_name = m.version;
  for (const h of DEV_HOSTS) {
    if (!m.optional_host_permissions.includes(h + '/*')) throw new Error('optional_host_permissions không có ' + h);
    if (!m.content_security_policy.extension_pages.split(/[\s;]+/).includes(h)) throw new Error('CSP không có ' + h);
  }
  m.optional_host_permissions = m.optional_host_permissions.filter((p) => !DEV_HOSTS.some((h) => p === h + '/*'));
  let csp = m.content_security_policy.extension_pages;
  for (const h of DEV_HOSTS) csp = csp.replace(' ' + h, '');
  m.content_security_policy.extension_pages = csp;
  if (/127\.0\.0\.1|localhost|54321|chưa phát hành/i.test(JSON.stringify(m))) throw new Error('manifest phát hành còn địa chỉ hoặc nhãn của bản phát triển');
  return m;
}

module.exports = { releaseManifest, DEV_HOSTS };
