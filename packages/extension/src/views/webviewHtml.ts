import * as vscode from 'vscode';

export function getWebviewContent(
  webview: vscode.Webview,
  _extensionUri: vscode.Uri,
  nonce: string,
  initialTab: 'persona' | 'chaos' = 'persona'
): string {
  const cspSource = webview.cspSource;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; font-src ${cspSource};">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Flagsmith Studio</title>
  <style>
    :root {
      --bg: var(--vscode-editor-background, #1e1e1e);
      --fg: var(--vscode-editor-foreground, #d4d4d4);
      --card-bg: var(--vscode-editorWidget-background, #252526);
      --border: var(--vscode-widget-border, #3c3c3c);
      --btn-bg: var(--vscode-button-background, #0e639c);
      --btn-fg: var(--vscode-button-foreground, #ffffff);
      --btn-hover: var(--vscode-button-hoverBackground, #1177bb);
      --input-bg: var(--vscode-input-background, #3c3c3c);
      --input-fg: var(--vscode-input-foreground, #cccccc);
      --input-border: var(--vscode-input-border, #3c3c3c);
      --success: var(--vscode-charts-green, #4ec9b0);
      --danger: var(--vscode-errorForeground, #f14c4c);
      --warning: var(--vscode-charts-yellow, #cca700);
      --muted: var(--vscode-descriptionForeground, #888888);
    }

    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    body { background-color: var(--bg); color: var(--fg); padding: 20px; font-size: 13px; line-height: 1.5; }

    /* Header & Tabs */
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--border); padding-bottom: 12px; margin-bottom: 16px; }
    .header-title { font-size: 18px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
    .nav-tabs { display: flex; gap: 8px; }
    .nav-tab { background: transparent; border: 1px solid var(--border); color: var(--fg); padding: 6px 14px; border-radius: 4px; cursor: pointer; font-size: 13px; font-weight: 500; }
    .nav-tab:hover { background: rgba(255,255,255,0.05); }
    .nav-tab.active { background: var(--btn-bg); color: var(--btn-fg); border-color: var(--btn-bg); }

    /* Tab Content */
    .tab-pane { display: none; }
    .tab-pane.active { display: block; }

    /* Layout Cards */
    .card { background: var(--card-bg); border: 1px solid var(--border); border-radius: 6px; padding: 16px; margin-bottom: 16px; }
    .card-title { font-size: 14px; font-weight: 600; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }

    /* Forms & Controls */
    .form-group { margin-bottom: 12px; }
    label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; font-weight: 500; }
    input[type="text"], input[type="number"], select { width: 100%; background: var(--input-bg); color: var(--input-fg); border: 1px solid var(--input-border); padding: 7px 10px; border-radius: 4px; font-size: 13px; }
    input:focus, select:focus { outline: 1px solid var(--btn-bg); }

    .btn { background: var(--btn-bg); color: var(--btn-fg); border: none; padding: 7px 14px; border-radius: 4px; cursor: pointer; font-size: 13px; font-weight: 500; }
    .btn:hover { background: var(--btn-hover); }
    .btn-secondary { background: transparent; border: 1px solid var(--border); color: var(--fg); }
    .btn-secondary:hover { background: rgba(255,255,255,0.08); }
    .btn-danger { background: var(--danger); color: #fff; }
    .btn-danger:hover { opacity: 0.9; }

    /* Tables */
    table { width: 100%; border-collapse: collapse; font-size: 12px; text-align: left; }
    th { background: rgba(0,0,0,0.15); color: var(--muted); padding: 8px 10px; border-bottom: 1px solid var(--border); font-weight: 600; }
    td { padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
    tr:last-child td { border-bottom: none; }

    .badge { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600; }
    .badge-on { background: rgba(78, 201, 176, 0.2); color: var(--success); border: 1px solid var(--success); }
    .badge-off { background: rgba(241, 76, 76, 0.2); color: var(--danger); border: 1px solid var(--danger); }
    .badge-override { background: rgba(204, 167, 0, 0.2); color: var(--warning); border: 1px solid var(--warning); }

    /* Trait Key-Value Row */
    .trait-row { display: grid; grid-template-columns: 1fr 1fr auto; gap: 8px; margin-bottom: 8px; align-items: center; }

    /* Sliders */
    .slider-row { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
    .slider-row input[type="range"] { flex: 1; accent-color: var(--btn-bg); }
    .slider-val { width: 60px; font-weight: 600; text-align: right; }

    /* Switch toggle */
    .switch-label { display: flex; align-items: center; justify-content: space-between; cursor: pointer; user-select: none; }
    .switch { position: relative; display: inline-block; width: 38px; height: 20px; }
    .switch input { opacity: 0; width: 0; height: 0; }
    .slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: #555; transition: .2s; border-radius: 20px; }
    .slider:before { position: absolute; content: ""; height: 14px; width: 14px; left: 3px; bottom: 3px; background-color: white; transition: .2s; border-radius: 50%; }
    input:checked + .slider { background-color: var(--btn-bg); }
    input:checked + .slider:before { transform: translateX(18px); }
    input:checked + .slider-danger { background-color: var(--danger); }

    /* Log Stream Feed */
    .log-stream { max-height: 240px; overflow-y: auto; background: rgba(0,0,0,0.3); border: 1px solid var(--border); border-radius: 4px; font-family: monospace; font-size: 11px; padding: 8px; }
    .log-row { padding: 4px 6px; border-bottom: 1px solid rgba(255,255,255,0.05); display: flex; gap: 10px; }
    .log-time { color: var(--muted); }
    .log-status-200 { color: var(--success); font-weight: 600; }
    .log-status-500, .log-status-503 { color: var(--danger); font-weight: 600; }
    .log-chaos-tag { font-weight: bold; }

    .empty-state { text-align: center; color: var(--muted); padding: 24px; font-style: italic; }
    .status-msg { margin-top: 8px; padding: 8px; border-radius: 4px; display: none; font-size: 12px; }
    .status-msg.error { display: block; background: rgba(241,76,76,0.15); color: var(--danger); border: 1px solid var(--danger); }
    .status-msg.success { display: block; background: rgba(78,201,176,0.15); color: var(--success); border: 1px solid var(--success); }
  </style>
</head>
<body>

  <div class="header">
    <div class="header-title">
      <span>🚩</span> Flagsmith Studio
    </div>
    <div class="nav-tabs">
      <button class="nav-tab ${initialTab === 'persona' ? 'active' : ''}" id="tabBtnPersona" onclick="switchTab('persona')">👤 Persona Simulator</button>
      <button class="nav-tab ${initialTab === 'chaos' ? 'active' : ''}" id="tabBtnChaos" onclick="switchTab('chaos')">⚡ Chaos & Resilience</button>
    </div>
  </div>

  <!-- TAB A: PERSONA SIMULATOR -->
  <div id="tabPersona" class="tab-pane ${initialTab === 'persona' ? 'active' : ''}">
    <div class="card">
      <div class="card-title">
        <span>Identity & Trait Evaluation</span>
        <button class="btn" id="btnEvaluate" onclick="evaluatePersona()">⚡ Evaluate Flags</button>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
        <div class="form-group">
          <label>Target Environment</label>
          <select id="personaEnvSelect"></select>
        </div>
        <div class="form-group">
          <label>User Identifier</label>
          <input type="text" id="personaIdentifier" value="alex_pro" placeholder="e.g. user_123 or user@acme.com" />
        </div>
      </div>

      <div class="form-group">
        <label>User Traits (Segments & Rules)</label>
        <div id="traitsContainer">
          <div class="trait-row" id="trait-row-0">
            <input type="text" placeholder="Trait Key (e.g. plan)" value="plan" class="trait-key" />
            <input type="text" placeholder="Trait Value (e.g. pro)" value="pro" class="trait-value" />
            <button class="btn btn-secondary" onclick="removeTraitRow('trait-row-0')">✕</button>
          </div>
        </div>
        <button class="btn btn-secondary" style="margin-top: 6px; font-size: 11px;" onclick="addTraitRow()">+ Add Trait</button>
      </div>

      <div id="personaStatus" class="status-msg"></div>
    </div>

    <div class="card">
      <div class="card-title">Evaluated Flag States</div>
      <div id="personaResultContainer">
        <div class="empty-state">Click "Evaluate Flags" to test segment rules and identity overrides.</div>
      </div>
    </div>
  </div>

  <!-- TAB B: CHAOS CONTROLLER -->
  <div id="tabChaos" class="tab-pane ${initialTab === 'chaos' ? 'active' : ''}">
    <div class="card">
      <div class="card-title">
        <span>Chaos Relay Controller (:8091)</span>
        <div style="display: flex; gap: 8px;">
          <button class="btn btn-secondary" onclick="resetChaos()">↺ Reset Defaults</button>
          <button class="btn" onclick="applyChaos()">💾 Apply Rules</button>
        </div>
      </div>

      <div class="form-group">
        <label class="switch-label">
          <span><strong>Master Chaos Enabled</strong> (Intercepts traffic on port :8090)</span>
          <label class="switch">
            <input type="checkbox" id="chaosEnabled" />
            <span class="slider"></span>
          </label>
        </label>
      </div>

      <div class="form-group">
        <label class="switch-label">
          <span><strong>Force Total Outage (HTTP 503)</strong> — Test client fallback behavior</span>
          <label class="switch">
            <input type="checkbox" id="chaosOutage" />
            <span class="slider slider-danger"></span>
          </label>
        </label>
      </div>

      <div class="form-group" style="margin-top: 14px;">
        <label>Artificial Latency: <span id="lblLatency" class="slider-val">0ms</span></label>
        <div class="slider-row">
          <input type="range" id="chaosLatency" min="0" max="3000" step="50" value="0" oninput="updateSliderVal('lblLatency', this.value + 'ms')" />
        </div>
      </div>

      <div class="form-group">
        <label>Error Injection Rate: <span id="lblErrorRate" class="slider-val">0%</span></label>
        <div class="slider-row">
          <input type="range" id="chaosErrorRate" min="0" max="100" step="5" value="0" oninput="updateSliderVal('lblErrorRate', this.value + '%')" />
        </div>
      </div>

      <div id="chaosStatus" class="status-msg"></div>
    </div>

    <!-- In-Flight Flag Overrides -->
    <div class="card">
      <div class="card-title">In-Flight Flag Overrides (Zero DB Mutation)</div>
      <p style="color: var(--muted); font-size: 11px; margin-bottom: 10px;">
        The proxy dynamically modifies JSON responses on port 8090 without changing the Flagsmith database.
      </p>
      <div id="overridesContainer"></div>
      <div style="display: grid; grid-template-columns: 2fr 1fr 1fr auto; gap: 8px; margin-top: 8px;">
        <input type="text" id="newOverrideKey" placeholder="Flag Key (e.g. new_pricing_ui)" />
        <select id="newOverrideState">
          <option value="true">State: ON</option>
          <option value="false">State: OFF</option>
        </select>
        <input type="text" id="newOverrideValue" placeholder="Value (optional)" />
        <button class="btn btn-secondary" onclick="addOverrideFromInput()">+ Add Override</button>
      </div>
    </div>

    <!-- Live Traffic Stream -->
    <div class="card">
      <div class="card-title">
        <span>Live Proxy Traffic Stream (SSE :8091)</span>
        <button class="btn btn-secondary" style="font-size: 11px;" onclick="clearLogs()">Clear</button>
      </div>
      <div class="log-stream" id="logStream">
        <div class="log-row" style="color: var(--muted);">Waiting for intercepted requests on http://localhost:8090...</div>
      </div>
    </div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    let traitCounter = 1;
    let localOverrides = {};

    function switchTab(tab) {
      document.getElementById('tabPersona').classList.toggle('active', tab === 'persona');
      document.getElementById('tabChaos').classList.toggle('active', tab === 'chaos');
      document.getElementById('tabBtnPersona').classList.toggle('active', tab === 'persona');
      document.getElementById('tabBtnChaos').classList.toggle('active', tab === 'chaos');
      vscode.postMessage({ command: 'switchTab', tab });
    }

    function updateSliderVal(id, val) {
      document.getElementById(id).textContent = val;
    }

    function addTraitRow(key = '', val = '') {
      const id = 'trait-row-' + (++traitCounter);
      const container = document.getElementById('traitsContainer');
      const div = document.createElement('div');
      div.className = 'trait-row';
      div.id = id;
      div.innerHTML = \`
        <input type="text" placeholder="Trait Key" value="\${escapeHtml(key)}" class="trait-key" />
        <input type="text" placeholder="Trait Value" value="\${escapeHtml(val)}" class="trait-value" />
        <button class="btn btn-secondary" onclick="removeTraitRow('\${id}')">✕</button>
      \`;
      container.appendChild(div);
    }

    function removeTraitRow(id) {
      const el = document.getElementById(id);
      if (el) el.remove();
    }

    function evaluatePersona() {
      const env = document.getElementById('personaEnvSelect').value;
      const identifier = document.getElementById('personaIdentifier').value.trim();
      const statusEl = document.getElementById('personaStatus');

      if (!identifier) {
        showStatus(statusEl, 'User Identifier cannot be empty.', 'error');
        return;
      }

      const rows = document.querySelectorAll('#traitsContainer .trait-row');
      const traits = [];
      rows.forEach(r => {
        const k = r.querySelector('.trait-key').value.trim();
        const v = r.querySelector('.trait-value').value.trim();
        if (k) {
          // Coerce boolean / number if possible
          let parsedVal = v;
          if (v.toLowerCase() === 'true') parsedVal = true;
          else if (v.toLowerCase() === 'false') parsedVal = false;
          else if (!isNaN(v) && v !== '') parsedVal = Number(v);
          traits.push({ trait_key: k, trait_value: parsedVal });
        }
      });

      statusEl.className = 'status-msg';
      statusEl.textContent = 'Evaluating identity...';
      statusEl.style.display = 'block';

      vscode.postMessage({
        command: 'evaluatePersona',
        environmentName: env,
        identifier,
        traits
      });
    }

    function applyChaos() {
      const enabled = document.getElementById('chaosEnabled').checked;
      const forceOutage = document.getElementById('chaosOutage').checked;
      const latencyMs = parseInt(document.getElementById('chaosLatency').value, 10);
      const errorRatePercent = parseInt(document.getElementById('chaosErrorRate').value, 10);

      vscode.postMessage({
        command: 'updateChaosConfig',
        patch: {
          enabled,
          forceOutage,
          latencyMs,
          errorRatePercent,
          overrides: localOverrides
        }
      });
    }

    function resetChaos() {
      vscode.postMessage({ command: 'resetChaosConfig' });
    }

    function addOverrideFromInput() {
      const key = document.getElementById('newOverrideKey').value.trim();
      if (!key) return;

      const enabled = document.getElementById('newOverrideState').value === 'true';
      const valInput = document.getElementById('newOverrideValue').value.trim();
      let value = undefined;
      if (valInput) {
        try { value = JSON.parse(valInput); } catch { value = valInput; }
      }

      localOverrides[key] = { enabled, value };
      document.getElementById('newOverrideKey').value = '';
      document.getElementById('newOverrideValue').value = '';
      renderOverrides();
    }

    function removeOverride(key) {
      delete localOverrides[key];
      renderOverrides();
    }

    function renderOverrides() {
      const c = document.getElementById('overridesContainer');
      const keys = Object.keys(localOverrides);
      if (keys.length === 0) {
        c.innerHTML = '<div style="color: var(--muted); font-size: 11px;">No active flag overrides.</div>';
        return;
      }

      let html = '<table><thead><tr><th>Flag Key</th><th>Forced State</th><th>Forced Value</th><th>Action</th></tr></thead><tbody>';
      keys.forEach(k => {
        const o = localOverrides[k];
        html += \`<tr>
          <td><strong>\${escapeHtml(k)}</strong></td>
          <td>\${o.enabled ? '<span class="badge badge-on">ON</span>' : '<span class="badge badge-off">OFF</span>'}</td>
          <td><code>\${escapeHtml(JSON.stringify(o.value ?? null))}</code></td>
          <td><button class="btn btn-secondary" style="font-size: 11px; padding: 2px 6px;" onclick="removeOverride('\${escapeHtml(k)}')">Remove</button></td>
        </tr>\`;
      });
      html += '</tbody></table>';
      c.innerHTML = html;
    }

    function clearLogs() {
      document.getElementById('logStream').innerHTML = '';
    }

    function appendLogEntry(log) {
      const stream = document.getElementById('logStream');
      const row = document.createElement('div');
      row.className = 'log-row';

      const statusClass = log.statusCode >= 500 ? 'log-status-500' : 'log-status-200';
      row.innerHTML = \`
        <span class="log-time">\${new Date(log.timestamp).toLocaleTimeString()}</span>
        <span class="\${statusClass}">\${log.statusCode}</span>
        <span>\${escapeHtml(log.method)} \${escapeHtml(log.path)}</span>
        <span style="color: var(--muted);">(\${log.durationMs}ms)</span>
        <span class="badge badge-override">\${escapeHtml(log.chaosApplied)}</span>
      \`;

      stream.prepend(row);
      if (stream.children.length > 50) {
        stream.removeChild(stream.lastChild);
      }
    }

    function showStatus(el, msg, type) {
      el.className = 'status-msg ' + type;
      el.textContent = msg;
    }

    function escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    // Handle messages from VS Code
    window.addEventListener('message', event => {
      const msg = event.data;
      switch (msg.command) {
        case 'initData':
          // Populate environments dropdown
          const envSelect = document.getElementById('personaEnvSelect');
          envSelect.innerHTML = '';
          (msg.environments || []).forEach(e => {
            const opt = document.createElement('option');
            opt.value = e.name;
            opt.textContent = e.name + (e.name === msg.activeEnv ? ' (Active)' : '');
            if (e.name === msg.activeEnv) opt.selected = true;
            envSelect.appendChild(opt);
          });

          // Sync chaos state
          if (msg.chaosConfig) {
            syncChaosUI(msg.chaosConfig);
          }
          break;

        case 'personaResult':
          document.getElementById('personaStatus').className = 'status-msg success';
          document.getElementById('personaStatus').textContent = 'Identity evaluation complete for ' + msg.identifier;

          const resContainer = document.getElementById('personaResultContainer');
          if (!msg.flags || msg.flags.length === 0) {
            resContainer.innerHTML = '<div class="empty-state">No flags returned for this identity.</div>';
          } else {
            let table = '<table><thead><tr><th>Feature Flag</th><th>Evaluated State</th><th>Value</th></tr></thead><tbody>';
            msg.flags.forEach(f => {
              const badge = f.enabled ? '<span class="badge badge-on">ON</span>' : '<span class="badge badge-off">OFF</span>';
              table += \`<tr>
                <td><strong>\${escapeHtml(f.featureName)}</strong></td>
                <td>\${badge}</td>
                <td><code>\${escapeHtml(JSON.stringify(f.value))}</code></td>
              </tr>\`;
            });
            table += '</tbody></table>';
            resContainer.innerHTML = table;
          }
          break;

        case 'personaError':
          showStatus(document.getElementById('personaStatus'), msg.message, 'error');
          break;

        case 'chaosConfigUpdated':
          syncChaosUI(msg.config);
          showStatus(document.getElementById('chaosStatus'), 'Chaos configuration successfully updated.', 'success');
          setTimeout(() => { document.getElementById('chaosStatus').style.display = 'none'; }, 3000);
          break;

        case 'chaosError':
          showStatus(document.getElementById('chaosStatus'), msg.message, 'error');
          break;

        case 'chaosLogEntry':
          appendLogEntry(msg.log);
          break;
      }
    });

    function syncChaosUI(cfg) {
      document.getElementById('chaosEnabled').checked = Boolean(cfg.enabled);
      document.getElementById('chaosOutage').checked = Boolean(cfg.forceOutage);
      document.getElementById('chaosLatency').value = cfg.latencyMs || 0;
      updateSliderVal('lblLatency', (cfg.latencyMs || 0) + 'ms');
      document.getElementById('chaosErrorRate').value = cfg.errorRatePercent || 0;
      updateSliderVal('lblErrorRate', (cfg.errorRatePercent || 0) + '%');
      localOverrides = cfg.overrides || {};
      renderOverrides();
    }
  </script>
</body>
</html>`;
}
