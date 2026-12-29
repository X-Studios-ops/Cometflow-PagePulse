const aiExplainEl = $("#aiExplainCard");
function renderAiExplainCard() {
  if (!aiExplainEl) return;
  const provider = getAiProvider();
  const key = getAiKey(provider);
  aiExplainEl.innerHTML = `
    <div class="row">
      <select id="aiProvider">
        <option value="gemini" ${provider === "gemini" ? "selected" : ""}>Google Gemini</option>
        <option value="openrouter" ${provider === "openrouter" ? "selected" : ""}>OpenRouter</option>
      </select>
      <input id="aiKeyInput" type="password" placeholder="${provider === "openrouter" ? "sk-or-..." : "AIza..."}" value="${esc(key)}" />
      <button class="btn" id="aiSaveBtn">Save key</button>
      <button class="btn-secondary" id="aiRemoveBtn">Remove key</button>
    </div>
    <div class="hint">The key is saved on this device only (localStorage). It is never sent to our server. Get a free key: <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> or <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">openrouter.ai/keys</a>.</div>
    <div class="row" style="margin-top:10px;">
      <button class="btn" id="aiExplainBtn">Explain this report</button>
    </div>
    <div class="status" id="aiStatus"></div>
    <div class="result" id="aiResult"></div>
  `;
  $("#aiProvider").addEventListener("change", (e) => {
    const p = e.target.value;
    localStorage.setItem(AI_PROVIDER_KEY, p);
    renderAiExplainCard();
  });
  $("#aiSaveBtn").addEventListener("click", () => {
    const p = $("#aiProvider").value;
    const k = $("#aiKeyInput").value.trim();
    if (!k) { $("#aiStatus").textContent = "Enter a key first."; return; }
    setAiKey(p, k);
    $("#aiStatus").textContent = "Key saved on this device.";
  });
  $("#aiRemoveBtn").addEventListener("click", () => {
    const p = $("#aiProvider").value;
    removeAiKey(p);
    $("#aiKeyInput").value = "";
    $("#aiStatus").textContent = "Key removed.";
  });
  $("#aiExplainBtn").addEventListener("click", () => runAiExplain("report"));
}

async function runAiExplain(mode) {
  const provider = $("#aiProvider").value;
  const key = getAiKey(provider);
  const status = $("#aiStatus");
  const result = $("#aiResult");
  if (!key) { status.textContent = "No key saved. Paste one above."; return; }
  let payload = buildReportPayload();
  if (!payload) { status.textContent = "Nothing to explain yet."; return; }
  status.textContent = "Asking the model…";
  result.textContent = "";
  const compact = JSON.stringify(payload);
  const prompt = "You are a web quality advisor. Using only the JSON report data below (no invented facts or numbers), answer in short plain sentences: the 3 biggest problems, why each matters, and one concrete fix per problem. Report data: " + compact;
  try {
    let text = "";
    if (provider === "gemini") {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" + encodeURIComponent(key), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) throw new Error("Invalid key or permission denied.");
        if (res.status === 429) throw new Error("Quota exceeded. Try later or use another key.");
        throw new Error((data && data.error && data.error.message) || ("Provider error " + res.status));
      }
      text = (((data.candidates || [])[0] || {}).content || {}).parts || [];
      text = text.map((p) => p.text || "").join("\n");
    } else {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
        body: JSON.stringify({ model: "openai/gpt-4o-mini", messages: [{ role: "user", content: prompt }] }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) throw new Error("Invalid key or permission denied.");
        if (res.status === 429) throw new Error("Quota exceeded. Try later or use another key.");
        throw new Error((data && data.error && data.error.message) || ("Provider error " + res.status));
      }
      text = (((data.choices || [])[0] || {}).message || {}).content || "";
    }
    if (!text) throw new Error("Empty response from provider.");
    result.textContent = text;
    status.textContent = "Done.";
  } catch (e) {
    let msg = e && e.message ? e.message : "Provider unreachable.";
    if (msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("network")) msg = "Provider unreachable. Check your connection.";
    status.textContent = msg;
  }
}

renderAiExplainCard();
