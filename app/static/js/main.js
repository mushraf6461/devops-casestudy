const form       = document.getElementById('uploadForm');
const fileInput  = document.getElementById('csvFile');
const fileLabel  = document.getElementById('fileLabel');
const submitBtn  = document.getElementById('submitBtn');
const statusBox  = document.getElementById('uploadStatus');
const resultsSection = document.getElementById('resultsSection');
const tableBody  = document.getElementById('tableBody');
const rowCount   = document.getElementById('rowCount');
const filesList  = document.getElementById('filesList');
const dropZone   = document.getElementById('dropZone');
const refreshBtn = document.getElementById('refreshBtn');

fileInput.addEventListener('change', () => {
  fileLabel.textContent = fileInput.files[0]?.name || 'Click to choose or drag a .csv file here';
});

['dragenter', 'dragover'].forEach(e => dropZone.addEventListener(e, ev => {
  ev.preventDefault(); dropZone.classList.add('drag-over');
}));
['dragleave', 'drop'].forEach(e => dropZone.addEventListener(e, ev => {
  ev.preventDefault(); dropZone.classList.remove('drag-over');
}));
dropZone.addEventListener('drop', ev => {
  const file = ev.dataTransfer.files[0];
  if (file) { fileInput.files = ev.dataTransfer.files; fileLabel.textContent = file.name; }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!fileInput.files[0]) return;

  submitBtn.disabled = true;
  submitBtn.textContent = 'Processing…';
  statusBox.className = 'status hidden';
  resultsSection.classList.add('hidden');

  const fd = new FormData();
  fd.append('csv_file', fileInput.files[0]);

  try {
    const res  = await fetch('/upload', { method: 'POST', body: fd });
    const data = await res.json();

    if (!res.ok || data.error) {
      showStatus('error', data.error || 'Upload failed');
      return;
    }

    showStatus('success',
      `Parsed ${data.row_count} rows from "${data.filename}" — S3: ${data.s3_status}`);

    tableBody.innerHTML = '';
    data.rows.forEach((row, i) => {
      const tr = document.createElement('tr');
      const price = parseFloat(row.price).toLocaleString('en-AE', {
        minimumFractionDigits: 2, maximumFractionDigits: 2
      });
      tr.innerHTML = `
        <td>${i + 1}</td>
        <td>${esc(row.item_id)}</td>
        <td>${esc(row.product_name)}</td>
        <td>${price}</td>`;
      tableBody.appendChild(tr);
    });

    rowCount.textContent = `${data.row_count} rows`;
    resultsSection.classList.remove('hidden');
    loadFiles();
  } catch (err) {
    showStatus('error', 'Network error: ' + err.message);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Process File';
  }
});

async function loadFiles() {
  filesList.innerHTML = '<p class="muted">Loading…</p>';
  try {
    const res  = await fetch('/files');
    const data = await res.json();
    if (!data.files.length) {
      filesList.innerHTML = '<p class="muted">No files uploaded yet.</p>';
      return;
    }
    filesList.innerHTML = data.files.map(f => `
      <div class="file-row">
        <span class="file-name">${esc(f.filename)}</span>
        <span class="file-meta">${f.size_kb} KB &nbsp;·&nbsp; ${f.last_modified}</span>
      </div>`).join('');
  } catch {
    filesList.innerHTML = '<p class="muted">Could not load file list.</p>';
  }
}

function showStatus(type, msg) {
  statusBox.textContent = msg;
  statusBox.className = `status ${type}`;
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

refreshBtn.addEventListener('click', loadFiles);
loadFiles();
