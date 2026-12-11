const form = document.querySelector('#resolve-form');
const input = document.querySelector('#url-input');
const submit = document.querySelector('#submit-button');
const submitLabel = document.querySelector('#submit-label');
const loading = document.querySelector('#loading');
const errorBox = document.querySelector('#error');
const result = document.querySelector('#result');
const finalInput = document.querySelector('#final-url');
const toast = document.querySelector('#toast');
let toastTimer;

document.querySelector('#example-button').addEventListener('click', () => {
  input.value = 'https://vt.tiktok.com/ZSG2dtKwt/';
  input.focus();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  errorBox.hidden = true;
  result.hidden = true;
  loading.hidden = false;
  submit.disabled = true;
  submitLabel.textContent = 'Đang kiểm tra…';
  form.setAttribute('aria-busy', 'true');
  try {
    const response = await fetch('/api/resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: input.value.trim() }),
      signal: AbortSignal.timeout(25000),
    });
    if (response.status === 429) throw new Error('Có quá nhiều yêu cầu. Vui lòng chờ một phút rồi thử lại.');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể kiểm tra liên kết.');
    finalInput.value = data.finalUrl;
    document.querySelector('#open-link').href = data.finalUrl;
    document.querySelector('#result-meta').textContent = `${data.redirectCount} chuyển hướng · ${(data.durationMs / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giây`;
    document.querySelector('#result-message').textContent = data.redirectCount
      ? 'Đã lần theo các bước chuyển hướng HTTP.'
      : 'Liên kết không có chuyển hướng HTTP.';
    const warning = document.querySelector('#result-warning');
    warning.textContent = data.warning || '';
    warning.hidden = !data.warning;
    document.querySelector('#chain-count').textContent = `(${data.chain.length} bước)`;
    const chain = document.querySelector('#redirect-chain');
    chain.replaceChildren();
    data.chain.forEach((hop, index) => {
      const item = document.createElement('li');
      const number = document.createElement('span');
      number.className = 'hop-number';
      number.textContent = index + 1;
      const url = document.createElement('span');
      url.className = 'hop-url';
      url.textContent = hop.url;
      const status = document.createElement('span');
      status.className = `hop-status${hop.status < 300 ? ' success' : hop.status >= 400 ? ' failure' : ''}`;
      status.textContent = `HTTP ${hop.status}`;
      item.append(number, url, status);
      chain.append(item);
    });
    result.hidden = false;
    result.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  } catch (error) {
    errorBox.textContent = error.name === 'TimeoutError'
      ? 'Kiểm tra mất quá nhiều thời gian. Vui lòng thử lại.'
      : error instanceof TypeError ? 'Không kết nối được máy chủ. Hãy thử lại sau.' : error.message;
    errorBox.hidden = false;
  } finally {
    loading.hidden = true;
    submit.disabled = false;
    submitLabel.textContent = 'Tìm URL gốc';
    form.removeAttribute('aria-busy');
  }
});

document.querySelector('#copy-button').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(finalInput.value);
    toast.textContent = 'Đã sao chép liên kết ✓';
  } catch {
    finalInput.focus();
    finalInput.select();
    toast.textContent = 'Nhấn Ctrl+C hoặc giữ để sao chép liên kết.';
  }
  clearTimeout(toastTimer);
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3000);
});
