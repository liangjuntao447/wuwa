var electronAPI = window.electronAPI || window.electronapi || null;
if (!electronAPI && window.electronAPI) electronAPI = window.electronAPI;
console.log('[launcher-renderer] loaded', electronAPI ? 'bridge ok' : 'bridge missing');

const sizePresets = [
  { name: 'iPhone 竖屏', w: 375, h: 812 },
  { name: 'iPhone 横屏', w: 812, h: 375 },
  { name: 'iPad', w: 1024, h: 1366 },
  { name: '1080P', w: 1920, h: 1080 }
];

let accounts = [];
let selectedSize = sizePresets[0];

function renderSizeButtons() {
  const container = document.getElementById('sizePreset');
  container.innerHTML = sizePresets.map(p => {
    const active = selectedSize.name === p.name ? 'active' : '';
    return `<button class="btn size-btn ${active}" data-name="${p.name}" data-w="${p.w}" data-h="${p.h}">${p.name}</button>`;
  }).join('');

  container.querySelectorAll('.size-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedSize = sizePresets.find(i => i.name === btn.dataset.name);
      renderSizeButtons();
    });
  });
  document.getElementById('currentSize').textContent = `${selectedSize.w}x${selectedSize.h}`;
}

async function renderAccounts() {
  if (!electronAPI) {
    console.error('[launcher-renderer] electronAPI 未初始化');
    const info = document.getElementById('chromePathInfo');
    if (info) {
      info.textContent = '错误：electronAPI 未初始化。请确认应用是否启用了 preload 脚本。';
      info.style.color = 'red';
    }
    return;
  }

  accounts = await electronAPI.getAccounts();
  const list = document.getElementById('accountList');
  list.innerHTML = '';

  if (!accounts.length) {
    list.innerHTML = `<div style="text-align:center; padding:60px 0; color:#ccc;">还没有账号，点击下方按钮添加</div>`;
    return;
  }

  const importSelect = document.getElementById('importAccountId');
  importSelect.innerHTML = '<option value="" disabled selected>选择账号（导入 Cookie）</option>';

  accounts.forEach(acc => {
    const card = document.createElement('div');
    card.className = 'account-card';

    const nameEl = document.createElement('div');
    nameEl.className = 'account-name';
    nameEl.textContent = acc.name;

    const actions = document.createElement('div');

    const openBtn = document.createElement('button');
    openBtn.className = 'btn btn-open';
    openBtn.textContent = `打开 (${selectedSize.w}x${selectedSize.h})`;
    openBtn.addEventListener('click', () => openAccount(acc.id));

    const renameBtn = document.createElement('button');
    renameBtn.className = 'btn btn-open';
    renameBtn.textContent = '重命名';
    renameBtn.addEventListener('click', async () => {
      const newName = prompt('请输入新的账号名称', acc.name);
      if (!newName || newName.trim() === '' || newName.trim() === acc.name) return;
      const result = await electronAPI.renameAccount(acc.id, newName.trim());
      if (result.success) {
        renderAccounts();
        alert('重命名成功');
      } else {
        alert('重命名失败：' + result.message);
      }
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'btn btn-delete';
    delBtn.textContent = '删除';
    delBtn.addEventListener('click', async (event) => {
      event.stopImmediatePropagation();
      await deleteAccount(acc.id);
    });

    actions.appendChild(openBtn);
    actions.appendChild(renameBtn);
    actions.appendChild(delBtn);

    card.appendChild(nameEl);
    card.appendChild(actions);

    list.appendChild(card);

    const option = document.createElement('option');
    option.value = acc.id;
    option.textContent = acc.name;
    importSelect.appendChild(option);
  });
}

window.openAccount = (id) => {
  electronAPI.openAccount(id, selectedSize.w, selectedSize.h);
};

window.deleteAccount = async (id) => {
  if (confirm('确定删除这个账号吗？网游登录信息将被清理，需重新登录。')) {
    await electronAPI.deleteAccount(id);
    renderAccounts();
  }
};

window.renameAccount = async (id) => {
  const newName = prompt('请输入新的账号名称');
  if (!newName) return;
  const result = await electronAPI.renameAccount(id, newName);
  if (result.success) {
    renderAccounts();
    alert('重命名成功');
  } else {
    alert('重命名失败：' + result.message);
  }
};

window.addNewAccount = async () => {
  console.log('[launcher-renderer] addNewAccount clicked');
  const nameInput = document.getElementById('newName');
  const name = nameInput.value.trim();
  if (!name) {
    console.warn('[launcher-renderer] addNewAccount name empty');
    return;
  }
  const newAccount = await electronAPI.addAccount(name);
  console.log('[launcher-renderer] account added', newAccount);
  nameInput.value = '';
  hideModal();
  renderAccounts();
};

async function importChromeCookies() {
  console.log('[launcher-renderer] importChromeCookies');
  const accountId = document.getElementById('importAccountId').value;
  if (!accountId) {
    alert('请先选择一个账号用于导入 Cookie');
    return;
  }

  const result = await electronAPI.importCookieFile(accountId);
  console.log('[launcher-renderer] import result', result);
  alert(result.message || '导入完成');
}

async function checkChromeCookiesPath() {
  const el = document.getElementById('chromePathInfo');
  if (!electronAPI) {
    if (el) {
      el.textContent = '错误：electronAPI 未初始化，检查 Preload 是否启用。';
      el.style.color = 'red';
    }
    return;
  }

  const info = await electronAPI.checkChromePath();
  if (!info.ok) {
    el.textContent = `未找到默认 Chrome Cookies 路径，请使用“选择 Chrome 用户目录”按钮。当前检测路径：${info.path}`;
    el.style.color = 'orange';
  } else {
    el.textContent = `检测到 Chrome Cookies 路径：${info.path}`;
    el.style.color = '#b3ffb3';
  }
}

async function openExternalPath() {
  const chPath = await electronAPI.openExternalPath();
  if (chPath) {
    alert('已选择：' + chPath + '\n请在 Chrome 中登录后再尝试“导入 Cookie”。');
  }
}

function showModal() {
  document.getElementById('modal').style.display = 'flex';
  document.getElementById('newName').focus();
}

function hideModal() {
  document.getElementById('modal').style.display = 'none';
}

function init() {
  try {
    renderSizeButtons();
    document.getElementById('addBtn').addEventListener('click', showModal);
    document.getElementById('importCookieBtn').addEventListener('click', importChromeCookies);
    document.getElementById('chromeOpenFolder').addEventListener('click', openExternalPath);  document.getElementById('closeAllBtn').addEventListener('click', async () => {
    await electronAPI.closeAllWindows();
  });    document.getElementById('cancelAddBtn').addEventListener('click', hideModal);
    document.getElementById('confirmAddBtn').addEventListener('click', addNewAccount);
    renderAccounts();
    checkChromeCookiesPath();
  } catch (error) {
    console.error('初始化失败', error);
    const info = document.getElementById('chromePathInfo');
    if (info) {
      info.textContent = '初始化失败，请查看控制台错误：' + (error.message || error);
      info.style.color = 'red';
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  console.log('[launcher-renderer] dom ready');
  init();
});