// Chỉ đặt chữ trên huy hiệu khi phím tắt kích hoạt. Không lưu, không gọi mạng, không đọc trang.
const LABEL = { 'probe-l': 'L', 'probe-k': 'K', 'probe-y': 'Y' };
chrome.commands.onCommand.addListener((name) => {
  chrome.action.setBadgeText({ text: LABEL[name] || '?' });
  chrome.action.setBadgeBackgroundColor({ color: '#2164d8' });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 4000);
});
